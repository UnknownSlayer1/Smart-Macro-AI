
import React from 'react';
import { NUTRIENT_COLORS } from '../constants';

interface MacroBarsProps {
  protein: { current: number; target: number };
  carbs: { current: number; target: number };
  fat: { current: number; target: number };
  onMacroClick: (macro: 'protein' | 'carbs' | 'fat') => void;
}

const ProgressBar: React.FC<{ label: string; current: number; target: number; color: string; unit: string; onClick: () => void }> = ({
  label,
  current,
  target,
  color,
  unit,
  onClick
}) => {
  const percentage = Math.min(100, (current / target) * 100);
  const displayPercentage = Math.round((current / target) * 100);

  return (
    <div className="mb-3 cursor-pointer group" onClick={onClick}>
      <div className="flex justify-between items-end mb-1">
        <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">{label}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400 font-medium">{displayPercentage}%</span>
        </div>
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{current.toFixed(1)} / {target}{unit}</span>
      </div>
      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2.5 overflow-hidden">
        <div
          className="h-2.5 rounded-full transition-all duration-700 ease-out"
          style={{ width: `${percentage}%`, backgroundColor: color }}
        ></div>
      </div>
    </div>
  );
};

const MacroBars: React.FC<MacroBarsProps> = ({ protein, carbs, fat, onMacroClick }) => {
  return (
    <div className="w-full space-y-2">
      <ProgressBar
        label="Protein"
        current={protein.current}
        target={protein.target}
        color={NUTRIENT_COLORS.protein}
        unit="g"
        onClick={() => onMacroClick('protein')}
      />
      <ProgressBar
        label="Carbs"
        current={carbs.current}
        target={carbs.target}
        color={NUTRIENT_COLORS.carbs}
        unit="g"
        onClick={() => onMacroClick('carbs')}
      />
      <ProgressBar
        label="Fat"
        current={fat.current}
        target={fat.target}
        color={NUTRIENT_COLORS.fat}
        unit="g"
        onClick={() => onMacroClick('fat')}
      />
    </div>
  );
};

export default MacroBars;
