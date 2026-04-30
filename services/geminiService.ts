import { GoogleGenAI, Type } from "@google/genai";
import { DiaryEntry, AIAnalysisResult, FoodItem, MicronutrientReport, NutrientData } from '../types';
import { MICRONUTRIENT_CONFIG, USDA_NUTRIENT_MAP } from '../constants';

const getClient = () => {
    try {
        const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
        if (!apiKey) {
            console.error("VITE_GEMINI_API_KEY is not defined in your environment");
            return null;
        }
        return new GoogleGenAI({ apiKey });
    } catch (e) {
        console.error("Failed to initialize GoogleGenAI client:", e);
        return null;
    }
};

/**
 * MODULE: USDA API Integration
 */
const USDA_API_KEY = import.meta.env.VITE_USDA_API_KEY;
const USDA_API_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const SEARCH_CACHE_TTL_MS = 3 * 60 * 1000;
const searchResultCache = new Map<string, { timestamp: number; results: FoodItem[] }>();

const buildQueryVariants = (rawQuery: string): string[] => {
    const base = rawQuery.trim().toLowerCase();
    if (!base) return [];

    const variants = new Set<string>();
    variants.add(base);

    // Normalize punctuation that USDA search often handles poorly in free-text queries.
    const punctuationNormalized = base
        .replace(/[\/|]+/g, ' ')
        .replace(/[()\[\],]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (punctuationNormalized) variants.add(punctuationNormalized);

    // Expand ratio notation like "93/7" into terms USDA is more likely to match.
    const ratioMatch = base.match(/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/);
    if (ratioMatch) {
        const lean = ratioMatch[1];
        const fat = ratioMatch[2];

        const ratioAsWords = punctuationNormalized.replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/, `${lean} ${fat}`);
        variants.add(ratioAsWords.trim());

        const withLeanFat = punctuationNormalized.replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/, `${lean}% lean ${fat}% fat`);
        variants.add(withLeanFat.trim());

        const withLean = punctuationNormalized.replace(/\b\d{1,3}\s*\/\s*\d{1,3}\b/, `${lean}% lean`);
        variants.add(withLean.trim());
    }

    return Array.from(variants).filter(Boolean);
};

// Track user's logged items for personalized ranking
const getLoggedFdcIds = (): Set<string> => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return new Set();
    }
    try {
        const stored = localStorage.getItem('nutritrack_logged_fdc');
        return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
        return new Set();
    }
};

export const saveLoggedFdcId = (fdcId: string) => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return;
    }
    try {
        const logged = getLoggedFdcIds();
        logged.add(fdcId);
        // Keep only last 50 to avoid bloat
        const arr = Array.from(logged).slice(-50);
        localStorage.setItem('nutritrack_logged_fdc', JSON.stringify(arr));
    } catch { }
};

// Cache recently logged foods for instant re-lookup
const getFoodCache = (): Map<string, FoodItem> => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return new Map();
    }
    try {
        const stored = localStorage.getItem('nutritrack_food_cache');
        if (!stored) return new Map();
        const arr = JSON.parse(stored) as [string, FoodItem][];
        return new Map(arr);
    } catch {
        return new Map();
    }
};

export const saveFoodToCache = (food: FoodItem) => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return;
    }
    try {
        const cache = getFoodCache();
        cache.set(food.id, food);
        // Keep only last 100 foods to avoid bloat
        const arr = Array.from(cache.entries()).slice(-100);
        localStorage.setItem('nutritrack_food_cache', JSON.stringify(arr));
    } catch { }
};

// Cache USDA detail lookups to avoid repeated network hits
const detailCache = new Map<number, USDAFood | null>();

// Fetch full food detail (with portions) for a given FDC ID
const fetchFoodDetail = async (fdcId: number): Promise<USDAFood | null> => {
    if (detailCache.has(fdcId)) {
        return detailCache.get(fdcId) ?? null;
    }

    if (!USDA_API_KEY) return null;
    try {
        const base = USDA_API_URL.replace('/foods/search', '');
        // USDA detail endpoint is /food/{fdcId}; without /food we lose portion metadata and fall back to 100 g.
        const resp = await fetch(`${base}/food/${fdcId}?api_key=${USDA_API_KEY}`);
        if (!resp.ok) {
            detailCache.set(fdcId, null);
            return null;
        }
        const data = await resp.json();
        detailCache.set(fdcId, data);
        return data;
    } catch {
        detailCache.set(fdcId, null);
        return null;
    }
};

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> => {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<null>(resolve => {
                timeoutHandle = setTimeout(() => resolve(null), timeoutMs);
            })
        ]);
    } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
    }
};

// Prefer Foundation/SR over Branded when multiple matches are returned
const dataTypeRank: Record<string, number> = {
    foundation: 10,   // PRIORITY: Gold Standard (Raw produce, eggs, meat). Always show these first.
    'sr legacy': 8,   // High Quality (Official Reference database)
    survey: 2,        // Low Priority: Often vague mixtures (e.g. "BLUEBERRY" here implies processed/dried)
    branded: 1,       // Lowest: User submitted, varies wildly.
};

const scoreFood = (f: USDAFood, query: string) => {
    const dt = (f.dataType || '').toLowerCase();
    const rank = dataTypeRank[dt] ?? 0;
    const desc = (f.description || '').toLowerCase();
    const q = query.toLowerCase();

    // Helper: Normalize plurals so "blueberries" matches "blueberry"
    const normalize = (s: string) => s.replace(/e?s$/, '');
    const qNorm = normalize(q);
    const dNorm = normalize(desc);

    const tokens = q.split(' ').filter(t => t.trim() !== '');

    // LOOSENED MATCHING LOGIC:
    const exact = desc === q ? 4 : 0;
    // Smart Exact: Matches "Blueberry" to "Blueberries"
    const smartExact = dNorm === qNorm ? 3 : 0;

    const prefix = desc.startsWith(q) ? 3 : 0; // Bonus for starting with phrase

    // Check if ALL words in query exist in description (order doesn't matter)
    const allTokensMatch = tokens.every(t => desc.includes(t) || normalize(desc).includes(normalize(t)));
    const tokenScore = allTokensMatch ? 2 : 0;

    // Partial match (some words exist)
    const partialMatchCount = tokens.filter(t => desc.includes(t)).length;
    const partialScore = (partialMatchCount / tokens.length) * 0.5;

    // Boost whole foods when query is "egg" (or similar)
    let wholeBoost = 0;
    if (q.includes('egg') && desc.includes('whole')) wholeBoost = 1;

    // Boost previously logged items
    const logged = getLoggedFdcIds();
    const userBoost = logged.has(f.fdcId.toString()) ? 3 : 0;

    return rank + Math.max(exact, smartExact) + prefix + tokenScore + partialScore + wholeBoost + userBoost;
};

interface USDAFood {
    fdcId: number;
    description: string;
    brandOwner?: string;
    dataType: string;
    foodNutrients: {
        nutrientId?: number;
        nutrientNumber?: string | number;
        nutrientName: string;
        amount?: number | string;
        value?: number | string;
        unitName: string;
        nutrient?: {
            id?: number;
            number?: string;
            nutrientNumber?: string | number;
        };
    }[];
    // Fields for Branded Foods
    servingSize?: number;
    servingSizeUnit?: string;
    householdServingFullText?: string;
    // Fields for Foundation/SR Legacy Foods
    foodPortions?: {
        gramWeight: number;
        modifier?: string;
        portionDescription?: string;
        amount?: number;
    }[];
}

const mapUSDAResponseToFoodItem = (item: USDAFood): FoodItem => {
    // Nutrient IDs: Protein(1003), Fat(1004), Carbs(1005), Energy(1008/kcal, 2046/kJ)
    // USDA detail can provide nutrientNumber as string and/or nested under nutrient.
    const getNutrientValue = (id: number) => {
        for (const n of item.foodNutrients) {
            const rawVal = (n as any).amount ?? (n as any).value;
            const val = typeof rawVal === 'string' ? parseFloat(rawVal) : Number(rawVal) || 0;

            const nid =
                (n as any).nutrientId ??
                (n as any).nutrient?.id ??
                (n as any).nutrient?.nutrientId;
            if (nid === id) return val;

            const nnum =
                (n as any).nutrientNumber ??
                (n as any).nutrient?.number ??
                (n as any).nutrient?.nutrientNumber;
            if (nnum !== undefined && Number(nnum) === id) return val;
        }
        return 0;
    };

    // Pick the most descriptive portion: size (jumbo/large/medium/small), then diameter, then description, then non-gram modifiers
    const pickPortion = (portions?: USDAFood['foodPortions']) => {
        if (!portions || portions.length === 0) return undefined;
        type USDAPortion = NonNullable<USDAFood['foodPortions']>[number];

        const isGramOnly = (p: USDAPortion) => {
            const desc = (p.portionDescription || '').trim().toLowerCase();
            const mod = (p.modifier || '').trim().toLowerCase();
            const descLooksGramOnly = /^\d+(?:\.\d+)?\s*(g|gram|grams)$/.test(desc);
            const modIsGram = ['g', 'gm', 'gram', 'grams'].includes(mod);
            return descLooksGramOnly || modIsGram;
        };

        const householdKeywords = /(fruit|whole|piece|slice|wedge|cup|tbsp|tsp|tablespoon|teaspoon|stalk|spear|link|patty|fillet|breast|leg|thigh|drumstick|clove|leaf|ear|pod)/i;

        const pickBy = (predicate: (p: USDAPortion) => boolean) => {
            const candidate = portions.find(p => !isGramOnly(p) && predicate(p));
            if (candidate) return candidate;
            return portions.find(predicate);
        };

        // FIXED: Check both portionDescription AND modifier for size keywords
        const hasAny = (p: USDAPortion, sizes: string[]) => {
            const desc = (p.portionDescription || '').toLowerCase();
            const mod = (p.modifier || '').toLowerCase();
            return sizes.some(s => desc.includes(s) || mod.includes(s));
        };

        const sizePriority = [
            ['jumbo', 'extra large'],
            ['large'],
            ['medium'],
            ['small', 'extra small']
        ];

        for (const group of sizePriority) {
            const hit = pickBy(p => hasAny(p, group));
            if (hit) return hit;
        }

        // Prefer household-style measures over gram-only rows.
        const household = pickBy(p => {
            const desc = p.portionDescription || '';
            const mod = p.modifier || '';
            return householdKeywords.test(desc) || householdKeywords.test(mod);
        });
        if (household) return household;

        // Diameter-based (e.g., apples)
        const diameter = pickBy(p => !!p.portionDescription?.match(/(cm|inch|in|\")/i));
        if (diameter) return diameter;

        const withDesc = pickBy(p => !!p.portionDescription);
        if (withDesc) return withDesc;

        const nonGram = portions.find(p => p.modifier && !['g', 'gm', 'gram', 'grams'].includes(p.modifier.toLowerCase()));
        if (nonGram) return nonGram;

        return portions[0];
    };

    // Determine Serving Size and Weight
    let servingSize = '1 serving';
    let servingWeight: number | undefined = undefined;
    let ratio = 1; // how much to scale per-source values to the display serving

    const dataTypeLower = item.dataType ? item.dataType.toLowerCase() : '';
    const isPer100g = dataTypeLower === 'foundation' || dataTypeLower === 'sr legacy' || dataTypeLower.includes('survey');

    if (dataTypeLower === 'branded') {
        const unit = item.servingSizeUnit ? item.servingSizeUnit.toLowerCase() : '';
        const size = item.servingSize || 0;
        let calculatedWeight = 0;

        // STRICT CONVERSION ONLY: No assumptions about density (cups, spoons, etc)
        if (['g', 'gram', 'grams', 'gr'].includes(unit)) {
            calculatedWeight = size;
        } else if (['ml', 'milliliter', 'milliliters'].includes(unit)) {
            calculatedWeight = size; // Assume 1g/ml density for standard labeling
        }

        // If no explicit weight in servingSize, check if USDA provided portion data (common fallback)
        if (calculatedWeight === 0 && item.foodPortions && item.foodPortions.length > 0) {
            const portion = pickPortion(item.foodPortions);
            if (portion) {
                calculatedWeight = portion.gramWeight;
                if (!item.householdServingFullText && !item.servingSizeUnit) {
                    servingSize = portion.portionDescription
                        || (portion.modifier ? `${portion.amount || 1} ${portion.modifier}` : `${Math.round(portion.gramWeight)} g`);
                }
            }
        }

        if (calculatedWeight > 0) {
            servingWeight = calculatedWeight;
            // FDC Branded nutrients are typically per 100g/ml, so we must scale
            ratio = servingWeight / 100;
        }

        // Set display text directly from source
        if (item.householdServingFullText) {
            servingSize = item.householdServingFullText;
        } else if (item.servingSize && item.servingSizeUnit) {
            servingSize = `${item.servingSize} ${item.servingSizeUnit}`;
        }

    } else if (isPer100g) {
        // Foundation/Legacy foods: Use foodPortions to find a "normal" serving
        const portion = pickPortion(item.foodPortions);
        if (portion) {
            servingWeight = portion.gramWeight;
            if (portion.portionDescription) {
                servingSize = portion.portionDescription;
            } else if (portion.modifier) {
                servingSize = `${portion.amount || 1} ${portion.modifier}`;
            } else {
                servingSize = `${Math.round(portion.gramWeight)} g`;
            }
            ratio = servingWeight / 100;
        } else {
            // FIXED: If USDA provides no portion data, the numbers are strictly per 100g.
            // We must label it clearly as "100 g", not the vague "1 serving".
            servingSize = "100 g";
            servingWeight = 100;
            ratio = 1;
        }
    }

    // Ensure gram weight is visible in the main label when known,
    // but avoid duplicates like "115 g (115 g)".
    if (servingWeight) {
        const weightStr = `${Math.round(servingWeight)} g`;
        const hasAnyGramWeight = /\b\d+(\.\d+)?\s*g\b/i.test(servingSize);
        if (!hasAnyGramWeight) {
            if (servingSize.includes('(')) {
                if (!servingSize.includes(weightStr)) {
                    servingSize = servingSize.replace(/\)$/, `, ${weightStr})`);
                }
            } else {
                servingSize = `${servingSize} (${weightStr})`;
            }
        }
    }

    // Capitalize first letter of serving size for aesthetics
    servingSize = servingSize.charAt(0).toUpperCase() + servingSize.slice(1);

    const protein = parseFloat((getNutrientValue(1003) * ratio).toFixed(1));
    const fat = parseFloat((getNutrientValue(1004) * ratio).toFixed(1));
    const carbs = parseFloat((getNutrientValue(1005) * ratio).toFixed(1));

    // Prefer kcal; fall back to kJ -> kcal
    // FIX: Read ALL USDA Energy fields (Atwater Specific: 2047, Atwater General: 2048, Energy: 1008/208)
    const rawKcal = getNutrientValue(1008) || getNutrientValue(208) || getNutrientValue(2047) || getNutrientValue(2048);
    const rawKj = getNutrientValue(2046);

    // STRICT: Only use provided values. 
    // If USDA returns 0 or null, we display 0. NO manual calculation.
    const energyCandidate = (rawKcal || (rawKj ? rawKj / 4.184 : 0)) * ratio;

    // Use USDA energy value directly
    const calories = Math.round(energyCandidate);

    // Map Micronutrients
    const micronutrients: Record<string, number> = {};
    Object.entries(USDA_NUTRIENT_MAP).forEach(([idStr, key]) => {
        const id = parseInt(idStr);
        let val = getNutrientValue(id);
        if (key === 'vitaminD') val = val * 40;
        micronutrients[key] = (micronutrients[key] || 0) + (val * ratio);
    });

    // Extract Alternate Servings
    const altServings: { servingName: string; servingWeight: number }[] = [];
    const seenNames = new Set<string>();

    if (item.foodPortions) {
        item.foodPortions.forEach(p => {
            if ((p.modifier === 'g' || p.modifier === 'gram' || p.modifier === 'grams') && !p.portionDescription) return;

            const isMain = servingWeight !== undefined && Math.abs(p.gramWeight - servingWeight) < 1;
            if (isMain) return;

            let name = p.portionDescription || '';

            if (!name && p.modifier) {
                const mod = p.modifier.charAt(0).toUpperCase() + p.modifier.slice(1);
                if (p.amount === 1 && !['Cup', 'Tbsp', 'Tsp', 'Slice', 'Piece'].includes(mod)) {
                    name = mod;
                } else {
                    name = `${p.amount || 1} ${mod}`;
                }
            }

            if (!name) {
                name = `${Math.round(p.gramWeight)} g`;
            }

            const weight = Math.round(p.gramWeight);
            const displayName = `${name} (${weight} g)`;

            if (!seenNames.has(displayName)) {
                seenNames.add(displayName);
                altServings.push({
                    servingName: displayName,
                    servingWeight: p.gramWeight
                });
            }
        });
    }

    // For branded items without a clear brand owner, append "(Branded)" to name for clarity
    let displayName = item.description;
    const isBrandedNoBrand = dataTypeLower === 'branded' && (!item.brandOwner || String(item.brandOwner || '').trim() === '');
    if (isBrandedNoBrand) {
        displayName = `${item.description} (Commercial)`;
    }

    return {
        id: `usda-${item.fdcId}`,
        name: displayName,
        calories: Math.round(calories),
        protein: parseFloat(protein.toFixed(1)),
        carbs: parseFloat(carbs.toFixed(1)),
        fat: parseFloat(fat.toFixed(1)),
        servingSize,
        servingWeight,
        brand: item.brandOwner || (dataTypeLower === 'branded' ? 'Commercial' : 'USDA'),
        source: 'USDA',
        fdcId: item.fdcId.toString(),
        altServings: altServings.length > 0 ? altServings : undefined,
        micronutrients
    };
};

export const hydrateFoodItemDetails = async (food: FoodItem): Promise<FoodItem> => {
    if (food.source !== 'USDA' || !food.fdcId) {
        return food;
    }

    const fdcId = Number(food.fdcId);
    if (!Number.isFinite(fdcId)) {
        return food;
    }

    const detailed = await withTimeout(fetchFoodDetail(fdcId), 2500);
    if (!detailed) {
        return food;
    }

    return mapUSDAResponseToFoodItem(detailed);
};

/**
 * MODULE: USDA Database Emulator
 */
export const searchFoodDatabase = async (query: string): Promise<FoodItem[]> => {
    const queryVariants = buildQueryVariants(query);
    const normalizedQuery = queryVariants[0] || '';
    if (!normalizedQuery) return [];

    const cachedSearch = searchResultCache.get(normalizedQuery);
    if (cachedSearch && (Date.now() - cachedSearch.timestamp) < SEARCH_CACHE_TTL_MS) {
        return cachedSearch.results;
    }

    // 1. Check local cache first for instant results
    const cache = getFoodCache();
    const q = normalizedQuery;
    const cachedMatches = Array.from(cache.values())
        .filter(f => f.name.toLowerCase().includes(q))
        .sort((a, b) => {
            // Prioritize logged items
            const aLogged = getLoggedFdcIds().has(a.fdcId || '');
            const bLogged = getLoggedFdcIds().has(b.fdcId || '');
            if (aLogged && !bLogged) return -1;
            if (!aLogged && bLogged) return 1;
            return 0;
        });

    const fetchUSDA = async (dataTypes: string, queryText: string) => {
        // OPTIMIZATION: Reduced pageSize to 25. 50 is too heavy for mobile/quick search.
        const controller = new AbortController();
        const timeoutHandle = setTimeout(() => controller.abort(), 3500);
        const response = await fetch(
            `${USDA_API_URL}?api_key=${USDA_API_KEY}&query=${encodeURIComponent(queryText)}&pageSize=20&dataType=${dataTypes}`,
            { signal: controller.signal }
        );
        clearTimeout(timeoutHandle);
        if (!response.ok) return null;
        const data = await response.json();
        return data.foods as USDAFood[];
    };

    const hydrateWithDetails = async (foods: USDAFood[]) => {
        // PERFORMANCE FIX: 
        // 1. Browsers limit concurrent requests to ~6. Requesting 15 queues them, causing lag.
        // 2. Branded foods usually have serving sizes in the search result; they don't need hydration.

        const top = foods.slice(0, 10); // Look at top 10 candidates for fast initial UX
        const rest = foods.slice(10);

        let heavyRequestCount = 0;
        const MAX_HEAVY_REQUESTS = 2;

        const detailed = await Promise.all(
            top.map(async f => {
                const dt = (f.dataType || '').toLowerCase();
                const isBranded = dt === 'branded';

                // If it's Branded, we likely already have the info. Skip the extra network call.
                if (isBranded) return f;

                // For Foundation/SR Legacy, we NEED details for "1 cup", "1 large", etc.
                // Only fetch if we haven't hit our parallel limit.
                if (heavyRequestCount < MAX_HEAVY_REQUESTS) {
                    heavyRequestCount++;
                    const detail = await withTimeout(fetchFoodDetail(f.fdcId), 1200);
                    return detail || f;
                }

                return f;
            })
        );

        return detailed.concat(rest);
    };

    if (USDA_API_KEY) {
        try {
            for (const queryText of queryVariants) {
                // Fetch both Foundation/SR/Survey AND Branded in parallel, then merge and sort
                const [primary, branded] = await Promise.all([
                    fetchUSDA('Foundation,SR Legacy,Survey', queryText),
                    fetchUSDA('Branded', queryText)
                ]);

                const combined = [
                    ...(primary || []),
                    ...(branded || [])
                ];

                if (combined.length) {
                    // Sort by score (Foundation/SR/Survey rank higher) before hydrating
                    const sorted = combined.sort((a, b) => scoreFood(b, normalizedQuery) - scoreFood(a, normalizedQuery));
                    const hydrated = await hydrateWithDetails(sorted);
                    const usdaResults = hydrated.map(mapUSDAResponseToFoodItem);

                    // Merge: cached results first (already logged), then USDA
                    const seenIds = new Set(cachedMatches.map(f => f.id));
                    const newUSDA = usdaResults.filter(f => !seenIds.has(f.id));

                    const mergedResults = [...cachedMatches, ...newUSDA];
                    searchResultCache.set(normalizedQuery, { timestamp: Date.now(), results: mergedResults });
                    return mergedResults;
                }
            }
        } catch (err) {
            console.error("USDA API error:", err);
        }
    }

    // Fallback to cached only if USDA fails
    searchResultCache.set(normalizedQuery, { timestamp: Date.now(), results: cachedMatches });
    return cachedMatches;
};

export const analyzeFoodImage = async (base64Image: string): Promise<FoodItem | null> => {
    const ai = getClient();
    if (!ai) return null;

    try {
        const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');

        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: {
                parts: [
                    { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
                    { text: `Analyze this image (Nutrition Label or Food). Return JSON matching FoodItem structure. Include micronutrient estimates if possible. Include altServings for different portion sizes with weights (e.g. "Small (100g)") if applicable.` }
                ]
            },
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        name: { type: Type.STRING },
                        calories: { type: Type.NUMBER },
                        protein: { type: Type.NUMBER },
                        carbs: { type: Type.NUMBER },
                        fat: { type: Type.NUMBER },
                        servingSize: { type: Type.STRING },
                        servingWeight: { type: Type.NUMBER },
                        brand: { type: Type.STRING },
                        source: { type: Type.STRING, enum: ['Branded', 'User', 'USDA'] },
                        altServings: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    servingName: { type: Type.STRING },
                                    servingWeight: { type: Type.NUMBER }
                                }
                            }
                        }
                    },
                    required: ["name", "calories", "protein", "carbs", "fat", "servingSize", "source"]
                }
            }
        });

        if (response.text) {
            const data = JSON.parse(response.text);
            return { id: `scan-${Date.now()}`, ...data, source: data.source || 'User' } as FoodItem;
        }
        return null;
    } catch (error) {
        console.error("Error analyzing image:", error);
        return null;
    }
};

export const analyzeDiary = async (diary: DiaryEntry[], scope: string = 'Full Day'): Promise<AIAnalysisResult | null> => {
    const ai = getClient();
    if (!ai) return null;

    // Group items by meal to ensure context-aware analysis
    const meals: Record<string, string[]> = {};
    diary.forEach(item => {
        const mealKey = item.meal || 'Uncategorized';
        if (!meals[mealKey]) meals[mealKey] = [];
        meals[mealKey].push(`- ${item.name} (${item.displayQuantity || 1} ${item.displayUnit || 'serving'}): ${item.calories.toFixed(0)}kcal, P:${item.protein}g, C:${item.carbs}g, F:${item.fat}g`);
    });

    const foodLogSummary = Object.entries(meals).map(([mealName, items]) => {
        return `[${mealName.toUpperCase()}]\n${items.join('\n')}`;
    }).join('\n\n');

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: `Persona: Advanced Precision Nutrition Engine. 
      Scope: "${scope}".
      
      CURRENT FOOD LOG (Grouped by Meal):
      ${foodLogSummary}

      ANALYSIS PROTOCOL:
      1. **Meal-Sequenced Analysis**: You must analyze interactions (inhibitions/synergies) strictly within the context of specific meals. 
         - **Key Rule**: Nutrients in separate main meals (e.g., Breakfast vs Lunch) generally DO NOT interact. Do not claim calcium in breakfast blocks iron in lunch.
         - **Within-Meal**: Analyze synergistic (e.g. Vit C + Iron) and inhibitory (e.g. Phytates + Zinc) factors occurring in the SAME meal.
      
      2. **Cross-Meal Interactions**: 
         - Only mention potential interference between a Snack and a Meal if appropriate (e.g. heavy calcium snack eaten very close to an iron-rich meal). Qualify this with "if eaten close to...".

      3. **Bioavailability & Antinutrients**:
         - Identify antinutrients (phytates, oxalates) ONLY if foods containing them are present.
         - Do not hallucinate ingredients.

      4. **Scoring Rubric (Strict)**:
         - **Base Score**: Start at 100.
         - **Quantity Scaling**: Scale all penalties/bonuses based on the QUANTITY consumed. A small amount = small penalty; large amount = max penalty.
         - **Seed Oil Penalty**: DEDUCT 6-8 points for presence of industrial seed oils (Canola, Soybean, Corn, Cottonseed, Sunflower, Vegetable Oil).
         - **Oxalate Penalty**: DEDUCT 7-10 points for high oxalate foods (e.g. raw spinach, rhubarb, almonds, beets) without calcium pairing.
         - **Phytic Acid Penalty**: DEDUCT 5 points for high phytic acid foods (e.g. unsoaked oats, legumes, whole grains) that block mineral uptake.
         - **Synergy Bonus**: ADD 5-10 points for positive pairings (Vit C + Iron, Fat + Vit D/A/E/K).
         - **Bioavailability Bonus**: ADD points for highly bioavailable forms (Heme iron, egg protein, whey).

      5. **Outputs**:
         - "bioavailabilityScore" (0-100): Net efficiency score based on the rubric above.
         - "summary": High-level biochemical summary of the day.
         - "absorptionNotes": Specific bullet points. You MUST specify which meal the interaction occurs in. (e.g. "[Breakfast] Phytates in oats reduced zinc absorption").
         - "color": Hex color code for the score.

      Generate JSON report.`,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        bioavailabilityScore: { type: Type.NUMBER },
                        summary: { type: Type.STRING },
                        absorptionNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                        color: { type: Type.STRING }
                    },
                    required: ["bioavailabilityScore", "summary", "absorptionNotes", "color"]
                }
            }
        });

        if (response.text) {
            const result = JSON.parse(response.text);
            return { ...result, analysisScope: scope };
        }
        return null;
    } catch (error) {
        return null;
    }
};

/**
 * MODULE: Instant Micronutrient Calculator
 * Uses local data if available, falls back to AI only if necessary.
 */
export const calculateMicronutrients = async (diary: DiaryEntry[]): Promise<MicronutrientReport | null> => {
    // 1. Try to aggregate from local food data first
    let hasLocalData = false;
    const totals: Record<string, number> = {};
    const contributors: Record<string, { name: string; amount: number; unit: string }[]> = {};

    diary.forEach(item => {
        if (item.micronutrients && Object.keys(item.micronutrients).length > 0) {
            hasLocalData = true;
            Object.entries(item.micronutrients).forEach(([key, val]) => {
                if (val > 0) {
                    totals[key] = (totals[key] || 0) + val;
                    if (!contributors[key]) contributors[key] = [];
                    contributors[key].push({
                        name: item.name,
                        amount: val,
                        unit: MICRONUTRIENT_CONFIG[key]?.unit || ''
                    });
                }
            });
        }
    });

    // If we have substantial local data (heuristic: at least 3 nutrients tracked), return it
    if (Object.keys(totals).length >= 3) {
        // Format for return
        const formatData = (category: 'vitamins' | 'minerals'): NutrientData[] => {
            return Object.entries(MICRONUTRIENT_CONFIG)
                .filter(([_, conf]) => conf.category === category)
                .map(([key, conf]) => {
                    const totalVal = totals[key] || 0;
                    return {
                        name: conf.label,
                        amount: totalVal.toFixed(1),
                        contributors: (contributors[key] || [])
                            .sort((a, b) => b.amount - a.amount)
                            .slice(0, 3)
                            .map(c => ({
                                foodName: c.name,
                                amount: `${c.amount.toFixed(1)} ${c.unit}`
                            }))
                    };
                });
        };

        return {
            vitamins: formatData('vitamins'),
            minerals: formatData('minerals')
        };
    }

    // 2. Fallback to AI estimation if local data is missing
    const ai = getClient();
    if (!ai) return null;

    const foodLogSummary = diary.map(item =>
        `- ${item.name} (${item.displayQuantity || 1} ${item.displayUnit || 'serving'})`
    ).join('\n');

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: `Estimate total micronutrients for this daily log:
            ${foodLogSummary}
            
            Return JSON with "vitamins" and "minerals" arrays. 
            Each item has: name, amount (number + unit string), and contributors (top 2 sources).
            Cover: Vitamin A, C, D, E, K, B1, B2, B3, B6, B12, Folate, Calcium, Iron, Magnesium, Potassium, Sodium, Zinc.
            `,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        vitamins: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    name: { type: Type.STRING },
                                    amount: { type: Type.STRING },
                                    contributors: {
                                        type: Type.ARRAY,
                                        items: {
                                            type: Type.OBJECT,
                                            properties: {
                                                foodName: { type: Type.STRING },
                                                amount: { type: Type.STRING }
                                            }
                                        }
                                    }
                                }
                            }
                        },
                        minerals: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    name: { type: Type.STRING },
                                    amount: { type: Type.STRING },
                                    contributors: {
                                        type: Type.ARRAY,
                                        items: {
                                            type: Type.OBJECT,
                                            properties: {
                                                foodName: { type: Type.STRING },
                                                amount: { type: Type.STRING }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });

        if (response.text) {
            return JSON.parse(response.text) as MicronutrientReport;
        }
        return null;

    } catch (e) {
        console.error(e);
        return null;
    }
};
