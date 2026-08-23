import { forwardRef } from "react";
import { HelpCircle } from "lucide-react";

export const Footer = forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>((props, ref) => {
    return (
        <footer
            ref={ref}
            data-animate="footer"
            className="border-t border-slate-800 bg-slate-900 mt-auto py-8"
            {...props}
        >
            <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-400">GovBOQ System</span>
                    <span>•</span>
                    <span>Automated Procurement & Public Works Reconciliation</span>
                </div>

                <div className="flex items-center gap-6">
                    <span className="hover:text-slate-300 transition cursor-pointer flex items-center gap-1">
                        <HelpCircle className="w-3.5 h-3.5" /> Documentation
                    </span>
                    <span className="hover:text-slate-300 transition cursor-pointer">
                        CPWD Guidelines
                    </span>
                    <span className="hover:text-slate-300 transition cursor-pointer">
                        PWD SOR Rules
                    </span>
                </div>
            </div>
        </footer>
    );
});

Footer.displayName = "Footer";