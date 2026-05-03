import { FoodItem } from '../../../types';

export const isMassUnit = (unit: string) => ['g', 'oz', 'lb', 'ml'].includes(unit);

export const getGramsPerUnit = (food: FoodItem | null, unit: string): number => {
    if (!food) return 0;
    if (unit === 'serving') return food.servingWeight || 0;
    if (unit === 'g') return 1;
    if (unit === 'oz') return 28.3495;
    if (unit === 'lb') return 453.592;
    if (unit === 'ml') return 1;
    if (unit.startsWith('alt_')) {
        const idx = parseInt(unit.split('_')[1]);
        return food.altServings?.[idx]?.servingWeight || 0;
    }
    return 0;
};

export const convertAmountBetweenUnits = (
    food: FoodItem | null,
    amount: number,
    fromUnit: string,
    toUnit: string
): number | null => {
    if (!food) return null;
    const oldFactor = getGramsPerUnit(food, fromUnit);
    const newFactor = getGramsPerUnit(food, toUnit);
    if (oldFactor > 0 && newFactor > 0) {
        const totalGrams = amount * oldFactor;
        return totalGrams / newFactor;
    }
    return null;
};

export const calculateMultiplier = (food: FoodItem | null, unit: string, amount: number) => {
    if (!food) return 1;
    if (unit === 'serving') return amount;
    
    const gramsPerUnit = getGramsPerUnit(food, unit);
    
    // If we have no weight data for this unit, fallback to treating it as 1 serving = 1 unit.
    // This prevents zeroing out all macros when an alternate serving lacks weight data.
    if (gramsPerUnit <= 0) return amount;
    
    const baseGrams = food.servingWeight || 100;
    const totalGrams = amount * gramsPerUnit;
    
    return totalGrams / baseGrams;
};

export const getDisplayUnitLabel = (food: FoodItem | null, unit: string) => {
    if (unit === 'serving') return 'Servings';
    if (unit === 'g') return 'g';
    if (unit === 'oz') return 'oz';
    if (unit === 'lb') return 'lb';
    if (unit === 'ml') return 'ml';
    if (unit.startsWith('alt_')) {
        const idx = parseInt(unit.split('_')[1]);
        return food?.altServings?.[idx]?.servingName || 'serving';
    }
    return unit;
};
