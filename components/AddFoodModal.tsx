
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { MOCK_FOOD_DB } from '../constants';
import { FoodItem, MealType, DailyTargets, DiaryEntry } from '../types';
import { searchFoodDatabase, saveLoggedFdcId, saveFoodToCache, hydrateFoodItemDetails } from '../services/geminiService';
import MicronutrientsModal from './MicronutrientsModal';
import { useCameraScanner } from '../hooks/useCameraScanner';

interface AddFoodModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (food: FoodItem, meal: MealType) => void;
  onUpdate?: (entry: DiaryEntry) => void;
  targetMeal: MealType;
  dailyTargets: DailyTargets;
  initialEntry?: DiaryEntry | null;
}

type ModalStep = 'search' | 'configure' | 'camera';

const AddFoodModal: React.FC<AddFoodModalProps> = ({ isOpen, onClose, onAdd, onUpdate, targetMeal, dailyTargets, initialEntry }) => {
  const cleanServingLabel = (label?: string) => {
    if (!label) return '';
    return label
      .replace(/\b(\d+(?:\.\d+)?)\s*g\b\s*\(\s*\1\s*g\s*\)/gi, '$1 g')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  // Step State
  const [step, setStep] = useState<ModalStep>('search');

  // Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [isSearchingAI, setIsSearchingAI] = useState(false);
  const [aiSearchResults, setAiSearchResults] = useState<FoodItem[]>([]);
  const [isHydratingResults, setIsHydratingResults] = useState(false);
  const [isHydratingSelection, setIsHydratingSelection] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequestIdRef = useRef(0);
  const hydrateRequestIdRef = useRef(0);

  // Persistence State
  const [favorites, setFavorites] = useState<FoodItem[]>(() => {
    try {
      const saved = localStorage.getItem('nutritrack_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  // Disable recents to avoid pre-populated suggestions
  const [recents, setRecents] = useState<FoodItem[]>([]);

  // Save to local storage
  useEffect(() => {
    localStorage.setItem('nutritrack_favorites', JSON.stringify(favorites));
  }, [favorites]);

  // Recents are disabled; keep storage clean
  useEffect(() => {
    localStorage.removeItem('nutritrack_recents');
  }, [recents]);

  // Configure State
  const [amount, setAmount] = useState<string>('1');
  const [unit, setUnit] = useState<string>('serving');

  // Micronutrient Modal State
  const [showMicro, setShowMicro] = useState(false);

  // Handle Scan Success
  const handleScanSuccess = (food: FoodItem) => {
    setSelectedFood(food);
    setAmount('1');
    setUnit('serving');
    setStep('configure');
  };

  // Camera Hook
  const {
    videoRef,
    canvasRef,
    isProcessing,
    startCamera,
    stopCamera,
    captureImage
  } = useCameraScanner(handleScanSuccess);

  // Handle Camera Lifecycle
  useEffect(() => {
    if (step === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [step]);

  // Reset state when opening
  useEffect(() => {
    if (isOpen) {
      if (initialEntry) {
        // Edit Mode
        setStep('configure');
        // Use original item if available to prevent double-scaling
        setSelectedFood(initialEntry.originalItem || initialEntry);
        setAmount(initialEntry.displayQuantity?.toString() || '1');

        if (initialEntry.selectedUnit) {
          setUnit(initialEntry.selectedUnit);
        } else {
          const disp = initialEntry.displayUnit;
          if (disp === 'Servings' || disp === 'Serving') setUnit('serving');
          else if (disp === 'g') setUnit('g');
          else if (disp === 'oz') setUnit('oz');
          else if (disp === 'lb') setUnit('lb');
          else if (disp === 'ml') setUnit('ml');
          else setUnit('serving');
        }

        setSearchTerm('');
        setAiSearchResults([]);
        setIsSearchingAI(false);
        setIsHydratingResults(false);
        setIsHydratingSelection(false);
      } else {
        // Add Mode
        setStep('search');
        setSearchTerm('');
        setAiSearchResults([]);
        setSelectedFood(null);
        setAmount('1');
        setUnit('serving');
        setIsSearchingAI(false);
        setIsHydratingResults(false);
        setIsHydratingSelection(false);
      }
      setShowMicro(false);
    }
  }, [isOpen, initialEntry]);

  // Auto-search effect
  useEffect(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }

    if (!searchTerm.trim()) {
      setAiSearchResults([]);
      setIsSearchingAI(false);
      return;
    }

    if (searchTerm.trim().length < 2) {
      setAiSearchResults([]);
      setIsSearchingAI(false);
      return;
    }

    // Always trigger network/AI search since we have no local DB
    setIsSearchingAI(true);
    searchDebounceRef.current = setTimeout(() => {
      handleAISearch(searchTerm);
    }, 350);

  }, [searchTerm]);

  const filteredFoods = useMemo(() => {
    if (!searchTerm) return [];
    // Only return API results since MOCK_FOOD_DB is empty
    return aiSearchResults;
  }, [searchTerm, aiSearchResults]);

  const handleAISearch = async (termToSearch: string = searchTerm) => {
    if (!termToSearch) return;
    const requestId = ++searchRequestIdRef.current;

    const hydrateVisibleResults = async (results: FoodItem[]) => {
      const candidates = results
        .map((food, index) => ({ food, index }))
        .filter(x => x.food.source === 'USDA' && !!x.food.fdcId)
        .slice(0, 8);

      if (candidates.length === 0) return;

      setIsHydratingResults(true);
      try {
        const hydratedMap = new Map<number, FoodItem>();

        // Keep hydration bounded (two at a time) so search remains responsive.
        for (let i = 0; i < candidates.length; i += 2) {
          const batch = candidates.slice(i, i + 2);
          const hydratedBatch = await Promise.all(batch.map(async ({ food, index }) => {
            const hydrated = await hydrateFoodItemDetails(food);
            return { index, hydrated };
          }));

          if (requestId !== searchRequestIdRef.current) return;
          hydratedBatch.forEach(({ index, hydrated }) => hydratedMap.set(index, hydrated));
        }

        if (requestId !== searchRequestIdRef.current) return;

        const merged = [...results];
        let changed = false;
        hydratedMap.forEach((hydrated, index) => {
          const current = merged[index];
          if (!current) return;
          if (
            hydrated.servingSize !== current.servingSize ||
            hydrated.servingWeight !== current.servingWeight ||
            hydrated.calories !== current.calories ||
            hydrated.protein !== current.protein ||
            hydrated.carbs !== current.carbs ||
            hydrated.fat !== current.fat
          ) {
            merged[index] = hydrated;
            changed = true;
          }
        });

        if (changed) {
          setAiSearchResults(merged);
        }
      } catch (e) {
        if (requestId !== searchRequestIdRef.current) return;
        console.error(e);
      } finally {
        if (requestId === searchRequestIdRef.current) {
          setIsHydratingResults(false);
        }
      }
    };

    setIsSearchingAI(true);
    try {
      const results = await searchFoodDatabase(termToSearch);
      if (requestId !== searchRequestIdRef.current) return;
      if (results) {
        setAiSearchResults(results);
        hydrateVisibleResults(results);
      }
    } catch (e) {
      if (requestId !== searchRequestIdRef.current) return;
      console.error(e);
    } finally {
      if (requestId === searchRequestIdRef.current) {
        setIsSearchingAI(false);
      }
    }
  };

  const handleSelectFood = async (food: FoodItem) => {
    setSelectedFood(food);
    setAmount('1');
    setUnit('serving');
    setStep('configure');

    const requestId = ++hydrateRequestIdRef.current;
    setIsHydratingSelection(true);
    try {
      const hydrated = await hydrateFoodItemDetails(food);
      if (requestId !== hydrateRequestIdRef.current) return;
      setSelectedFood(hydrated);
    } catch (e) {
      if (requestId !== hydrateRequestIdRef.current) return;
      console.error(e);
    } finally {
      if (requestId === hydrateRequestIdRef.current) {
        setIsHydratingSelection(false);
      }
    }
  };

  const toggleFavorite = (e: React.MouseEvent, food: FoodItem) => {
    e.stopPropagation();
    setFavorites(prev => {
      const isFav = prev.some(f => f.id === food.id);
      if (isFav) {
        return prev.filter(f => f.id !== food.id);
      } else {
        return [...prev, food];
      }
    });
  };

  const isFavorite = (id: string) => favorites.some(f => f.id === id);

  // --- Configuration Logic ---

  const numericAmount = parseFloat(amount) || 0;

  const getGramsPerUnit = (u: string): number => {
    if (!selectedFood) return 0;
    if (u === 'serving') return selectedFood.servingWeight || 0;
    if (u === 'g') return 1;
    if (u === 'oz') return 28.3495;
    if (u === 'lb') return 453.592;
    if (u === 'ml') return 1;
    if (u.startsWith('alt_')) {
      const idx = parseInt(u.split('_')[1]);
      return selectedFood.altServings?.[idx]?.servingWeight || 0;
    }
    return 0;
  };

  const isMassUnit = (u: string) => ['g', 'oz', 'lb', 'ml'].includes(u);

  const handleUnitChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newUnit = e.target.value;

    const oldIsMass = isMassUnit(unit);
    const newIsMass = isMassUnit(newUnit);

    if (numericAmount > 0 && selectedFood) {
      if (oldIsMass || newIsMass) {
        // Perform mass conversion
        const oldFactor = getGramsPerUnit(unit);
        const newFactor = getGramsPerUnit(newUnit);
        if (oldFactor > 0 && newFactor > 0) {
          const totalGrams = numericAmount * oldFactor;
          const newAmount = totalGrams / newFactor;
          setAmount(parseFloat(newAmount.toFixed(2)).toString());
        }
      }
      // Else: Portion to Portion switch. Keep 'amount' as is (e.g. 1).
    }
    setUnit(newUnit);
  };

  const calculateMultiplier = () => {
    if (!selectedFood) return 1;
    if (unit === 'serving') return numericAmount;
    if (selectedFood.servingWeight) {
      const gramsPerUnit = getGramsPerUnit(unit);
      if (gramsPerUnit === 0) return 0;
      const totalGrams = numericAmount * gramsPerUnit;
      return totalGrams / selectedFood.servingWeight;
    }
    // If no servingWeight (e.g., branded with unknown grams), only allow serving/alt units; mass units are hidden
    return 1;
  };

  const multiplier = calculateMultiplier();

  const getDisplayUnitLabel = () => {
    if (unit === 'serving') return 'Servings';
    if (unit === 'g') return 'g';
    if (unit === 'oz') return 'oz';
    if (unit === 'lb') return 'lb';
    if (unit === 'ml') return 'ml';
    if (unit.startsWith('alt_')) {
      const idx = parseInt(unit.split('_')[1]);
      return selectedFood?.altServings?.[idx]?.servingName || 'serving';
    }
    return unit;
  };

  const servingLabel = (selectedFood?.servingSize || '').toLowerCase();
  const nameLabel = (selectedFood?.name || '').toLowerCase();
  const isPrimaryServingGramBased = /^\s*\d+(\.\d+)?\s*(g|gram|grams)\b/.test(servingLabel);
  const showGramOption = !isPrimaryServingGramBased || unit === 'g';

  const hasLiquidServingUnit = /\b(ml|milliliter|milliliters|millilitre|millilitres|l|liter|liters|litre|litres|fl\s?oz|fluid\s?ounce|fluid\s?ounces)\b/.test(servingLabel);
  const hasLiquidKeyword = /\b(water|juice|milk|drink|beverage|soda|cola|coffee|tea|latte|smoothie|shake|broth|stock|soup|wine|beer)\b/.test(nameLabel);
  const showMlOption = hasLiquidServingUnit || hasLiquidKeyword || unit === 'ml';

  const scaledFood = useMemo(() => {
    if (!selectedFood) return null;
    const base = selectedFood;

    // Scale Micronutrients
    const scaledMicros: Record<string, number> = {};
    if (base.micronutrients) {
      Object.entries(base.micronutrients).forEach(([key, val]) => {
        scaledMicros[key] = (val as number) * multiplier;
      });
    }

    return {
      ...base,
      calories: Math.round((base.calories as number) * multiplier),
      protein: parseFloat(((base.protein as number) * multiplier).toFixed(1)),
      carbs: parseFloat(((base.carbs as number) * multiplier).toFixed(1)),
      fat: parseFloat(((base.fat as number) * multiplier).toFixed(1)),
      micronutrients: scaledMicros,
      displayQuantity: numericAmount,
      displayUnit: getDisplayUnitLabel(),
      selectedUnit: unit,
      originalItem: (base as any).originalItem || base
    };
  }, [selectedFood, multiplier, numericAmount, unit]);

  const handleConfirmAdd = () => {
    if (scaledFood && numericAmount > 0) {
      // Track logged FDC ID for personalized ranking
      if (selectedFood?.fdcId) {
        saveLoggedFdcId(selectedFood.fdcId);
      }

      // Cache the food item for instant re-lookup
      if (selectedFood) {
        saveFoodToCache(selectedFood);
      }

      onAdd(scaledFood, targetMeal);
      // Recents disabled: do not persist recent items
    }
    onClose();
  };

  const renderSourceBadge = (source?: string) => {
    if (source === 'USDA') return <span className="text-[10px] font-bold text-blue-700 bg-blue-50 dark:bg-blue-900/40 px-1.5 py-0.5 rounded border border-blue-100 dark:border-blue-800 ml-2">USDA</span>;
    if (source === 'Branded') return <span className="text-[10px] font-bold text-gray-600 bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded ml-2">BRAND</span>;
    return null;
  };

  const renderFoodItem = (food: FoodItem) => (
    <div
      key={food.id}
      onClick={() => handleSelectFood(food)}
      className={`p-3 rounded-xl cursor-pointer border transition-all duration-200 flex justify-between items-center border-transparent bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-750 shadow-sm group`}
    >
      <div className="flex items-center space-x-3 overflow-hidden flex-1">
        <button
          onClick={(e) => toggleFavorite(e, food)}
          className={`p-1 rounded-full transition-colors ${isFavorite(food.id) ? 'text-yellow-400 hover:text-yellow-500' : 'text-gray-300 hover:text-gray-400 dark:text-gray-600 dark:hover:text-gray-500'}`}
        >
          <svg className="w-5 h-5" fill={isFavorite(food.id) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
        </button>
        <div className="min-w-0">
          <div className="font-medium text-gray-800 dark:text-gray-200 truncate flex items-center">
            {food.name}
            {renderSourceBadge(food.source)}
          </div>
          {(() => {
            const servingText = cleanServingLabel(food.servingSize);
            const servingHasGram = /\b\d+(?:\.\d+)?\s*g\b/i.test(servingText);
            const roundedWeight = food.servingWeight ? Math.round(food.servingWeight) : null;

            return (
              <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center mt-0.5">
                {servingText} • {food.calories} kcal
                {roundedWeight !== null && !servingHasGram && <span className="ml-1 text-gray-400">({roundedWeight}g)</span>}
              </div>
            );
          })()}
        </div>
      </div>
      <div className="text-xs font-medium flex space-x-2 flex-shrink-0 ml-3">
        <span className="bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-md min-w-[50px] text-center">P: {food.protein}</span>
        <span className="bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded-md min-w-[50px] text-center">C: {food.carbs}</span>
        <span className="bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400 px-2 py-0.5 rounded-md min-w-[50px] text-center">F: {food.fat}</span>
      </div>
    </div>
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm transition-opacity">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] ring-1 ring-gray-200 dark:ring-gray-700">

        <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800">
          <div className="flex items-center space-x-2">
            {step !== 'search' && !initialEntry && (
              <button onClick={() => setStep('search')} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              </button>
            )}
            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
              {step === 'search' ? `Add to ${targetMeal}` :
                step === 'camera' ? 'Scan Food' :
                  (initialEntry ? 'Edit Entry' : 'Configure Amount')}
            </h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {step === 'camera' && (
          <div className="flex-1 flex flex-col bg-black relative">
            <div className="flex-1 relative overflow-hidden flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="absolute inset-0 w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <div className="absolute inset-0 border-[40px] border-black/50 flex flex-col items-center justify-center pointer-events-none">
                <div className="w-full h-full border-2 border-emerald-500 rounded-lg relative">
                  <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-emerald-500 -mt-1 -ml-1"></div>
                  <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-emerald-500 -mt-1 -mr-1"></div>
                  <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-emerald-500 -mb-1 -ml-1"></div>
                  <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-emerald-500 -mb-1 -mr-1"></div>
                </div>
                <p className="text-white font-medium text-sm mt-4 bg-black/60 px-3 py-1 rounded-full shadow-sm">
                  Position Label or Food in Frame
                </p>
              </div>
            </div>

            <div className="p-6 bg-black flex justify-between items-center">
              <button
                onClick={() => setStep('search')}
                className="text-white p-2 rounded-full hover:bg-white/10"
              >
                Cancel
              </button>

              <button
                onClick={captureImage}
                className="w-16 h-16 rounded-full bg-white border-4 border-gray-300 flex items-center justify-center active:scale-95 transition-transform"
              >
                <div className="w-14 h-14 rounded-full border-2 border-black"></div>
              </button>

              <div className="w-10"></div>
            </div>

            {isProcessing && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-50">
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-emerald-500 border-t-transparent mb-4"></div>
                <p className="text-white font-bold">Analyzing Food...</p>
              </div>
            )}
          </div>
        )}

        {/* ... Search and Configure steps ... */}
        {step === 'search' && !initialEntry && (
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
                      onClick={() => { setSearchTerm(''); setAiSearchResults([]); }}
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
                  onClick={() => setStep('camera')}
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
        )}

        {step === 'configure' && selectedFood && scaledFood && (
          <div className="flex-1 flex flex-col bg-gray-50 dark:bg-gray-900">
            {/* Configure View implementation ... */}
            <div className="p-6 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
              <div className="flex justify-between items-start mb-1">
                <div className="flex flex-col">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white mr-2 flex items-center">
                    {selectedFood.name}
                    {renderSourceBadge(selectedFood.source)}
                  </h2>
                  {selectedFood.brand && selectedFood.source !== 'USDA' && (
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
                Standard Serving: {cleanServingLabel(selectedFood.servingSize)}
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
                    <option value="serving">{cleanServingLabel(selectedFood.servingSize)}</option>
                    {selectedFood.altServings?.map((alt, idx) => (
                      <option key={idx} value={`alt_${idx}`}>{alt.servingName}</option>
                    ))}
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
                  onClick={() => setShowMicro(true)}
                  className="w-full mt-4 py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg transition-colors flex items-center justify-center"
                >
                  <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                  Analyze Micronutrients
                </button>
              </div>
            </div>

            <div className="p-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 flex justify-end space-x-3">
              {!initialEntry && (
                <button onClick={() => setStep('search')} className="px-5 py-2.5 text-gray-600 dark:text-gray-300 font-medium hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">Back</button>
              )}
              <button
                onClick={handleConfirmAdd}
                disabled={numericAmount <= 0}
                className={`px-8 py-2.5 font-bold rounded-lg shadow-md transition-all active:scale-95 ${numericAmount > 0
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 cursor-not-allowed'
                  }`}
              >
                {initialEntry ? 'Update Diary' : 'Add to Diary'}
              </button>
            </div>
          </div>
        )}

        {step === 'configure' && scaledFood && (
          <MicronutrientsModal
            isOpen={showMicro}
            onClose={() => setShowMicro(false)}
            diary={[{ ...scaledFood, instanceId: 'preview', meal: targetMeal }]}
            dailyTargets={dailyTargets}
          />
        )}

      </div>
    </div>
  );
};

export default AddFoodModal;
