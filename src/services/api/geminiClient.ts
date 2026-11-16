import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
const Type = { OBJECT: 'OBJECT', ARRAY: 'ARRAY', STRING: 'STRING', NUMBER: 'NUMBER' } as const;
import { DiaryEntry, AIAnalysisResult, FoodItem, MicronutrientReport, NutrientData } from '../../../types';
import { MICRONUTRIENT_CONFIG } from '../../../constants';
import { buildBioavailabilityPrompt, parseAIResponse } from '../../domain/bioavailability/engine';

type Operation = 'image' | 'diary' | 'micronutrients';
const generateNutritionContent = httpsCallable<
    { operation: Operation; contents: unknown; schema: unknown }, { text: string }
>(functions, 'generateNutritionContent', { timeout: 65000 });

export const getClient = (operation: Operation) => ({
    models: {
        generateContent: async (request: { model: string; contents: unknown; config: { responseMimeType: string; responseSchema: unknown } }) => {
            const response = await generateNutritionContent({
                operation, contents: request.contents, schema: request.config.responseSchema,
            });
            return response.data;
        },
    },
});

export const analyzeFoodImage = async (base64Image: string): Promise<FoodItem | null> => {
    const ai = getClient('image');
    if (!ai) return null;

    try {
        const cleanBase64 = base64Image.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');

        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: {
                parts: [
                    { inlineData: { mimeType: base64Image.match(/^data:(image\/(?:jpeg|png|webp));/)?.[1] || 'image/jpeg', data: cleanBase64 } },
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
    const ai = getClient('diary');
    if (!ai) return null;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: buildBioavailabilityPrompt(diary, scope),
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        bioavailabilityScore: { type: Type.NUMBER },
                        summary: { type: Type.STRING },
                        absorptionNotes: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    mealName: { type: Type.STRING },
                                    impact: { type: Type.STRING, enum: ['positive', 'negative', 'warning'] },
                                    text: { type: Type.STRING }
                                },
                                required: ['mealName', 'impact', 'text']
                            }
                        },
                        color: { type: Type.STRING }
                    },
                    required: ["bioavailabilityScore", "summary", "absorptionNotes", "color"]
                }
            }
        });

        if (response.text) {
            return parseAIResponse(response.text, scope);
        }
        return null;
    } catch (error) {
        throw error;
    }
};

export const calculateMicronutrients = async (diary: DiaryEntry[]): Promise<MicronutrientReport | null> => {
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

    if (Object.keys(totals).length >= 3) {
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

    const ai = getClient('micronutrients');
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
