import Link from 'next/link';
import { query } from '@/lib/db';
import { getMetaAppConfig } from '@/lib/meta-config';
import { AppShell } from '../../_components/AppShell';
import {
  refreshInstagramCredentials,
  saveInstagramCredentials,
  saveMetaAppAndConnect,
} from './actions';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Webhook,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({
  searchParams = {},
}: {
  searchParams?: { error?: string; success?: string };
}) {
  const [accounts, metaConfig] = await Promise.all([
    query<{
      id: string;
      ig_user_id: string;
      ig_username: string;
      login_mode: string;
      fb_page_id: string | null;
      app_id: string | null;
      token_expires_at: string | null;
      created_at: string;
    }>(
      `SELECT id, ig_user_id, ig_username, login_mode, fb_page_id, app_id, token_expires_at, created_at
       FROM accounts ORDER BY created_at DESC`
    ),
    getMetaAppConfig(),
  ]);

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || 'https://charan-social-studio.vercel.app'
  ).replace(/\/$/, '');
  const oauthRedirectUri = `${siteUrl}/api/auth/instagram/callback`;
  const webhookUrl = `${siteUrl}/api/webhook`;
  const verifyToken = process.env.META_VERIFY_TOKEN || '';

  return (
    <AppShell variant="dashboard" activeNav="settings">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-12">
        <div className="mb-8">
          <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
            Workspace &amp; Meta API
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Settings &amp; Instagram OAuth Login
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Save your Meta Instagram App credentials, connect @charan_.exe_ with 1-click Instagram OAuth, and copy your Redirect &amp; Webhook URLs.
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
          {/* Step 1: Meta App Credentials + 1-Click OAuth */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-500" />
                <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                  1. Meta App Credentials &amp; 1-Click Instagram Login
                </h2>
              </div>
              {metaConfig && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-mono uppercase text-emerald-700 dark:text-emerald-400">
                  App ID Saved: {metaConfig.appId}
                </span>
              )}
            </div>

            <div className="mb-5 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-950">
              <p className="text-[10px] font-mono uppercase text-neutral-500">
                Paste this OAuth Redirect URI in Meta App → Instagram → API setup with Instagram login → Business login settings:
              </p>
              <code className="mt-1 block break-all font-mono text-neutral-900 dark:text-white">
                {oauthRedirectUri}
              </code>
            </div>

            <form action={saveMetaAppAndConnect} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Instagram App ID (from Instagram Login Setup)
                </label>
                <input
                  name="appId"
                  type="text"
                  required
                  defaultValue={metaConfig?.appId || ''}
                  placeholder="e.g. 123456789012345"
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Instagram App Secret
                </label>
                <input
                  name="appSecret"
                  type="password"
                  required
                  placeholder={
                    metaConfig
                      ? 'Saved (paste to update)'
                      : 'Enter Instagram App Secret'
                  }
                  className="apple-input"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button
                  type="submit"
                  name="startOauth"
                  value="1"
                  className="btn-primary px-5 py-2.5 text-xs"
                >
                  Save &amp; Login with Instagram (OAuth)
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <button
                  type="submit"
                  name="startOauth"
                  value="0"
                  className="btn-secondary px-4 py-2.5 text-xs"
                >
                  Save App Credentials Only
                </button>
                {metaConfig && (
                  <a
                    href="/api/auth/instagram/start?mode=connect"
                    className="btn-secondary px-4 py-2.5 text-xs"
                  >
                    Connect with Saved App ID
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </form>
          </section>

          {/* Step 2: Webhook Info */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <div className="mb-3 flex items-center gap-2">
              <Webhook className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                2. Meta Webhooks Configuration
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-mono uppercase text-neutral-500">Callback URL</p>
                <code className="mt-1 block break-all text-xs font-mono text-neutral-900 dark:text-white">
                  {webhookUrl}
                </code>
              </div>
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-neutral-800 dark:bg-neutral-950">
                <p className="text-[10px] font-mono uppercase text-neutral-500">Verify Token (subscribe: comments, messages)</p>
                <code className="mt-1 block break-all text-xs font-mono text-neutral-900 dark:text-white">
                  {verifyToken || 'Configure META_VERIFY_TOKEN in Vercel'}
                </code>
              </div>
            </div>
          </section>

          {/* Step 3: Manual Direct Token Option */}
          <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
            <h2 className="mb-1 text-base font-semibold text-neutral-900 dark:text-white">
              3. Alternative: Paste Long-Lived Token Directly
            </h2>
            <p className="mb-4 text-xs text-neutral-500">
              If you already clicked &ldquo;Generate token&rdquo; in Meta Dashboard, paste it directly here.
            </p>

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
                <input
                  name="appId"
                  type="text"
                  required
                  defaultValue={metaConfig?.appId || ''}
                  placeholder="123456789012345"
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Meta App Secret
                </label>
                <input
                  name="appSecret"
                  type="password"
                  required
                  placeholder="App Secret for HMAC webhook verification"
                  className="apple-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Optional Facebook Page ID
                </label>
                <input
                  name="fbPageId"
                  type="text"
                  placeholder="Leave blank for Instagram Login"
                  className="apple-input"
                />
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
                <button type="submit" className="btn-secondary px-5 py-2.5 text-xs">
                  Verify &amp; Save Token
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
                No accounts saved yet. Connect via Instagram OAuth above or test in{' '}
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
                      <th className="px-6 py-3">Token Expiry</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
                    {accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="px-6 py-4 font-semibold">@{acc.ig_username}</td>
                        <td className="px-6 py-4 font-mono text-neutral-500">{acc.ig_user_id}</td>
                        <td className="px-6 py-4 font-mono uppercase">{acc.login_mode}</td>
                        <td className="px-6 py-4 text-neutral-500">
                          {acc.token_expires_at
                            ? new Date(acc.token_expires_at).toLocaleDateString()
                            : 'N/A'}
                        </td>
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
