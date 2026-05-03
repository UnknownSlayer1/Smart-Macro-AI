
import React, { useState, useEffect } from 'react';
import { AIAnalysisResult, MealType } from '../types';

interface AIInsightPanelProps {
  analysis: AIAnalysisResult | null;
  isLoading: boolean;
  onAnalyze: (scope: string) => void;
  hasItems: boolean;
  error?: string | null;
  defaultScope?: string;
}

const AIInsightPanel: React.FC<AIInsightPanelProps> = ({ analysis, isLoading, onAnalyze, hasItems, error, defaultScope = 'Full Day' }) => {
  const [scope, setScope] = useState<string>(defaultScope);
  const [loadingMessage, setLoadingMessage] = useState('Analyzing bioavailability...');

  const options = ['Full Day', ...Object.values(MealType)];

  // Sync internal scope state if defaultScope prop changes
  useEffect(() => {
    setScope(defaultScope);
  }, [defaultScope]);

  // Dynamic Loading Messages
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isLoading) {
      const messages = [
        'Analyzing bioavailability...',
        'Checking antinutrient load...',
        'Calculating nutrient density...',
        'Evaluating metabolic context...',
        'Scanning for inflammatory factors...',
        'Generating optimization insights...'
      ];
      let idx = 0;
      setLoadingMessage(messages[0]); // Reset to first message
      interval = setInterval(() => {
        idx = (idx + 1) % messages.length;
        setLoadingMessage(messages[idx]);
      }, 2000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isLoading]);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden flex flex-col h-full transition-colors duration-300">
      <div className="bg-gradient-to-br from-emerald-800 to-gray-900 p-6 text-white relative overflow-hidden flex-shrink-0">
        {/* Decorative background element */}
        <div className="absolute top-0 right-0 -mt-4 -mr-4 w-32 h-32 bg-emerald-400 opacity-10 rounded-full blur-2xl"></div>

        <div className="flex items-center space-x-2 mb-2 relative z-10">
          <svg className="w-6 h-6 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.384-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
          <h2 className="text-lg font-bold tracking-tight">Bioavailable Engine</h2>
        </div>
        <p className="text-gray-300 text-sm opacity-90 relative z-10 font-light">
          Net Nutrient Score.
        </p>
      </div>

      <div className="p-6 flex-1 flex flex-col overflow-y-auto">
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800 text-red-600 dark:text-red-400 px-4 py-3 rounded-xl text-sm mb-4">
            <strong>Error:</strong> {error}
          </div>
        )}

        {!analysis && !isLoading && (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-5 py-8">
            <div className="w-16 h-16 bg-gray-50 dark:bg-gray-700 rounded-full flex items-center justify-center text-gray-400 dark:text-gray-500 shadow-inner">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <div className="space-y-1">
              <p className="text-gray-900 dark:text-white font-medium">Data-Driven Analysis</p>
              <p className="text-gray-500 dark:text-gray-400 text-sm">
                {hasItems ? `Calculate ${scope} Bioavailability?` : "Log food to begin optimization."}
              </p>
            </div>

            <div className="w-full max-w-xs space-y-3">
              <div className="relative">
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full appearance-none bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 py-2.5 px-4 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm font-medium cursor-pointer"
                >
                  {options.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-gray-500 dark:text-gray-400">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </div>
              </div>

              <button
                onClick={() => onAnalyze(scope)}
                disabled={!hasItems}
                className={`w-full px-6 py-2.5 rounded-full font-semibold shadow-sm transition-all transform active:scale-95 flex items-center justify-center text-sm ${hasItems
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-emerald-600 dark:hover:bg-emerald-500'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                  }`}
              >
                Analyze Bioavailability
              </button>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex-1 flex flex-col items-center justify-center space-y-4">
            <div className="relative">
              <div className="animate-spin rounded-full h-12 w-12 border-4 border-emerald-100 dark:border-emerald-900 border-t-emerald-600 dark:border-t-emerald-400"></div>
            </div>
            <p className="text-emerald-600 dark:text-emerald-400 font-medium animate-pulse text-sm text-center">
              {loadingMessage}
            </p>
          </div>
        )}

        {analysis && !isLoading && (
          (() => {
            const grouped = analysis.absorptionNotes.reduce((acc: Record<string, any[]>, note) => {
              const key = note.mealName || 'Uncategorized';
              if (!acc[key]) acc[key] = [];
              acc[key].push(note);
              return acc;
            }, {});

            const impactStyles: Record<string, { chip: string; dot: string }> = {
              positive: { chip: 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400', dot: 'bg-emerald-500' },
              negative: { chip: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400', dot: 'bg-red-500' },
              warning: { chip: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400', dot: 'bg-amber-500' }
            };

            const stripMealPrefix = (text: string) => text.replace(/^\s*\[[^\]]+\]\s*/i, '');

            return (
              <div className="space-y-6 animate-fade-in pb-4">
                {/* Score Card */}
                <div className="flex items-center justify-between bg-gray-50 dark:bg-gray-700/50 p-4 rounded-xl border border-gray-100 dark:border-gray-700">
                  <div>
                    <span className="block text-gray-500 dark:text-gray-400 font-bold text-xs uppercase tracking-wider">
                      NET NUTRIENT SCORE {analysis.analysisScope && analysis.analysisScope !== 'Full Day' && `(${analysis.analysisScope})`}
                    </span>
                    <span className="text-xs text-gray-400 dark:text-gray-500">Bioavailability Efficiency</span>
                  </div>
                  <div
                    className="flex items-center justify-center w-12 h-12 rounded-full font-bold text-lg shadow-md ring-2 ring-white dark:ring-gray-600 text-gray-900"
                    style={{ backgroundColor: analysis.color || '#10b981' }}
                  >
                    {analysis.bioavailabilityScore}
                  </div>
                </div>

                {/* Main Analysis */}
                <div>
                  <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">Executive Summary</h3>
                  <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                    {analysis.summary}
                  </p>
                </div>

                {/* Absorption Notes */}
                <div>
                  <h3 className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">Absorption Optimization</h3>
                  <div className="space-y-4">
                    {Object.entries(grouped).map(([mealName, rawNotes]) => {
                      const notes = rawNotes as any[];
                      return (
                      <div key={mealName} className="space-y-2">
                        <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                          {mealName}
                        </div>
                        <ul className="space-y-2">
                          {notes.map((note: any, idx: number) => {
                            const styles = impactStyles[note.impact] || impactStyles.warning;
                            const cleanText = stripMealPrefix(note.text);
                            return (
                              <li key={`${mealName}-${idx}`} className="flex items-start text-sm text-gray-600 dark:text-gray-300">
                                <span className={`mt-0.5 mr-3 flex-shrink-0 w-2.5 h-2.5 rounded-full ${styles.dot}`}></span>
                                <span className="leading-snug mr-2">{cleanText}</span>
                                <span className={`ml-auto text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full ${styles.chip}`}>
                                  {note.impact}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
};

export default AIInsightPanel;
