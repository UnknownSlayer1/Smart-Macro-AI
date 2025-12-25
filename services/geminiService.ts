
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

interface USDAFood {
    fdcId: number;
    description: string;
    brandOwner?: string;
    dataType: string;
    foodNutrients: {
        nutrientId: number;
        nutrientName: string;
        value: number;
        unitName: string;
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
    // Nutrient IDs: Protein(1003), Fat(1004), Carbs(1005), Energy(1008)
    const getNutrientValue = (id: number) => item.foodNutrients.find(n => n.nutrientId === id)?.value || 0;

    // Determine Serving Size and Weight
    let servingSize = '100g';
    let servingWeight = 100; // Default base is 100g
    let ratio = 1;

    const isPer100g = item.dataType === 'Foundation' || item.dataType === 'SR Legacy';

    if (item.dataType === 'Branded') {
        const unit = item.servingSizeUnit ? item.servingSizeUnit.toLowerCase() : '';
        const size = item.servingSize || 0;
        let calculatedWeight = 0;

        // Robust Unit Conversion
        if (['g', 'gram', 'grams', 'ml', 'milliliter', 'milliliters'].includes(unit)) {
            calculatedWeight = size;
        } else if (['oz', 'ounce', 'ounces'].includes(unit)) {
            calculatedWeight = size * 28.3495;
        } else if (['lb', 'pound', 'pounds'].includes(unit)) {
            calculatedWeight = size * 453.592;
        } else if (['kg', 'kilogram', 'kilograms'].includes(unit)) {
            calculatedWeight = size * 1000;
        }

        // Attempt to extract weight from text if unit parsing failed but text exists e.g. "1 cup (240ml)"
        if (calculatedWeight === 0 && item.householdServingFullText) {
            const weightMatch = item.householdServingFullText.match(/\((\d+(\.\d+)?)\s*(g|ml|oz)\)/i);
            if (weightMatch) {
                const val = parseFloat(weightMatch[1]);
                const u = weightMatch[3].toLowerCase();
                if (u === 'g' || u === 'ml') calculatedWeight = val;
                if (u === 'oz') calculatedWeight = val * 28.35;
            }
        }

        if (calculatedWeight > 0) {
            servingWeight = calculatedWeight;
            // Nutrients are per 100g/ml in FDC API, so we scale to the serving size
            ratio = servingWeight / 100;
        } else {
            servingWeight = 100;
            ratio = 1;
        }

        // Set display text
        if (item.householdServingFullText) {
            servingSize = item.householdServingFullText;
        } else if (item.servingSize && item.servingSizeUnit) {
            servingSize = `${item.servingSize} ${item.servingSizeUnit}`;
        } else {
            servingSize = `${Math.round(servingWeight)}g`;
        }

    } else if (isPer100g) {
        // Foundation/Legacy foods: Use foodPortions to find a "normal" serving
        if (item.foodPortions && item.foodPortions.length > 0) {
            // Try to find a portion that isn't just "100g"
            const portion = item.foodPortions.find(p => p.modifier && p.modifier !== 'g' && p.modifier !== 'gm') || item.foodPortions[0];

            if (portion) {
                servingWeight = portion.gramWeight;
                if (portion.portionDescription) {
                    servingSize = portion.portionDescription;
                } else if (portion.modifier) {
                    servingSize = `${portion.amount || 1} ${portion.modifier}`;
                } else {
                    servingSize = `${Math.round(portion.gramWeight)}g`;
                }
                ratio = servingWeight / 100;
            }
        }
    }

    // Ensure gram weight is visible in the main label
    if (servingWeight) {
        const weightStr = `${Math.round(servingWeight)}g`;
        if (!servingSize.includes(weightStr) && !servingSize.includes('oz') && !servingSize.includes('ml')) {
            if (servingSize.includes('(')) {
                servingSize = servingSize.replace(')', ` - ${weightStr})`);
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

    const energyCandidate = (getNutrientValue(1008) || getNutrientValue(2047) || getNutrientValue(2048)) * ratio;
    const macroCalories = protein * 4 + carbs * 4 + fat * 9;
    const calories = (!energyCandidate || Math.abs(energyCandidate - macroCalories) > 0.15 * macroCalories)
        ? Math.round(macroCalories)
        : Math.round(energyCandidate);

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

            let name = p.portionDescription || '';

            // If no description, construct from modifier
            if (!name && p.modifier) {
                // Clean up modifier (e.g. "large" -> "Large")
                const mod = p.modifier.charAt(0).toUpperCase() + p.modifier.slice(1);
                // If amount is 1, just use modifier name if it sounds standalone (e.g. "Large"), else "1 Slice"
                if (p.amount === 1 && !['Cup', 'Tbsp', 'Tsp', 'Slice', 'Piece'].includes(mod)) {
                    name = mod;
                } else {
                    name = `${p.amount || 1} ${mod}`;
                }
            }

            if (name) {
                const weight = Math.round(p.gramWeight);
                const displayName = `${name} (${weight}g)`;

                // Deduplicate against the main servingSize to avoid listing the same thing twice
                // e.g. if main is "1 large egg (50g)" and this is "Large (50g)", it's roughly the same
                const isSameAsMain = Math.abs(p.gramWeight - servingWeight) < 1;

                if (!seenNames.has(displayName) && !isSameAsMain) {
                    seenNames.add(displayName);
                    altServings.push({
                        servingName: displayName,
                        servingWeight: p.gramWeight
                    });
                }
            }
        });
    }

    return {
        id: `usda-${item.fdcId}`,
        name: item.description,
        calories: Math.round(calories),
        protein: parseFloat(protein.toFixed(1)),
        carbs: parseFloat(carbs.toFixed(1)),
        fat: parseFloat(fat.toFixed(1)),
        servingSize,
        servingWeight,
        brand: item.brandOwner || (item.dataType === 'Branded' ? 'Commercial' : 'USDA'),
        source: 'USDA',
        fdcId: item.fdcId.toString(),
        altServings: altServings.length > 0 ? altServings : undefined,
        micronutrients
    };
};

/**
 * MODULE: USDA Database Emulator
 */
export const searchFoodDatabase = async (query: string): Promise<FoodItem[]> => {
    // 1. FAST PATH: Try USDA API first if key exists
    if (USDA_API_KEY) {
        try {
            // requireAllWords=true improves relevance significantly
            const response = await fetch(`${USDA_API_URL}?api_key=${USDA_API_KEY}&query=${encodeURIComponent(query)}&pageSize=20&dataType=Foundation,SR Legacy,Branded&requireAllWords=true`);
            if (response.ok) {
                const data = await response.json();
                if (data.foods && data.foods.length > 0) {
                    return data.foods.map(mapUSDAResponseToFoodItem);
                }
            } else {
                console.warn(`USDA API Error: ${response.status} ${response.statusText}`);
            }
        } catch (err) {
            console.error("USDA API error:", err);
        }
    }

    // 2. SLOW PATH: Gemini Fallback
    const ai = getClient();
    if (!ai) return [];

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: `Search for a diverse range of food items matching the query: "${query}".
      
      Operational Logic:
      1. Quantity: Return approximately 12-15 distinct results.
      2. Diversity: Include raw, cooked, and branded options.
      
      Output Schema Rules:
      - servingWeight must be in grams.
      - fdcId should be a realistic simulated ID.
      - altServings: Include array of common sizes. Ensure servingName INCLUDES the weight (e.g. "Small (38g)", "Large (50g)").
      - populate 'micronutrients' if possible.
      `,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.ARRAY,
                    items: {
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
                            source: { type: Type.STRING, enum: ['USDA', 'Branded', 'User'] },
                            fdcId: { type: Type.STRING },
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
                        required: ["name", "calories", "protein", "carbs", "fat", "servingSize", "servingWeight", "source"]
                    }
                }
            }
        });

        if (response.text) {
            const data = JSON.parse(response.text);
            if (Array.isArray(data)) {
                return data.map((item, idx) => ({
                    id: `ai-${Date.now()}-${idx}`,
                    ...item
                })) as FoodItem[];
            }
        }
        return [];
    } catch (error) {
        console.error("Error searching food with Gemini:", error);
        return [];
    }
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

      4. **Outputs**:
         - "bioavailabilityScore" (0-100): Net efficiency score.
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
