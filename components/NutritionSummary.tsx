
import React from 'react';
import CalorieGauge from './CalorieGauge';
import MacroBars from './MacroBars';
import { DailyTargets } from '../types';

interface NutritionSummaryProps {
    totals: { calories: number; protein: number; carbs: number; fat: number };
    dailyTargets: DailyTargets;
    onMacroClick: (macro: 'protein' | 'carbs' | 'fat') => void;
    onOpenAiReport: () => void;
    onOpenSettings: () => void;
    onOpenMicros: () => void;
    onClearDiary: () => void;
}

const NutritionSummary: React.FC<NutritionSummaryProps> = ({ 
    totals, 
    dailyTargets, 
    onMacroClick, 
    onOpenAiReport,
    onOpenSettings,
    onOpenMicros,
    onClearDiary
}) => {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6 transition-colors duration-300 relative">
        
        {/* Top AI Report Button */}
        <button 
            onClick={onOpenAiReport}
            className="absolute top-6 right-6 bg-gradient-to-r from-orange-400 to-amber-500 hover:from-orange-500 hover:to-amber-600 text-white text-xs font-bold px-4 py-2 rounded-full shadow-md flex items-center transition-all transform hover:scale-105"
        >
            <svg className="w-3 h-3 mr-1.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" /></svg>
            AI Report
        </button>

        <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Nutrition Summary</h2>
        </div>
        
        <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-8 mt-4">
            <div className="flex-shrink-0">
            <CalorieGauge 
                consumed={totals.calories} 
                target={dailyTargets.calories} 
                remaining={dailyTargets.calories - totals.calories} 
            />
            </div>
            <div className="flex-grow w-full md:pt-4">
                <MacroBars 
                protein={{ current: totals.protein, target: dailyTargets.protein }}
                carbs={{ current: totals.carbs, target: dailyTargets.carbs }}
                fat={{ current: totals.fat, target: dailyTargets.fat }}
                onMacroClick={onMacroClick}
                />
                <div className="mt-4 flex space-x-3">
                    <button 
                        onClick={onOpenSettings}
                        className="flex-1 bg-gray-50 dark:bg-gray-700 p-2 rounded-lg text-center hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors group"
                        title="Click to edit targets"
                    >
                        <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide group-hover:text-gray-700 dark:group-hover:text-gray-200">Targets (Edit)</div>
                        <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">{Math.round((totals.calories / dailyTargets.calories) * 100)}%</div>
                    </button>
                    
                    <button 
                    onClick={onOpenMicros}
                    className="flex-1 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded-lg text-center hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors group"
                    >
                    <div className="text-xs text-indigo-500 dark:text-indigo-400 uppercase tracking-wide">Micros</div>
                    <div className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">View Report</div>
                    </button>
                </div>

                <div className="mt-2">
                    <button 
                        onClick={onClearDiary}
                        className="w-full text-center py-2 text-xs font-medium text-red-500 dark:text-red-400 hover:text-red-600 dark:hover:text-red-300 transition-colors flex items-center justify-center opacity-70 hover:opacity-100"
                    >
                        <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        Clear Diary
                    </button>
                </div>
            </div>
        </div>
    </div>
  );
};

export default NutritionSummary;
