import Link from 'next/link';
import { query } from '@/lib/db';
import { AppShell } from '../../_components/AppShell';
import {
  refreshInstagramCredentials,
  saveInstagramCredentials,
} from './actions';
import { AlertCircle, CheckCircle2, KeyRound, RefreshCw, Webhook } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({
  searchParams = {},
}: {
  searchParams?: { error?: string; success?: string };
}) {
  const accounts = await query<{
    id: string;
    ig_user_id: string;
    ig_username: string;
    login_mode: string;
    fb_page_id: string | null;
    app_id: string | null;
    created_at: string;
  }>(
    `SELECT id, ig_user_id, ig_username, login_mode, fb_page_id, app_id, created_at
     FROM accounts ORDER BY created_at DESC`
  );

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || 'https://charan-social-studio.vercel.app'
  ).replace(/\/$/, '');
  const verifyTokenConfigured = Boolean(process.env.META_VERIFY_TOKEN);

  return (
    <AppShell variant="dashboard" activeNav="settings">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-8">
          <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Workspace &amp; Meta API
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Settings &amp; Instagram Connection
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Connect your official Meta Instagram credentials (encrypted with AES-256-GCM in Neon Postgres) and copy your webhook URL.
          </p>
        </div>

        {searchParams?.error && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3.5 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{decodeURIComponent(searchParams.error)}</span>
          </div>
        )}

        {searchParams?.success && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-sm text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{decodeURIComponent(searchParams.success)}</span>
          </div>
        )}

        <div className="space-y-6">
          {/* Webhook Info */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <div className="mb-3 flex items-center gap-2">
              <Webhook className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                Meta Webhooks Configuration
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-mono uppercase text-neutral-500">Callback URL</p>
                <code className="mt-1 block break-all text-xs font-mono text-neutral-900 dark:text-white">
                  {siteUrl}/api/webhook
                </code>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-mono uppercase text-neutral-500">Verify Token Status</p>
                <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                  {verifyTokenConfigured
                    ? 'Configured via META_VERIFY_TOKEN in Vercel Environment Variables (subscribe to comments + messages).'
                    : 'Not set in environment variables.'}
                </p>
              </div>
            </div>
          </section>

          {/* Connect / Update Meta Credentials Form */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <div className="mb-4 flex items-center gap-2">
              <KeyRound className="h-4 w-4" />
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                Connect or Update Instagram Account
              </h2>
            </div>

            <form action={saveInstagramCredentials} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Meta Login Path
                </label>
                <select name="loginMode" defaultValue="instagram" className="apple-input">
                  <option value="instagram">Instagram Login (graph.instagram.com)</option>
                  <option value="facebook">Facebook Page Login (graph.facebook.com)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Meta App ID
                </label>
                <input name="appId" type="text" required placeholder="123456789012345" className="apple-input" />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Meta App Secret
                </label>
                <input name="appSecret" type="password" required placeholder="App Secret for HMAC webhook verification" className="apple-input" />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Optional Facebook Page ID (only for Facebook Login)
                </label>
                <input name="fbPageId" type="text" placeholder="Leave blank for Instagram Login" className="apple-input" />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Long-Lived Instagram / Page Access Token
                </label>
                <input
                  name="accessToken"
                  type="password"
                  required
                  placeholder="IGAA... or EAAG..."
                  className="apple-input"
                />
              </div>

              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary px-5 py-2.5 text-xs">
                  Verify &amp; Save Encrypted Credentials
                </button>
              </div>
            </form>
          </section>

          {/* Connected Accounts */}
          <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <header className="flex items-center justify-between border-b border-neutral-200/80 p-5 dark:border-neutral-800">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                  Connected Accounts
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Tokens encrypted with AES-256-GCM in Neon Postgres.
                </p>
              </div>
              <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[10px] font-mono uppercase dark:border-neutral-800 dark:bg-neutral-800">
                {accounts.length} active
              </span>
            </header>

            {accounts.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500">
                No accounts saved yet. Paste your Meta App credentials above or test with Sandbox in{' '}
                <Link href="/dashboard/simulator" className="underline">
                  Simulator
                </Link>
                .
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200/80 font-mono text-[10px] uppercase text-neutral-500 dark:border-neutral-800">
                      <th className="px-6 py-3">Username</th>
                      <th className="px-6 py-3">IG User ID</th>
                      <th className="px-6 py-3">Login Mode</th>
                      <th className="px-6 py-3">App ID</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
                    {accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="px-6 py-4 font-semibold">@{acc.ig_username}</td>
                        <td className="px-6 py-4 font-mono text-neutral-500">{acc.ig_user_id}</td>
                        <td className="px-6 py-4 font-mono uppercase">{acc.login_mode}</td>
                        <td className="px-6 py-4 font-mono text-neutral-500">{acc.app_id || 'Sandbox'}</td>
                        <td className="px-6 py-4 text-right">
                          <form action={refreshInstagramCredentials}>
                            <input type="hidden" name="accountId" value={acc.id} />
                            <button type="submit" className="btn-secondary px-3 py-1.5 text-[11px]">
                              <RefreshCw className="h-3 w-3" />
                              Refresh from Env
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
