import { AppShell } from '../../_components/AppShell';
import SafetyClient from './SafetyClient';

export const dynamic = 'force-dynamic';

export default function SafetyPage() {
  return (
    <AppShell variant="dashboard" activeNav="safety">
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-8">
          <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Account Protection &amp; AI
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Safety Controls, Grok AI &amp; Welcome DM
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Emergency kill switch, Dry-Run mode, conservative DM rate limits, encrypted Grok/Groq API settings, Welcome DM templates, and audit history.
          </p>
        </div>

        <SafetyClient />
      </div>
    </AppShell>
  );
}
