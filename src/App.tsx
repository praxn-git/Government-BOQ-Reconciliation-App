import { useState, useEffect } from "react";
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  RefreshCw,
  Trash2,
  Check,
} from "lucide-react";
import { Header, type StandardType } from "./components/Header";
import { Footer } from "./components/Footer";

type AuditStatus =
  | "VERIFIED"
  | "RATE_RECTIFIED"
  | "UNIT_MISMATCH"
  | "NON_SCHEDULE_EXCEPTION";

interface BOQRow {
  id: string;
  itemCode: string;
  pageNo?: string;
  description: string;
  unit: string;
  masterUnit?: string;
  quantity: number;
  draftRate: number;
  officialRate?: number;
  draftAmount: number;
  rectifiedAmount: number;
  status: AuditStatus;
  userDecision?: "KEEP" | "DISCARD";
}

const MOCK_RESULTS: BOQRow[] = [
  {
    id: "row-1",
    itemCode: "4.1.1",
    pageNo: "P-45",
    description:
      "Providing and laying cement concrete 1:2:4 (1 cement : 2 coarse sand : 4 graded stone aggregate 20mm nominal size)",
    unit: "cum",
    masterUnit: "cum",
    quantity: 15.5,
    draftRate: 5400.0,
    officialRate: 5400.0,
    draftAmount: 83700.0,
    rectifiedAmount: 83700.0,
    status: "VERIFIED",
  },
  {
    id: "row-2",
    itemCode: "4.1.3",
    pageNo: "P-46",
    description:
      "Providing and laying cement concrete 1:1.5:3 (1 cement : 1.5 coarse sand : 3 graded stone aggregate)",
    unit: "cum",
    masterUnit: "cum",
    quantity: 10.0,
    draftRate: 6800.0,
    officialRate: 6250.0,
    draftAmount: 68000.0,
    rectifiedAmount: 62500.0,
    status: "RATE_RECTIFIED",
  },
  {
    id: "row-3",
    itemCode: "18.7.1",
    pageNo: "P-112",
    description:
      "Providing and fixing G.I. pipes min. standard class complete with fittings: 25 mm dia",
    unit: "sqm",
    masterUnit: "metre",
    quantity: 120.0,
    draftRate: 410.0,
    officialRate: 410.0,
    draftAmount: 49200.0,
    rectifiedAmount: 49200.0,
    status: "UNIT_MISMATCH",
  },
  {
    id: "row-4",
    itemCode: "NS-01",
    pageNo: "N/A",
    description:
      "Specialized hydraulic dismantling of existing deteriorated RCC column heads",
    unit: "job",
    quantity: 2.0,
    draftRate: 15000.0,
    draftAmount: 30000.0,
    rectifiedAmount: 30000.0,
    status: "NON_SCHEDULE_EXCEPTION",
    userDecision: undefined,
  },
];

export default function App() {
  const [standard, setStandard] = useState<StandardType>("central");
  const [masterFile, setMasterFile] = useState<File | null>(null);
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [results, setResults] = useState<BOQRow[] | null>(null);

  // Dark mode state
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem("theme");
      if (savedTheme) return savedTheme === "dark";
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return false;
  });

  // Dark mode class sync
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

  const handleRunAudit = () => {
    if (!masterFile || !draftFile) {
      alert("Please upload both the Master SOR/BOQ and the Draft Estimate file.");
      return;
    }

    setIsProcessing(true);
    setTimeout(() => {
      setResults(MOCK_RESULTS);
      setIsProcessing(false);
    }, 900);
  };

  const handleExceptionDecision = (id: string, decision: "KEEP" | "DISCARD") => {
    if (!results) return;
    setResults((prev) =>
      prev!.map((row) => (row.id === id ? { ...row, userDecision: decision } : row))
    );
  };

  const totalDraftValue = results
    ? results.reduce((acc, row) => acc + row.draftAmount, 0)
    : 0;

  const totalRectifiedValue = results
    ? results
      .filter((row) => row.status !== "NON_SCHEDULE_EXCEPTION" || row.userDecision === "KEEP")
      .reduce((acc, row) => acc + row.rectifiedAmount, 0)
    : 0;

  const pendingExceptions = results?.filter(
    (row) => row.status === "NON_SCHEDULE_EXCEPTION" && !row.userDecision
  ).length || 0;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">

      {/* Header */}
      <Header
        standard={standard}
        setStandard={setStandard}
        isDarkMode={isDarkMode}
        setIsDarkMode={setIsDarkMode}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8">

        {/* Upload Panels */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-blue-500 bg-white dark:bg-slate-900/40 rounded-2xl p-5 sm:p-6 text-center transition shadow-sm">
            <input
              type="file"
              id="master-upload"
              className="hidden"
              accept=".xlsx,.xlsm,.pdf"
              onChange={(e) => setMasterFile(e.target.files?.[0] || null)}
            />
            <label htmlFor="master-upload" className="cursor-pointer flex flex-col items-center">
              <Upload className="w-8 h-8 sm:w-9 sm:h-9 text-blue-600 dark:text-blue-400 mb-2" />
              <span className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                Upload Official Master SOR / BOQ
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Accepts baseline .xlsx, .xlsm, or structured .pdf
              </span>
              {masterFile && (
                <span className="mt-3 px-3 py-1 bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs rounded-full border border-blue-200 dark:border-blue-500/30 break-all max-w-full">
                  {masterFile.name}
                </span>
              )}
            </label>
          </div>

          <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-amber-500 bg-white dark:bg-slate-900/40 rounded-2xl p-5 sm:p-6 text-center transition shadow-sm">
            <input
              type="file"
              id="draft-upload"
              className="hidden"
              accept=".xlsx,.xlsm,.pdf"
              onChange={(e) => setDraftFile(e.target.files?.[0] || null)}
            />
            <label htmlFor="draft-upload" className="cursor-pointer flex flex-col items-center">
              <Upload className="w-8 h-8 sm:w-9 sm:h-9 text-amber-600 dark:text-amber-400 mb-2" />
              <span className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                Upload Branch Draft Estimate
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Human-prepared field estimate to be checked
              </span>
              {draftFile && (
                <span className="mt-3 px-3 py-1 bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs rounded-full border border-amber-200 dark:border-amber-500/30 break-all max-w-full">
                  {draftFile.name}
                </span>
              )}
            </label>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex justify-end">
          <button
            onClick={handleRunAudit}
            disabled={isProcessing || !masterFile || !draftFile}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-600 text-white px-6 py-3 rounded-xl font-bold transition shadow-lg shadow-blue-600/20 dark:shadow-blue-900/30 text-sm sm:text-base"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                Auditing Files...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                Run Reconciler
              </>
            )}
          </button>
        </div>

        {/* Audit Results Table */}
        {results && (
          <div className="space-y-6 pt-2">

            {/* Metric Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-sm">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Original Field Total
                </span>
                <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                  ₹{totalDraftValue.toLocaleString()}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-sm">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Rectified Official Total
                </span>
                <p className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  ₹{totalRectifiedValue.toLocaleString()}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-sm">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Non-Schedule Exceptions
                </span>
                <p
                  className={`text-xl sm:text-2xl font-bold mt-1 ${pendingExceptions > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-slate-400"
                    }`}
                >
                  {pendingExceptions} Pending Review
                </p>
              </div>
            </div>

            {/* Scrollable Table Wrapper */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto bg-white dark:bg-slate-900/40 shadow-sm">
              <table className="w-full min-w-[800px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                    <th className="p-4">Item Code / Page</th>
                    <th className="p-4">Description</th>
                    <th className="p-4">Unit</th>
                    <th className="p-4">Qty</th>
                    <th className="p-4">Draft Rate</th>
                    <th className="p-4">Master Rate</th>
                    <th className="p-4">Rectified Total</th>
                    <th className="p-4">Audit Status</th>
                    <th className="p-4 text-center">Exception Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {results.map((row) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition ${row.userDecision === "DISCARD"
                          ? "opacity-40 line-through"
                          : ""
                        }`}
                    >
                      <td className="p-4 font-mono text-xs text-blue-600 dark:text-blue-400 font-bold whitespace-nowrap">
                        {row.itemCode}{" "}
                        <span className="text-slate-400 dark:text-slate-500 font-normal">
                          ({row.pageNo})
                        </span>
                      </td>
                      <td className="p-4 max-w-xs sm:max-w-sm text-slate-700 dark:text-slate-300 line-clamp-2">
                        {row.description}
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        {row.status === "UNIT_MISMATCH" ? (
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            {row.unit} (Exp: {row.masterUnit})
                          </span>
                        ) : (
                          <span className="text-slate-600 dark:text-slate-400">
                            {row.unit}
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-slate-800 dark:text-slate-200 font-medium">
                        {row.quantity}
                      </td>
                      <td className="p-4 text-slate-500 dark:text-slate-400">
                        ₹{row.draftRate.toFixed(2)}
                      </td>
                      <td className="p-4 font-bold text-emerald-600 dark:text-emerald-400">
                        {row.officialRate
                          ? `₹${row.officialRate.toFixed(2)}`
                          : "N/A"}
                      </td>
                      <td className="p-4 font-bold text-slate-900 dark:text-slate-100">
                        ₹{row.rectifiedAmount.toLocaleString()}
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        {row.status === "VERIFIED" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                          </span>
                        )}
                        {row.status === "RATE_RECTIFIED" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20">
                            <AlertTriangle className="w-3.5 h-3.5" /> Rate Fixed
                          </span>
                        )}
                        {row.status === "UNIT_MISMATCH" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20">
                            <XCircle className="w-3.5 h-3.5" /> Unit Error
                          </span>
                        )}
                        {row.status === "NON_SCHEDULE_EXCEPTION" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-100 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/20">
                            Non-Schedule (NS)
                          </span>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        {row.status === "NON_SCHEDULE_EXCEPTION" ? (
                          <div className="flex justify-center gap-2">
                            <button
                              onClick={() =>
                                handleExceptionDecision(row.id, "KEEP")
                              }
                              className={`p-1.5 rounded-lg border transition ${row.userDecision === "KEEP"
                                  ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
                                  : "border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-500"
                                }`}
                              title="Keep in Final BOQ"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() =>
                                handleExceptionDecision(row.id, "DISCARD")
                              }
                              className={`p-1.5 rounded-lg border transition ${row.userDecision === "DISCARD"
                                  ? "bg-rose-600 text-white border-rose-500 shadow-sm"
                                  : "border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500"
                                }`}
                              title="Discard from BOQ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600 text-xs">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Export Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  Ready to Export Official Corrected BOQ
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Generated file retains original audit trails, corrected sums, and schedule markings.
                </p>
              </div>
              <button
                disabled={pendingExceptions > 0}
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 text-white px-6 py-3 rounded-xl font-bold transition shadow-lg shadow-emerald-600/20 dark:shadow-emerald-900/30 text-sm sm:text-base"
              >
                <Download className="w-5 h-5" />
                Download Reconciled .xlsx
              </button>
            </div>
          </div>
        )}

      </main>

      {/* Footer */}
      <Footer />

    </div>
  );
}