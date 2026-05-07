import React, { useState, useMemo, useEffect, useRef } from 'react';
import { FoodItem, MealType, DailyTargets, DiaryEntry } from '../types';
import { calculateMultiplier, convertAmountBetweenUnits, getDisplayUnitLabel, isMassUnit } from '../src/domain/food/portionMath';
import { searchFoodDatabase, hydrateFoodItemDetails } from '../src/services/api/usdaClient';
import { saveLoggedFdcId, saveFoodToCache } from '../src/services/cache/localCache';
import MicronutrientsModal from './MicronutrientsModal';
import FoodSearch from './AddFood/FoodSearch';
import FoodScanner from './AddFood/FoodScanner';
import FoodConfigurator from './AddFood/FoodConfigurator';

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
  const [recents] = useState<FoodItem[]>([]);

  // Save to local storage
  useEffect(() => {
    localStorage.setItem('nutritrack_favorites', JSON.stringify(favorites));
  }, [favorites]);

  // Configure State
  const [amount, setAmount] = useState<string>('100');
  const [unit, setUnit] = useState<string>('g');

  // Micronutrient Modal State
  const [showMicro, setShowMicro] = useState(false);

  // Handle Scan Success
  const handleScanSuccess = (food: FoodItem) => {
    setSelectedFood(food);
    setAmount('100');
    setUnit('g');
    setStep('configure');
  };

  // Reset state when opening
  useEffect(() => {
    if (isOpen) {
      if (initialEntry) {
        // Edit Mode
        setStep('configure');
        // Use original item if available to prevent double-scaling
        setSelectedFood(initialEntry.originalItem || initialEntry);
        const initialAmount = initialEntry.displayQuantity ?? 1;
        const initialUnit = initialEntry.selectedUnit || 'serving';
        setAmount(initialAmount.toString());
        setUnit(initialUnit);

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
        setAmount('100');
        setUnit('g');
        setIsSearchingAI(false);
        setIsHydratingResults(false);
        setIsHydratingSelection(false);
      }
      setShowMicro(false);
    }
  }, [isOpen, initialEntry]);

  useEffect(() => {
    if (!initialEntry && selectedFood) {
      setAmount('100');
      setUnit('g');
    }
  }, [selectedFood, initialEntry]);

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
    setAmount('100');
    setUnit('g');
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

  const handleUnitChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newUnit = e.target.value;

    const oldIsMass = isMassUnit(unit);
    const newIsMass = isMassUnit(newUnit);

    if (numericAmount > 0 && selectedFood) {
      if (oldIsMass || newIsMass) {
        // Perform mass conversion
        let converted = convertAmountBetweenUnits(selectedFood, numericAmount, unit, newUnit);
        if (converted !== null) {
          // Snap to nearest integer if the relative difference is very small
          // This elegantly fixes round-trip precision drift (e.g. 100g -> 3.53oz -> 100.07g -> 100g)
          const nearestInt = Math.round(converted);
          if (nearestInt > 0) {
            const relDiff = Math.abs(nearestInt - converted) / converted;
            if ((newUnit === 'g' || newUnit === 'ml') && relDiff < 0.01) {
              converted = nearestInt;
            } else if (relDiff < 0.002) {
              converted = nearestInt;
            }
          }
          setAmount(parseFloat(converted.toFixed(2)).toString());
        }
      }
    }
    setUnit(newUnit);
  };

  const multiplier = calculateMultiplier(selectedFood, unit, numericAmount);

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
      displayUnit: getDisplayUnitLabel(selectedFood, unit),
      selectedUnit: unit,
      originalItem: (base as any).originalItem || base
    };
  }, [selectedFood, multiplier, numericAmount, unit]);

  const handleConfirmAdd = () => {
    if (scaledFood && numericAmount > 0) {
      if (selectedFood?.fdcId) {
        saveLoggedFdcId(selectedFood.fdcId);
      }

      if (selectedFood) {
        saveFoodToCache(selectedFood);
      }

      if (initialEntry && onUpdate) {
        onUpdate({
          ...(scaledFood as DiaryEntry),
          instanceId: initialEntry.instanceId,
          meal: targetMeal
        });
      } else {
        onAdd(scaledFood as DiaryEntry, targetMeal);
      }
    }
    onClose();
  };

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
          <FoodScanner
            onScanSuccess={handleScanSuccess}
            onCancel={() => setStep('search')}
          />
        )}

        {step === 'search' && !initialEntry && (
          <FoodSearch
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            isSearchingAI={isSearchingAI}
            aiSearchResults={aiSearchResults}
            isHydratingResults={isHydratingResults}
            favorites={favorites}
            recents={recents}
            handleAISearch={handleAISearch}
            onSelectFood={handleSelectFood}
            onScanClick={() => setStep('camera')}
            toggleFavorite={toggleFavorite}
            isFavorite={isFavorite}
          />
        )}

        {step === 'configure' && selectedFood && scaledFood && (
          <FoodConfigurator
            selectedFood={selectedFood}
            scaledFood={scaledFood as DiaryEntry}
            isHydratingSelection={isHydratingSelection}
            amount={amount}
            setAmount={setAmount}
            unit={unit}
            handleUnitChange={handleUnitChange}
            isFavorite={isFavorite}
            toggleFavorite={toggleFavorite}
            showGramOption={showGramOption}
            showMlOption={showMlOption}
            onShowMicro={() => setShowMicro(true)}
            onBack={!initialEntry ? () => setStep('search') : undefined}
            onConfirm={handleConfirmAdd}
            isEditMode={!!initialEntry}
          />
        )}

        {step === 'configure' && scaledFood && (
          <MicronutrientsModal
            isOpen={showMicro}
            onClose={() => setShowMicro(false)}
            diary={[{ ...scaledFood, instanceId: 'preview', meal: targetMeal } as DiaryEntry]}
            dailyTargets={dailyTargets}
          />
        )}

      </div>
    </div>
  );
};

export default AddFoodModal;
