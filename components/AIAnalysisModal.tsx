
import React from 'react';
import AIInsightPanel from './AIInsightPanel';
import { AIAnalysisResult } from '../types';

interface AIAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  analysis: AIAnalysisResult | null;
  isLoading: boolean;
  onAnalyze: (scope: string) => void;
  hasItems: boolean;
  error?: string | null;
  defaultScope: string;
}

const AIAnalysisModal: React.FC<AIAnalysisModalProps> = ({ isOpen, onClose, analysis, isLoading, onAnalyze, hasItems, error, defaultScope }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in">
        <div className="w-full max-w-lg h-full max-h-[85vh] relative">
            <button 
                onClick={onClose}
                className="absolute -top-10 right-0 md:-right-10 text-white hover:text-gray-300 transition-colors"
            >
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <AIInsightPanel 
                analysis={analysis} 
                isLoading={isLoading} 
                onAnalyze={onAnalyze} 
                hasItems={hasItems} 
                error={error}
                defaultScope={defaultScope}
            />
        </div>
    </div>
  );
};

export default AIAnalysisModal;
