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
        <header className="sticky top-0 z-50 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md px-6 py-4">
            <div className="max-w-7xl mx-auto flex justify-between items-center">

                {/* Logo & Portal Identity */}
                <div className="flex items-center gap-4">
                    <div className="p-2.5 bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-500/30">
                        <FileSpreadsheet className="w-6 h-6" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                                GovBOQ Auditor
                            </h1>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 uppercase tracking-wide">
                                v1.0-Rust-Core
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Official Government Schedule of Rates Automated Reconciler
                        </p>
                    </div>
                </div>

                {/* Right Action Controls */}
                <div className="flex items-center gap-4">
                    {/* Format Selector: Central vs State */}
                    <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/80">
                        <button
                            onClick={() => setStandard("central")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${standard === "central"
                                ? "bg-blue-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                        >
                            <Landmark className="w-3.5 h-3.5" />
                            Central (CPWD/DSR)
                        </button>
                        <button
                            onClick={() => setStandard("state")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${standard === "state"
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                        >
                            <Building2 className="w-3.5 h-3.5" />
                            State (PWD SOR)
                        </button>
                    </div>

                    {/* Dark Mode Switcher */}
                    <button
                        onClick={() => setIsDarkMode((prev) => !prev)}
                        aria-label="Toggle theme"
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                        {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                    </button>
                </div>

            </div>
        </header>
    );
};