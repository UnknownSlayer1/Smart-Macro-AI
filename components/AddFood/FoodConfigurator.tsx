import React from 'react';
import { FoodItem, DiaryEntry } from '../../types';

interface FoodConfiguratorProps {
  selectedFood: FoodItem;
  scaledFood: DiaryEntry;
  isHydratingSelection: boolean;
  amount: string;
  setAmount: (amount: string) => void;
  unit: string;
  handleUnitChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (e: React.MouseEvent, food: FoodItem) => void;
  showGramOption: boolean;
  showMlOption: boolean;
  onShowMicro: () => void;
  onBack?: () => void;
  onConfirm: () => void;
  isEditMode: boolean;
}

const cleanServingLabel = (label?: string) => {
  if (!label) return '';
  return label
    .replace(/\b(\d+(?:\.\d+)?)\s*g\b\s*\(\s*\1\s*g\s*\)/gi, '$1 g')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const getStandardServingDisplay = (food: FoodItem) => {
  const baseLabel = cleanServingLabel(food.servingSize);
  if (!food.servingWeight) return baseLabel || '1 Serving';
  
  const labelLower = baseLabel.toLowerCase();
  const weightStr = Math.round(food.servingWeight).toString();
  const exactWeightStr = food.servingWeight.toString();
  
  const hasGrams = labelLower.includes(' g') || labelLower.includes('g ') || labelLower.endsWith('g') || labelLower.includes('gram') || labelLower.includes('ml');
  const hasWeight = labelLower.includes(weightStr) || labelLower.includes(exactWeightStr);
  
  if (baseLabel && hasGrams && hasWeight) {
    return baseLabel;
  }
  
  const weightSuffix = `(${food.servingWeight}g)`;
  return baseLabel ? `${baseLabel} ${weightSuffix}` : weightSuffix;
};

const renderSourceBadge = (source?: string) => {
  if (source === 'USDA') return <span className="text-[10px] font-bold text-blue-700 bg-blue-50 dark:bg-blue-900/40 px-1.5 py-0.5 rounded border border-blue-100 dark:border-blue-800 ml-2">USDA</span>;
  if (source === 'Branded') return <span className="text-[10px] font-bold text-gray-600 bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded ml-2">BRAND</span>;
  return null;
};

const FoodConfigurator: React.FC<FoodConfiguratorProps> = ({
  selectedFood,
  scaledFood,
  isHydratingSelection,
  amount,
  setAmount,
  unit,
  handleUnitChange,
  isFavorite,
  toggleFavorite,
  showGramOption,
  showMlOption,
  onShowMicro,
  onBack,
  onConfirm,
  isEditMode
}) => {
  const numericAmount = parseFloat(amount) || 0;

  return (
    <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-900">
      <div className="p-6 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <div className="flex justify-between items-start mb-1">
          <div className="flex flex-col">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mr-2 flex items-center">
              {selectedFood.name}
              {renderSourceBadge(selectedFood.source)}
            </h2>
            {selectedFood.brand && selectedFood.brand !== 'USDA' && selectedFood.brand !== 'Commercial' && (
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide mt-1">{selectedFood.brand}</span>
            )}
          </div>

          <button
            onClick={(e) => toggleFavorite(e, selectedFood)}
            className={`transition-colors ${isFavorite(selectedFood.id) ? 'text-yellow-400 hover:text-yellow-500' : 'text-gray-300 hover:text-gray-400 dark:text-gray-600'}`}
          >
            <svg className="w-6 h-6" fill={isFavorite(selectedFood.id) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
          </button>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
          Standard Serving: {getStandardServingDisplay(selectedFood)}
        </p>
        {isHydratingSelection && (
          <p className="text-xs text-emerald-500 dark:text-emerald-400 mt-1">Refining USDA serving details...</p>
        )}
      </div>

      <div className="p-6 space-y-6 flex-1 overflow-y-auto">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-2">Amount</label>
            <input
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-xl font-bold text-gray-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-2">Unit</label>
            <select
              value={unit}
              onChange={handleUnitChange}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none text-gray-900 dark:text-white appearance-none"
            >
              <option value="serving">{getStandardServingDisplay(selectedFood)}</option>
              {selectedFood.altServings?.map((alt, idx) => {
                const defaultLabel = cleanServingLabel(selectedFood.servingSize) || 'Serving';
                const altClean = cleanServingLabel(alt.servingName).toLowerCase().trim();
                const defaultClean = defaultLabel.toLowerCase().trim();
                
                if (
                  altClean === defaultClean || 
                  altClean === `1 ${defaultClean}` || 
                  defaultClean === `1 ${altClean}` ||
                  altClean === 'serving' || 
                  alt.servingName.toLowerCase().trim() === 'serving'
                ) {
                  return null;
                }
                return <option key={idx} value={`alt_${idx}`}>{alt.servingName}</option>;
              })}
              {selectedFood.servingWeight && (
                <>
                  <option disabled>──────────</option>
                  {showGramOption && <option value="g">Grams (g)</option>}
                  <option value="oz">Ounces (oz)</option>
                  <option value="lb">Pounds (lb)</option>
                  {showMlOption && <option value="ml">Milliliters (ml)</option>}
                </>
              )}
            </select>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
          <div className="text-center mb-4">
            <span className="text-4xl font-extrabold text-gray-900 dark:text-white">{scaledFood.calories}</span>
            <span className="text-sm text-gray-500 dark:text-gray-400 ml-2 font-medium">kcal</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-emerald-50 dark:bg-emerald-900/20 p-2 rounded-lg">
              <div className="text-emerald-600 dark:text-emerald-400 font-bold text-lg">{scaledFood.protein}g</div>
              <div className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Protein</div>
            </div>
            <div className="bg-blue-50 dark:bg-blue-900/20 p-2 rounded-lg">
              <div className="text-blue-600 dark:text-blue-400 font-bold text-lg">{scaledFood.carbs}g</div>
              <div className="text-xs text-blue-800 dark:text-blue-300 font-medium">Carbs</div>
            </div>
            <div className="bg-red-50 dark:bg-red-900/20 p-2 rounded-lg">
              <div className="text-red-600 dark:text-red-400 font-bold text-lg">{scaledFood.fat}g</div>
              <div className="text-xs text-red-800 dark:text-red-300 font-medium">Fat</div>
            </div>
          </div>

          <button
            onClick={onShowMicro}
            className="w-full mt-4 py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg transition-colors flex items-center justify-center"
          >
            <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
            Analyze Micronutrients
          </button>
        </div>
      </div>

      <div className="p-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 flex justify-end space-x-3">
        {!isEditMode && onBack && (
          <button onClick={onBack} className="px-5 py-2.5 text-gray-600 dark:text-gray-300 font-medium hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">Back</button>
        )}
        <button
          onClick={onConfirm}
          disabled={numericAmount <= 0}
          className={`px-8 py-2.5 font-bold rounded-lg shadow-md transition-all active:scale-95 ${numericAmount > 0
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
            : 'bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed'
            }`}
        >
          {isEditMode ? 'Update Diary' : 'Add to Diary'}
        </button>
      </div>
    </div>
  );
};

export default FoodConfigurator;
