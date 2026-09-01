import { useState } from "react";
import { Terminal, X } from "lucide-react";

interface OCRDebugLine {
    lineNumber?: number;
    line_number?: number;
    rawText?: string;
    raw_text?: string;
    charCount?: number;
    char_count?: number;
    detectedCodes?: string[];
    detected_codes?: string[];
    detectedNumbers?: number[];
    detected_numbers?: number[];
    detectedUnits?: string[];
    detected_units?: string[];
}

interface OCRDebugResponse {
    totalRawLines?: number;
    total_raw_lines?: number;
    fullRawText?: string;
    full_raw_text?: string;
    lineBreakdown?: OCRDebugLine[];
    line_breakdown?: OCRDebugLine[];
}

export function OcrInspectorModal({ draftFile }: { draftFile?: File }) {
    const [isOpen, setIsOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [debugData, setDebugData] = useState<OCRDebugResponse | null>(null);

    const fetchBreakdown = async () => {
        if (!draftFile) {
            alert("Please upload a draft image or document first.");
            return;
        }
        setIsOpen(true);
        setLoading(true);

        try {
            const formData = new FormData();
            formData.append("draft_file", draftFile);

            const res = await fetch("http://127.0.0.1:8000/api/v1/debug-ocr", {
                method: "POST",
                body: formData,
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(errText || `Server returned ${res.status}`);
            }
            const data: OCRDebugResponse = await res.json();
            setDebugData(data);
        } catch (e: any) {
            alert(`OCR breakdown error: ${e.message}`);
            setIsOpen(false);
        } finally {
            setLoading(false);
        }
    };

    const lines = debugData?.lineBreakdown || debugData?.line_breakdown || [];

    return (
        <>
            <button
                type="button"
                onClick={fetchBreakdown}
                disabled={!draftFile}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shadow-xs"
            >
                <Terminal className="w-4 h-4 text-blue-500" />
                Inspect OCR Breakdown
            </button>

            {isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
                    <div className="bg-slate-900 border border-slate-800 text-slate-200 rounded-2xl max-w-4xl w-full p-6 shadow-2xl relative max-h-[85vh] flex flex-col">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                            <div className="flex items-center gap-2">
                                <Terminal className="w-5 h-5 text-blue-400" />
                                <h2 className="text-sm font-bold text-white font-mono">
                                    Tesseract Raw OCR Stream Breakdown
                                </h2>
                            </div>
                            <button
                                onClick={() => setIsOpen(false)}
                                className="p-1 text-slate-400 hover:text-white rounded-md border border-slate-800 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto mt-4 font-mono text-xs space-y-2">
                            {loading ? (
                                <div className="text-center py-10 text-slate-400 animate-pulse">
                                    Extracting raw OCR tokens from Tesseract...
                                </div>
                            ) : lines.length > 0 ? (
                                <div className="divide-y divide-slate-800/80">
                                    {lines.map((item, index) => {
                                        const lineNo = item.lineNumber ?? item.line_number ?? index + 1;
                                        const text = item.rawText ?? item.raw_text ?? "";
                                        const codes = item.detectedCodes ?? item.detected_codes ?? [];
                                        const units = item.detectedUnits ?? item.detected_units ?? [];
                                        const numbers = item.detectedNumbers ?? item.detected_numbers ?? [];

                                        return (
                                            <div
                                                key={lineNo}
                                                className="py-2.5 flex items-start gap-3 hover:bg-slate-800/40 px-2 rounded"
                                            >
                                                <span className="text-slate-500 w-8 text-right shrink-0 select-none">
                                                    {lineNo}
                                                </span>
                                                <div className="flex-1 space-y-1">
                                                    <p className="text-slate-100 break-words">{text}</p>
                                                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                                                        {codes.length > 0 && (
                                                            <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-300 rounded border border-blue-500/30">
                                                                Codes: {codes.join(", ")}
                                                            </span>
                                                        )}
                                                        {units.length > 0 && (
                                                            <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30">
                                                                Units: {units.join(", ")}
                                                            </span>
                                                        )}
                                                        {numbers.length > 0 && (
                                                            <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded border border-amber-500/30">
                                                                Numbers: {numbers.join(", ")}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="text-center py-10 text-slate-500">
                                    No OCR lines returned. Check if the image contains readable text.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}