'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';

type SafetyState = {
  emergency_kill_switch: boolean;
  pause_dms: boolean;
  pause_publishing: boolean;
  dry_run_mode: boolean;
  max_dms_per_hour: number;
  max_follow_reprompts: number;
  strict_follow_check: boolean;
  ai_provider: string;
  ai_model: string;
  encrypted_ai_api_key: string | null;
  hasEnvAiKey?: boolean;
  welcome_dm_enabled: boolean;
  welcome_dm_message: string;
};

type AuditItem = {
  id: string;
  category: string;
  level: string;
  action: string;
  detail: Record<string, unknown>;
  created_at: string;
};

export default function SafetyClient() {
  const [settings, setSettings] = useState<SafetyState | null>(null);
  const [hourlyDmCount, setHourlyDmCount] = useState(0);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [aiApiKey, setAiApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [testComment, setTestComment] = useState('Bro send GOOGLE link please');
  const [testResult, setTestResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/safety', { cache: 'no-store' });
    const data = await res.json();
    setSettings(data.settings);
    setHourlyDmCount(data.hourlyDmCount || 0);
    setAuditLogs(data.auditLogs || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(patch?: Partial<SafetyState>) {
    if (!settings) return;
    setSaving(true);
    setSavedMsg(null);
    const merged = { ...settings, ...patch };
    try {
      const res = await fetch('/api/safety', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          emergency_kill_switch: merged.emergency_kill_switch,
          pause_dms: merged.pause_dms,
          pause_publishing: merged.pause_publishing,
          dry_run_mode: merged.dry_run_mode,
          max_dms_per_hour: merged.max_dms_per_hour,
          max_follow_reprompts: merged.max_follow_reprompts,
          strict_follow_check: merged.strict_follow_check,
          ai_provider: merged.ai_provider,
          ai_model: merged.ai_model,
          ai_api_key: aiApiKey.trim() || undefined,
          welcome_dm_enabled: merged.welcome_dm_enabled,
          welcome_dm_message: merged.welcome_dm_message,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setSettings(data.settings);
      setAiApiKey('');
      setSavedMsg('Safety & AI settings saved to Neon Postgres.');
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function runAiTest() {
    setTestResult('Classifying…');
    const res = await fetch('/api/simulator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'classify_only', text: testComment }),
    });
    const data = await res.json();
    setTestResult(JSON.stringify(data.classification || data, null, 2));
  }

  if (!settings) {
    return <div className="p-8 text-xs text-neutral-500">Loading safety controls…</div>;
  }

  return (
    <div className="space-y-8">
      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          {savedMsg}
        </div>
      )}

      {/* Emergency Kill Switch & Mode Switches */}
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-red-500" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              Account Protection &amp; Rate Limits
            </h2>
          </div>
          <span className="font-mono text-xs text-neutral-500">
            Current DM rate: {hourlyDmCount} / {settings.max_dms_per_hour} per hr
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleCard
            title="Emergency Kill Switch"
            desc="Immediately blocks all outgoing DMs and scheduled Reel/Story publishing."
            checked={settings.emergency_kill_switch}
            danger
            onChange={(v) => save({ emergency_kill_switch: v })}
          />
          <ToggleCard
            title="Dry-Run Mode (Safe Testing)"
            desc="Simulates DMs and Reel/Story publishing in DB logs without calling Meta write APIs. Turn OFF only when ready to go live."
            checked={settings.dry_run_mode}
            onChange={(v) => save({ dry_run_mode: v })}
          />
          <ToggleCard
            title="Pause DM Automations"
            desc="Stops Comment-to-DM and Welcome DM sending while keeping publishing active."
            checked={settings.pause_dms}
            onChange={(v) => save({ pause_dms: v })}
          />
          <ToggleCard
            title="Pause Scheduled Publishing"
            desc="Pauses scheduled Reels & Stories without stopping DM replies."
            checked={settings.pause_publishing}
            onChange={(v) => save({ pause_publishing: v })}
          />
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Max DMs / Hour (10–200 safe cap)
            </label>
            <input
              type="number"
              min={10}
              max={200}
              value={settings.max_dms_per_hour}
              onChange={(e) =>
                setSettings({ ...settings, max_dms_per_hour: Number(e.target.value) })
              }
              className="apple-input"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Max Follow Re-prompts (0–3)
            </label>
            <input
              type="number"
              min={0}
              max={3}
              value={settings.max_follow_reprompts}
              onChange={(e) =>
                setSettings({ ...settings, max_follow_reprompts: Number(e.target.value) })
              }
              className="apple-input"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs font-medium">
            <input
              type="checkbox"
              checked={settings.strict_follow_check}
              onChange={(e) =>
                setSettings({ ...settings, strict_follow_check: e.target.checked })
              }
              className="h-4 w-4 rounded"
            />
            Strict Follow Verification (never fake follow pass on API error)
          </label>
        </div>
      </section>

      {/* Grok / Groq AI + Welcome DM */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-white">
            <Sparkles className="h-4 w-4 text-amber-500" />
            Grok / Groq AI Intent Classifier
          </h2>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  AI Provider
                </label>
                <select
                  value={settings.ai_provider}
                  onChange={(e) => setSettings({ ...settings, ai_provider: e.target.value })}
                  className="apple-input"
                >
                  <option value="xai">xAI Grok (api.x.ai)</option>
                  <option value="groq">Groq Free API (api.groq.com)</option>
                  <option value="rules">Deterministic Rules Only (No API needed)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Model
                </label>
                <input
                  type="text"
                  value={settings.ai_model}
                  onChange={(e) => setSettings({ ...settings, ai_model: e.target.value })}
                  placeholder="grok-3-mini or llama-3.1-8b-instant"
                  className="apple-input"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                API Key (AES-256-GCM Encrypted in Neon){' '}
                {settings.encrypted_ai_api_key ? '· Key Saved' : settings.hasEnvAiKey ? '· Using Vercel Env' : '· Not Set (Rule Fallback Active)'}
              </label>
              <input
                type="password"
                placeholder="Paste xai-... or gsk_... key (leave blank to keep current)"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                className="apple-input"
              />
            </div>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-950/60">
              <p className="mb-2 text-[11px] font-mono uppercase text-neutral-500">
                Quick AI Classification Test
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testComment}
                  onChange={(e) => setTestComment(e.target.value)}
                  className="apple-input flex-1"
                />
                <button type="button" onClick={runAiTest} className="btn-secondary px-3 py-1.5 text-xs">
                  Test AI
                </button>
              </div>
              {testResult && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-neutral-900 p-2.5 text-[11px] text-emerald-300">
                  {testResult}
                </pre>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          <h2 className="mb-4 text-base font-semibold text-neutral-900 dark:text-white">
            Welcome DM (User-Initiated Conversations)
          </h2>
          <p className="mb-4 text-xs text-neutral-500 dark:text-neutral-400">
            Sent once per new contact when they message you or reply to a Story (never sent unsolicited to passive new followers, keeping your account Meta-compliant).
          </p>
          <div className="space-y-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={settings.welcome_dm_enabled}
                onChange={(e) =>
                  setSettings({ ...settings, welcome_dm_enabled: e.target.checked })
                }
                className="h-4 w-4 rounded"
              />
              Enable Welcome DM on new conversations
            </label>
            <textarea
              rows={5}
              value={settings.welcome_dm_message}
              onChange={(e) =>
                setSettings({ ...settings, welcome_dm_message: e.target.value })
              }
              className="apple-input resize-none"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => save()}
              className="btn-primary px-5 py-2.5 text-xs"
            >
              {saving ? 'Saving…' : 'Save All Safety & AI Settings'}
            </button>
          </div>
        </section>
      </div>

      {/* Audit Log */}
      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="border-b border-neutral-200/80 p-5 dark:border-neutral-800">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
            Safety &amp; Activity Audit Log
          </h2>
        </div>
        <div className="max-h-80 divide-y divide-neutral-200/70 overflow-y-auto text-xs dark:divide-neutral-800">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-center text-neutral-500">No audit entries yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] uppercase dark:bg-neutral-800">
                    {log.category}
                  </span>
                  <span
                    className={`font-medium ${
                      log.level === 'error'
                        ? 'text-red-600'
                        : log.level === 'warn'
                          ? 'text-amber-600'
                          : 'text-neutral-900 dark:text-white'
                    }`}
                  >
                    {log.action}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-neutral-400">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function ToggleCard({
  title,
  desc,
  checked,
  danger,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  danger?: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 ${
        checked && danger
          ? 'border-red-300 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30'
          : 'border-neutral-200/80 bg-neutral-50/50 dark:border-neutral-800 dark:bg-neutral-950/40'
      }`}
    >
      <div>
        <div className="text-sm font-semibold text-neutral-900 dark:text-white">{title}</div>
        <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{desc}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 rounded"
      />
    </label>
  );
}
