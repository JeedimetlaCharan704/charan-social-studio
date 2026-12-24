import Link from 'next/link';
import { decrypt } from '@/lib/crypto';
import { query } from '@/lib/db';
import { initializeAccountIfNeeded } from '@/lib/instagram';
import { getGraphBase } from '@/lib/instagram-publisher';
import { getHourlyDmCount, getSafetySettings } from '@/lib/safety';
import DashboardGrid from './DashboardGrid';
import { GlobalRulesPanel, SafetyStatusStrip } from './GlobalRulesPanel';
import { AppShell } from '../_components/AppShell';
import { AlertCircle, CalendarClock, ShieldCheck, Sparkles } from 'lucide-react';

export const dynamic = 'force-dynamic';

type Post = {
  id: string;
  caption?: string;
  media_type: string;
  media_url: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
};

type AccountRow = {
  id: string;
  ig_username: string;
  ig_user_id: string;
  login_mode: string;
  encrypted_access_token: string;
};

export default async function Dashboard({
  searchParams = {},
}: {
  searchParams?: { accountId?: string };
}) {
  await initializeAccountIfNeeded();
  const safety = await getSafetySettings();

  const accounts = await query<AccountRow>(
    `SELECT id, ig_username, ig_user_id, login_mode, encrypted_access_token FROM accounts ORDER BY created_at DESC`
  );

  const activeAccount = accounts.find((a) => a.id === searchParams?.accountId) || accounts[0] || null;
  const hourlyDms = activeAccount ? await getHourlyDmCount(activeAccount.id) : 0;

  const allAutomations = activeAccount
    ? await query<{
        id: string;
        name: string;
        trigger_type: string;
        media_scope: string;
        media_id: string | null;
        keywords: string[];
        public_reply_variants: string[];
        message: string | null;
        links: string[];
        requires_follow: boolean;
        follow_prompt_message: string | null;
        ai_enabled: boolean;
        is_active: boolean;
      }>(
        `SELECT * FROM automations WHERE account_id = $1::uuid ORDER BY created_at DESC`,
        [activeAccount.id]
      )
    : [];

  let media: Post[] = [];
  let apiError: string | null = null;

  if (activeAccount) {
    try {
      const token = decrypt(activeAccount.encrypted_access_token);
      if (token.startsWith('sandbox_demo_token')) {
        apiError =
          'Sandbox demo account active. Connect your real Meta token in Settings when ready to sync live @charan_.exe_ posts.';
      } else {
        const base = getGraphBase(activeAccount.login_mode);
        const res = await fetch(
          `${base}/${activeAccount.ig_user_id}/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=24&access_token=${encodeURIComponent(
            token
          )}`,
          { cache: 'no-store' }
        );
        const data = (await res.json()) as {
          data?: Post[];
          error?: { message?: string };
        };
        if (data.error) {
          apiError = `Instagram API: ${data.error.message}`;
        } else {
          media = data.data ?? [];
        }
      }
    } catch (err) {
      apiError = err instanceof Error ? err.message : String(err);
    }
  }

  return (
    <AppShell
      variant="dashboard"
      activeNav="dashboard"
      statusText={safety.emergency_kill_switch ? 'PAUSED' : safety.dry_run_mode ? 'Dry-Run Safe' : 'Live'}
    >
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
              Charan Social Studio
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Schedule Reels &amp; Stories, repost Reels to Stories, and run AI Comment-to-DM automations safely.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/scheduler" className="btn-primary px-4 py-2 text-xs">
              <CalendarClock className="h-3.5 w-3.5" />
              Schedule Reel / Story
            </Link>
            <Link href="/dashboard/simulator" className="btn-secondary px-4 py-2 text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              Test Simulator
            </Link>
            <Link href="/dashboard/safety" className="btn-secondary px-4 py-2 text-xs">
              <ShieldCheck className="h-3.5 w-3.5" />
              Safety &amp; Grok AI
            </Link>
          </div>
        </div>

        <SafetyStatusStrip
          killSwitch={safety.emergency_kill_switch}
          dryRun={safety.dry_run_mode}
          hourlyDms={hourlyDms}
          maxDmsPerHour={safety.max_dms_per_hour}
        />

        <GlobalRulesPanel
          initialAutomations={allAutomations}
          accountConnected={Boolean(activeAccount)}
        />

        {!activeAccount ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white/70 p-10 text-center dark:border-neutral-800 dark:bg-neutral-900/40">
            <h3 className="text-lg font-semibold text-neutral-900 dark:text-white">
              Ready to Connect @charan_.exe_
            </h3>
            <p className="mx-auto mt-2 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
              Add your Meta App ID, App Secret, and Access Token in Settings—or start testing immediately in the Live Simulator without Meta tokens.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/dashboard/settings" className="btn-primary px-4 py-2 text-xs">
                Connect Instagram in Settings
              </Link>
              <Link href="/dashboard/simulator" className="btn-secondary px-4 py-2 text-xs">
                Open Live Simulator
              </Link>
            </div>
          </div>
        ) : (
          <>
            {apiError && (
              <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Instagram Feed Sync Notice</p>
                  <p className="mt-0.5">{apiError}</p>
                  <Link href="/dashboard/settings" className="mt-2 inline-block font-semibold underline">
                    Manage Meta credentials in Settings →
                  </Link>
                </div>
              </div>
            )}

            {!apiError && (
              <DashboardGrid
                media={media}
                automations={allAutomations.filter((a) => a.media_scope === 'specific')}
                accountId={activeAccount.id}
                accounts={accounts.map((a) => ({
                  id: a.id,
                  ig_username: a.ig_username,
                  ig_user_id: a.ig_user_id,
                }))}
              />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
