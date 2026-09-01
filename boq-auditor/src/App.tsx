import { useState, useEffect } from "react";
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  Download,
  RefreshCw,
  Trash2,
  Plus,
  Edit2,
  CheckSquare,
  Square,
  Layers,
} from "lucide-react";
import { Header, type LanguageType, translations } from "./components/Header";
import { Footer } from "./components/Footer";
import { OcrInspectorModal } from "./components/OcrInspectorModal";

export type StandardType = "central" | "state" | "mixed";
export type AuditStatus =
  | "VERIFIED"
  | "RATE_RECTIFIED"
  | "UNIT_RECTIFIED"
  | "RATE_AND_UNIT_RECTIFIED"
  | "UNIT_MISMATCH"
  | "NON_SCHEDULE_EXCEPTION";

export interface BOQRow {
  id: string;
  itemCode: string;
  pageNo?: string;
  description: string;
  unit: string;
  draftUnit?: string;
  masterUnit?: string;
  quantity: number;
  draftRate: number;
  officialRate?: number;
  draftAmount: number;
  rectifiedAmount: number;
  status: AuditStatus;
  matchPass?: string;
  userDecision?: "KEEP" | "DISCARD";
}

const API_BASE_URL = "http://127.0.0.1:8000";

function numberToIndianWords(num: number): string {
  const intPart = Math.round(num);
  if (intPart <= 0) return "INR Zero Only";

  const units = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  function convertBelowThousand(n: number): string {
    let res = "";
    const hundred = Math.floor(n / 100);
    const rem = n % 100;

    if (hundred > 0) res += `${units[hundred]} Hundred `;

    if (rem > 0) {
      if (rem < 20) {
        res += units[rem];
      } else {
        res += tens[Math.floor(rem / 10)];
        if (rem % 10 > 0) res += ` ${units[rem % 10]}`;
      }
    }
    return res.trim();
  }

  let n = intPart;
  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) parts.push(`${convertBelowThousand(crore)} Crore`);

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) parts.push(`${convertBelowThousand(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${convertBelowThousand(thousand)} Thousand`);

  if (n > 0) parts.push(convertBelowThousand(n));

  return `INR ${parts.join(" ")} Only`;
}

export default function App() {
  const [standard, setStandard] = useState<StandardType>("central");
  const [language, setLanguage] = useState<LanguageType>("en");
  const [masterFiles, setMasterFiles] = useState<File[]>([]);
  const [draftFiles, setDraftFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [results, setResults] = useState<BOQRow[] | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const t = translations[language];

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem("theme");
      if (savedTheme) return savedTheme === "dark";
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [isDarkMode]);

  const handleRunAudit = async () => {
    if (masterFiles.length === 0 || draftFiles.length === 0) {
      alert(language === "bn" ? "দয়া করে মাস্টার SOR এবং ড্রাফট ফাইল দুটিই নির্বাচন করুন।" : language === "hi" ? "कृपया मास्टर SOR और ड्राफ्ट फ़ाइल दोनों चुनें।" : "Please select both Master SOR and Draft files.");
      return;
    }

    setIsProcessing(true);
    setSelectedIds([]);
    try {
      const formData = new FormData();
      formData.append("standard", standard);

      masterFiles.forEach((file) => formData.append("master_file", file));
      draftFiles.forEach((file) => formData.append("draft_file", file));

      const response = await fetch(`${API_BASE_URL}/api/v1/audit`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Server returned ${response.status}: ${errorText}`);
      }

      const data: BOQRow[] = await response.json();
      setResults(data);
    } catch (err: any) {
      alert(`Audit Execution Failed: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const isNonScheduleItem = (row: BOQRow) => {
    return (
      row.status === "NON_SCHEDULE_EXCEPTION" ||
      row.itemCode.toUpperCase().startsWith("ITEM-") ||
      row.itemCode.toUpperCase().startsWith("NS-")
    );
  };

  const handleSelectAllNS = () => {
    if (!results) return;
    const nsIds = results.filter(isNonScheduleItem).map((r) => r.id);

    const allNSSelected = nsIds.length > 0 && nsIds.every((id) => selectedIds.includes(id));
    if (allNSSelected) {
      setSelectedIds((prev) => prev.filter((id) => !nsIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...nsIds])));
    }
  };

  const handleSelectAll = () => {
    if (!results) return;
    if (selectedIds.length === results.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(results.map((r) => r.id));
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDeleteSelected = () => {
    if (!results || selectedIds.length === 0) return;
    setResults((prev) => prev!.filter((row) => !selectedIds.includes(row.id)));
    setSelectedIds([]);
  };

  const handleDeleteSingle = (id: string) => {
    setResults((prev) => (prev ? prev.filter((row) => row.id !== id) : null));
    setSelectedIds((prev) => prev.filter((itemId) => itemId !== id));
  };

  const handleCellUpdate = (id: string, field: keyof BOQRow, value: any) => {
    if (!results) return;
    setResults((prev) =>
      prev!.map((row) => {
        if (row.id === id) {
          const updated = { ...row, [field]: value };
          const qty = field === "quantity" ? parseFloat(value) || 0 : row.quantity;
          const rate =
            field === "officialRate" || field === "draftRate"
              ? parseFloat(value) || 0
              : row.officialRate ?? row.draftRate;
          updated.rectifiedAmount = Math.round(qty * rate * 100) / 100;
          return updated;
        }
        return row;
      })
    );
  };

  const handleAddNewItem = () => {
    const newItem: BOQRow = {
      id: `manual-${Date.now()}`,
      itemCode: `MANUAL-${(results?.length || 0) + 1}`,
      pageNo: "N/A",
      description: "Custom Billable Item",
      unit: "nos",
      quantity: 1,
      draftRate: 0,
      officialRate: 0,
      draftAmount: 0,
      rectifiedAmount: 0,
      status: "NON_SCHEDULE_EXCEPTION",
      userDecision: "KEEP",
    };
    setResults((prev) => (prev ? [...prev, newItem] : [newItem]));
    setEditingRowId(newItem.id);
  };

  const handleExportReconciled = async () => {
    if (!results || results.length === 0) return;

    const activeItems = results.filter(
      (row) => row.status !== "NON_SCHEDULE_EXCEPTION" || row.userDecision !== "DISCARD"
    );

    setIsExporting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ standard, items: activeItems }),
      });

      if (!response.ok) throw new Error("Failed to generate official Excel export.");

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `GovBOQ_Reconciled_${standard.toUpperCase()}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      alert(`Export Error: ${err.message}`);
    } finally {
      setIsExporting(false);
    }
  };

  const totalDraftValue = results
    ? results.reduce((acc, row) => acc + row.draftAmount, 0)
    : 0;

  const totalRectifiedValue = results
    ? results
      .filter((row) => row.status !== "NON_SCHEDULE_EXCEPTION" || row.userDecision === "KEEP")
      .reduce((acc, row) => acc + row.rectifiedAmount, 0)
    : 0;

  const nonScheduleCount = results ? results.filter(isNonScheduleItem).length : 0;
  const nsSelectedCount = results
    ? results.filter((r) => isNonScheduleItem(r) && selectedIds.includes(r.id)).length
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      <Header
        language={language}
        setLanguage={setLanguage}
        isDarkMode={isDarkMode}
        setIsDarkMode={setIsDarkMode}
      />

      <main className="flex-1 max-w-[1540px] w-full mx-auto p-4 sm:p-6 space-y-5">
        {/* Standard Selector (Central / State / Mixed) */}
        <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {t.selectStandard}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setStandard("central")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${standard === "central"
                ? "bg-blue-600 text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
            >
              {t.stdCentral}
            </button>
            <button
              onClick={() => setStandard("state")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${standard === "state"
                ? "bg-blue-600 text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
            >
              {t.stdState}
            </button>
            <button
              onClick={() => setStandard("mixed")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${standard === "mixed"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
            >
              {t.stdMixed}
            </button>
          </div>
        </div>

        {/* Upload Panels */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-blue-500 bg-white dark:bg-slate-900/40 rounded-xl p-5 text-center transition shadow-xs">
            <input
              type="file"
              id="master-upload"
              multiple
              className="hidden"
              accept=".xlsx,.xlsm,.xls,.pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setMasterFiles(Array.from(e.target.files || []))}
            />
            <label htmlFor="master-upload" className="cursor-pointer flex flex-col items-center">
              <Upload className="w-7 h-7 text-blue-600 dark:text-blue-400 mb-1.5" />
              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                {t.masterUpload}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.masterSub}
              </span>
              {masterFiles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1 justify-center">
                  {masterFiles.map((f, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-[11px] rounded-full truncate max-w-[220px]"
                    >
                      {f.name}
                    </span>
                  ))}
                </div>
              )}
            </label>
          </div>

          <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-amber-500 bg-white dark:bg-slate-900/40 rounded-xl p-5 text-center transition shadow-xs">
            <input
              type="file"
              id="draft-upload"
              multiple
              className="hidden"
              accept=".xlsx,.xlsm,.xls,.pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setDraftFiles(Array.from(e.target.files || []))}
            />
            <label htmlFor="draft-upload" className="cursor-pointer flex flex-col items-center">
              <Upload className="w-7 h-7 text-amber-600 dark:text-amber-400 mb-1.5" />
              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                {t.draftUpload}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.draftSub}
              </span>
              {draftFiles.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1 justify-center">
                  {draftFiles.map((f, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] rounded-full truncate max-w-[220px]"
                    >
                      {f.name}
                    </span>
                  ))}
                </div>
              )}
            </label>
          </div>
        </div>

        {/* Action Button & Debug Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: OCR Live Diagnostic Inspector */}
          <div>
            <OcrInspectorModal draftFile={draftFiles[0]} />
          </div>

          {/* Right: Main Reconciler Trigger */}
          <button
            onClick={handleRunAudit}
            disabled={isProcessing || masterFiles.length === 0 || draftFiles.length === 0}
            className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white px-5 py-2.5 rounded-xl font-bold transition shadow-md text-sm cursor-pointer"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                {t.auditing}
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {t.runAudit}
              </>
            )}
          </button>
        </div>

        {/* Results Workspace */}
        {results && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {t.fieldTotal}
                </span>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  ₹{totalDraftValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {t.reconciledTotal}
                </span>
                <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  ₹{totalRectifiedValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  {t.nsItems}
                </span>
                <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {nonScheduleCount}
                </p>
              </div>
            </div>

            {/* Smart Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-100 dark:bg-slate-900/70 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleSelectAllNS}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 text-amber-800 dark:text-amber-300 transition shadow-xs cursor-pointer"
                >
                  {nsSelectedCount === nonScheduleCount && nonScheduleCount > 0 ? (
                    <CheckSquare className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  {t.selectNS} ({nonScheduleCount})
                </button>

                <button
                  onClick={handleSelectAll}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 transition cursor-pointer"
                >
                  {selectedIds.length === results.length && results.length > 0 ? (
                    <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  {selectedIds.length === results.length && results.length > 0
                    ? t.deselectAll
                    : `${t.selectAll} (${results.length})`}
                </button>

                {selectedIds.length > 0 && (
                  <button
                    onClick={handleDeleteSelected}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white transition shadow-xs cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.deleteSelected} ({selectedIds.length})
                  </button>
                )}
              </div>

              <button
                onClick={handleAddNewItem}
                className="flex items-center gap-1.5 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-slate-800 dark:text-slate-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {t.addItem}
              </button>
            </div>

            {/* Reconciled Schedule Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900/50 shadow-xs">
              <div className="overflow-x-auto max-h-[70vh]">
                <table className="w-full table-fixed text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-10 shadow-xs">
                    <tr className="bg-sky-800 dark:bg-sky-950 text-white font-semibold uppercase tracking-wider">
                      <th className="p-2.5 text-center w-[36px]">#</th>
                      <th className="p-2.5 text-center w-[44px]">Sl.</th>
                      <th className="p-2.5 text-left w-[36%]">Item Description</th>
                      <th className="p-2.5 text-center w-[96px]">Item Code</th>
                      <th className="p-2.5 text-center w-[64px]">Qty</th>
                      <th className="p-2.5 text-center w-[84px]">Units</th>
                      <th className="p-2.5 text-right w-[112px]">Rate (₹)</th>
                      <th className="p-2.5 text-right w-[108px]">Total (₹)</th>
                      <th className="p-2.5 text-left w-[19%]">Amount in Words</th>
                      <th className="p-2.5 text-center w-[124px]">Status</th>
                      <th className="p-2.5 text-center w-[76px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {results.map((row, idx) => {
                      const isEditing = editingRowId === row.id;
                      const isSelected = selectedIds.includes(row.id);
                      const effectiveRate = row.officialRate ?? row.draftRate;
                      const lineTotal = Math.round(row.quantity * effectiveRate * 100) / 100;
                      const amountInWords = numberToIndianWords(lineTotal);
                      const isRateFixed = row.status === "RATE_RECTIFIED" || row.status === "RATE_AND_UNIT_RECTIFIED";
                      const isUnitFixed = row.status === "UNIT_RECTIFIED" || row.status === "RATE_AND_UNIT_RECTIFIED";

                      return (
                        <tr
                          key={row.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${isSelected ? "bg-blue-50/70 dark:bg-blue-950/30" : ""
                            }`}
                        >
                          <td className="p-2 text-center align-middle">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelect(row.id)}
                              className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                            />
                          </td>

                          <td className="p-2 text-center font-medium text-slate-500 align-middle">
                            {idx + 1}
                          </td>

                          <td className="p-2.5 align-middle">
                            {isEditing ? (
                              <textarea
                                value={row.description}
                                onChange={(e) =>
                                  handleCellUpdate(row.id, "description", e.target.value)
                                }
                                className="w-full border border-blue-500 rounded px-2 py-1 bg-white dark:bg-slate-800 text-xs min-h-[52px]"
                                rows={2}
                              />
                            ) : (
                              <p className="text-slate-800 dark:text-slate-200 leading-snug break-words">
                                {row.description}
                              </p>
                            )}
                          </td>

                          <td className="p-2 text-center font-mono font-semibold text-blue-600 dark:text-blue-400 align-middle truncate">
                            {isEditing ? (
                              <input
                                type="text"
                                value={row.itemCode}
                                onChange={(e) =>
                                  handleCellUpdate(row.id, "itemCode", e.target.value)
                                }
                                className="border border-blue-500 rounded px-1 py-0.5 bg-white dark:bg-slate-800 text-xs w-full text-center"
                              />
                            ) : (
                              row.itemCode
                            )}
                          </td>

                          <td className="p-2 text-center font-medium align-middle">
                            {isEditing ? (
                              <input
                                type="number"
                                value={row.quantity}
                                onChange={(e) =>
                                  handleCellUpdate(row.id, "quantity", e.target.value)
                                }
                                className="border border-blue-500 rounded px-1 py-0.5 bg-white dark:bg-slate-800 text-xs w-full text-center"
                              />
                            ) : (
                              row.quantity
                            )}
                          </td>

                          <td className="p-2 text-center align-middle">
                            {isEditing ? (
                              <input
                                type="text"
                                value={row.unit}
                                onChange={(e) =>
                                  handleCellUpdate(row.id, "unit", e.target.value)
                                }
                                className="border border-blue-500 rounded px-1 py-0.5 bg-white dark:bg-slate-800 text-xs w-full text-center"
                              />
                            ) : isUnitFixed && row.draftUnit ? (
                              <div className="flex flex-col items-center leading-tight">
                                <span className="font-bold text-emerald-700 dark:text-emerald-400 uppercase">
                                  {row.unit}
                                </span>
                                <span className="text-[10px] text-rose-600 dark:text-rose-400 line-through opacity-85 font-semibold">
                                  Draft: {row.draftUnit}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                {row.unit}
                              </span>
                            )}
                          </td>

                          <td className="p-2 text-right align-middle">
                            {isEditing ? (
                              <input
                                type="number"
                                value={effectiveRate}
                                onChange={(e) =>
                                  handleCellUpdate(row.id, "officialRate", e.target.value)
                                }
                                className="border border-blue-500 rounded px-1 py-0.5 bg-white dark:bg-slate-800 text-xs w-full text-right"
                              />
                            ) : isRateFixed ? (
                              <div className="flex flex-col items-end leading-tight">
                                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                                  ₹{effectiveRate.toFixed(2)}
                                </span>
                                <span className="text-[10px] text-amber-600 dark:text-amber-400 line-through opacity-85">
                                  Draft: ₹{row.draftRate.toFixed(2)}
                                </span>
                              </div>
                            ) : (
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                ₹{effectiveRate.toFixed(2)}
                              </span>
                            )}
                          </td>

                          <td className="p-2 text-right font-bold text-slate-900 dark:text-slate-100 align-middle">
                            ₹{lineTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>

                          <td className="p-2 text-slate-500 dark:text-slate-400 text-[11px] leading-tight italic align-middle break-words">
                            {amountInWords}
                          </td>

                          <td className="p-2 text-center align-middle">
                            {row.status === "VERIFIED" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" /> Verified
                              </span>
                            )}
                            {(row.status === "RATE_RECTIFIED" || row.status === "UNIT_RECTIFIED" || row.status === "RATE_AND_UNIT_RECTIFIED") && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-100 dark:bg-amber-500/10 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-600/30">
                                <AlertTriangle className="w-3 h-3" /> Auto-Fixed
                              </span>
                            )}
                            {row.status === "NON_SCHEDULE_EXCEPTION" && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-purple-100 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400">
                                Non-Schedule
                              </span>
                            )}
                          </td>

                          <td className="p-2 text-center align-middle">
                            <div className="flex justify-center items-center gap-1">
                              <button
                                onClick={() => setEditingRowId(isEditing ? null : row.id)}
                                className={`p-1 rounded border transition cursor-pointer ${isEditing
                                  ? "bg-blue-600 text-white border-blue-500"
                                  : "border-slate-300 dark:border-slate-700 text-slate-500 hover:border-blue-500"
                                  }`}
                                title={isEditing ? "Save" : "Edit"}
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>

                              <button
                                onClick={() => handleDeleteSingle(row.id)}
                                className="p-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-red-600 hover:border-red-500 transition cursor-pointer"
                                title="Delete Row"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Export Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-white">
                  Export CPPP Schedule of Rates Excel
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pre-configured with A4 print scaling, header repetition, and dynamic formula calculations.
                </p>
              </div>
              <button
                onClick={handleExportReconciled}
                disabled={isExporting}
                className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white px-5 py-2.5 rounded-xl font-bold transition shadow-xs text-xs sm:text-sm cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Generating Excel...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    {t.exportBtn}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}