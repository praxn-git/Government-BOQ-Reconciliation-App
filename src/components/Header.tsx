import { forwardRef } from "react";
import { FileSpreadsheet, Landmark, Building2 } from "lucide-react";

export type StandardType = "central" | "state";

interface HeaderProps {
    standard: StandardType;
    onStandardChange: (standard: StandardType) => void;
}

export const Header = forwardRef<HTMLElement, HeaderProps>(({ standard, onStandardChange }, ref) => {
    return (
        <header
            ref={ref}
            data-animate="header"
            className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-50"
        >
            <div className="max-w-7xl mx-auto px-6 h-18 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-600/20 border border-blue-500/30 rounded-xl">
                        <FileSpreadsheet className="w-6 h-6 text-blue-400" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="font-black text-lg tracking-tight text-white">GovBOQ Reconciler</span>
                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                                MVP v0.1
                            </span>
                        </div>
                        <p className="text-xs text-slate-400 hidden sm:block">
                            Automated Schedule of Rates Verification & Rectification Engine
                        </p>
                    </div>
                </div>

                {/* Standard Portal Selector */}
                <div className="flex bg-slate-800/80 p-1 rounded-xl border border-slate-700">
                    <button
                        onClick={() => onStandardChange("central")}
                        className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${standard === "central"
                            ? "bg-blue-600 text-white shadow"
                            : "text-slate-400 hover:text-white"
                            }`}
                    >
                        <Landmark className="w-3.5 h-3.5" />
                        Central (CPWD / DSR)
                    </button>
                    <button
                        onClick={() => onStandardChange("state")}
                        className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${standard === "state"
                            ? "bg-emerald-600 text-white shadow"
                            : "text-slate-400 hover:text-white"
                            }`}
                    >
                        <Building2 className="w-3.5 h-3.5" />
                        State (PWD SOR)
                    </button>
                </div>
            </div>
        </header>
    );
});

Header.displayName = "Header";