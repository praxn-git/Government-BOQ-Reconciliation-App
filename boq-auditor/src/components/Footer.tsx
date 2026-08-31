import { useState } from "react";
import { Info, Mail, Scale, X, FileText } from "lucide-react";

export function Footer() {
    const [activeModal, setActiveModal] = useState<"about" | "contact" | "rules" | null>(null);

    return (
        <>
            <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 text-xs text-slate-500 dark:text-slate-400">
                <div className="max-w-[1540px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <p className="font-bold">© Owned by PRASUN MANDAL. 2026 GovBOQ Reconciler Engine.<br />Built for Civil Engineering Auditing.</p>
                    <div className="flex items-center gap-5 font-semibold text-slate-600 dark:text-slate-300">
                        <button
                            onClick={() => setActiveModal("about")}
                            className="hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1 cursor-pointer"
                        >
                            <Info className="w-3.5 h-3.5" /> About
                        </button>
                        <button
                            onClick={() => setActiveModal("rules")}
                            className="hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1 cursor-pointer"
                        >
                            <Scale className="w-3.5 h-3.5" /> CPWD/PWD Rate Rules
                        </button>
                        <button
                            onClick={() => setActiveModal("contact")}
                            className="hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1 cursor-pointer"
                        >
                            <Mail className="w-3.5 h-3.5" /> Contact Us
                        </button>
                    </div>
                </div>
            </footer>

            {/* Modal Backdrop */}
            {activeModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
                        <button
                            onClick={() => setActiveModal(null)}
                            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white border border-slate-200 dark:border-slate-800 cursor-pointer"
                        >
                            <X className="w-4 h-4" />
                        </button>

                        {/* Modal Content: About */}
                        {activeModal === "about" && (
                            <div className="space-y-4">
                                <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
                                    <Info className="w-6 h-6" />
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">About GovBOQ Reconciler</h2>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                    GovBOQ Reconciler is an engineering audit engine built in Rust and React to bridge the discrepancy gap between rough handwritten/draft field measurement sheets and official government Schedules of Rates (SOR/DSR).
                                </p>
                                <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                                    <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                                        <FileText className="w-4 h-4 text-blue-500" /> Multi-Pass Engine Highlights
                                    </div>
                                    <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                                        <li>Discards non-billable Measurement Book (L × B × D) arithmetic lines.</li>
                                        <li>Auto-rectifies units (converting field `nos` to canonical `cum`, `sqm`, `metre`, `kg`).</li>
                                        <li>Pre-scales exported `.xlsx` workbooks for standard A4 landscape/portrait tender printouts.</li>
                                    </ul>
                                </div>
                            </div>
                        )}

                        {/* Modal Content: Rate Rules */}
                        {activeModal === "rules" && (
                            <div className="space-y-4">
                                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                                    <Scale className="w-6 h-6" />
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">CPWD & State PWD Rate Analysis Rules</h2>
                                </div>
                                <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                                        <p className="font-bold text-slate-900 dark:text-white mb-1">1. Standard Cost Build-up Equation</p>
                                        <p className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                                            Rate = Basic Material + Labour (Mistry/Mazdoor) + Machinery (POC) + 15% CP & OH + GST
                                        </p>
                                        <p className="mt-1 text-slate-500 dark:text-slate-400 text-[11px]">
                                            Contractor's Profit (CP) & Overheads (OH) are fixed at 15% under CPWD DAR Vol 1 & 2.
                                        </p>
                                    </div>
                                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                                        <p className="font-bold text-slate-900 dark:text-white mb-1">2. Mixed Standard Precedence Rule</p>
                                        <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                                            In State-funded projects, State PWD SOR is binding. When an advanced or specialized item (e.g., retrofitting, structural glazing) is absent from the State SOR, the CPWD DSR catalogue is adopted with state lead/lift adjustments.
                                        </p>
                                    </div>
                                    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                                        <p className="font-bold text-slate-900 dark:text-white mb-1">3. Non-Schedule (NS) Item Derivation</p>
                                        <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                                            Any item not listed in either schedule requires 3 authentic local market quotations, analyzed from first principles using standard CPWD labour coefficients.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Modal Content: Contact Us */}
                        {activeModal === "contact" && (
                            <div className="space-y-4">
                                <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
                                    <Mail className="w-6 h-6" />
                                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">Contact & Technical Support</h2>
                                </div>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                    For inquiries regarding custom PWD SOR integrations, tender compliance formatting, or enterprise deployment:
                                </p>
                                <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                                    <div>
                                        <span className="text-slate-400 uppercase text-[10px] font-bold block">Developer</span>
                                        <span className="text-slate-800 dark:text-slate-200 font-bold">Prasun Mandal</span>
                                    </div>
                                    <div>
                                        <span className="text-slate-400 uppercase text-[10px] font-bold block">Email</span>
                                        <a href="mailto:praxn.works@gmail.com" className="text-slate-700 dark:text-slate-300 font-bold">praxn.works@gmail.com</a>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}