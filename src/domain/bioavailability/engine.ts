import { AIAnalysisResult, DiaryEntry } from '../../../types';

export const buildBioavailabilityPrompt = (diary: DiaryEntry[], scope: string): string => {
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

    return `Persona: Advanced Precision Nutrition Engine. 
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
                - **Competitive Inhibition Penalty**: You MUST deduct 5 to 15 points for any competitive mineral inhibition (e.g., Calcium vs. Iron, Zinc vs. Copper) or presence of antinutrients.
            - **Quantity Scaling**: Scale all penalties/bonuses based on the QUANTITY consumed. A small amount = small penalty; large amount = max penalty.
            - **Scaling Tiers**: If the antinutrient-rich food is ~0.5x a typical serving, apply ~0.5x penalty. At ~1x serving, apply baseline. At ~3x, apply ~2x penalty. At ~5x or more, apply max penalty.
            - **Seed Oil Penalty**: DEDUCT 5-15 points for presence of industrial seed oils (Canola, Soybean, Corn, Cottonseed, Sunflower, Vegetable Oil).
            - **Oxalate Penalty**: DEDUCT 5-15 points for high oxalate foods (e.g. raw spinach, rhubarb, almonds, beets) without calcium pairing.
            - **Phytic Acid Penalty**: DEDUCT 5-15 points for high phytic acid foods (e.g. unsoaked oats, legumes, whole grains) that block mineral uptake.
            - **Added Sugar Penalty**: DEDUCT 5-15 points for added sugars (e.g., sugar, cane sugar, dextrose, fructose, maltose, glucose).
            - **Corn Syrup Penalty**: DEDUCT 5-15 points for corn syrup or high-fructose corn syrup.
            - **Food Dye Penalty**: DEDUCT 5-15 points for artificial food dyes (e.g., Red 40, Yellow 5, Yellow 6, Blue 1, Blue 2).
         - **Portion-Based Penalties**: For antinutrients (phytates/oxalates), scale penalties directly with portion size and list the portion used in the note.
         - **Synergy Bonus**: ADD 5-10 points for positive pairings (Vit C + Iron, Fat + Vit D/A/E/K).
         - **Bioavailability Bonus**: ADD points for highly bioavailable forms (Heme iron, egg protein, whey).

        5. **Outputs**:
         - "bioavailabilityScore" (0-100): Net efficiency score based on the rubric above.
         - "summary": High-level biochemical summary of the day.
            - "absorptionNotes": Array of objects with keys { mealName, impact, text } where impact is "positive" | "negative" | "warning". You MUST specify which meal the interaction occurs in.
         - "color": Hex color code for the score.

      Generate JSON report.`;
};

export const parseAIResponse = (responseText: string, scope: string): AIAnalysisResult | null => {
    try {
        const result = JSON.parse(responseText);
        return { ...result, analysisScope: scope } as AIAnalysisResult;
    } catch {
        return null;
    }
};
