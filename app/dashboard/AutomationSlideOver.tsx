'use client';

import { useState, useEffect } from 'react';
import { savePostAutomation } from './actions';
import { X, ChevronDown, AlertCircle, Sparkles } from 'lucide-react';

type Post = {
  id: string;
  caption?: string;
  media_url: string;
  thumbnail_url?: string;
  media_type: string;
  permalink: string;
};

type Automation = {
  id?: string;
  name: string;
  trigger_type: string;
  media_scope: string;
  media_id: string | null;
  keywords: string[];
  public_reply_variants: string[];
  message?: string | null;
  links?: string[] | null;
  requires_follow: boolean;
  follow_prompt_message?: string | null;
  ai_enabled?: boolean;
  is_active: boolean;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  post: Post | null;
  accountId: string;
  existingAutomation: Automation | null;
  onSuccess: () => void;
};

export default function AutomationSlideOver({
  isOpen,
  onClose,
  post,
  accountId,
  existingAutomation,
  onSuccess,
}: Props) {
  const [name, setName] = useState('');
  const [matchAnyComment, setMatchAnyComment] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [publicReply1, setPublicReply1] = useState('');
  const [publicReply2, setPublicReply2] = useState('');
  const [publicReply3, setPublicReply3] = useState('');
  const [message, setMessage] = useState('');
  const [link1, setLink1] = useState('');
  const [link2, setLink2] = useState('');
  const [link3, setLink3] = useState('');
  const [requiresFollow, setRequiresFollow] = useState(false);
  const [followPromptMessage, setFollowPromptMessage] = useState('');
  const [aiEnabled, setAiEnabled] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!post) return;

    if (existingAutomation) {
      setName(existingAutomation.name);
      const hasKeywords = existingAutomation.keywords && existingAutomation.keywords.length > 0;
      setMatchAnyComment(!hasKeywords);
      setKeywords(hasKeywords ? existingAutomation.keywords.join(', ') : '');
      setPublicReply1(existingAutomation.public_reply_variants?.[0] || '');
      setPublicReply2(existingAutomation.public_reply_variants?.[1] || '');
      setPublicReply3(existingAutomation.public_reply_variants?.[2] || '');
      setMessage(existingAutomation.message || '');
      setLink1(existingAutomation.links?.[0] || '');
      setLink2(existingAutomation.links?.[1] || '');
      setLink3(existingAutomation.links?.[2] || '');
      setRequiresFollow(existingAutomation.requires_follow ?? false);
      setFollowPromptMessage(existingAutomation.follow_prompt_message || '');
      setAiEnabled(existingAutomation.ai_enabled ?? false);
      setIsActive(existingAutomation.is_active);
    } else {
      const firstLine = post.caption ? post.caption.split('\n')[0] : '';
      setName(`Comment Automation: ${firstLine.substring(0, 40) || post.id}`);
      setMatchAnyComment(false);
      setKeywords('LINK, GOOGLE');
      setPublicReply1('Sent you a DM! Check your inbox.');
      setPublicReply2('Check your DMs!');
      setPublicReply3('');
      setMessage('Hey! Thanks for commenting. Here is your requested link:');
      setLink1('');
      setLink2('');
      setLink3('');
      setRequiresFollow(true);
      setFollowPromptMessage('Hey! Follow my account first and tap "I followed!" below to unlock the link.');
      setAiEnabled(true);
      setIsActive(true);
    }
    setError(null);
  }, [post, existingAutomation]);

  if (!post) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);

    const parsedKeywords = matchAnyComment
      ? []
      : keywords
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean);

    const parsedPublicReplies = [publicReply1, publicReply2, publicReply3]
      .map((r) => r.trim())
      .filter(Boolean);

    const parsedLinks = [link1, link2, link3]
      .map((l) => l.trim())
      .filter(Boolean);

    try {
      await savePostAutomation({
        accountId,
        name,
        triggerType: 'comment',
        mediaScope: 'specific',
        mediaId: post.id,
        keywords: parsedKeywords,
        publicReplyVariants: parsedPublicReplies,
        message,
        links: parsedLinks,
        requiresFollow,
        followPromptMessage: requiresFollow ? followPromptMessage : null,
        aiEnabled,
        isActive,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save automation');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-300 ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 right-0 z-50 w-full max-w-lg transform overflow-y-auto border-l border-neutral-200/90 bg-white/95 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-out dark:border-neutral-800 dark:bg-[#121214]/95 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Configure automation"
      >
        <div className="space-y-6 p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b border-neutral-200/80 pb-5 dark:border-neutral-800">
            <div>
              <p className="text-[11px] font-mono font-medium tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Automation
              </p>
              <h2 className="mt-1 text-xl font-semibold text-neutral-900 dark:text-white">
                {existingAutomation ? 'Edit automation' : 'New automation'}
              </h2>
            </div>
            <button
              onClick={onClose}
              className="rounded-full p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/60 p-3.5 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-start gap-3.5 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.thumbnail_url || post.media_url}
              alt="Post thumbnail"
              className="h-14 w-14 rounded-lg border border-neutral-200/80 object-cover dark:border-neutral-800"
            />
            <div className="min-w-0 flex-1">
              <span className="mb-1 inline-block rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[10px] font-medium tracking-wide text-neutral-700 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300">
                {post.media_type}
              </span>
              <p className="line-clamp-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
                {post.caption || 'No caption'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <Field label="Automation name" id="autoName">
              <input
                id="autoName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="apple-input"
              />
            </Field>

            <Section
              title="Trigger keywords"
              hint="Comma-separated keywords, or enable Match any / AI Intent."
              right={
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={matchAnyComment}
                    onChange={(e) => setMatchAnyComment(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span className="text-xs text-neutral-600 dark:text-neutral-400">Match any</span>
                </label>
              }
            >
              <input
                type="text"
                disabled={matchAnyComment}
                placeholder="e.g. GOOGLE, LINK, INFO"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                className={`apple-input ${matchAnyComment ? 'cursor-not-allowed opacity-50' : ''}`}
              />
            </Section>

            <Section title="Public reply variants" hint="Rotated randomly on comments.">
              <div className="space-y-2">
                <input
                  type="text"
                  required
                  placeholder="Variant 1 (required)"
                  value={publicReply1}
                  onChange={(e) => setPublicReply1(e.target.value)}
                  className="apple-input"
                />
                <input
                  type="text"
                  placeholder="Variant 2 (optional)"
                  value={publicReply2}
                  onChange={(e) => setPublicReply2(e.target.value)}
                  className="apple-input"
                />
                <input
                  type="text"
                  placeholder="Variant 3 (optional)"
                  value={publicReply3}
                  onChange={(e) => setPublicReply3(e.target.value)}
                  className="apple-input"
                />
              </div>
            </Section>

            <Section title="DM message" hint="Sent after Follow Gate check (or directly if Follow Gate is off).">
              <textarea
                id="messageInput"
                required
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="apple-input resize-none"
              />
            </Section>

            <Section title="Links (max 3)" hint="Delivered as clickable web_url buttons with /r/ click tracking.">
              <div className="space-y-2">
                <input type="url" placeholder="https://… (Link 1)" value={link1} onChange={(e) => setLink1(e.target.value)} className="apple-input" />
                <input type="url" placeholder="https://… (Link 2)" value={link2} onChange={(e) => setLink2(e.target.value)} className="apple-input" />
                <input type="url" placeholder="https://… (Link 3)" value={link3} onChange={(e) => setLink3(e.target.value)} className="apple-input" />
              </div>
            </Section>

            <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-neutral-50/50 dark:border-neutral-800 dark:bg-neutral-900/40">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex w-full items-center justify-between px-5 py-3.5 text-left text-[11px] font-mono font-medium tracking-wider text-neutral-600 uppercase dark:text-neutral-400"
              >
                <span>Follow Gate &amp; Grok AI</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
              </button>

              {showAdvanced && (
                <div className="space-y-4 border-t border-neutral-200/80 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-950">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={requiresFollow}
                      onChange={(e) => setRequiresFollow(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded"
                    />
                    <div>
                      <span className="text-sm font-medium text-neutral-900 dark:text-white">
                        Follow before link (Follow Gate)
                      </span>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Asks commenter to follow &amp; tap &ldquo;I followed!&rdquo; before unlocking the link. Uncheck for direct link delivery.
                      </p>
                    </div>
                  </label>

                  {requiresFollow && (
                    <Field label="Follow prompt message" id="followPrompt">
                      <input
                        id="followPrompt"
                        type="text"
                        required
                        value={followPromptMessage}
                        onChange={(e) => setFollowPromptMessage(e.target.value)}
                        className="apple-input"
                      />
                    </Field>
                  )}

                  <label className="flex cursor-pointer items-start gap-3 pt-2">
                    <input
                      type="checkbox"
                      checked={aiEnabled}
                      onChange={(e) => setAiEnabled(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded"
                    />
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-900 dark:text-white">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        Enable AI Spam Filtering &amp; Intent Classification
                      </span>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Uses Grok / Groq (with rule fallback) to skip SPAM and classify LINK / PRICE / DETAILS / GREETING.
                      </p>
                    </div>
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-neutral-200/80 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
              <div>
                <div className="text-sm font-semibold text-neutral-900 dark:text-white">Active status</div>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  Toggle off to pause this rule without deleting it.
                </p>
              </div>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-5 w-5 rounded"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button type="submit" disabled={isSaving} className="btn-primary flex-1 py-3 text-sm disabled:opacity-50">
                {isSaving ? 'Saving…' : existingAutomation ? 'Save changes' : 'Enable automation'}
              </button>
              <button type="button" onClick={onClose} className="btn-secondary px-5 py-3 text-sm">
                Cancel
              </button>
            </div>
          </form>
        </div>
      </aside>
    </>
  );
}

function Section({ title, hint, right, children }: { title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5 rounded-2xl border border-neutral-200/80 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[11px] font-mono font-medium tracking-wider text-neutral-600 uppercase dark:text-neutral-400">{title}</h3>
        {right}
      </div>
      {children}
      {hint && <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
}

function Field({ label, id, children }: { label: string; id?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[11px] font-mono font-medium tracking-wider text-neutral-600 uppercase dark:text-neutral-400">{label}</label>
      {children}
    </div>
  );
}
