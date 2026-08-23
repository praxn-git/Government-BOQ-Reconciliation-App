import React from "react";
import { FileSpreadsheet, Landmark, Building2, Sun, Moon } from "lucide-react";

export type StandardType = "central" | "state";

interface HeaderProps {
    standard: StandardType;
    setStandard: (standard: StandardType) => void;
    isDarkMode: boolean;
    setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
}

export const Header: React.FC<HeaderProps> = ({
    standard,
    setStandard,
    isDarkMode,
    setIsDarkMode,
}) => {
    return (
        <header className="sticky top-0 z-50 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-3 sm:py-4">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-4">

                {/* Logo & Portal Identity */}
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-500/30 shrink-0">
                        <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white">
                                GovBOQ Auditor
                            </h1>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 uppercase tracking-wide">
                                v1.0
                            </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                            Government Schedule of Rates Reconciler
                        </p>
                    </div>
                </div>

                {/* Action Controls */}
                <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-4 w-full sm:w-auto">
                    {/* Format Selector: Central vs State */}
                    <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80 grow sm:grow-0">
                        <button
                            onClick={() => setStandard("central")}
                            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition ${standard === "central"
                                ? "bg-blue-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                        >
                            <Landmark className="w-3.5 h-3.5 shrink-0" />
                            <span>Central</span>
                        </button>
                        <button
                            onClick={() => setStandard("state")}
                            className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition ${standard === "state"
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                        >
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span>State</span>
                        </button>
                    </div>

                    {/* Dark Mode Switcher */}
                    <button
                        onClick={() => setIsDarkMode((prev) => !prev)}
                        aria-label="Toggle theme"
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0"
                    >
                        {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                    </button>
                </div>

            </div>
        </header>
    );
};