
import React, { useMemo } from 'react';
import { DiaryEntry } from '../types';

interface TopSourcesModalProps {
  isOpen: boolean;
  onClose: () => void;
  macro: 'protein' | 'carbs' | 'fat' | null;
  diary: DiaryEntry[];
}

const TopSourcesModal: React.FC<TopSourcesModalProps> = ({ isOpen, onClose, macro, diary }) => {
  const sources = useMemo(() => {
    if (!macro) return [];
    
    // Calculate total for the specific macro
    const total = diary.reduce((sum, item) => sum + (item[macro] || 0), 0);
    
    if (total === 0) return [];

    // Map and sort
    return diary
      .filter(item => (item[macro] || 0) > 0)
      .map(item => ({
        name: item.name,
        amount: item[macro] || 0,
        percentage: ((item[macro] || 0) / total) * 100
      }))
      .sort((a, b) => b.amount - a.amount);

  }, [macro, diary]);

  if (!isOpen || !macro) return null;

  const unit = 'g'; // Protein, Carbs, Fat are always grams

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm transition-opacity">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[85vh] ring-1 ring-gray-200 dark:ring-gray-700 animate-fade-in">
        
        <div className="px-6 py-4 bg-gray-100/50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700 flex justify-between items-center">
             <h3 className="font-bold text-gray-800 dark:text-gray-100 text-lg">Your Top Sources</h3>
             <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
             </button>
        </div>

        <div className="p-0 overflow-y-auto flex-1 bg-white dark:bg-gray-800">
             {sources.length === 0 ? (
                 <div className="p-6 text-center text-gray-500 dark:text-gray-400">No sources found for this day.</div>
             ) : (
                 <div className="divide-y divide-gray-100 dark:divide-gray-700">
                     {sources.map((source, idx) => (
                         <div key={idx} className="flex justify-between items-center px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                             <div className="flex-1 pr-4">
                                 <div className="text-sm font-medium text-gray-700 dark:text-gray-200">{source.name}</div>
                             </div>
                             <div className="text-right flex items-center space-x-6 min-w-fit">
                                 <span className="text-sm font-medium text-gray-600 dark:text-gray-300 whitespace-nowrap w-16 text-right">
                                     {source.amount.toFixed(1)} {unit}
                                 </span>
                                 <span className="text-sm font-medium text-gray-500 dark:text-gray-400 w-10 text-right">
                                     {Math.round(source.percentage)}%
                                 </span>
                             </div>
                         </div>
                     ))}
                 </div>
             )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-700 flex justify-end bg-white dark:bg-gray-800">
             <button 
                onClick={onClose}
                className="px-6 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 font-bold hover:bg-gray-200 dark:hover:bg-gray-600 rounded transition-colors uppercase text-sm"
             >
                Close
             </button>
        </div>

      </div>
    </div>
  );
};

export default TopSourcesModal;
