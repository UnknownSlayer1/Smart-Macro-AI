
import React, { useEffect, useState } from 'react';
import { DiaryEntry, MicronutrientReport, DailyTargets, NutrientData } from '../types';
import { calculateMicronutrients } from '../src/services/api/geminiClient';
import { MICRONUTRIENT_CONFIG } from '../constants';

interface MicronutrientsModalProps {
  isOpen: boolean;
  onClose: () => void;
  diary: DiaryEntry[];
  dailyTargets: DailyTargets;
  externalData?: MicronutrientReport | null;
  onDataFetched?: (data: MicronutrientReport) => void;
}

const MicronutrientsModal: React.FC<MicronutrientsModalProps> = ({ isOpen, onClose, diary, dailyTargets, externalData, onDataFetched }) => {
  const [data, setData] = useState<MicronutrientReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedNutrient, setExpandedNutrient] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setExpandedNutrient(null);
      if (externalData) {
          setData(externalData);
          setLoading(false);
          return;
      }

      if (diary.length > 0) {
        fetchMicronutrients();
      } else {
        setData(null);
        setError(null);
        setLoading(false);
      }
    }
  }, [isOpen, diary, externalData]);

  const fetchMicronutrients = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await calculateMicronutrients(diary);
      if (result) {
        setData(result);
        if (onDataFetched) {
            onDataFetched(result);
        }
      } else {
        console.warn("Could not retrieve micronutrient data.");
      }
    } catch (e) {
      setError("Unable to calculate estimates.");
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = (key: string) => {
      setExpandedNutrient(prev => prev === key ? null : key);
  };

  const renderNutrientRow = (key: string, config: typeof MICRONUTRIENT_CONFIG[string]) => {
    const target = dailyTargets.micronutrients[key] ?? config.defaultValue;
    
    let currentAmount = 0;
    let match: NutrientData | undefined;

    if (data) {
        const allNutrients = [...data.vitamins, ...data.minerals];
        match = allNutrients.find(n => 
            n.name.toLowerCase().includes(config.label.toLowerCase()) || 
            config.label.toLowerCase().includes(n.name.toLowerCase())
        );
        
        if (match) {
            const parsed = parseFloat(match.amount);
            if (!isNaN(parsed)) {
                currentAmount = parsed;
            }
        }
    }

    const percentage = Math.min(100, (currentAmount / target) * 100);
    const isMet = currentAmount >= target;
    const isExpanded = expandedNutrient === key;

    return (
        <div 
            key={key} 
            className={`bg-white dark:bg-gray-800 p-3 rounded-xl shadow-sm border transition-all duration-200 cursor-pointer hover:border-emerald-200 dark:hover:border-emerald-800 ${isExpanded ? 'border-emerald-500 ring-1 ring-emerald-500 dark:border-emerald-500' : 'border-gray-100 dark:border-gray-700'}`}
            onClick={() => toggleExpand(key)}
        >
             <div className="flex justify-between items-center mb-2">
                <div className="flex items-center space-x-2">
                    <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">{config.label}</span>
                    {/* Expand/Collapse Chevron */}
                    {loading && diary.length > 0 && !data ? null : (
                        <svg className={`w-3 h-3 text-gray-400 transform transition-transform ${isExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    )}
                </div>
                <div className="text-right">
                    <span className={`text-sm font-bold ${isMet ? 'text-emerald-500' : 'text-gray-600 dark:text-gray-300'}`}>
                        {loading && diary.length > 0 && !data ? '-' : currentAmount.toLocaleString()} 
                    </span>
                    <span className="text-xs text-gray-400 mx-1">/</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                        {target.toLocaleString()} {config.unit}
                    </span>
                </div>
             </div>
             
             <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-2 overflow-hidden relative">
                 {loading && diary.length > 0 && !data && (
                     <div className="absolute inset-0 bg-gray-200 dark:bg-gray-600 animate-pulse w-full h-full"></div>
                 )}
                 {(!loading || data) && (
                    <div 
                        className={`h-full rounded-full transition-all duration-1000 ease-out ${percentage >= 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                        style={{ width: `${percentage}%` }}
                    ></div>
                 )}
             </div>

             {/* Expanded Contributors View */}
             {isExpanded && match && match.contributors && match.contributors.length > 0 && (
                 <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 animate-fade-in">
                    <h5 className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">Top Sources</h5>
                    <div className="space-y-2">
                        {match.contributors.map((contributor, idx) => (
                            <div key={idx} className="flex justify-between items-center text-xs">
                                <span className="text-gray-600 dark:text-gray-300 truncate pr-2">{contributor.foodName}</span>
                                <span className="font-mono text-gray-500 dark:text-gray-400">{contributor.amount}</span>
                            </div>
                        ))}
                    </div>
                 </div>
             )}
        </div>
    );
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm transition-opacity">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[85vh] ring-1 ring-gray-200 dark:ring-gray-700">
        
        <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800 rounded-t-2xl">
          <div className="flex items-center space-x-2">
             <div className="bg-indigo-100 dark:bg-indigo-900/30 p-2 rounded-lg text-indigo-600 dark:text-indigo-400">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
             </div>
             <div>
                 <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">Micronutrient Report</h3>
                 <p className="text-xs text-gray-500 dark:text-gray-400">{diary.length} items logged</p>
             </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 bg-gray-50/50 dark:bg-gray-900/50">
          
          {error && (
              <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-4 py-3 rounded-xl text-sm mb-6 flex items-center">
                  <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  <span>{error}. Displaying targets only.</span>
              </div>
          )}

          <div className="space-y-8">
              {/* Vitamins Section */}
              <div>
                 <h4 className="flex items-center text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-4">
                    <span className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400 w-6 h-6 rounded-full flex items-center justify-center mr-2 text-xs">V</span>
                    Vitamins
                 </h4>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Object.entries(MICRONUTRIENT_CONFIG)
                        .filter(([_, conf]) => conf.category === 'vitamins')
                        .map(([key, conf]) => renderNutrientRow(key, conf))}
                 </div>
              </div>

              {/* Minerals Section */}
              <div>
                 <h4 className="flex items-center text-sm font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-4">
                    <span className="bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 w-6 h-6 rounded-full flex items-center justify-center mr-2 text-xs">M</span>
                    Minerals
                 </h4>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Object.entries(MICRONUTRIENT_CONFIG)
                        .filter(([_, conf]) => conf.category === 'minerals')
                        .map(([key, conf]) => renderNutrientRow(key, conf))}
                 </div>
              </div>

              <div className="text-xs text-gray-400 text-center mt-6 flex items-center justify-center space-x-1">
                 <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                 <span>Values are AI-estimated based on standard databases. Variances may occur.</span>
              </div>
          </div>
        </div>
        
        <div className="p-4 border-t border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 flex justify-end">
            <button 
                onClick={onClose} 
                className="px-6 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-lg transition-colors font-medium shadow-sm"
            >
                Close
            </button>
        </div>
      </div>
    </div>
  );
};

export default MicronutrientsModal;
