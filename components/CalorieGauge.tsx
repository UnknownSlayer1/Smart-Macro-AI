
import React from 'react';
import { NUTRIENT_COLORS } from '../constants';

interface CalorieGaugeProps {
  consumed: number;
  target: number;
  remaining: number;
}

const CalorieGauge: React.FC<CalorieGaugeProps> = ({ consumed, target, remaining }) => {
  // Use a fixed coordinate system for the SVG to ensure consistent scaling
  const size = 200;
  const strokeWidth = 16; // Thicker stroke for visibility
  const center = size / 2;
  const radius = 85; // Large radius to fill the box
  const circumference = 2 * Math.PI * radius;
  
  const percentage = Math.min(100, Math.max(0, (consumed / target) * 100));
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center relative">
      {/* Increased container size from w-40 to w-56 for better visibility */}
      <div className="relative w-56 h-56">
        <svg
          className="w-full h-full transform -rotate-90"
          viewBox={`0 0 ${size} ${size}`}
        >
          {/* Background Ring */}
          <circle
            className="text-gray-200 dark:text-gray-700"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            fill="transparent"
            r={radius}
            cx={center}
            cy={center}
          />
          {/* Progress Ring */}
          <circle
            stroke={NUTRIENT_COLORS.calories}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${circumference}`}
            style={{ strokeDashoffset }}
            strokeLinecap="round"
            fill="transparent"
            r={radius}
            cx={center}
            cy={center}
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute top-0 left-0 w-full h-full flex flex-col items-center justify-center text-gray-700 dark:text-gray-100">
           {/* Increased font size */}
           <span className="text-4xl font-bold tracking-tight">{remaining}</span>
           <span className="text-xs uppercase text-gray-400 dark:text-gray-400 font-semibold mt-1">Remaining</span>
        </div>
      </div>
      <div className="flex justify-center w-full px-4 mt-2 text-sm text-gray-500 dark:text-gray-400">
          <div className="flex flex-col items-center">
              <span className="text-xs">Consumed</span>
              <span className="font-semibold">{consumed}</span>
          </div>
      </div>
    </div>
  );
};

export default CalorieGauge;
