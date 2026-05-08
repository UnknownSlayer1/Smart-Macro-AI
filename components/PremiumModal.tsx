import React from 'react';
import { CheckoutButton } from './CheckoutButton';

interface PremiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName: string;
}

const PremiumModal: React.FC<PremiumModalProps> = ({ isOpen, onClose, featureName }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-md p-6 border border-gray-100 dark:border-gray-700 animate-fade-in relative text-center">
        <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
        <div className="w-16 h-16 bg-gradient-to-br from-yellow-100 to-yellow-200 dark:from-yellow-900/30 dark:to-yellow-800/30 rounded-full flex items-center justify-center mx-auto mb-4 border border-yellow-300/50 dark:border-yellow-700/50 shadow-inner">
          <svg className="w-8 h-8 text-yellow-600 dark:text-yellow-400 drop-shadow-sm" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
        </div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">SmartMacro Premium</h3>
        <p className="text-gray-600 dark:text-gray-300 mb-6 text-sm">
          {featureName} is a premium feature. Invest in your health by upgrading to SmartMacro Premium to unlock advanced AI insights and full micronutrient tracking! Don't leave your progress to chance. Take control of your health journey today.
        </p>
        <CheckoutButton
          buttonText="Unlock Premium"
          className="w-full"
        />
      </div>
    </div>
  );
};

export default PremiumModal;
