import React from "react";
import { ShieldCheck, Cpu, FileText, HelpCircle } from "lucide-react";

export const Footer: React.FC = () => {
    return (
        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 mt-auto py-6 px-6 text-xs text-slate-500 dark:text-slate-400">
            <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">

                {/* Security & Compliance */}
                <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Compliant with CPWD Works Manual & State PWD Verification Standards</span>
                </div>

                {/* System Architecture */}
                <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-blue-500" />
                    <span>Engine: <strong>Rust (Axum + Calamine)</strong></span>
                    <span>•</span>
                    <span>Client: <strong>React + Vite</strong></span>
                </div>

                {/* Links */}
                <div className="flex items-center gap-4">
                    <a href="#rules" className="hover:text-slate-900 dark:hover:text-slate-200 flex items-center gap-1 transition">
                        <FileText className="w-3.5 h-3.5" /> Rate Rules
                    </a>
                    <a href="#help" className="hover:text-slate-900 dark:hover:text-slate-200 flex items-center gap-1 transition">
                        <HelpCircle className="w-3.5 h-3.5" /> Documentation
                    </a>
                </div>

            </div>
        </footer>
    );
};