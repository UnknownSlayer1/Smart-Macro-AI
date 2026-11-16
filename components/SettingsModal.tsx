
import React, { useState, useEffect } from 'react';
import { DailyTargets, MicronutrientReport } from '../types';
import { MICRONUTRIENT_CONFIG } from '../constants';
import { CheckoutButton } from './CheckoutButton';

interface SettingsModalProps {
  isOpen: boolean;
  isPremium: boolean;
  onClose: () => void;
  targets: DailyTargets;
  onUpdateTargets: (newTargets: DailyTargets) => void;
  currentMacros: { protein: number; carbs: number; fat: number; calories: number };
  currentMicros: MicronutrientReport | null;
}

type Tab = 'general' | 'vitamins' | 'minerals';

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, isPremium, onClose, targets, onUpdateTargets, currentMacros, currentMicros }) => {
  const [activeTab, setActiveTab] = useState<Tab>('general');

  // State for Macro inputs
  const [macroInputs, setMacroInputs] = useState({
    calories: '',
    protein: '',
    carbs: '',
    fat: ''
  });

  // State for Micronutrient inputs
  const [microInputs, setMicroInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setMacroInputs({
        calories: targets.calories.toString(),
        protein: targets.protein.toString(),
        carbs: targets.carbs.toString(),
        fat: targets.fat.toString()
      });

      // Initialize micro inputs
      const micros: Record<string, string> = {};
      Object.keys(MICRONUTRIENT_CONFIG).forEach(key => {
        micros[key] = (targets.micronutrients?.[key] ?? MICRONUTRIENT_CONFIG[key].defaultValue).toString();
      });
      setMicroInputs(micros);
    }
  }, [targets, isOpen]);

  // Helper to calculate expected calories from macros
  const calculateCaloriesFromMacros = (p: string, c: string, f: string) => {
    const protein = parseInt(p) || 0;
    const carbs = parseInt(c) || 0;
    const fat = parseInt(f) || 0;
    return (protein * 4) + (carbs * 4) + (fat * 9);
  };

  // Helper to calculate percentage of TOTAL CALORIES based on macro inputs (Targets)
  // factor: 4 for protein/carbs, 9 for fat
  const getMacroPercentageOfCalories = (amountStr: string, totalCaloriesStr: string, factor: number) => {
    const amount = parseFloat(amountStr) || 0;
    const totalCalories = parseFloat(totalCaloriesStr) || 0;

    if (totalCalories <= 0) return 0;

    const caloriesFromMacro = amount * factor;
    return Math.round((caloriesFromMacro / totalCalories) * 100);
  };

  const expectedCalories = calculateCaloriesFromMacros(macroInputs.protein, macroInputs.carbs, macroInputs.fat);
  const enteredCalories = parseInt(macroInputs.calories) || 0;
  const calorieDifference = Math.abs(expectedCalories - enteredCalories);
  const isInconsistent = calorieDifference > 20 && enteredCalories > 0; // Deviation > 20 kcal

  const handleMacroChange = (key: keyof typeof macroInputs, value: string) => {
    if (value === '' || /^\d*$/.test(value)) {
      setMacroInputs(prev => ({ ...prev, [key]: value }));
    }
  };

  const handleMicroChange = (key: string, value: string) => {
    if (value === '' || /^\d*\.?\d*$/.test(value)) { // Allow decimals for micros
      setMicroInputs(prev => ({ ...prev, [key]: value }));
    }
  };

  const handleSave = () => {
    const updatedMicros: Record<string, number> = {};
    Object.keys(microInputs).forEach(key => {
      updatedMicros[key] = parseFloat(microInputs[key]) || 0;
    });

    onUpdateTargets({
      calories: parseInt(macroInputs.calories) || 0,
      protein: parseInt(macroInputs.protein) || 0,
      carbs: parseInt(macroInputs.carbs) || 0,
      fat: parseInt(macroInputs.fat) || 0,
      micronutrients: updatedMicros
    });
    onClose();
  };

  // Helper to extract current value from micro report
  const getCurrentMicroValue = (label: string): number => {
    if (!currentMicros) return 0;
    const all = [...currentMicros.vitamins, ...currentMicros.minerals];
    const match = all.find(n => n.name.toLowerCase().includes(label.toLowerCase()) || label.toLowerCase().includes(n.name.toLowerCase()));
    if (match) return parseFloat(match.amount) || 0;
    return 0;
  };

  if (!isOpen) return null;

  const renderMicroInputs = (category: 'vitamins' | 'minerals') => {
    return Object.entries(MICRONUTRIENT_CONFIG)
      .filter(([_, config]) => config.category === category)
      .map(([key, config]) => {
        const currentVal = getCurrentMicroValue(config.label);
        return (
          <div key={key} className="flex items-center justify-between py-3 border-b border-gray-100 dark:border-gray-700 last:border-0">
            <div className="flex flex-col">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {config.label}
              </label>
              <span className="text-xs text-gray-400">Current: {currentMicros ? currentVal.toLocaleString() : '-'}</span>
            </div>
            <div className="flex items-center">
              <input
                type="text"
                inputMode="decimal"
                value={microInputs[key] || ''}
                onChange={(e) => handleMicroChange(key, e.target.value)}
                className="w-24 px-3 py-1.5 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg text-right focus:ring-2 focus:ring-emerald-500 focus:outline-none text-gray-900 dark:text-white text-sm"
              />
              <span className="ml-2 text-xs text-gray-400 w-8">{config.unit}</span>
            </div>
          </div>
        );
      });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-md flex flex-col max-h-[85vh] ring-1 ring-gray-200 dark:ring-gray-700">

        {/* Header */}
        <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800 rounded-t-2xl">
          <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">Nutrition Targets</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setActiveTab('general')}
            className={`flex-1 py-3 text-sm font-medium text-center transition-colors ${activeTab === 'general' ? 'text-emerald-600 border-b-2 border-emerald-600 dark:text-emerald-400' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
          >
            General
          </button>
          <button
            onClick={() => setActiveTab('vitamins')}
            className={`flex-1 py-3 text-sm font-medium text-center transition-colors ${activeTab === 'vitamins' ? 'text-emerald-600 border-b-2 border-emerald-600 dark:text-emerald-400' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
          >
            Vitamins
          </button>
          <button
            onClick={() => setActiveTab('minerals')}
            className={`flex-1 py-3 text-sm font-medium text-center transition-colors ${activeTab === 'minerals' ? 'text-emerald-600 border-b-2 border-emerald-600 dark:text-emerald-400' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
          >
            Minerals
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 bg-gray-50 dark:bg-gray-900 overflow-y-auto flex-1">
          {activeTab === 'general' && (
            <div>
              <div className="flex justify-between items-center mb-4">
                <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Energy & Macros</h4>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-1">Calories (kcal)</label>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-[10px] text-gray-400">Current: {currentMacros.calories}</span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={macroInputs.calories}
                    onChange={(e) => handleMacroChange('calories', e.target.value)}
                    className={`w-full px-3 py-2 bg-white dark:bg-gray-700 border rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-none text-gray-900 dark:text-white ${isInconsistent ? 'border-amber-400 ring-1 ring-amber-400' : 'border-gray-200 dark:border-gray-600'}`}
                  />
                  {isInconsistent && (
                    <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-1 flex items-center justify-between">
                      <span>Warning: Macros sum to {expectedCalories} kcal</span>
                      <button
                        onClick={() => setMacroInputs(prev => ({ ...prev, calories: expectedCalories.toString() }))}
                        className="underline hover:text-amber-700 font-bold"
                      >
                        Fix
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase mb-1">Protein (g)</label>
                    <span className="text-[10px] text-gray-400 block mb-1">{getMacroPercentageOfCalories(macroInputs.protein, macroInputs.calories, 4)}%</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={macroInputs.protein}
                      onChange={(e) => handleMacroChange('protein', e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-none text-gray-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase mb-1">Carbs (g)</label>
                    <span className="text-[10px] text-gray-400 block mb-1">{getMacroPercentageOfCalories(macroInputs.carbs, macroInputs.calories, 4)}%</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={macroInputs.carbs}
                      onChange={(e) => handleMacroChange('carbs', e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none text-gray-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-red-600 dark:text-red-400 uppercase mb-1">Fat (g)</label>
                    <span className="text-[10px] text-gray-400 block mb-1">{getMacroPercentageOfCalories(macroInputs.fat, macroInputs.calories, 9)}%</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={macroInputs.fat}
                      onChange={(e) => handleMacroChange('fat', e.target.value)}
                      className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-red-500 focus:outline-none text-gray-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Subscription Section */}
              {isPremium ? (
                <div role="status" className="mt-8 p-6 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800">
                  <h3 className="text-sm font-extrabold text-emerald-800 dark:text-emerald-400 mb-2 flex items-center">
                    <svg aria-hidden="true" className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                    Premium active
                  </h3>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200/80 font-medium leading-relaxed">
                    Your SmartMacro Premium subscription is active. Premium AI analysis and detailed micronutrient reports are unlocked.
                  </p>
                </div>
              ) : (
                <div className="mt-8 p-6 bg-gradient-to-br from-yellow-50 to-orange-50 dark:from-yellow-900/10 dark:to-orange-900/10 rounded-xl border border-yellow-200 dark:border-yellow-800/30">
                  <h3 className="text-sm font-extrabold text-yellow-900 dark:text-yellow-500 mb-2 flex items-center">
                    <svg className="w-4 h-4 mr-1.5 drop-shadow-sm" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
                    Invest in Your Health
                  </h3>
                  <p className="text-xs text-yellow-800 dark:text-yellow-200/70 mb-4 font-medium leading-relaxed">
                    Stop guessing and start optimizing. Invest in your health by upgrading to SmartMacro Premium for exclusive AI insights, deep micronutrient tracking, and unlimited food logging. Don't leave your progress to chance!
                  </p>
                  <CheckoutButton className="w-full" buttonText="Subscribe Now" />
                </div>
              )}
            </div>
          )}

          {activeTab === 'vitamins' && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Daily Vitamin Targets</h4>
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 px-4">
                {renderMicroInputs('vitamins')}
              </div>
            </div>
          )}

          {activeTab === 'minerals' && (
            <div>
              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Daily Mineral Targets</h4>
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 px-4">
                {renderMicroInputs('minerals')}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 flex justify-end space-x-3 rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 text-gray-600 dark:text-gray-300 font-medium hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors">Cancel</button>
          <button
            onClick={handleSave}
            className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition-colors"
          >
            Save Changes
          </button>
        </div>

      </div>
    </div>
  );
};

export default SettingsModal;
