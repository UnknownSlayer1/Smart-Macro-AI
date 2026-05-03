import { FoodItem } from '../../../types';

export const getLoggedFdcIds = (): Set<string> => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return new Set();
    }
    try {
        const stored = localStorage.getItem('nutritrack_logged_fdc');
        return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
        return new Set();
    }
};

export const saveLoggedFdcId = (fdcId: string) => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return;
    }
    try {
        const logged = getLoggedFdcIds();
        logged.add(fdcId);
        const arr = Array.from(logged).slice(-50);
        localStorage.setItem('nutritrack_logged_fdc', JSON.stringify(arr));
    } catch { }
};

export const getFoodCache = (): Map<string, FoodItem> => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return new Map();
    }
    try {
        const stored = localStorage.getItem('nutritrack_food_cache');
        if (!stored) return new Map();
        const arr = JSON.parse(stored) as [string, FoodItem][];
        return new Map(arr);
    } catch {
        return new Map();
    }
};

export const saveFoodToCache = (food: FoodItem) => {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
        return;
    }
    try {
        const cache = getFoodCache();
        cache.set(food.id, food);
        const arr = Array.from(cache.entries()).slice(-100);
        localStorage.setItem('nutritrack_food_cache', JSON.stringify(arr));
    } catch { }
};

export const detailCache = new Map<number, any>();
export const searchResultCache = new Map<string, { timestamp: number; results: FoodItem[] }>();
