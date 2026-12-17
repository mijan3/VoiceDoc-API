import Link from "next/link";
import { BrandMark, Icon, RecordExample } from "./visuals";

const WORKFLOW_STEPS = [
  {
    step: "01",
    icon: "form" as const,
    title: "Define Your Form Schema",
    description:
      "Create and version custom business forms with typed text, number, currency, enum, boolean, and date fields.",
  },
  {
    step: "02",
    icon: "mic" as const,
    title: "Speak via Telegram or Web",
    description:
      "Send Bangla, English, or Banglish voice notes directly to your linked Telegram bot—no app install required.",
  },
  {
    step: "03",
    icon: "review" as const,
    title: "Review, Lock & Export",
    description:
      "AI transcribes and populates draft entries for human verification before locking records for search and CSV/JSON export.",
  },
];

export default function HomePage() {
  return (
    <main className="vd-home">
      <header className="vd-topbar">
        <div className="vd-wrap">
          <div className="vd-logo"><BrandMark />VoiceDoc</div>
          <nav aria-label="Account">
            <Link href="/login" className="vd-signin">Sign in</Link>
            <Link href="/dashboard" className="vd-action vd-primary">
              Open Dashboard <Icon name="arrow" />
            </Link>
          </nav>
        </div>
      </header>

      <section className="vd-wrap">
        <div className="vd-hero">
          <div className="vd-intro">
            <p className="vd-kicker">
              <Icon name="wave" /> Bangla &amp; English Voice-to-Structured-Data
            </p>
            <h1>
              Turn daily voice notes into verified <span>business records.</span>
            </h1>
            <p className="vd-description">
              VoiceDoc transcribes Bangla, English, and Banglish audio from
              Telegram or the browser, extracts structured fields against your
              custom form schema, and keeps every record in draft until you
              confirm it.
            </p>
            <div className="vd-actions">
              <Link href="/dashboard" className="vd-action vd-primary">
                Go to Dashboard <Icon name="arrow" />
              </Link>
              <Link href="/login" className="vd-action vd-outline">
                Sign in or Create Account
              </Link>
            </div>
          </div>
          <RecordExample />
        </div>

        <div className="vd-steps">
          {WORKFLOW_STEPS.map((item) => (
            <div key={item.step} className="vd-step">
              <div className="vd-step-top">
                <Icon name={item.icon} />
                <span>STEP {item.step}</span>
              </div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
