import type { ReactNode } from "react";

export function LegalPageShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <p className="text-xs tracking-widest text-teal-300">RFP INTELLIGENCE LAB</p>
        <h1 className="mt-2 text-3xl font-semibold">{title}</h1>
        <div className="prose prose-invert mt-8 max-w-none text-sm leading-relaxed text-slate-300 prose-headings:text-slate-100 prose-a:text-teal-300">
          {children}
        </div>
        <footer className="mt-12 border-t border-slate-800 pt-6 text-sm text-slate-400">
          <a href="/" className="text-teal-300 underline">
            Return to home
          </a>
          {" · "}
          <a href="/privacy" className="text-teal-300 underline">
            Privacy
          </a>
          {" · "}
          <a href="/terms" className="text-teal-300 underline">
            Terms
          </a>
        </footer>
      </div>
    </div>
  );
}