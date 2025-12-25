
import React from 'react';
import { DiaryEntry, MealType } from '../types';

interface DiarySectionProps {
  title: MealType;
  entries: DiaryEntry[];
  onAddFood: (meal: MealType) => void;
  onRemoveFood: (instanceId: string) => void;
  onEditFood: (entry: DiaryEntry) => void;
  onAnalyze: (meal: MealType) => void;
}

const DiarySection: React.FC<DiarySectionProps> = ({ title, entries, onAddFood, onRemoveFood, onEditFood, onAnalyze }) => {
  const totals = entries.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden mb-6 transition-colors duration-300">
      <div className="bg-gray-50 dark:bg-gray-800/80 px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center backdrop-blur-sm">
        <div className="flex items-center space-x-3">
            <h3 className="font-bold text-gray-700 dark:text-gray-200 text-lg">{title}</h3>
            {entries.length > 0 && (
                <button 
                    onClick={() => onAnalyze(title)}
                    className="p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-500 hover:bg-amber-200 dark:hover:bg-amber-900/50 transition-colors"
                    title={`Analyze ${title}`}
                >
                    <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.38z" clipRule="evenodd" /></svg>
                </button>
            )}
        </div>
        <div className="text-sm font-medium text-gray-500 dark:text-gray-400 flex space-x-4">
          <span>{totals.calories.toFixed(0)} kcal</span>
          {entries.length > 0 && (
             <span className="hidden sm:inline-flex space-x-2 text-xs opacity-80">
                 <span className="text-emerald-600 dark:text-emerald-400">P: {totals.protein.toFixed(1)}</span>
                 <span className="text-blue-600 dark:text-blue-400">C: {totals.carbs.toFixed(1)}</span>
                 <span className="text-red-600 dark:text-red-400">F: {totals.fat.toFixed(1)}</span>
             </span>
          )}
        </div>
      </div>

      <div className="divide-y divide-gray-100 dark:divide-gray-700">
        {entries.length === 0 ? (
          <div className="p-8 text-center text-gray-400 dark:text-gray-600 text-sm italic">
            No food logged for {title}
          </div>
        ) : (
          entries.map((entry) => (
            <div key={entry.instanceId} className="px-4 py-3 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-700/50 group transition-colors">
              <div 
                className="flex-1 cursor-pointer" 
                onClick={() => onEditFood(entry)}
              >
                <div className="font-medium text-gray-800 dark:text-gray-200">{entry.name}</div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  {/* Display custom amount if available, otherwise fallback to servingSize string */}
                  {entry.displayQuantity 
                    ? `${entry.displayQuantity} ${entry.displayUnit}` 
                    : entry.servingSize}
                </div>
              </div>
              <div className="flex items-center space-x-4 sm:space-x-6">
                 <div className="text-right w-16 hidden sm:block">
                    <span className="block text-sm font-semibold text-gray-700 dark:text-gray-300">{entry.calories}</span>
                    <span className="block text-[10px] text-gray-400 dark:text-gray-500">kcal</span>
                 </div>
                 
                 {/* Macro details for larger screens */}
                 <div className="hidden md:flex space-x-4 text-xs text-gray-500 dark:text-gray-400 w-32 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="text-emerald-600 dark:text-emerald-400 font-medium">{entry.protein}p</div>
                    <div className="text-blue-600 dark:text-blue-400 font-medium">{entry.carbs}c</div>
                    <div className="text-red-600 dark:text-red-400 font-medium">{entry.fat}f</div>
                 </div>

                 <div className="flex items-center space-x-1">
                     <button 
                        onClick={() => onRemoveFood(entry.instanceId)}
                        className="text-gray-300 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 transition-colors p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20"
                        title="Remove"
                     >
                       <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                     </button>
                 </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="bg-gray-50 dark:bg-gray-800/50 px-4 py-2 border-t border-gray-100 dark:border-gray-700">
        <button
          onClick={() => onAddFood(title)}
          className="text-sm font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 flex items-center transition-colors py-1"
        >
          <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          Add Food
        </button>
      </div>
    </div>
  );
};

export default DiarySection;
