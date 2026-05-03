
import { useState, useMemo, useCallback, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { DiaryEntry, MealType, DailyTargets, AIAnalysisResult, MicronutrientReport } from '../types';
import { DEFAULT_TARGETS } from '../constants';
import { analyzeDiary } from '../services/geminiService';
import { auth, db } from '@/src/services/firebase';

export const useNutriTrack = (userId: string | null) => {
  const [currentDate, setCurrentDate] = useState(new Date());

  // Data State
  const [diaryData, setDiaryData] = useState<Record<string, DiaryEntry[]>>({});
  const [dailyTargets, setDailyTargets] = useState<DailyTargets>(DEFAULT_TARGETS);
  const [isRemoteReady, setIsRemoteReady] = useState(false);

  // AI & Cache State
  const [aiResults, setAiResults] = useState<Record<string, Record<string, AIAnalysisResult>>>({});
  const [isAnalyzing, setIsAnalyzing] = useState<Record<string, boolean>>({});
  const [aiError, setAiError] = useState<string | null>(null);

  // Micro Data Cache
  const [microResults, setMicroResults] = useState<Record<string, MicronutrientReport>>({});

  const dateKey = useMemo(() => currentDate.toISOString().split('T')[0], [currentDate]);

  const diary = useMemo(() => diaryData[dateKey] || [], [diaryData, dateKey]);

  const totals = useMemo(() => diary.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  ), [diary]);

  const changeDate = (days: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + days);
    setCurrentDate(newDate);
    setAiError(null);
  };

  const userDocRef = useMemo(() => {
    return userId ? doc(db, 'users', userId) : null;
  }, [userId]);

  useEffect(() => {
    if (!userId || !userDocRef) {
      setDiaryData({});
      setDailyTargets(DEFAULT_TARGETS);
      setAiResults({});
      setMicroResults({});
      setIsRemoteReady(false);
      return;
    }

    let isCancelled = false;
    const loadRemote = async () => {
      setIsRemoteReady(false);
      try {
        const snapshot = await getDoc(userDocRef);
        if (snapshot.exists()) {
          const data = snapshot.data() as {
            diaryData?: Record<string, DiaryEntry[]>;
            dailyTargets?: DailyTargets;
            email?: string;
          };

          // Self-healing: Ensure email exists in Firestore
          if (!data.email && auth.currentUser?.email) {
            setDoc(userDocRef, { email: auth.currentUser.email }, { merge: true })
              .catch(err => console.error('Failed to auto-patch email:', err));
          }

          if (!isCancelled) {
            setDiaryData(data.diaryData ?? {});
            setDailyTargets(data.dailyTargets ?? DEFAULT_TARGETS);
          }
        } else if (!isCancelled) {
          setDiaryData({});
          setDailyTargets(DEFAULT_TARGETS);
        }
      } catch (err) {
        console.error('Failed to load diary from Firestore:', err);
      } finally {
        if (!isCancelled) {
          setIsRemoteReady(true);
        }
      }
    };

    loadRemote();

    return () => {
      isCancelled = true;
    };
  }, [userId, userDocRef]);

  useEffect(() => {
    if (!userDocRef || !userId || !isRemoteReady) return;

    const syncRemote = async () => {
      try {
        await setDoc(userDocRef, {
          diaryData,
          dailyTargets,
        }, { merge: true });
      } catch (err) {
        console.error('Failed to sync diary to Firestore:', err);
      }
    };

    const timeoutId = setTimeout(() => {
      syncRemote();
    }, 1000);

    return () => clearTimeout(timeoutId);
  }, [diaryData, dailyTargets, userDocRef, userId, isRemoteReady]);

  const invalidateCache = useCallback(() => {
    if (aiResults[dateKey]) {
      const newAiResults = { ...aiResults };
      delete newAiResults[dateKey];
      setAiResults(newAiResults);
    }
    if (microResults[dateKey]) {
      const newMicroResults = { ...microResults };
      delete newMicroResults[dateKey];
      setMicroResults(newMicroResults);
    }
    setAiError(null);
  }, [aiResults, microResults, dateKey]);

  const addFood = (food: any, meal: MealType) => {
    const newEntry: DiaryEntry = {
      ...food,
      meal,
      instanceId: Math.random().toString(36).substr(2, 9),
    };

    setDiaryData(prev => ({
      ...prev,
      [dateKey]: [...(prev[dateKey] || []), newEntry]
    }));

    invalidateCache();
  };

  const updateFood = (updatedEntry: DiaryEntry) => {
    setDiaryData(prev => {
      const dayEntries = prev[dateKey] || [];
      const updatedDayEntries = dayEntries.map(entry =>
        entry.instanceId === updatedEntry.instanceId ? updatedEntry : entry
      );
      return {
        ...prev,
        [dateKey]: updatedDayEntries
      };
    });
    invalidateCache();
  };

  const removeFood = (instanceId: string) => {
    setDiaryData(prev => ({
      ...prev,
      [dateKey]: (prev[dateKey] || []).filter(d => d.instanceId !== instanceId)
    }));

    invalidateCache();
  };

  const clearDiary = () => {
    setDiaryData(prev => ({
      ...prev,
      [dateKey]: []
    }));
    invalidateCache();
  };

  const handleAIAnalysis = async (scope: string) => {
    if (diary.length === 0) return;

    let entriesToAnalyze = diary;
    if (scope !== 'Full Day') {
      entriesToAnalyze = diary.filter(d => d.meal === scope);
    }

    if (entriesToAnalyze.length === 0) {
      setAiError(`No items found for ${scope}. Log food to analyze.`);
      return;
    }

    setIsAnalyzing(prev => ({ ...prev, [dateKey]: true }));
    setAiError(null);

    try {
      const result = await analyzeDiary(entriesToAnalyze, scope);
      if (result) {
        setAiResults(prev => ({
          ...prev,
          [dateKey]: {
            ...(prev[dateKey] || {}),
            [scope]: result
          }
        }));
      } else {
        setAiError("Unable to generate analysis. Please try again.");
      }
    } catch (e) {
      setAiError("An error occurred during analysis.");
      console.error(e);
    } finally {
      setIsAnalyzing(prev => ({ ...prev, [dateKey]: false }));
    }
  };

  const handleMicroDataFetched = (data: MicronutrientReport) => {
    setMicroResults(prev => ({
      ...prev,
      [dateKey]: data
    }));
  };

  return {
    currentDate,
    dateKey,
    diary,
    totals,
    dailyTargets,
    setDailyTargets,
    aiResults,
    isAnalyzing: !!isAnalyzing[dateKey],
    aiError,
    microResults,
    changeDate,
    addFood,
    updateFood,
    removeFood,
    clearDiary,
    handleAIAnalysis,
    handleMicroDataFetched
  };
};
