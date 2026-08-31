import { FileSpreadsheet, Languages, Moon, Sun, } from "lucide-react";
export type LanguageType = "en" | "hi" | "bn";

interface HeaderProps {
    language: LanguageType;
    setLanguage: (lang: LanguageType) => void;
    isDarkMode: boolean;
    setIsDarkMode: (val: boolean) => void;
}

export const translations = {
    en: {
        appTitle: "GovBOQ Reconciler",
        tagline: "Compliant with CPWD Works Manual & State PWD Verification Standards",
        langName: "Language",
        masterUpload: "Upload Master Schedule of Rates (SOR / DSR)",
        masterSub: "Accepts official CPWD/PWD .pdf, .xlsx, or .xls",
        draftUpload: "Upload Draft Measurement / Estimate",
        draftSub: "Accepts scanned photos, WhatsApp images, or draft Excel/PDF",
        runAudit: "Run Multi-Pass Reconciler",
        auditing: "Auditing & Reconciling...",
        stdCentral: "Central CPWD (DSR)",
        stdState: "State PWD (SOR)",
        stdMixed: "Mixed Mode (State PWD + CPWD Fallback)",
        selectStandard: "Select Reconciliation Standard:",
        fieldTotal: "Original Field Total",
        reconciledTotal: "Official Reconciled Total",
        nsItems: "Unscheduled Items (Non-DSR)",
        selectNS: "Select All Non-SOR Items",
        selectAll: "Select All",
        deselectAll: "Deselect All",
        deleteSelected: "Delete Selected",
        addItem: "Add Custom Item",
        exportBtn: "Download Reconciled .xlsx",
    },
    hi: {
        appTitle: "सरकारी बीओक्यू समाधानक (GovBOQ)",
        tagline: "सीपीडब्ल्यूडी वर्क्स मैनुअल और राज्य पीडब्ल्यूडी सत्यापन मानकों के अनुरूप",
        langName: "भाषा",
        masterUpload: "आधिकारिक मास्टर दर अनुसूची (SOR / DSR) अपलोड करें",
        masterSub: "स्वीकृत प्रारूप: CPWD/PWD .pdf, .xlsx, या .xls",
        draftUpload: "ड्राफ्ट माप / अनुमानित फाइल अपलोड करें",
        draftSub: "स्वीकृत प्रारूप: स्कैन की गई फोटो, व्हाट्सएप इमेज, या ड्राफ्ट Excel/PDF",
        runAudit: "मल्टी-पास मिलान शुरू करें",
        auditing: "सत्यापन एवं समाधान प्रगति पर है...",
        stdCentral: "केंद्रीय सीपीडब्ल्यूडी (DSR)",
        stdState: "राज्य पीडब्ल्यूडी (SOR)",
        stdMixed: "मिश्रित मोड (राज्य SOR + CPWD DSR फॉलबैक)",
        selectStandard: "मानक का चयन करें:",
        fieldTotal: "मूल फील्ड कुल योग",
        reconciledTotal: "आधिकारिक संशोधित कुल योग",
        nsItems: "गैर-शेड्यूल मद (Non-DSR)",
        selectNS: "सभी गैर-SOR आइटम चुनें",
        selectAll: "सभी चुनें",
        deselectAll: "सभी अचयनित करें",
        deleteSelected: "चयनित आइटम हटाएं",
        addItem: "नया आइटम जोड़ें",
        exportBtn: "संशोधित .xlsx डाउनलोड करें",
    },
    bn: {
        appTitle: "সরকারি বিওকিউ সমন্বয়ক (GovBOQ)",
        tagline: "সিপিডব্লিউডি ওয়ার্কস ম্যানুয়াল এবং রাজ্য পিডব্লিউডি যাচাইকরণ মান অনুযায়ী",
        langName: "ভাষা",
        masterUpload: "অফিসিয়াল মাস্টার শিডিউল অব রেট (SOR / DSR) আপলোড করুন",
        masterSub: "গৃহীত ফরম্যাট: CPWD/PWD .pdf, .xlsx, বা .xls",
        draftUpload: "খসড়া পরিমাপ / এস্টিমেট ফাইল আপলোড করুন",
        draftSub: "গৃহীত ফরম্যাট: স্ক্যান করা ছবি, হোয়াটসঅ্যাপ ইমেজ, বা খসড়া Excel/PDF",
        runAudit: "মাল্টি-পাস মেলানো শুরু করুন",
        auditing: "অডিট এবং সমন্বয় প্রক্রিয়া চলছে...",
        stdCentral: "কেন্দ্রীয় সিপিডব্লিউডি (DSR)",
        stdState: "রাজ্য পিডব্লিউডি (SOR)",
        stdMixed: "মিশ্র মোড (রাজ্য SOR + CPWD DSR ফলব্যাক)",
        selectStandard: "মান নির্ধারণ করুন:",
        fieldTotal: "মূল ড্রাফট মোট পরিমাণ",
        reconciledTotal: "অফিসিয়াল সংশোধিত মোট পরিমাণ",
        nsItems: "নন-শিডিউল আইটেম (Non-DSR)",
        selectNS: "সমস্ত নন-SOR আইটেম নির্বাচন করুন",
        selectAll: "সব সিলেক্ট করুন",
        deselectAll: "সব ডিসিলেক্ট করুন",
        deleteSelected: "নির্বাচিত আইটেম মুছুন",
        addItem: "নতুন আইটেম যোগ করুন",
        exportBtn: "সংশোধিত .xlsx ডাউনলোড করুন",
    },
};

// Helper map for display names
const languageNames: Record<LanguageType, string> = {
    en: "English",
    hi: "हिंदी (Hindi)",
    bn: "বাংলা (Bengali)",
};

export function Header({
    language,
    setLanguage,
    isDarkMode,
    setIsDarkMode,
}: HeaderProps) {
    const t = translations[language];

    // Handler function inside Header component
    const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const nextLang = e.target.value as LanguageType;
        if (nextLang === language) return;

        const targetName = languageNames[nextLang];
        const isConfirmed = window.confirm(
            `${targetName} is now being selected. Do you want to change the display language?`
        );

        if (isConfirmed) {
            setLanguage(nextLang);
        }
    };

    return (
        <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30 shadow-xs">
            <div className="max-w-[1540px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-500/30 shrink-0">
                        <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div>
                        <h1 className="text-base font-bold text-slate-900 dark:text-white leading-none">
                            {t.appTitle}
                        </h1>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 uppercase tracking-wide">
                            v1.0
                        </span>
                        <p className="text-[11px] text-slate-500 font-semibold dark:text-slate-400 mt-0.5">
                            {t.tagline}
                        </p>
                    </div>

                </div>

                <div className="flex items-center gap-3">
                    {/* Language Selector Dropdown */}
                    <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                        <Languages className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                        <select
                            value={language}
                            onChange={handleLanguageChange}
                            className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-200 outline-hidden cursor-pointer"
                        >
                            <option value="en" className="dark:bg-slate-900">English</option>
                            <option value="hi" className="dark:bg-slate-900">हिंदी (Hindi)</option>
                            <option value="bn" className="dark:bg-slate-900">বাংলা (Bengali)</option>
                        </select>
                    </div>

                    {/* Dark / Light Mode Toggle */}
                    <button
                        onClick={() => setIsDarkMode(!isDarkMode)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Toggle theme"
                    >
                        {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                    </button>
                </div>
            </div>
        </header>
    );
}