import Link from "next/link";
import { AppShell } from "./_components/AppShell";
import {
  ArrowUpRight,
  CalendarClock,
  Film,
  MessageSquareHeart,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";

const features = [
  {
    icon: Film,
    title: "Reel & Story Scheduler",
    desc: "Upload videos or images directly to cloud storage and schedule Reels, Stories, and Carousels 24/7 via GitHub Actions—no laptop required.",
  },
  {
    icon: CalendarClock,
    title: "Repost Reel → Story",
    desc: "Pick any already-published Reel and re-upload its video as an Instagram Story using the official Graph API, with clear distinction from native sticker shares.",
  },
  {
    icon: Sparkles,
    title: "Grok AI Comment-to-DM",
    desc: "Classify incoming comments into LINK, PRICE, DETAILS, GREETING, or SPAM using your Grok/Groq API and route strictly to approved reply templates.",
  },
  {
    icon: UserCheck,
    title: "Follow Gate & Direct Link",
    desc: "Choose Follow-Before-Link (verified via Meta is_user_follow_business + 'I followed!' quick reply) or Direct Link delivery per campaign.",
  },
  {
    icon: MessageSquareHeart,
    title: "Welcome DM & Story Replies",
    desc: "Automatically greet users when they initiate a new DM conversation or reply to your Story within Meta's 24-hour messaging window.",
  },
  {
    icon: ShieldCheck,
    title: "Account-Safety First",
    desc: "Global Emergency Kill Switch, Dry-Run mode, AES-256-GCM token encryption, webhook HMAC verification, and configurable DM/hour rate caps.",
  },
];

export default function HomePage() {
  return (
    <AppShell
      variant="marketing"
      cta={{ label: "Open Dashboard", href: "/dashboard" }}
    >
      <section className="mx-auto max-w-6xl px-6 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#deded7] bg-white px-3.5 py-1.5 text-xs font-medium text-[#62625e] shadow-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Cloud-Hosted · Official Meta API · Neon Postgres · GitHub Actions
          </div>

          <h1 className="text-4xl font-semibold tracking-tight text-[#22221f] sm:text-6xl dark:text-white">
            Charan Social Studio
          </h1>
          <p className="mt-5 text-base leading-relaxed text-[#62625e] sm:text-lg dark:text-neutral-400">
            Schedule Reels and Stories, repost published Reels to Stories, and automate AI
            Comment-to-DM workflows with Follow Gate verification and Welcome DMs—all
            protected by strict account-safety guardrails.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/dashboard" className="btn-primary px-6 py-3 text-sm">
              Launch Studio Dashboard
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link href="/dashboard/simulator" className="btn-secondary px-6 py-3 text-sm">
              Test in Live Simulator
            </Link>
          </div>
        </div>

        <div id="features" className="mt-20 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-2xl border border-[#deded7] bg-white p-6 shadow-sm transition-all hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/60"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-semibold text-[#22221f] dark:text-white">
                  {f.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#62625e] dark:text-neutral-400">
                  {f.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </AppShell>
  );
}
