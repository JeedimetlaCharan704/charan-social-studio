import Link from 'next/link';
import { query } from '@/lib/db';
import { AppShell } from '../../_components/AppShell';
import { AccountSwitcher } from './AccountSwitcher';
import {
  BarChart3,
  AlertCircle,
  MessageSquare,
  Send,
  UserCheck,
  MousePointerClick,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type AutomationStats = {
  id: string;
  name: string;
  media_id: string | null;
  media_scope: string;
  comments: number;
  dmsOpened: number;
  followPassed: number;
  followFailed: number;
  clicks: number;
};

export default async function AnalyticsPage({
  searchParams = {},
}: {
  searchParams?: { accountId?: string };
}) {
  try {
    const accountId = searchParams?.accountId;
    const accounts = await query<{
      id: string;
      ig_username: string;
      ig_user_id: string;
    }>(`SELECT id, ig_username, ig_user_id FROM accounts ORDER BY created_at DESC`);

    if (!accounts.length) {
      return (
        <AppShell variant="dashboard" activeNav="analytics">
          <div className="mx-auto flex max-w-3xl flex-col items-center px-5 py-24 text-center sm:px-8">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <BarChart3 className="h-6 w-6 text-neutral-600 dark:text-neutral-400" />
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
              No connected accounts
            </h2>
            <p className="mt-2 max-w-sm text-sm text-neutral-600 dark:text-neutral-400">
              Connect an Instagram Creator or Business account in Settings (or seed a sandbox in Simulator) to track analytics.
            </p>
            <Link href="/dashboard/settings" className="btn-primary mt-6 px-5 py-2.5 text-sm">
              Go to settings
            </Link>
          </div>
        </AppShell>
      );
    }

    const activeAccount =
      accounts.find((acc) => acc.id === accountId) || accounts[0];

    const automations = await query<{
      id: string;
      name: string;
      media_id: string | null;
      media_scope: string;
    }>(
      `SELECT id, name, media_id, media_scope FROM automations WHERE account_id = $1::uuid`,
      [activeAccount.id]
    );

    const automationIds = automations.map((a) => a.id);

    let totalComments = 0;
    let totalDmsOpened = 0;
    let totalClicks = 0;
    let totalFollowPassed = 0;
    let totalFollowFailed = 0;

    const statsList: AutomationStats[] = automations.map((auto) => ({
      id: auto.id,
      name: auto.name,
      media_id: auto.media_id,
      media_scope: auto.media_scope,
      comments: 0,
      dmsOpened: 0,
      followPassed: 0,
      followFailed: 0,
      clicks: 0,
    }));

    if (automationIds.length > 0) {
      const logs = await query<{ automation_id: string | null; status: string | null }>(
        `SELECT automation_id, status FROM message_log WHERE automation_id = ANY($1::uuid[])`,
        [automationIds]
      );

      for (const log of logs) {
        if (!log.automation_id) continue;
        const auto = statsList.find((s) => s.id === log.automation_id);
        if (!auto) continue;

        if (log.status === 'comment_received') {
          auto.comments++;
          totalComments++;
        } else if (log.status === 'dm_received' || log.status === 'story_reply_received') {
          auto.dmsOpened++;
          totalDmsOpened++;
        } else if (log.status === 'follow_passed') {
          auto.followPassed++;
          totalFollowPassed++;
        } else if (log.status === 'follow_failed') {
          auto.followFailed++;
          totalFollowFailed++;
        }
      }

      const clicksData = await query<{ automation_id: string }>(
        `SELECT automation_id FROM link_clicks WHERE automation_id = ANY($1::uuid[])`,
        [automationIds]
      );
      for (const click of clicksData) {
        const auto = statsList.find((s) => s.id === click.automation_id);
        if (auto) {
          auto.clicks++;
          totalClicks++;
        }
      }
    }

    const totalFollowChecks = totalFollowPassed + totalFollowFailed;
    const aggregateFollowRate =
      totalFollowChecks > 0
        ? Math.round((totalFollowPassed / totalFollowChecks) * 100)
        : 100;

    const hasActivity =
      totalComments > 0 ||
      totalDmsOpened > 0 ||
      totalClicks > 0 ||
      totalFollowPassed > 0 ||
      totalFollowFailed > 0;

    return (
      <AppShell variant="dashboard" activeNav="analytics">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Performance
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
                Analytics
              </h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                Trigger counts, follow gate conversions, and tracked link clicks.
              </p>
            </div>
            <AccountSwitcher accounts={accounts} activeAccountId={activeAccount.id} />
          </div>

          <div className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard
              icon={<MessageSquare className="h-4 w-4" />}
              label="Comments received"
              value={totalComments}
            />
            <MetricCard
              icon={<Send className="h-4 w-4" />}
              label="DMs received"
              value={totalDmsOpened}
            />
            <MetricCard
              icon={<UserCheck className="h-4 w-4" />}
              label="Follow pass rate"
              value={totalFollowChecks > 0 ? `${aggregateFollowRate}%` : '100%'}
            />
            <MetricCard
              icon={<MousePointerClick className="h-4 w-4" />}
              label="Total link clicks"
              value={totalClicks}
            />
          </div>

          {!hasActivity ? (
            <div className="mx-auto max-w-4xl rounded-3xl border border-dashed border-neutral-200 bg-white/50 px-6 py-20 text-center text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/20 dark:text-neutral-400">
              <BarChart3 className="mx-auto mb-3 h-10 w-10 text-neutral-400 dark:text-neutral-600" />
              <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                No activity yet
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-neutral-500">
                Run a test in the Simulator or trigger a live Instagram comment/DM to see real-time metrics here.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
              <div className="border-b border-neutral-200/80 bg-neutral-50/50 p-5 dark:border-neutral-800 dark:bg-neutral-900/80">
                <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                  Automation performance
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-neutral-200/80 bg-neutral-50/80 text-[10px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                      <th className="px-6 py-3.5">Automation</th>
                      <th className="px-6 py-3.5">Scope / Post</th>
                      <th className="px-6 py-3.5 text-center">Comments</th>
                      <th className="px-6 py-3.5 text-center">DMs</th>
                      <th className="px-6 py-3.5 text-center">Follow rate</th>
                      <th className="px-6 py-3.5 text-center">Clicks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/70 text-sm dark:divide-neutral-800">
                    {statsList.map((stat) => {
                      const checks = stat.followPassed + stat.followFailed;
                      const followRate =
                        checks > 0
                          ? Math.round((stat.followPassed / checks) * 100)
                          : null;

                      return (
                        <tr key={stat.id}>
                          <td className="px-6 py-4 font-medium text-neutral-900 dark:text-white">
                            {stat.name}
                          </td>
                          <td className="px-6 py-4 text-xs">
                            {stat.media_scope === 'any'
                              ? 'Any post'
                              : stat.media_id?.slice(0, 14) ?? '—'}
                          </td>
                          <td className="px-6 py-4 text-center font-semibold">
                            {stat.comments}
                          </td>
                          <td className="px-6 py-4 text-center font-semibold">
                            {stat.dmsOpened}
                          </td>
                          <td className="px-6 py-4 text-center font-semibold">
                            {followRate === null ? 'N/A' : `${followRate}%`}
                          </td>
                          <td className="px-6 py-4 text-center font-semibold">
                            {stat.clicks}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </AppShell>
    );
  } catch (err) {
    return (
      <AppShell variant="dashboard" activeNav="analytics">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="rounded-2xl border border-red-200 bg-red-50/60 p-6 dark:border-red-900/40 dark:bg-red-950/20">
            <AlertCircle className="mb-2 h-8 w-8 text-red-500" />
            <h1 className="text-lg font-semibold text-neutral-900 dark:text-white">
              Failed to load analytics
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              {err instanceof Error ? err.message : String(err)}
            </p>
          </div>
        </div>
      </AppShell>
    );
  }
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
        {icon}
        <span className="text-[11px] font-mono font-medium tracking-wider uppercase">
          {label}
        </span>
      </div>
      <div className="mt-3 text-3xl font-semibold text-neutral-900 dark:text-white">
        {value}
      </div>
    </div>
  );
}
