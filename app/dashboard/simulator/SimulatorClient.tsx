'use client';

import { useState } from 'react';
import { Database, Play, Sparkles, UserCheck } from 'lucide-react';

type SimLog = {
  direction: string;
  content: string;
  status: string;
  ai_intent: string | null;
  created_at: string;
};

export default function SimulatorClient() {
  const [senderId, setSenderId] = useState('sim_user_1001');
  const [username, setUsername] = useState('test_creator_fan');
  const [commentText, setCommentText] = useState('Comment GOOGLE please send registration link!');
  const [isFollowing, setIsFollowing] = useState(false);
  const [requiresFollow, setRequiresFollow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [responseJson, setResponseJson] = useState<string | null>(null);
  const [logs, setLogs] = useState<SimLog[]>([]);

  async function callSim(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setResponseJson(JSON.stringify(data, null, 2));
      if (Array.isArray(data.recentLogs)) {
        setLogs(data.recentLogs);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              1. Sandbox Workspace Setup
            </h2>
            <p className="text-xs text-neutral-500">
              Creates a safe demo account + Global AI Comment-to-DM rule in Neon Postgres if you haven&apos;t connected Meta yet.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => callSim({ mode: 'seed_demo_workspace' })}
            className="btn-primary px-4 py-2 text-xs"
          >
            <Database className="h-3.5 w-3.5" />
            Seed Sandbox Account &amp; AI Rule
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
        <h2 className="mb-4 text-base font-semibold text-neutral-900 dark:text-white">
          2. Simulate Comment → AI → Follow Gate / Direct Link
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Simulated User ID (IGSID)
            </label>
            <input className="apple-input" value={senderId} onChange={(e) => setSenderId(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Simulated Username
            </label>
            <input className="apple-input" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Comment or DM Text
            </label>
            <input
              className="apple-input"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={requiresFollow}
              onChange={(e) => setRequiresFollow(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Require Follow Gate (uncheck to test Direct Link)
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={isFollowing}
              onChange={(e) => setIsFollowing(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Simulated User Currently Follows @charan_.exe_
          </label>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              callSim({
                mode: 'simulate_comment',
                text: commentText,
                senderId,
                username,
                isFollowing,
                requiresFollow,
              })
            }
            className="btn-primary px-4 py-2 text-xs"
          >
            <Play className="h-3.5 w-3.5" />
            Simulate Reel Comment
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              callSim({
                mode: 'simulate_follow_tap',
                senderId,
                username,
                isFollowing,
              })
            }
            className="btn-secondary px-4 py-2 text-xs"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Simulate User Tapping &ldquo;I followed!&rdquo;
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              callSim({
                mode: 'simulate_dm',
                text: commentText,
                senderId,
                username,
              })
            }
            className="btn-secondary px-4 py-2 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Simulate Direct DM / Welcome
          </button>
        </div>
      </section>

      {logs.length > 0 && (
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-white">
            Conversation Thread in Neon Postgres
          </h3>
          <div className="space-y-2">
            {logs
              .slice()
              .reverse()
              .map((l, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 text-xs ${
                    l.direction === 'in'
                      ? 'border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950'
                      : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase text-neutral-500">
                    <span>
                      {l.direction === 'in' ? 'User' : 'Charan Studio Bot'} · {l.status}
                      {l.ai_intent ? ` · AI: ${l.ai_intent}` : ''}
                    </span>
                    <span>{new Date(l.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-neutral-900 dark:text-white">
                    {l.content}
                  </p>
                </div>
              ))}
          </div>
        </section>
      )}

      {responseJson && (
        <pre className="overflow-x-auto rounded-2xl bg-neutral-950 p-4 text-[11px] text-emerald-300">
          {responseJson}
        </pre>
      )}
    </div>
  );
}
