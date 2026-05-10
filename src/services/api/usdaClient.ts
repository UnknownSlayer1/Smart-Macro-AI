import { FoodItem } from '../../../types';
import { mapUSDAResponseToFoodItem, USDAFood } from '../../domain/food/mapper';
import { getLoggedFdcIds, getFoodCache, detailCache, searchResultCache } from '../cache/localCache';

const USDA_API_KEY = import.meta.env.VITE_USDA_API_KEY;
const USDA_API_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const SEARCH_CACHE_TTL_MS = 3 * 60 * 1000;

const buildQueryVariants = (rawQuery: string): string[] => {
    const base = rawQuery.trim().toLowerCase();
    if (!base) return [];

    const variants = new Set<string>();
    variants.add(base);

    const punctuationNormalized = base
        .replace(/[\/|]+/g, ' ')
        .replace(/[()\[\],]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (punctuationNormalized) variants.add(punctuationNormalized);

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

    const normalizeToken = (token: string) => token.replace(/[^a-z0-9]/g, '');
    const singularize = (token: string) => {
        if (token.endsWith('ies') && token.length > 3) return `${token.slice(0, -3)}y`;
        if (token.endsWith('es') && token.length > 2) return token.slice(0, -2);
        if (token.endsWith('s') && token.length > 1) return token.slice(0, -1);
        return token;
    };

    const stopTokens = new Set([
        'and', 'or', 'with', 'without', 'of', 'the', 'a', 'an', 'in', 'on', 'for',
        'raw', 'cooked', 'fresh', 'frozen', 'dry', 'dried', 'unsalted', 'salted',
        'plain', 'whole', 'lowfat', 'fatfree', 'nonfat', 'reduced', 'light'
    ]);

    const tokens = punctuationNormalized.split(' ')
        .map(t => normalizeToken(t))
        .filter(Boolean);

    if (tokens.length) {
        const singularTokens = tokens.map(singularize);
        variants.add(tokens.join(' '));
        variants.add(singularTokens.join(' '));

        const filteredTokens = tokens.filter(t => !stopTokens.has(t));
        const filteredSingular = singularTokens.filter(t => !stopTokens.has(t));

        if (filteredTokens.length) variants.add(filteredTokens.join(' '));
        if (filteredSingular.length) variants.add(filteredSingular.join(' '));
    }

    return Array.from(variants).filter(Boolean).slice(0, 6);
};

const fetchFoodDetail = async (fdcId: number): Promise<USDAFood | null> => {
    if (detailCache.has(fdcId)) {
        return detailCache.get(fdcId) ?? null;
    }

    if (!USDA_API_KEY) return null;
    try {
        const base = USDA_API_URL.replace('/foods/search', '');
        const resp = await fetch(`${base}/food/${fdcId}?api_key=${USDA_API_KEY}`);
        if (!resp.ok) {
            // Cache the failure so we don't retry repeatedly
            detailCache.set(fdcId, null as any);
            return null;
        }
        const data = await resp.json();
        detailCache.set(fdcId, data);
        return data;
    } catch {
        return null;
    }
};

/**
 * For Foundation items whose detail endpoint returns 404 (common for newer fdcIds),
 * search for an SR Legacy equivalent that typically has full portion data.
 */
const findSRLegacyFallback = async (foodName: string): Promise<USDAFood | null> => {
    if (!USDA_API_KEY) return null;
    try {
        // Extract core food terms, stripping qualifiers like "Grade A, Large"
        const cleanName = foodName
            .replace(/,?\s*(Grade\s+\w+|Large|Medium|Small|Extra\s+Large|Jumbo)/gi, '')
            .replace(/\s+/g, ' ')
            .trim();

        // If the name doesn't mention a cooking/processing method, assume raw/fresh
        const cookingKeywords = /\b(raw|fresh|cooked|fried|boiled|scrambled|poached|baked|roasted|grilled|dried|powdered|frozen|canned|smoked|steamed|sauteed|braised)\b/i;
        const searchQuery = cookingKeywords.test(cleanName) ? cleanName : `${cleanName} raw fresh`;

        const resp = await fetch(
            `${USDA_API_URL}?api_key=${USDA_API_KEY}&query=${encodeURIComponent(searchQuery)}&pageSize=5&dataType=SR%20Legacy`
        );
        if (!resp.ok) return null;
        const data = await resp.json();
        const foods = data.foods as USDAFood[];
        if (!foods || foods.length === 0) return null;

        // Find the best SR Legacy match and fetch its details
        for (const f of foods) {
            const detail = await fetchFoodDetail(f.fdcId);
            if (detail && detail.foodPortions && detail.foodPortions.length > 0) {
                return detail;
            }
        }
        return null;
    } catch {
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

const dataTypeRank: Record<string, number> = {
    foundation: 10,
    'sr legacy': 8,
    survey: 2,
    branded: 1,
};

const scoreFood = (f: USDAFood, query: string) => {
    const dt = (f.dataType || '').toLowerCase();
    const rank = dataTypeRank[dt] ?? 0;
    const desc = (f.description || '').toLowerCase();
    const q = query.toLowerCase();

    const normalize = (s: string) => s.replace(/e?s$/, '');
    const qNorm = normalize(q);
    const dNorm = normalize(desc);

    const tokens = q.split(' ').filter(t => t.trim() !== '');

    const exact = desc === q ? 4 : 0;
    const smartExact = dNorm === qNorm ? 3 : 0;

    const prefix = desc.startsWith(q) ? 3 : 0;

    const allTokensMatch = tokens.every(t => desc.includes(t) || normalize(desc).includes(normalize(t)));
    const tokenScore = allTokensMatch ? 2 : 0;

    const partialMatchCount = tokens.filter(t => desc.includes(t)).length;
    const partialScore = (partialMatchCount / tokens.length) * 0.5;

    let wholeBoost = 0;
    if (q.includes('egg') && desc.includes('whole')) wholeBoost = 1;

    // Massive boost if the user explicitly searches for the brand
    let brandBoost = 0;
    const brandStr = `${f.brandName || ''} ${f.brandOwner || ''}`.toLowerCase();
    if (dt === 'branded' && brandStr) {
        if (tokens.some(t => brandStr.includes(t) && t.length > 2)) {
            brandBoost = 15; // Overcome the penalty for branded items vs foundation (1 vs 10)
        }
    }

    const logged = getLoggedFdcIds();
    const userBoost = logged.has(f.fdcId.toString()) ? 3 : 0;

    return rank + Math.max(exact, smartExact) + prefix + tokenScore + partialScore + wholeBoost + brandBoost + userBoost;
};

export const hydrateFoodItemDetails = async (food: FoodItem): Promise<FoodItem> => {
    if (food.source !== 'USDA' || !food.fdcId) {
        return food;
    }

    const fdcId = Number(food.fdcId);
    if (!Number.isFinite(fdcId)) {
        return food;
    }

    const detailed = await withTimeout(fetchFoodDetail(fdcId), 6000);

    // If detail fetch succeeded and has portion data, use it directly
    if (detailed && detailed.foodPortions && detailed.foodPortions.length > 0) {
        return mapUSDAResponseToFoodItem(detailed);
    }

    // If detail fetch failed (404) or returned no portions,
    // try to find an SR Legacy equivalent that has portion data
    const fallback = await withTimeout(findSRLegacyFallback(food.name), 6000);
    if (fallback) {
        // Use the original item's nutrients but graft on the SR Legacy portion data
        const source = detailed || fallback;
        const merged: USDAFood = {
            ...source,
            fdcId: fdcId,
            description: food.name,
            dataType: source.dataType,
            foodPortions: fallback.foodPortions,
        };
        return mapUSDAResponseToFoodItem(merged);
    }

    // Last resort: use whatever we have
    if (detailed) {
        return mapUSDAResponseToFoodItem(detailed);
    }

    return food;
};

export const searchFoodDatabase = async (query: string): Promise<FoodItem[]> => {
    const queryVariants = buildQueryVariants(query);
    const normalizedQuery = queryVariants[0] || '';
    if (!normalizedQuery) return [];

    const cachedSearch = searchResultCache.get(normalizedQuery);
    if (cachedSearch && (Date.now() - cachedSearch.timestamp) < SEARCH_CACHE_TTL_MS) {
        return cachedSearch.results;
    }

    const cache = getFoodCache();
    const q = normalizedQuery;
    const cachedMatches = Array.from(cache.values())
        .filter(f => f.name.toLowerCase().includes(q))
        .sort((a, b) => {
            const aLogged = getLoggedFdcIds().has(a.fdcId || '');
            const bLogged = getLoggedFdcIds().has(b.fdcId || '');
            if (aLogged && !bLogged) return -1;
            if (!aLogged && bLogged) return 1;
            return 0;
        });

    const fetchUSDA = async (dataTypes: string, queryText: string) => {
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
        const top = foods.slice(0, 7);
        const rest = foods.slice(7);

        let heavyRequestCount = 0;
        const MAX_HEAVY_REQUESTS = 7;

        const detailed = await Promise.all(
            top.map(async f => {
                const dt = (f.dataType || '').toLowerCase();
                const isBranded = dt === 'branded';

                if (isBranded) return f;

                if (heavyRequestCount < MAX_HEAVY_REQUESTS) {
                    heavyRequestCount++;
                    const detail = await withTimeout(fetchFoodDetail(f.fdcId), 2000);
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
                const [primary, branded] = await Promise.all([
                    fetchUSDA('Foundation,SR Legacy,Survey', queryText),
                    fetchUSDA('Branded', queryText)
                ]);

                const combined = [
                    ...(primary || []),
                    ...(branded || [])
                ];

                if (combined.length) {
                    const sorted = combined.sort((a, b) => scoreFood(b, normalizedQuery) - scoreFood(a, normalizedQuery));
                    const hydrated = await hydrateWithDetails(sorted);
                    const usdaResults = hydrated.map(mapUSDAResponseToFoodItem);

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

    searchResultCache.set(normalizedQuery, { timestamp: Date.now(), results: cachedMatches });
    return cachedMatches;
};
