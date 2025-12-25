
import React, { useState, useRef, useEffect } from 'react';

interface HeaderProps {
    isDarkMode: boolean;
    toggleTheme: () => void;
    onLogout: () => void;
    userEmail: string;
}

const Header: React.FC<HeaderProps> = ({ isDarkMode, toggleTheme, onLogout, userEmail }) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
          if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
              setIsProfileOpen(false);
          }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initial = userEmail ? userEmail.charAt(0).toUpperCase() : 'U';

  return (
    <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40 shadow-sm transition-colors duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <div className="flex-shrink-0 flex items-center">
                 <svg className="w-8 h-8 text-emerald-500 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                 <span className="font-bold text-xl text-gray-800 dark:text-gray-100 tracking-tight">Smart Macro AI</span>
              </div>
            </div>
            <div className="flex items-center space-x-4">
               {/* Dark Mode Toggle */}
               <button 
                  onClick={toggleTheme}
                  className="p-2 rounded-full text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 bg-gray-100 dark:bg-gray-700 transition-colors"
               >
                 {isDarkMode ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
                 ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
                 )}
               </button>

               <div className="relative" ref={profileRef}>
                 <button 
                    onClick={() => setIsProfileOpen(!isProfileOpen)}
                    className="focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 rounded-full"
                 >
                    <div className="h-9 w-9 rounded-full bg-emerald-100 dark:bg-emerald-900 flex items-center justify-center text-emerald-800 dark:text-emerald-300 font-bold text-sm border border-emerald-200 dark:border-emerald-700 hover:opacity-90 transition-opacity cursor-pointer">
                      {initial}
                    </div>
                 </button>
                 
                 {/* Profile Dropdown */}
                 {isProfileOpen && (
                    <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-xl py-1 ring-1 ring-black ring-opacity-5 border border-gray-100 dark:border-gray-700 animate-fade-in z-50">
                        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                            <p className="text-sm text-gray-500 dark:text-gray-400">Signed in as</p>
                            <p className="text-sm font-bold text-gray-900 dark:text-white truncate" title={userEmail || 'User'}>{userEmail || 'User'}</p>
                        </div>
                        <div className="py-1">
                            <button 
                                onClick={onLogout}
                                className="block w-full text-left px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                            >
                                Sign out
                            </button>
                        </div>
                    </div>
                 )}
               </div>
            </div>
          </div>
        </div>
      </header>
  );
};

export default Header;
