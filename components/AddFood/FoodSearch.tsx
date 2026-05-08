import React, { useMemo } from 'react';
import { FoodItem } from '../../types';

interface FoodSearchProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  isSearchingAI: boolean;
  aiSearchResults: FoodItem[];
  isHydratingResults: boolean;
  favorites: FoodItem[];
  recents: FoodItem[];
  handleAISearch: (term: string) => void;
  onSelectFood: (food: FoodItem) => void;
  onScanClick: () => void;
  toggleFavorite: (e: React.MouseEvent, food: FoodItem) => void;
  isFavorite: (id: string) => boolean;
}

const cleanServingLabel = (label?: string) => {
  if (!label) return '';
  return label
    .replace(/\b(\d+(?:\.\d+)?)\s*g\b\s*\(\s*\1\s*g\s*\)/gi, '$1 g')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const renderSourceBadge = (source?: string) => {
  if (source === 'USDA') return <span className="text-[10px] font-bold text-blue-700 bg-blue-50 dark:bg-blue-900/40 px-1.5 py-0.5 rounded border border-blue-100 dark:border-blue-800 ml-2">USDA</span>;
  if (source === 'Branded') return <span className="text-[10px] font-bold text-gray-600 bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded ml-2">BRAND</span>;
  return null;
};

const FoodSearch: React.FC<FoodSearchProps> = ({
  searchTerm,
  setSearchTerm,
  isSearchingAI,
  aiSearchResults,
  isHydratingResults,
  favorites,
  recents,
  handleAISearch,
  onSelectFood,
  onScanClick,
  toggleFavorite,
  isFavorite
}) => {
  const filteredFoods = useMemo(() => {
    if (!searchTerm) return [];
    return aiSearchResults;
  }, [searchTerm, aiSearchResults]);

  const renderFoodItem = (food: FoodItem) => (
    <div
      key={food.id}
      onClick={() => onSelectFood(food)}
      className={`p-3 rounded-xl cursor-pointer border transition-all duration-200 border-transparent bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-750 shadow-sm group`}
    >
      <div className="flex items-start space-x-3 w-full">
        <button
          onClick={(e) => toggleFavorite(e, food)}
          className={`p-1 mt-0.5 rounded-full transition-colors flex-shrink-0 ${isFavorite(food.id) ? 'text-yellow-400 hover:text-yellow-500' : 'text-gray-300 hover:text-gray-400 dark:text-gray-600 dark:hover:text-gray-500'}`}
        >
          <svg className="w-5 h-5" fill={isFavorite(food.id) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
        </button>
        
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between min-w-0 flex-1">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-gray-800 dark:text-gray-200 line-clamp-2 leading-tight text-sm">
              {food.name}
            </div>
            {(() => {
              const servingText = cleanServingLabel(food.servingSize);
              const servingHasGram = /\b\d+(?:\.\d+)?\s*g\b/i.test(servingText);
              const roundedWeight = food.servingWeight ? Math.round(food.servingWeight) : null;
              const hasBrand = food.brand && food.brand !== 'USDA' && food.brand !== 'Commercial';

              return (
                <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap items-center mt-1.5 gap-x-1.5 gap-y-1">
                  {hasBrand && (
                    <span className="font-bold text-gray-600 dark:text-gray-300 uppercase text-[10px] tracking-wider">
                      {food.brand}
                    </span>
                  )}
                  {hasBrand && <span className="text-gray-300 dark:text-gray-600">•</span>}
                  <span className="whitespace-nowrap">{servingText}</span>
                  <span className="text-gray-300 dark:text-gray-600 hidden sm:inline">•</span>
                  <span className="whitespace-nowrap">{food.calories} kcal</span>
                  {roundedWeight !== null && !servingHasGram && (
                    <span className="text-gray-400 whitespace-nowrap">({roundedWeight}g)</span>
                  )}
                  {renderSourceBadge(food.source)}
                </div>
              );
            })()}
          </div>
          
          <div className="text-[10px] sm:text-xs font-medium flex flex-wrap sm:flex-nowrap gap-2 sm:space-x-2 sm:gap-0 mt-2 sm:mt-0 sm:ml-3 flex-shrink-0">
            <span className="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-1.5 sm:px-2 py-0.5 rounded border border-emerald-100 dark:border-emerald-800/50 sm:border-transparent sm:min-w-[50px] text-center flex items-center justify-center">
              <span className="font-bold mr-1 sm:hidden">P:</span>
              <span className="hidden sm:inline">P:&nbsp;</span>{food.protein}g
            </span>
            <span className="bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-1.5 sm:px-2 py-0.5 rounded border border-blue-100 dark:border-blue-800/50 sm:border-transparent sm:min-w-[50px] text-center flex items-center justify-center">
              <span className="font-bold mr-1 sm:hidden">C:</span>
              <span className="hidden sm:inline">C:&nbsp;</span>{food.carbs}g
            </span>
            <span className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-1.5 sm:px-2 py-0.5 rounded border border-red-100 dark:border-red-800/50 sm:border-transparent sm:min-w-[50px] text-center flex items-center justify-center">
              <span className="font-bold mr-1 sm:hidden">F:</span>
              <span className="hidden sm:inline">F:&nbsp;</span>{food.fat}g
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="p-4 bg-white dark:bg-gray-800">
        <div className="flex space-x-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Search USDA (e.g. 'Avocado')..."
              className="w-full pl-10 pr-10 py-3 border border-gray-200 dark:border-gray-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 shadow-sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAISearch(searchTerm)}
              autoFocus
            />
            <svg className="w-5 h-5 text-gray-400 absolute left-3 top-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>

            {searchTerm && !isSearchingAI && (
              <button
                onClick={() => { setSearchTerm(''); }}
                className="absolute right-3 top-3.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            )}

            {isSearchingAI && (
              <div className="absolute right-3 top-3.5">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-emerald-500"></div>
              </div>
            )}
          </div>

          <button
            onClick={onScanClick}
            className="p-3 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
            title="Scan Label or Food"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2 border-t border-b border-gray-100 dark:border-gray-700 bg-gray-50/30 dark:bg-gray-900/50 min-h-[300px]">
        {!searchTerm ? (
          <div className="space-y-6">
            {favorites.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 px-1">Favorites</h4>
                <div className="space-y-2">
                  {favorites.map(renderFoodItem)}
                </div>
              </div>
            )}

            {recents.length > 0 && (
              <div>
                <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 px-1">Recent History</h4>
                <div className="space-y-2">
                  {recents.map(renderFoodItem)}
                </div>
              </div>
            )}

            {favorites.length === 0 && recents.length === 0 && (
              <div className="text-center py-10">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-400 mb-3">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                </div>
                <p className="text-gray-500 dark:text-gray-400 text-sm">Start typing to search USDA database.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {filteredFoods.length === 0 ? (
              isSearchingAI ? (
                <div className="flex flex-col items-center justify-center h-full space-y-3 text-gray-500 dark:text-gray-400">
                  <p className="text-sm">Searching USDA Database...</p>
                </div>
              ) : (
                <div className="text-center py-10">
                  <p className="text-gray-500 dark:text-gray-400 mb-4">
                    No results found.
                  </p>
                </div>
              )
            ) : (
              <>
                {isHydratingResults && !isSearchingAI && (
                  <div className="text-xs text-emerald-500 dark:text-emerald-400 mb-2 px-1">Refining USDA serving details...</div>
                )}
                {filteredFoods.map(renderFoodItem)}
                {!isSearchingAI && (
                  <div className="pt-4 text-center">
                    <div className="text-xs text-gray-400 flex items-center justify-center mx-auto space-x-1">
                      <span>Results provided by USDA / AI</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
};

export default FoodSearch;
