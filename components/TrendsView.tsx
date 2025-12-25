import React from 'react';

const TrendsView: React.FC = () => {
    // Mock Data for the last 7 days
    const history = [
        { day: 'Mon', calories: 2100, protein: 140, carbs: 220, fat: 65, weight: 175.0 },
        { day: 'Tue', calories: 1950, protein: 135, carbs: 180, fat: 70, weight: 174.8 },
        { day: 'Wed', calories: 2300, protein: 160, carbs: 240, fat: 80, weight: 174.6 },
        { day: 'Thu', calories: 2050, protein: 145, carbs: 210, fat: 60, weight: 174.5 },
        { day: 'Fri', calories: 1800, protein: 120, carbs: 150, fat: 55, weight: 174.2 },
        { day: 'Sat', calories: 2600, protein: 130, carbs: 300, fat: 90, weight: 175.5 }, // Cheat day
        { day: 'Sun', calories: 2150, protein: 150, carbs: 200, fat: 75, weight: 175.0 },
    ];
    const targetCalories = 2200;

    return (
        <div className="space-y-8 animate-fade-in">
            {/* Calorie Trend Chart */}
            <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">Calorie Intake & Targets</h3>
                    <span className="text-sm text-gray-500 dark:text-gray-400">Last 7 Days</span>
                </div>
                
                <div className="h-64 flex items-end justify-between space-x-2 md:space-x-4 px-2">
                    {history.map((day, idx) => {
                        const height = Math.min(100, (day.calories / 3000) * 100);
                        const isOver = day.calories > targetCalories;
                        return (
                            <div key={idx} className="flex-1 flex flex-col items-center group relative">
                                <div className="relative w-full flex justify-center items-end h-full bg-gray-50 dark:bg-gray-700/50 rounded-t-md overflow-hidden">
                                     {/* Target Line marker (approximate) */}
                                     <div className="absolute w-full border-t border-dashed border-gray-300 dark:border-gray-600" style={{ bottom: `${(targetCalories/3000)*100}%` }}></div>
                                     
                                     <div 
                                        style={{ height: `${height}%` }} 
                                        className={`w-full max-w-[30px] md:max-w-[50px] rounded-t-sm transition-all duration-700 ease-in-out ${isOver ? 'bg-red-400 dark:bg-red-500' : 'bg-emerald-400 dark:bg-emerald-500'} group-hover:opacity-90`}
                                     ></div>
                                     
                                     {/* Tooltip */}
                                     <div className="absolute bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-10">
                                         <div className="bg-gray-800 dark:bg-gray-700 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap">
                                            {day.calories} kcal
                                         </div>
                                     </div>
                                </div>
                                <span className="mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">{day.day}</span>
                            </div>
                        )
                    })}
                </div>
                
                <div className="mt-6 pt-4 border-t border-gray-100 dark:border-gray-700 flex justify-between items-center text-sm text-gray-600 dark:text-gray-400">
                   <div className="flex items-center space-x-2">
                       <span className="w-3 h-3 bg-emerald-400 rounded-sm"></span>
                       <span>Under Target</span>
                   </div>
                   <div className="flex items-center space-x-2">
                       <span className="w-3 h-3 bg-red-400 rounded-sm"></span>
                       <span>Over Target</span>
                   </div>
                   <div className="font-medium">
                       Avg: {Math.round(history.reduce((a,b) => a + b.calories, 0) / 7)} kcal
                   </div>
                </div>
            </div>

            {/* Macro Averages Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col items-center justify-center">
                     <h4 className="font-semibold text-gray-500 dark:text-gray-400 uppercase text-xs tracking-wider mb-2">Avg. Protein</h4>
                     <div className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                        {Math.round(history.reduce((a,b) => a + b.protein, 0) / 7)}g
                     </div>
                </div>
                <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col items-center justify-center">
                     <h4 className="font-semibold text-gray-500 dark:text-gray-400 uppercase text-xs tracking-wider mb-2">Avg. Carbs</h4>
                     <div className="text-3xl font-bold text-blue-600 dark:text-blue-400">
                        {Math.round(history.reduce((a,b) => a + b.carbs, 0) / 7)}g
                     </div>
                </div>
                <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col items-center justify-center">
                     <h4 className="font-semibold text-gray-500 dark:text-gray-400 uppercase text-xs tracking-wider mb-2">Avg. Fat</h4>
                     <div className="text-3xl font-bold text-red-600 dark:text-red-400">
                        {Math.round(history.reduce((a,b) => a + b.fat, 0) / 7)}g
                     </div>
                </div>
            </div>

            {/* Weight Trend (Simulated) */}
            <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700">
                <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100 mb-4">Weight Trend</h3>
                <div className="relative h-48 w-full border-l border-b border-gray-200 dark:border-gray-700">
                     <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
                         <polyline 
                            fill="none" 
                            stroke="#8b5cf6" 
                            strokeWidth="3"
                            points={history.map((d, i) => {
                                // Normalize weight between 170 and 180 for the graph
                                const x = (i / (history.length - 1)) * 100;
                                const y = 100 - ((d.weight - 170) / 10) * 100; 
                                return `${x}%,${y}%`
                            }).join(' ')}
                         />
                     </svg>
                     <div className="absolute top-0 right-0 p-2 bg-purple-50 dark:bg-purple-900/30 rounded text-purple-700 dark:text-purple-300 text-xs font-bold">
                         Current: {history[history.length-1].weight} lbs
                     </div>
                </div>
                <div className="flex justify-between mt-2 text-xs text-gray-400 dark:text-gray-500">
                    {history.map((d,i) => <span key={i}>{d.day}</span>)}
                </div>
            </div>
        </div>
    );
};

export default TrendsView;
