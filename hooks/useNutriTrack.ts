import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { DiaryEntry, MealType, DailyTargets, AIAnalysisResult, MicronutrientReport } from '../types';
import { DEFAULT_TARGETS } from '../constants';
import { analyzeDiary } from '../src/services/api/geminiClient';
import { auth, db } from '@/src/services/firebase';

export const useNutriTrack = (userId: string | null) => {
  const [currentDate, setCurrentDate] = useState(new Date());

  // Data State
  const [diaryData, setDiaryData] = useState<Record<string, DiaryEntry[]>>({});
  const [dailyTargets, setDailyTargets] = useState<DailyTargets>(DEFAULT_TARGETS);
  const [legacyDiaryData, setLegacyDiaryData] = useState<Record<string, DiaryEntry[]>>({});
  const [isRemoteReady, setIsRemoteReady] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  
  // Track which dates have been loaded from Firestore to prevent overwriting un-loaded days
  const loadedDates = useRef<Set<string>>(new Set());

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

  // 1. Fetch User Settings & Legacy Data on Mount
  useEffect(() => {
    if (!userId || !userDocRef) {
      setDailyTargets(DEFAULT_TARGETS);
      setLegacyDiaryData({});
      setIsPremium(false);
      return;
    }

    setIsPremium(false);
    return onSnapshot(userDocRef, snapshot => {
      try {
        if (snapshot.exists()) {
          const data = snapshot.data() as {
            diaryData?: Record<string, DiaryEntry[]>;
            dailyTargets?: DailyTargets;
            email?: string;
            subscriptionStatus?: string;
          };
          setDailyTargets(data.dailyTargets ?? DEFAULT_TARGETS);
          if (data.diaryData) {
            setLegacyDiaryData(data.diaryData);
          }
          if (!data.email && auth.currentUser?.email) {
            setDoc(userDocRef, { email: auth.currentUser.email }, { merge: true }).catch(console.error);
          }
          setIsPremium(data.subscriptionStatus === 'active' || data.subscriptionStatus === 'trialing');
        }
      } catch (err) {
        console.error('Failed to load user doc:', err);
      }
    }, () => setIsPremium(false));
  }, [userId, userDocRef]);

  // 2. Fetch specific date diary (Subcollection)
  useEffect(() => {
    if (!userId || !userDocRef) return;

    if (loadedDates.current.has(dateKey)) {
      setIsRemoteReady(true);
      return;
    }

    let isCancelled = false;
    const loadDate = async () => {
      setIsRemoteReady(false);
      try {
        const diaryDocRef = doc(db, 'users', userId, 'diary', dateKey);
        const snapshot = await getDoc(diaryDocRef);

        let entries: DiaryEntry[] = [];
        if (snapshot.exists() && snapshot.data().entries) {
          entries = snapshot.data().entries;
        } else if (legacyDiaryData[dateKey]) {
          entries = legacyDiaryData[dateKey];
          // Auto-migrate legacy data to subcollection
          setDoc(diaryDocRef, { entries }, { merge: true }).catch(console.error);
        }

        if (!isCancelled) {
          setDiaryData(prev => ({ ...prev, [dateKey]: entries }));
          loadedDates.current.add(dateKey);
        }
      } catch (err) {
        console.error('Failed to load date diary:', err);
      } finally {
        if (!isCancelled) setIsRemoteReady(true);
      }
    };

    loadDate();

    return () => { isCancelled = true; };
  }, [userId, dateKey, userDocRef, legacyDiaryData]);

  // 3. Sync changes back to Firestore
  useEffect(() => {
    if (!userDocRef || !userId || !isRemoteReady) return;

    const syncRemote = async () => {
      try {
        // Sync targets
        await setDoc(userDocRef, { dailyTargets }, { merge: true });

        // Sync ONLY the dates we have actively loaded/modified
        for (const dKey of Array.from(loadedDates.current)) {
          if (diaryData[dKey] !== undefined) {
            const diaryDocRef = doc(db, 'users', userId as string, 'diary', dKey as string);
            await setDoc(diaryDocRef, { entries: diaryData[dKey] }, { merge: true });
          }
        }
      } catch (err) {
        console.error('Failed to sync to Firestore:', err);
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
      setAiError(e instanceof Error ? e.message : "An error occurred during analysis.");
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
    handleMicroDataFetched,
    isPremium
  };
};
