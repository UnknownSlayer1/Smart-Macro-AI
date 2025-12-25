
import { FoodItem, DailyTargets } from './types';

// Configuration for Micronutrients to drive the UI
export const MICRONUTRIENT_CONFIG: Record<string, { label: string; unit: string; category: 'vitamins' | 'minerals'; defaultValue: number }> = {
  // Vitamins
  vitaminA: { label: 'Vitamin A', unit: 'mcg', category: 'vitamins', defaultValue: 900 },
  vitaminC: { label: 'Vitamin C', unit: 'mg', category: 'vitamins', defaultValue: 90 },
  vitaminD: { label: 'Vitamin D', unit: 'IU', category: 'vitamins', defaultValue: 600 },
  vitaminE: { label: 'Vitamin E', unit: 'mg', category: 'vitamins', defaultValue: 15 },
  vitaminK: { label: 'Vitamin K', unit: 'mcg', category: 'vitamins', defaultValue: 120 },
  thiamin: { label: 'Thiamin (B1)', unit: 'mg', category: 'vitamins', defaultValue: 1.2 },
  riboflavin: { label: 'Riboflavin (B2)', unit: 'mg', category: 'vitamins', defaultValue: 1.3 },
  niacin: { label: 'Niacin (B3)', unit: 'mg', category: 'vitamins', defaultValue: 16 },
  vitaminB6: { label: 'Vitamin B6', unit: 'mg', category: 'vitamins', defaultValue: 1.7 },
  folate: { label: 'Folate (B9)', unit: 'mcg', category: 'vitamins', defaultValue: 400 },
  vitaminB12: { label: 'Vitamin B12', unit: 'mcg', category: 'vitamins', defaultValue: 2.4 },
  
  // Minerals
  calcium: { label: 'Calcium', unit: 'mg', category: 'minerals', defaultValue: 1000 },
  iron: { label: 'Iron', unit: 'mg', category: 'minerals', defaultValue: 18 },
  magnesium: { label: 'Magnesium', unit: 'mg', category: 'minerals', defaultValue: 420 },
  potassium: { label: 'Potassium', unit: 'mg', category: 'minerals', defaultValue: 4700 },
  sodium: { label: 'Sodium', unit: 'mg', category: 'minerals', defaultValue: 2300 },
  zinc: { label: 'Zinc', unit: 'mg', category: 'minerals', defaultValue: 11 },
  phosphorus: { label: 'Phosphorus', unit: 'mg', category: 'minerals', defaultValue: 700 },
};

// Map USDA Nutrient IDs to our internal keys
// Source: https://fdc.nal.usda.gov/ndb/nutrients
export const USDA_NUTRIENT_MAP: Record<number, string> = {
    1106: 'vitaminA', // Vitamin A, RAE (mcg)
    318: 'vitaminA',  // Vitamin A, IU (Legacy) - we might need conversion if RAE not present
    1162: 'vitaminC', // Vitamin C (mg)
    401: 'vitaminC',
    1114: 'vitaminD', // Vitamin D (D2 + D3) (mcg) - *Note: Our target is IU, conversion needed*
    328: 'vitaminD',  // Vitamin D (mcg)
    1109: 'vitaminE', // Vitamin E (alpha-tocopherol) (mg)
    1185: 'vitaminK', // Vitamin K (phylloquinone) (mcg)
    1165: 'thiamin',  // Thiamin (mg)
    1166: 'riboflavin', // Riboflavin (mg)
    1167: 'niacin',   // Niacin (mg)
    1175: 'vitaminB6', // Vitamin B6 (mg)
    1177: 'folate',   // Folate, total (mcg)
    1178: 'vitaminB12', // Vitamin B12 (mcg)
    1087: 'calcium',  // Calcium (mg)
    1089: 'iron',     // Iron (mg)
    1090: 'magnesium', // Magnesium (mg)
    1092: 'potassium', // Potassium (mg)
    1093: 'sodium',    // Sodium (mg)
    1095: 'zinc',      // Zinc (mg)
    1091: 'phosphorus' // Phosphorus (mg)
};

// Generate default micronutrients object
const defaultMicros = Object.entries(MICRONUTRIENT_CONFIG).reduce((acc, [key, config]) => {
  acc[key] = config.defaultValue;
  return acc;
}, {} as Record<string, number>);

export const DEFAULT_TARGETS: DailyTargets = {
  calories: 2200,
  protein: 150,
  carbs: 250,
  fat: 70,
  micronutrients: defaultMicros,
};

// Empty mock database to ensure no unlicensed data exists in the codebase.
// The app will now rely entirely on the USDA API or AI Fallback.
export const MOCK_FOOD_DB: FoodItem[] = [];

export const NUTRIENT_COLORS = {
  protein: '#10b981', // emerald-500
  carbs: '#3b82f6', // blue-500
  fat: '#ef4444', // red-500
  calories: '#f59e0b', // amber-500
};
