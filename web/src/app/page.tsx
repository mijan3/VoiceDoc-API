import Link from "next/link";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Define Your Form Schema",
    description:
      "Create and version custom business forms with typed text, number, currency, enum, boolean, and date fields.",
  },
  {
    step: "02",
    title: "Speak via Telegram or Web",
    description:
      "Send Bangla, English, or Banglish voice notes directly to your linked Telegram bot—no app install required.",
  },
  {
    step: "03",
    title: "Review, Lock & Export",
    description:
      "AI transcribes and populates draft entries for human verification before locking records for search and CSV/JSON export.",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/90">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-sm font-bold text-emerald-400 ring-1 ring-emerald-500/30">
              VD
            </span>
            <span className="text-lg font-semibold tracking-tight text-white">
              VoiceDoc
            </span>
          </div>

          <nav className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-900 hover:text-white"
            >
              Sign in
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Open Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-20">
        <div className="max-w-2xl">
          <p className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            Bangla &amp; English Voice-to-Structured-Data
          </p>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Turn daily voice notes into verified business records.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
            VoiceDoc transcribes Bangla, English, and Banglish audio from
            Telegram or the browser, extracts structured fields against your
            custom form schema, and keeps every record in draft until you
            confirm it.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/dashboard"
              className="rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-emerald-400"
            >
              Go to Dashboard
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-600 hover:bg-slate-800"
            >
              Sign in or Create Account
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-3">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-6"
            >
              <span className="font-mono text-xs font-semibold text-emerald-400">
                STEP {item.step}
              </span>
              <h2 className="mt-2 text-lg font-semibold text-white">
                {item.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}