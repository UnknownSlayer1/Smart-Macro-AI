import { FoodItem } from '../../../types';
import { USDA_NUTRIENT_MAP } from '../../../constants';

export interface USDAFood {
    fdcId: number;
    description: string;
    brandOwner?: string;
    brandName?: string;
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
    foodMeasures?: {
        disseminationText?: string;
        modifier?: string;
        gramWeight: number;
    }[];
}

export const mapUSDAResponseToFoodItem = (item: USDAFood): FoodItem => {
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

    const normalizedPortions = item.foodPortions || item.foodMeasures?.map(m => ({
        gramWeight: m.gramWeight,
        modifier: m.modifier || m.disseminationText,
        portionDescription: m.disseminationText,
        amount: 1
    })) || [];

    // Pick the most descriptive portion: size (jumbo/large/medium/small), then diameter, then description, then non-gram modifiers
    const pickPortion = (portions: typeof normalizedPortions) => {
        if (!portions || portions.length === 0) return undefined;
        type USDAPortion = typeof portions[number];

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
    let suppressWeightLabel = false;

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
        if (calculatedWeight === 0 && normalizedPortions.length > 0) {
            const portion = pickPortion(normalizedPortions);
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
        const portion = pickPortion(normalizedPortions);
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
            servingSize = 'Serving';
            servingWeight = 100;
            ratio = 1;
            suppressWeightLabel = true;
        }
    }

    if (/^\s*\d+(?:\.\d+)?\s*(g|gram|grams|gm)\s*$/i.test(servingSize)) {
        servingSize = 'Serving';
        suppressWeightLabel = true;
    }

    // Ensure gram weight is visible in the main label when known,
    // but avoid duplicates like "115 g (115 g)".
    if (servingWeight && !suppressWeightLabel) {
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

    // Extract Alternate Servings (exclude weight-only portions)
    const altServings: { servingName: string; servingWeight: number }[] = [];
    const seenNames = new Set<string>();
    const isWeightOnly = (text: string) => /^\s*\d+(?:\.\d+)?\s*(g|gram|grams|gm|kg|oz|lb|ml|l)\s*$/i.test(text);
    const hasWeightSuffix = (text: string) => /\(\s*\d+(?:\.\d+)?\s*g\s*\)/i.test(text);

    const pushAltServing = (name: string, weight?: number) => {
        const trimmed = name.trim();
        if (!trimmed || isWeightOnly(trimmed)) return;

        let displayName = trimmed;
        if (weight && !hasWeightSuffix(displayName)) {
            displayName = `${displayName} (${Math.round(weight)}g)`;
        }

        if (!seenNames.has(displayName)) {
            seenNames.add(displayName);
            altServings.push({
                servingName: displayName,
                servingWeight: weight || 0
            });
        }
    };

    if (item.householdServingFullText) {
        pushAltServing(item.householdServingFullText, servingWeight);
    }

    if (normalizedPortions.length > 0) {
        normalizedPortions.forEach(p => {
            const desc = (p.portionDescription || '').trim();
            const mod = (p.modifier || '').trim();
            const descIsWeightOnly = desc ? isWeightOnly(desc) : false;
            const modIsWeightOnly = mod ? isWeightOnly(mod) : false;

            if (!desc && !mod) return;
            if (descIsWeightOnly || modIsWeightOnly) return;

            const isMain = servingWeight !== undefined && Math.abs(p.gramWeight - servingWeight) < 1;
            if (isMain) return;

            let name = desc;
            if (!name && mod) {
                const modLabel = mod.charAt(0).toUpperCase() + mod.slice(1);
                if (p.amount === 1 && !['Cup', 'Tbsp', 'Tsp', 'Slice', 'Piece'].includes(modLabel)) {
                    name = modLabel;
                } else {
                    name = `${p.amount || 1} ${modLabel}`;
                }
            }

            if (!name) return;

            pushAltServing(name, p.gramWeight);
        });
    }


    // For branded items without a clear brand owner, append "(Branded)" to name for clarity
    let displayName = item.description;
    const actualBrand = item.brandName || item.brandOwner;
    const isBrandedNoBrand = dataTypeLower === 'branded' && (!actualBrand || String(actualBrand || '').trim() === '');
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
        brand: actualBrand || (dataTypeLower === 'branded' ? 'Commercial' : 'USDA'),
        source: 'USDA',
        fdcId: item.fdcId.toString(),
        altServings: altServings.length > 0 ? altServings : undefined,
        micronutrients
    };
};
