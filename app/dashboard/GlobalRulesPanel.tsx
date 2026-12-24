'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, Plus, Trash2, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';

type AutomationItem = {
  id: string;
  name: string;
  trigger_type: string;
  media_scope: string;
  keywords: string[];
  message: string | null;
  links: string[];
  requires_follow: boolean;
  ai_enabled: boolean;
  is_active: boolean;
};

export function GlobalRulesPanel({
  initialAutomations,
  accountConnected,
}: {
  initialAutomations: AutomationItem[];
  accountConnected: boolean;
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('Global AI Comment-to-DM');
  const [triggerType, setTriggerType] = useState<'comment' | 'dm' | 'story_reply'>('comment');
  const [keywords, setKeywords] = useState('GOOGLE, LINK');
  const [replyVariant, setReplyVariant] = useState('Sent you a DM! Check your inbox.');
  const [message, setMessage] = useState('Here is the link you requested:');
  const [link, setLink] = useState('https://example.com');
  const [requiresFollow, setRequiresFollow] = useState(true);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const globalRules = initialAutomations.filter(
    (a) => a.media_scope === 'any' || a.trigger_type !== 'comment'
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          triggerType,
          mediaScope: 'any',
          keywords: keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          publicReplyVariants: replyVariant.trim() ? [replyVariant.trim()] : [],
          message,
          links: link.trim() ? [link.trim()] : [],
          requiresFollow,
          aiEnabled,
          aiIntents: {
            LINK: {
              enabled: true,
              requires_follow: requiresFollow,
              message,
              links: link.trim() ? [link.trim()] : [],
            },
            PRICE: {
              enabled: true,
              requires_follow: false,
              message: 'Thanks for asking! Here are our latest pricing details.',
              links: [],
            },
            DETAILS: {
              enabled: true,
              requires_follow: false,
              message: 'Here are the full details and quick-start links!',
              links: link.trim() ? [link.trim()] : [],
            },
            GREETING: {
              enabled: true,
              requires_follow: false,
              message: 'Hey! Thanks for messaging — reply LINK anytime for resources!',
              links: [],
            },
          },
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save rule');
      setShowForm(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/automations?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    router.refresh();
  }

  return (
    <section className="mb-10 rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              Global AI Comment, DM &amp; Story Reply Rules
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Works across all posts or direct DMs with Follow-Gate OR Direct-Link delivery + Grok AI Intent routing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          disabled={!accountConnected}
          className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          New Global / DM Rule
        </button>
      </div>

      {!accountConnected && (
        <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
          Connect your Instagram account in Settings (or click &ldquo;Seed Sandbox&rdquo; in Simulator) to create automation rules.
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="mt-5 grid gap-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 sm:grid-cols-2 dark:border-neutral-800 dark:bg-neutral-950/60"
        >
          {error && (
            <div className="sm:col-span-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">Rule Name</label>
            <input className="apple-input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">Trigger Type</label>
            <select
              className="apple-input"
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as 'comment' | 'dm' | 'story_reply')}
            >
              <option value="comment">Comment on Any Post / Reel</option>
              <option value="dm">Incoming Direct Message</option>
              <option value="story_reply">Story Reply</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">Keywords (comma-separated)</label>
            <input className="apple-input" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">Public Comment Reply</label>
            <input className="apple-input" value={replyVariant} onChange={(e) => setReplyVariant(e.target.value)} />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">DM Message</label>
            <input className="apple-input" required value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">Link URL</label>
            <input className="apple-input" type="url" value={link} onChange={(e) => setLink(e.target.value)} />
          </div>

          <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={requiresFollow}
                onChange={(e) => setRequiresFollow(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              Follow before sending link (uncheck for direct link)
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Use Grok AI Intent Classifier + Spam Filter
            </label>
          </div>

          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={saving} className="btn-primary px-4 py-2 text-xs">
              {saving ? 'Saving…' : 'Save Rule'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary px-4 py-2 text-xs">
              Cancel
            </button>
          </div>
        </form>
      )}

      {globalRules.length > 0 && (
        <div className="mt-4 divide-y divide-neutral-200/70 rounded-xl border border-neutral-200/80 dark:divide-neutral-800 dark:border-neutral-800">
          {globalRules.map((rule) => (
            <div key={rule.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                    {rule.name}
                  </span>
                  <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[10px] font-mono uppercase dark:border-neutral-800 dark:bg-neutral-800">
                    {rule.trigger_type}
                  </span>
                  {rule.requires_follow ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" /> Follow Gate
                    </span>
                  ) : (
                    <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-400">
                      Direct Link
                    </span>
                  )}
                  {rule.ai_enabled && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                      <Sparkles className="h-3 w-3" /> AI Intent
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Keywords: {(rule.keywords || []).join(', ') || 'Any'} · Links: {(rule.links || []).join(', ') || 'None'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(rule.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SafetyStatusStrip({
  killSwitch,
  dryRun,
  hourlyDms,
  maxDmsPerHour,
}: {
  killSwitch: boolean;
  dryRun: boolean;
  hourlyDms: number;
  maxDmsPerHour: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function toggleKillSwitch() {
    setBusy(true);
    try {
      await fetch('/api/safety', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emergency_kill_switch: !killSwitch }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-8 flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            killSwitch
              ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          {killSwitch ? 'EMERGENCY KILL SWITCH ON (PAUSED)' : 'Safety Guard Active'}
        </span>

        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            dryRun
              ? 'border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {dryRun ? 'Dry-Run Mode (Simulated)' : 'Live API Mode'}
        </span>

        <span className="text-xs font-mono text-neutral-600 dark:text-neutral-400">
          DM Rate: {hourlyDms} / {maxDmsPerHour} per hr
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleKillSwitch}
          disabled={busy}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            killSwitch
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-red-600 text-white hover:bg-red-700'
          }`}
        >
          {busy ? 'Updating…' : killSwitch ? 'Resume Automations' : 'Emergency Stop All'}
        </button>
      </div>
    </div>
  );
}
