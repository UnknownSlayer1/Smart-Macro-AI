
import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { DiaryEntry, MealType } from './types';
import DiarySection from './components/DiarySection';
import AddFoodModal from './components/AddFoodModal';
import AIInsightPanel from './components/AIInsightPanel';
import AIAnalysisModal from './components/AIAnalysisModal';
import MicronutrientsModal from './components/MicronutrientsModal';
import SettingsModal from './components/SettingsModal';
import TopSourcesModal from './components/TopSourcesModal';
import PremiumModal from './components/PremiumModal';
import Header from './components/Header';
import NutritionSummary from './components/NutritionSummary';
import AuthPage from './components/AuthPage';
import { useNutriTrack } from './hooks/useNutriTrack';
import { auth } from '@/src/services/firebase';

const App: React.FC = () => {
  // Authentication State
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Use Custom Hook for Logic
  const {
    currentDate,
    dateKey,
    diary,
    totals,
    dailyTargets,
    setDailyTargets,
    aiResults,
    isAnalyzing,
    aiError,
    microResults,
    changeDate,
    addFood,
    updateFood,
    removeFood,
    clearDiary,
    handleAIAnalysis,
    handleMicroDataFetched,
    isPremium
  } = useNutriTrack(user?.uid || null);

  // UI State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMicroModalOpen, setIsMicroModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [selectedMacroSource, setSelectedMacroSource] = useState<'protein' | 'carbs' | 'fat' | null>(null);

  const [targetMealForAdd, setTargetMealForAdd] = useState<MealType>(MealType.Breakfast);
  const [editingEntry, setEditingEntry] = useState<DiaryEntry | null>(null);

  // Clear Diary Confirmation State
  const [isClearConfirmationOpen, setIsClearConfirmationOpen] = useState(false);

  // Premium Modal State
  const [isPremiumModalOpen, setIsPremiumModalOpen] = useState(false);
  const [premiumFeatureName, setPremiumFeatureName] = useState('');

  // AI Query Count State (Free Tier Limit)
  const [aiQueryCount, setAiQueryCount] = useState(() => {
    return parseInt(localStorage.getItem('smartmacro_ai_queries') || '0', 10);
  });

  const handlePremiumGate = (featureName: string, action: () => void) => {
    if (isPremium) {
      action();
    } else {
      setPremiumFeatureName(featureName);
      setIsPremiumModalOpen(true);
    }
  };

  const handleAIAnalysisWithLimit = (scope: string) => {
    const existingResult = aiResults[dateKey]?.[scope];
    
    if (!existingResult) {
      // If it's a new query and user is not premium, check limits
      if (!isPremium && aiQueryCount >= 3) {
        setPremiumFeatureName('Unlimited AI Insights');
        setIsPremiumModalOpen(true);
        return;
      }

      // Increment query count for free users
      if (!isPremium) {
        const newCount = aiQueryCount + 1;
        setAiQueryCount(newCount);
        localStorage.setItem('smartmacro_ai_queries', newCount.toString());
      }
      
      handleAIAnalysis(scope);
    }
  };

  // AI Modal State
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [activeScope, setActiveScope] = useState<string>('Full Day');
  const [sidebarScope, setSidebarScope] = useState<string>('Full Day');

  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(true);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  // Derived state helper
  const isToday = (date: Date) => {
    const today = new Date();
    return date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();
  };

  const currentAiResult = aiResults[dateKey]?.[activeScope] || null;
  const desktopSidebarResult = aiResults[dateKey]?.[sidebarScope] || null;
  const currentMicroReport = microResults[dateKey] || null;

  const openAddModal = (meal: MealType) => {
    setTargetMealForAdd(meal);
    setEditingEntry(null);
    setIsModalOpen(true);
  };

  const openEditModal = (entry: DiaryEntry) => {
    setTargetMealForAdd(entry.meal);
    setEditingEntry(entry);
    setIsModalOpen(true);
  };

  const openAiModal = (scope: string) => {
    setActiveScope(scope);
    setIsAiModalOpen(true);
    handleAIAnalysisWithLimit(scope);
  };

  const handleMacroClick = (macro: 'protein' | 'carbs' | 'fat') => {
    setSelectedMacroSource(macro);
    setIsSourcesModalOpen(true);
  };

  const handleConfirmClearDiary = () => {
    clearDiary();
    setIsClearConfirmationOpen(false);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setUser(null);
    } catch (err) {
      console.error('Error logging out:', err);
    }
  };

  const userEmail = user?.email || '';

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] dark:bg-[#0f172a] text-gray-700 dark:text-gray-200">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <AuthPage onLogin={(firebaseUser) => setUser(firebaseUser)} />;
  }

  return (
    <div className="min-h-screen pb-20 bg-[#f8fafc] dark:bg-[#0f172a] transition-colors duration-300">
      <Header
        isDarkMode={isDarkMode}
        toggleTheme={() => setIsDarkMode(!isDarkMode)}
        onLogout={handleLogout}
        userEmail={userEmail}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

          {/* Main Content Area: Diary Only */}
          <div className="lg:col-span-8 space-y-8">

            <NutritionSummary
              totals={totals}
              dailyTargets={dailyTargets}
              onMacroClick={handleMacroClick}
              onOpenAiReport={() => openAiModal('Full Day')}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenMicros={() => handlePremiumGate('Detailed Micronutrient Reports', () => setIsMicroModalOpen(true))}
              onClearDiary={() => setIsClearConfirmationOpen(true)}
            />

            {/* Diary Entries */}
            <div className="animate-fade-in">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">Diary</h2>
                <div className="flex items-center space-x-3 bg-white dark:bg-gray-800 px-3 py-1.5 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
                  <button
                    onClick={() => changeDate(-1)}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                  </button>

                  <div className="flex flex-col items-center min-w-[100px]">
                    <span className="font-bold text-gray-800 dark:text-gray-100 text-sm">
                      {isToday(currentDate) ? "Today" : currentDate.toLocaleDateString(undefined, { weekday: 'long' })}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {currentDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </div>

                  <button
                    onClick={() => changeDate(1)}
                    className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </button>
                </div>
              </div>

              <DiarySection
                title={MealType.Breakfast}
                entries={diary.filter(d => d.meal === MealType.Breakfast)}
                onAddFood={openAddModal}
                onRemoveFood={removeFood}
                onEditFood={openEditModal}
                onAnalyze={openAiModal}
              />
              <DiarySection
                title={MealType.Lunch}
                entries={diary.filter(d => d.meal === MealType.Lunch)}
                onAddFood={openAddModal}
                onRemoveFood={removeFood}
                onEditFood={openEditModal}
                onAnalyze={openAiModal}
              />
              <DiarySection
                title={MealType.Dinner}
                entries={diary.filter(d => d.meal === MealType.Dinner)}
                onAddFood={openAddModal}
                onRemoveFood={removeFood}
                onEditFood={openEditModal}
                onAnalyze={openAiModal}
              />
              <DiarySection
                title={MealType.Snack}
                entries={diary.filter(d => d.meal === MealType.Snack)}
                onAddFood={openAddModal}
                onRemoveFood={removeFood}
                onEditFood={openEditModal}
                onAnalyze={openAiModal}
              />
            </div>
          </div>

          {/* Sidebar: AI Analysis (Hidden on Mobile, Visible on Desktop) */}
          <div className="hidden lg:block lg:col-span-4">
            <div className="sticky top-24 space-y-6">
              <AIInsightPanel
                analysis={desktopSidebarResult}
                isLoading={isAnalyzing}
                onAnalyze={(scope) => {
                  setSidebarScope(scope);
                  handleAIAnalysisWithLimit(scope);
                }}
                hasItems={diary.length > 0}
                error={aiError}
                defaultScope={sidebarScope}
              />
            </div>
          </div>

        </div>
      </main>

      {/* Modals */}
      <AIAnalysisModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        analysis={currentAiResult}
        isLoading={isAnalyzing}
        onAnalyze={handleAIAnalysisWithLimit}
        hasItems={diary.length > 0}
        error={aiError}
        defaultScope={activeScope}
      />

      <TopSourcesModal
        isOpen={isSourcesModalOpen}
        onClose={() => setIsSourcesModalOpen(false)}
        macro={selectedMacroSource}
        diary={diary}
      />

      <AddFoodModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAdd={addFood}
        onUpdate={updateFood}
        targetMeal={targetMealForAdd}
        dailyTargets={dailyTargets}
        initialEntry={editingEntry}
      />

      <MicronutrientsModal
        isOpen={isMicroModalOpen}
        onClose={() => setIsMicroModalOpen(false)}
        diary={diary}
        dailyTargets={dailyTargets}
        externalData={currentMicroReport}
        onDataFetched={handleMicroDataFetched}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        targets={dailyTargets}
        onUpdateTargets={setDailyTargets}
        currentMacros={totals}
        currentMicros={currentMicroReport}
      />

      <PremiumModal
        isOpen={isPremiumModalOpen}
        onClose={() => setIsPremiumModalOpen(false)}
        featureName={premiumFeatureName}
      />

      {/* Clear Diary Confirmation Modal */}
      {isClearConfirmationOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl p-6 w-full max-w-sm border border-gray-100 dark:border-gray-700 animate-fade-in">
            <div className="flex items-center space-x-3 mb-4 text-amber-500">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Clear Diary?</h3>
            </div>
            <p className="text-gray-600 dark:text-gray-300 mb-6">
              Are you sure you want to clear today's diary? This action cannot be undone.
            </p>
            <div className="flex space-x-3">
              <button
                onClick={() => setIsClearConfirmationOpen(false)}
                className="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmClearDiary}
                className="flex-1 px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors font-bold"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
