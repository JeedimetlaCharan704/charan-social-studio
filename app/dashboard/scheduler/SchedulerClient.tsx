'use client';

import { useCallback, useEffect, useState } from 'react';
import { upload } from '@vercel/blob/client';
import {
  CalendarClock,
  CheckCircle2,
  Film,
  Info,
  Loader2,
  RefreshCw,
  Repeat,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';

type ScheduledPost = {
  id: string;
  post_type: 'reel' | 'story' | 'image' | 'carousel';
  source_type: 'upload' | 'url' | 'repost_reel_story';
  source_media_id: string | null;
  media_urls: string[];
  cover_url: string | null;
  caption: string | null;
  share_to_feed: boolean;
  status: string;
  scheduled_for: string | null;
  permalink: string | null;
  attempts: number;
  last_error: string | null;
  is_permanent_error: boolean;
  created_at: string;
};

type IgReel = {
  id: string;
  caption?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
};

export default function SchedulerClient() {
  const [posts, setPosts] = useState<ScheduledPost[]>([]);
  const [igReels, setIgReels] = useState<IgReel[]>([]);
  const [quota, setQuota] = useState<{ quotaUsage: number; quotaTotal: number | null } | null>(null);
  const [igSyncError, setIgSyncError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [postType, setPostType] = useState<'reel' | 'story' | 'image'>('reel');
  const [mediaUrl, setMediaUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [shareToFeed, setShareToFeed] = useState(true);
  const [scheduledFor, setScheduledFor] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [repostScheduleAt, setRepostScheduleAt] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/scheduler?includeIgMedia=1', { cache: 'no-store' });
      const data = await res.json();
      setPosts(data.posts || []);
      setIgReels(data.igReels || []);
      setQuota(data.quota || null);
      setIgSyncError(data.igSyncError || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleFileUpload(file: File, target: 'media' | 'cover') {
    setUploading(true);
    setFeedback(null);
    try {
      const blob = await upload(`studio/${Date.now()}-${file.name}`, file, {
        access: 'public',
        handleUploadUrl: '/api/upload',
      });
      if (target === 'media') {
        setMediaUrl(blob.url);
      } else {
        setCoverUrl(blob.url);
      }
      setFeedback({ type: 'ok', text: `Uploaded to cloud Blob: ${blob.url}` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed',
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleCreate(action: 'draft' | 'schedule' | 'publish_now') {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postType,
          sourceType: 'upload',
          mediaUrls: [mediaUrl],
          coverUrl: postType === 'reel' && coverUrl ? coverUrl : null,
          caption: postType === 'story' ? null : caption,
          shareToFeed,
          scheduledFor: scheduledFor || null,
          action,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save post');
      setMediaUrl('');
      setCoverUrl('');
      setCaption('');
      setScheduledFor('');
      setFeedback({
        type: 'ok',
        text:
          data.publishResult?.message ||
          (action === 'publish_now'
            ? `Processed: ${data.publishResult?.status}`
            : `Saved (${data.post?.status})`),
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRepostReelAsStory(reel: IgReel, publishNow: boolean) {
    if (!reel.media_url) {
      setFeedback({
        type: 'err',
        text: 'Meta did not return a direct media_url for this Reel. Paste or upload its .mp4 URL in the Story form.',
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postType: 'story',
          sourceType: 'repost_reel_story',
          sourceMediaId: reel.id,
          mediaUrls: [reel.media_url],
          scheduledFor: publishNow ? null : repostScheduleAt || new Date().toISOString(),
          action: publishNow ? 'publish_now' : 'schedule',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to schedule Reel-to-Story repost');
      setFeedback({
        type: 'ok',
        text: publishNow
          ? `Reel-to-Story status: ${data.publishResult?.status} (${data.publishResult?.message || 'OK'})`
          : 'Scheduled existing Reel video as a Story!',
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRunNow(id: string, force = false) {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/scheduler/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      setFeedback({
        type: data.status === 'failed' ? 'err' : 'ok',
        text: data.message || `Status: ${data.status}`,
      });
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/scheduler/${id}`, { method: 'DELETE' });
    await loadData();
  }

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-300'
              : 'border-red-200 bg-red-50/70 text-red-800 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300'
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Create / Schedule Form */}
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-white">
              <Film className="h-4 w-4" />
              New Reel or Story
            </h2>
            {quota && (
              <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[11px] font-mono dark:border-neutral-800 dark:bg-neutral-800">
                24h Quota: {quota.quotaUsage} / {quota.quotaTotal ?? 50}
              </span>
            )}
          </div>

          <div className="mb-4 flex gap-2">
            {(['reel', 'story', 'image'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPostType(t)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium uppercase ${
                  postType === t
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-black'
                    : 'border border-neutral-200 text-neutral-600 dark:border-neutral-800 dark:text-neutral-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                Upload Media to Cloud Storage (Vercel Blob) or Paste Public URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  placeholder="https://...public.blob.vercel-storage.com/video.mp4"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  className="apple-input flex-1"
                />
                <label className="btn-secondary cursor-pointer px-4 py-2 text-xs">
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Upload File
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileUpload(f, 'media');
                    }}
                  />
                </label>
              </div>
            </div>

            {postType !== 'story' && (
              <div>
                <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                  Caption &amp; Hashtags (max 2,200 chars)
                </label>
                <textarea
                  rows={3}
                  placeholder="Write caption + #hashtags..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="apple-input resize-none"
                />
              </div>
            )}

            {postType === 'reel' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                    Optional Cover URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://.../cover.jpg"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    className="apple-input"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={shareToFeed}
                    onChange={(e) => setShareToFeed(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  Share Reel to Main Feed Grid
                </label>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
                Schedule Time (GitHub Actions runs every 5 min)
              </label>
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="apple-input"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={!mediaUrl || submitting}
                onClick={() => handleCreate('schedule')}
                className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Schedule
              </button>
              <button
                type="button"
                disabled={!mediaUrl || submitting}
                onClick={() => handleCreate('publish_now')}
                className="btn-secondary px-4 py-2 text-xs disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Publish / Simulate Now
              </button>
              <button
                type="button"
                disabled={!mediaUrl || submitting}
                onClick={() => handleCreate('draft')}
                className="btn-secondary px-4 py-2 text-xs disabled:opacity-50"
              >
                Save Draft
              </button>
            </div>
          </div>
        </section>

        {/* Repost Existing Reel -> Story */}
        <section className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900 dark:text-white">
              <Repeat className="h-4 w-4 text-emerald-500" />
              Repost Posted Reel → Story
            </h2>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh Reels
            </button>
          </div>

          <div className="mb-4 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-[11px] text-blue-900 dark:border-blue-900/40 dark:bg-blue-950/30 dark:text-blue-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Meta API Note:</strong> The official API re-uploads the original Reel video as a new Story (without Instagram&apos;s clickable Reel attribution sticker). For clickable Reel cards, share natively inside the Instagram app.
            </span>
          </div>

          <div className="mb-3">
            <label className="mb-1 block text-[11px] font-mono uppercase text-neutral-500">
              Optional Schedule Time for Repost
            </label>
            <input
              type="datetime-local"
              value={repostScheduleAt}
              onChange={(e) => setRepostScheduleAt(e.target.value)}
              className="apple-input"
            />
          </div>

          {igSyncError && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-300">
              {igSyncError}
            </p>
          )}

          {!igSyncError && igReels.length === 0 && (
            <p className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-xs text-neutral-500 dark:border-neutral-800">
              Connect your Instagram account in Settings to list your already-published Reels here for 1-click Story reposting.
            </p>
          )}

          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {igReels.map((reel) => (
              <div
                key={reel.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200/80 p-3 dark:border-neutral-800"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={reel.thumbnail_url || reel.media_url || '/icon.svg'}
                    alt="Reel thumb"
                    className="h-12 w-12 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-neutral-900 dark:text-white">
                      {reel.caption || `Reel ${reel.id}`}
                    </p>
                    <p className="text-[11px] font-mono text-neutral-500">
                      {reel.timestamp ? new Date(reel.timestamp).toLocaleDateString() : reel.id}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRepostReelAsStory(reel, false)}
                    className="btn-secondary px-2.5 py-1.5 text-[11px]"
                  >
                    Schedule
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRepostReelAsStory(reel, true)}
                    className="btn-primary px-2.5 py-1.5 text-[11px]"
                  >
                    Post Story
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Scheduled Content Calendar / Queue */}
      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="border-b border-neutral-200/80 p-5 dark:border-neutral-800">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
            Scheduled &amp; Published Queue
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Stored in Neon Postgres and processed automatically by GitHub Actions cron.
          </p>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-neutral-500">Loading queue…</div>
        ) : posts.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No scheduled Reels or Stories yet. Upload media above to create your first job.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200/80 bg-neutral-50/70 font-mono text-[10px] uppercase text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950/60">
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Source / Caption</th>
                  <th className="px-5 py-3">Scheduled For</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
                {posts.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 font-mono uppercase">
                      {p.post_type}
                      {p.source_type === 'repost_reel_story' && (
                        <span className="ml-1.5 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                          REPOST
                        </span>
                      )}
                    </td>
                    <td className="max-w-xs px-5 py-3.5">
                      <p className="truncate font-medium text-neutral-900 dark:text-white">
                        {p.caption || p.media_urls[0]}
                      </p>
                      {p.last_error && (
                        <p className="mt-0.5 truncate text-[11px] text-red-500">
                          {p.last_error}
                        </p>
                      )}
                      {p.permalink && (
                        <a
                          href={p.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-emerald-600 underline"
                        >
                          View on Instagram →
                        </a>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-500">
                      {p.scheduled_for ? new Date(p.scheduled_for).toLocaleString() : 'Immediate / Draft'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 font-mono text-[10px] uppercase dark:border-neutral-800 dark:bg-neutral-800">
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {p.status !== 'published' && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleRunNow(p.id, p.status === 'failed')}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            {p.status === 'failed' ? 'Retry' : 'Run Now'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:text-red-400"
                          aria-label="Delete scheduled post"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
