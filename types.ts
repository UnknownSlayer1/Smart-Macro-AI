
export interface FoodItem {
  id: string;
  name: string;
  calories: number;
  protein: number; // grams
  carbs: number; // grams
  fat: number; // grams
  servingSize: string;
  servingWeight?: number; // Weight in grams of the standard servingSize
  brand?: string;
  source?: 'USDA' | 'Branded' | 'User'; // Data provenance
  fdcId?: string; // Reference ID for USDA items
  altServings?: { servingName: string; servingWeight: number }[];
  // New field for local micronutrient calculation (values in standard units: mg, mcg, etc. per serving)
  micronutrients?: Record<string, number>;
}

export interface DiaryEntry extends FoodItem {
  instanceId: string; // Unique ID for this specific entry in the diary
  meal: MealType;
  displayQuantity?: number; // e.g. 2
  displayUnit?: string;     // e.g. "servings" or "g"
  selectedUnit?: string;    // The internal key used in the dropdown (e.g. 'serving', 'g')
  originalItem?: FoodItem;  // The original unscaled food item to prevent double-scaling on edit
}

export enum MealType {
  Breakfast = 'Breakfast',
  Lunch = 'Lunch',
  Dinner = 'Dinner',
  Snack = 'Snack',
}

export interface DailyTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  // Dynamic dictionary for micronutrients (key matches constants.ts config)
  micronutrients: Record<string, number>;
}

export interface AIAnalysisResult {
  bioavailabilityScore: number; // 0-100 Net Nutrient Score
  summary: string;
  absorptionNotes: { mealName: string; impact: 'positive' | 'negative' | 'warning'; text: string }[]; // Specific notes on inhibitors (phytates/oxalates) or synergies
  color: string; // hex for the bioavailability score
  analysisScope?: string; // 'Full Day' or MealType
}

export interface NutrientContributor {
  foodName: string;
  amount: string;
}

export interface NutrientData {
  name: string;
  amount: string;
  contributors?: NutrientContributor[];
}

export interface MicronutrientReport {
  vitamins: NutrientData[];
  minerals: NutrientData[];
}
