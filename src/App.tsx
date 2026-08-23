import { useState, useRef } from "react";
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  RefreshCw,
  Trash2,
  Check,
  ShieldCheck,
  FileCheck2,
  Scale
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
    description: "Providing and laying cement concrete 1:2:4 (1 cement : 2 coarse sand : 4 graded stone aggregate 20mm nominal size)",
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
    description: "Providing and laying cement concrete 1:1.5:3 (1 cement : 1.5 coarse sand : 3 graded stone aggregate)",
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
    description: "Providing and fixing G.I. pipes complete with G.I. fittings including trenching and refilling: 25 mm dia nominal bore",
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
    description: "Specialized hydraulic dismantling of existing deteriorated RCC column heads using non-explosive expanding agents",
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

  // Ready for GSAP targeting
  const headerRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);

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
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans">

      {/* Extracted Header Component */}
      <Header
        ref={headerRef}
        standard={standard}
        onStandardChange={setStandard}
      />

      {/* Main App Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-8 space-y-8">

        {/* Intro Guide Banner */}
        <div className="bg-gradient-to-r from-blue-950/40 via-slate-800/40 to-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-blue-400" />
              {standard === "central" ? "Central Government SOR Mode" : "State PWD SOR Mode"}
            </h2>
            <p className="text-sm text-slate-400 mt-1 max-w-3xl">
              Upload the official schedule benchmark and the field estimate. The engine runs prioritized verification on Item Codes, Page Indices, Unit alignments, Base Rates, and mathematical extensions.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Audit Safe Ruleset
          </div>
        </div>

        {/* Upload Zone */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="border-2 border-dashed border-slate-700 hover:border-blue-500/50 bg-slate-800/30 rounded-2xl p-6 text-center transition flex flex-col justify-center">
            <input
              type="file"
              id="master-upload"
              className="hidden"
              accept=".xlsx,.xlsm,.pdf"
              onChange={(e) => setMasterFile(e.target.files?.[0] || null)}
            />
            <label htmlFor="master-upload" className="cursor-pointer flex flex-col items-center">
              <div className="p-3 bg-blue-500/10 rounded-full text-blue-400 mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <span className="font-semibold text-white">Upload Official Master SOR / BOQ</span>
              <span className="text-xs text-slate-400 mt-1">Accepts Central/State approved .xlsx, .xlsm, or structured .pdf</span>
              {masterFile && (
                <span className="mt-3 px-3 py-1 bg-blue-500/20 text-blue-300 text-xs font-medium rounded-full border border-blue-500/30">
                  {masterFile.name}
                </span>
              )}
            </label>
          </div>

          <div className="border-2 border-dashed border-slate-700 hover:border-amber-500/50 bg-slate-800/30 rounded-2xl p-6 text-center transition flex flex-col justify-center">
            <input
              type="file"
              id="draft-upload"
              className="hidden"
              accept=".xlsx,.xlsm,.pdf"
              onChange={(e) => setDraftFile(e.target.files?.[0] || null)}
            />
            <label htmlFor="draft-upload" className="cursor-pointer flex flex-col items-center">
              <div className="p-3 bg-amber-500/10 rounded-full text-amber-400 mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <span className="font-semibold text-white">Upload Branch Draft Estimate</span>
              <span className="text-xs text-slate-400 mt-1">Human-prepared draft estimate to be cross-verified</span>
              {draftFile && (
                <span className="mt-3 px-3 py-1 bg-amber-500/20 text-amber-300 text-xs font-medium rounded-full border border-amber-500/30">
                  {draftFile.name}
                </span>
              )}
            </label>
          </div>
        </div>

        {/* Action Trigger */}
        <div className="flex justify-end">
          <button
            onClick={handleRunAudit}
            disabled={isProcessing || !masterFile || !draftFile}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-600 text-white px-6 py-3 rounded-xl font-bold transition shadow-lg shadow-blue-900/30 cursor-pointer disabled:cursor-not-allowed"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                Auditing Line Items...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                Run Prioritized Audit Engine
              </>
            )}
          </button>
        </div>

        {/* Results Matrix */}
        {results && (
          <div className="space-y-6 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-2xl">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Original Claimed Total</span>
                <p className="text-2xl font-bold text-slate-100 mt-1">₹{totalDraftValue.toLocaleString()}</p>
              </div>
              <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-2xl">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Rectified Official Total</span>
                <p className="text-2xl font-bold text-emerald-400 mt-1">₹{totalRectifiedValue.toLocaleString()}</p>
              </div>
              <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-2xl">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Pending Non-Schedule Exceptions</span>
                <p className={`text-2xl font-bold mt-1 ${pendingExceptions > 0 ? "text-amber-400" : "text-slate-400"}`}>
                  {pendingExceptions} Items
                </p>
              </div>
            </div>

            {/* Audit Table */}
            <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-800/20">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-800/80 border-b border-slate-700 text-xs font-bold text-slate-400 uppercase tracking-wider">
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
                <tbody className="divide-y divide-slate-800 text-sm">
                  {results.map((row) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-800/40 transition ${row.userDecision === "DISCARD" ? "opacity-30 line-through" : ""
                        }`}
                    >
                      <td className="p-4 font-mono text-xs text-blue-400 font-bold whitespace-nowrap">
                        {row.itemCode} <span className="text-slate-500">({row.pageNo})</span>
                      </td>
                      <td className="p-4 max-w-sm text-slate-300">
                        {row.description}
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        {row.status === "UNIT_MISMATCH" ? (
                          <span className="text-rose-400 font-bold">{row.unit} (Exp: {row.masterUnit})</span>
                        ) : (
                          <span className="text-slate-400">{row.unit}</span>
                        )}
                      </td>
                      <td className="p-4 text-slate-200">{row.quantity}</td>
                      <td className="p-4 text-slate-400">₹{row.draftRate.toFixed(2)}</td>
                      <td className="p-4 font-bold text-emerald-400">
                        {row.officialRate ? `₹${row.officialRate.toFixed(2)}` : "N/A"}
                      </td>
                      <td className="p-4 font-bold text-slate-100">
                        ₹{row.rectifiedAmount.toLocaleString()}
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        {row.status === "VERIFIED" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                          </span>
                        )}
                        {row.status === "RATE_RECTIFIED" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            <AlertTriangle className="w-3.5 h-3.5" /> Rate Fixed
                          </span>
                        )}
                        {row.status === "UNIT_MISMATCH" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                            <XCircle className="w-3.5 h-3.5" /> Unit Error
                          </span>
                        )}
                        {row.status === "NON_SCHEDULE_EXCEPTION" && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                            Non-Schedule (NS)
                          </span>
                        )}
                      </td>

                      {/* Exception Action Handler */}
                      <td className="p-4 text-center">
                        {row.status === "NON_SCHEDULE_EXCEPTION" ? (
                          <div className="flex justify-center gap-2">
                            <button
                              onClick={() => handleExceptionDecision(row.id, "KEEP")}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${row.userDecision === "KEEP"
                                ? "bg-emerald-600 text-white border-emerald-500"
                                : "border-slate-700 text-slate-400 hover:text-emerald-400 hover:border-emerald-500"
                                }`}
                              title="Keep in Final BOQ"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleExceptionDecision(row.id, "DISCARD")}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${row.userDecision === "DISCARD"
                                ? "bg-rose-600 text-white border-rose-500"
                                : "border-slate-700 text-slate-400 hover:text-rose-400 hover:border-rose-500"
                                }`}
                              title="Discard from BOQ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-600 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Export Bar */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-800/60 p-6 rounded-2xl border border-slate-700">
              <div>
                <p className="font-bold text-white flex items-center gap-2">
                  <FileCheck2 className="w-5 h-5 text-emerald-400" />
                  Ready to Generate Reconciled BOQ
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  The compiled sheet includes original audit trail columns, auto-corrected arithmetic, and highlights.
                </p>
              </div>
              <button
                disabled={pendingExceptions > 0}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white px-6 py-3 rounded-xl font-bold transition shadow-lg shadow-emerald-900/30 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Download className="w-5 h-5" />
                Download Reconciled .xlsx
              </button>
            </div>
          </div>
        )}

      </main>

      {/* Extracted Footer Component */}
      <Footer ref={footerRef} />

    </div>
  );
}