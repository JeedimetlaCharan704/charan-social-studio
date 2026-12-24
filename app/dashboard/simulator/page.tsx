import { AppShell } from '../../_components/AppShell';
import SimulatorClient from './SimulatorClient';

export const dynamic = 'force-dynamic';

export default function SimulatorPage() {
  return (
    <AppShell variant="dashboard" activeNav="simulator">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-8">
          <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Safe End-to-End Verification
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Live DM &amp; AI Simulator
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Test Comment → AI Classification → Follow Gate / Direct Link → &ldquo;I followed!&rdquo; Verification → Welcome DM against Neon Postgres in Dry-Run mode without touching your live Instagram account.
          </p>
        </div>

        <SimulatorClient />
      </div>
    </AppShell>
  );
}
