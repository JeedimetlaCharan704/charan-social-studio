import crypto from 'node:crypto';
import { decrypt } from '@/lib/crypto';
import { execute, query, queryOne } from '@/lib/db';
import { checkActionGate, recordAudit } from '@/lib/safety';

const GRAPH_VERSION = 'v22.0';

export type PostType = 'reel' | 'story' | 'image' | 'carousel';
export type LoginMode = 'instagram' | 'facebook';

export interface AccountRecord {
  id: string;
  ig_user_id: string;
  ig_username: string;
  login_mode: string;
  encrypted_access_token: string;
  fb_page_id: string | null;
  app_id: string | null;
  encrypted_app_secret: string | null;
  webhook_account_id: string | null;
}

export interface ScheduledPostRow {
  id: string;
  account_id: string | null;
  post_type: PostType;
  source_type: 'upload' | 'url' | 'repost_reel_story';
  source_media_id: string | null;
  media_urls: string[];
  cover_url: string | null;
  caption: string | null;
  share_to_feed: boolean;
  fingerprint: string;
  status: string;
  scheduled_for: string | null;
  container_id: string | null;
  published_media_id: string | null;
  permalink: string | null;
  attempts: number;
  last_error: string | null;
  is_permanent_error: boolean;
  created_at: string;
  updated_at: string;
}

export interface IgMediaItem {
  id: string;
  caption?: string;
  media_type: string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
}

export class MetaApiError extends Error {
  status: number;
  code?: number;
  subcode?: number;
  transient: boolean;
  rateLimited: boolean;
  authError: boolean;

  constructor(message: string, status: number, body?: { error?: Record<string, unknown> }) {
    const e = body?.error || {};
    const msg = String(e.error_user_msg || e.message || message);
    super(msg);
    this.name = 'MetaApiError';
    this.status = status;
    this.code = typeof e.code === 'number' ? e.code : undefined;
    this.subcode = typeof e.error_subcode === 'number' ? e.error_subcode : undefined;
    this.rateLimited =
      [4, 17, 32, 613].includes(this.code ?? -1) ||
      this.subcode === 2207042 ||
      status === 429;
    this.authError =
      this.code === 190 || this.code === 102 || status === 401;
    this.transient =
      Boolean(e.is_transient) ||
      [1, 2].includes(this.code ?? -1) ||
      this.rateLimited ||
      status >= 500;
  }
}

export function getGraphBase(loginMode?: string): string {
  return loginMode === 'facebook'
    ? `https://graph.facebook.com/${GRAPH_VERSION}`
    : `https://graph.instagram.com/${GRAPH_VERSION}`;
}

async function checkUsageHeaders(res: Response, context: string) {
  const appUsage = res.headers.get('x-app-usage');
  const bucUsage = res.headers.get('x-business-use-case-usage');
  for (const [headerName, raw] of [
    ['x-app-usage', appUsage],
    ['x-business-use-case-usage', bucUsage],
  ] as const) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const values = Object.values(parsed).flatMap((v) =>
        Array.isArray(v)
          ? v.flatMap((entry) =>
              typeof entry === 'object' && entry
                ? Object.values(entry as Record<string, unknown>).filter(
                    (n): n is number => typeof n === 'number'
                  )
                : []
            )
          : typeof v === 'number'
            ? [v]
            : []
      );
      const peak = values.length ? Math.max(...values) : 0;
      if (peak >= 75) {
        await recordAudit('rate_limit', 'warn', `Meta ${headerName} reached ${peak}%`, {
          context,
          peak,
          raw: parsed,
        });
      }
    } catch {
      /* ignore malformed usage header */
    }
  }
}

export async function graphRequest<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    token: string;
    loginMode?: string;
    params?: Record<string, string | number | boolean | undefined | null>;
    jsonBody?: Record<string, unknown>;
    retries?: number;
  }
): Promise<T> {
  const method = options.method ?? 'GET';
  const base = getGraphBase(options.loginMode);
  const url = new URL(`${base}/${path.replace(/^\//, '')}`);

  const params = new URLSearchParams();
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v === undefined || v === null) continue;
      params.set(k, String(v));
    }
  }

  let fetchUrl = url.toString();
  let body: string | undefined;
  const headers: Record<string, string> = {};

  if (options.jsonBody) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ ...options.jsonBody, access_token: options.token });
  } else if (method === 'GET' || method === 'DELETE') {
    params.set('access_token', options.token);
    fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + params.toString();
  } else {
    params.set('access_token', options.token);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = params.toString();
  }

  const maxRetries = options.retries ?? 2;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(fetchUrl, {
      method,
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });

    await checkUsageHeaders(res, `${method} ${path}`);

    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = { error: { message: `HTTP ${res.status}: ${text.slice(0, 200)}` } };
    }

    if (res.ok && !json.error) {
      return json as T;
    }

    const err = new MetaApiError(`HTTP ${res.status}`, res.status, json as { error?: Record<string, unknown> });
    if (attempt < maxRetries && err.transient && !err.authError) {
      const waitMs = 1500 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    throw err;
  }
}

export function computePostFingerprint(
  postType: PostType,
  mediaUrls: string[]
): string {
  return crypto
    .createHash('sha256')
    .update(`${postType}|${mediaUrls.join('|')}`)
    .digest('hex')
    .slice(0, 32);
}

export function isVideoUrl(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|mov|m4v|webm|avi)$/.test(clean) || url.includes('/video');
}

export function validatePostInput(input: {
  postType: PostType;
  mediaUrls: string[];
  caption?: string | null;
}) {
  if (!input.mediaUrls.length) {
    throw new Error('At least one public media URL is required.');
  }
  for (const u of input.mediaUrls) {
    if (!/^https:\/\/.+/i.test(u)) {
      throw new Error(`Media URL must be a public https:// URL: ${u}`);
    }
  }
  if (input.postType === 'carousel') {
    if (input.mediaUrls.length < 2 || input.mediaUrls.length > 10) {
      throw new Error('Carousel requires 2 to 10 media URLs.');
    }
  } else if (input.mediaUrls.length !== 1) {
    throw new Error(`${input.postType} requires exactly 1 media URL.`);
  }
  const caption = input.caption || '';
  if (input.postType === 'story' && caption.trim().length > 0) {
    throw new Error('Instagram Stories API does not support captions.');
  }
  if (caption.length > 2200) {
    throw new Error(`Caption exceeds 2,200 characters (${caption.length}).`);
  }
}

export async function getPublishingQuota(account: AccountRecord): Promise<{
  quotaUsage: number;
  quotaTotal: number | null;
}> {
  const token = decrypt(account.encrypted_access_token);
  const res = await graphRequest<{
    data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }>;
  }>(`${account.ig_user_id}/content_publishing_limit`, {
    token,
    loginMode: account.login_mode,
    params: { fields: 'quota_usage,config' },
  });
  const entry = res.data?.[0];
  return {
    quotaUsage: entry?.quota_usage ?? 0,
    quotaTotal: entry?.config?.quota_total ?? 50,
  };
}

export async function listUserMedia(
  account: AccountRecord,
  limit = 24
): Promise<IgMediaItem[]> {
  const token = decrypt(account.encrypted_access_token);
  const res = await graphRequest<{ data?: IgMediaItem[] }>(
    `${account.ig_user_id}/media`,
    {
      token,
      loginMode: account.login_mode,
      params: {
        fields:
          'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count',
        limit,
      },
    }
  );
  return res.data ?? [];
}

async function waitForContainerReady(
  containerId: string,
  token: string,
  loginMode: string,
  maxWaitMs = 90_000
): Promise<'FINISHED' | 'IN_PROGRESS'> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const status = await graphRequest<{
      id: string;
      status_code?: string;
      status?: string;
    }>(containerId, {
      token,
      loginMode,
      params: { fields: 'id,status_code,status' },
    });

    if (status.status_code === 'FINISHED' || status.status_code === 'PUBLISHED') {
      return 'FINISHED';
    }
    if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED') {
      throw new Error(
        `Meta container ${containerId} failed: ${status.status_code}${status.status ? ` — ${status.status}` : ''}`
      );
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  return 'IN_PROGRESS';
}

export async function publishScheduledPost(
  postId: string,
  options: { force?: boolean } = {}
): Promise<{
  status: 'published' | 'processing' | 'dry_run' | 'skipped' | 'failed';
  permalink?: string;
  mediaId?: string;
  message?: string;
}> {
  const post = await queryOne<ScheduledPostRow>(
    'SELECT * FROM scheduled_posts WHERE id = $1::uuid',
    [postId]
  );
  if (!post) {
    throw new Error('Scheduled post not found.');
  }
  if (post.is_permanent_error && !options.force) {
    return {
      status: 'skipped',
      message: `Skipped permanent error: ${post.last_error}`,
    };
  }

  const gate = await checkActionGate('publish');
  if (!gate.allowed) {
    await recordAudit('publish', 'warn', 'Publish blocked by safety gate', {
      postId,
      reason: gate.reason,
    });
    return { status: 'skipped', message: gate.reason };
  }

  validatePostInput({
    postType: post.post_type,
    mediaUrls: post.media_urls,
    caption: post.caption,
  });

  if (!options.force) {
    const dup = await queryOne<{ id: string; permalink: string | null }>(
      `SELECT id, permalink FROM scheduled_posts
       WHERE fingerprint = $1 AND status = 'published' AND id <> $2::uuid
       LIMIT 1`,
      [post.fingerprint, post.id]
    );
    if (dup) {
      const msg = `Duplicate media already published (${dup.permalink || dup.id}).`;
      await execute(
        `UPDATE scheduled_posts SET status = 'failed', last_error = $1, is_permanent_error = true, updated_at = now() WHERE id = $2::uuid`,
        [msg, post.id]
      );
      return { status: 'failed', message: msg };
    }
  }

  if (gate.dryRun) {
    await execute(
      `UPDATE scheduled_posts SET status = 'dry_run', last_error = NULL, updated_at = now() WHERE id = $1::uuid`,
      [post.id]
    );
    await recordAudit('publish', 'info', 'Dry-run simulated publish', {
      postId: post.id,
      postType: post.post_type,
      sourceType: post.source_type,
      mediaUrls: post.media_urls,
    });
    return {
      status: 'dry_run',
      message: 'Dry-Run Mode active: validated payload and logged publish simulation without calling Meta.',
    };
  }

  const account = post.account_id
    ? await queryOne<AccountRecord>(
        'SELECT * FROM accounts WHERE id = $1::uuid',
        [post.account_id]
      )
    : await queryOne<AccountRecord>(
        'SELECT * FROM accounts ORDER BY created_at DESC LIMIT 1'
      );

  if (!account) {
    throw new Error('No connected Instagram account found.');
  }

  const token = decrypt(account.encrypted_access_token);

  try {
    // 1. Check 24h quota before creating new containers
    if (!post.container_id) {
      const quota = await getPublishingQuota(account);
      if (quota.quotaTotal && quota.quotaUsage >= quota.quotaTotal) {
        throw new MetaApiError(
          `24h publishing quota reached (${quota.quotaUsage}/${quota.quotaTotal}).`,
          429,
          { error: { code: 4 } }
        );
      }
    }

    await execute(
      `UPDATE scheduled_posts SET status = 'processing', attempts = attempts + 1, updated_at = now() WHERE id = $1::uuid`,
      [post.id]
    );

    let containerId = post.container_id;

    // 2. Create Meta container if not already created
    if (!containerId) {
      if (post.post_type === 'reel') {
        const res = await graphRequest<{ id: string }>(
          `${account.ig_user_id}/media`,
          {
            method: 'POST',
            token,
            loginMode: account.login_mode,
            params: {
              media_type: 'REELS',
              video_url: post.media_urls[0],
              caption: post.caption || undefined,
              cover_url: post.cover_url || undefined,
              share_to_feed: post.share_to_feed,
            },
            retries: 0,
          }
        );
        containerId = res.id;
      } else if (post.post_type === 'story') {
        const mediaUrl = post.media_urls[0];
        const params: Record<string, string | boolean | undefined> = {
          media_type: 'STORIES',
        };
        if (isVideoUrl(mediaUrl) || post.source_type === 'repost_reel_story') {
          params.video_url = mediaUrl;
        } else {
          params.image_url = mediaUrl;
        }
        const res = await graphRequest<{ id: string }>(
          `${account.ig_user_id}/media`,
          {
            method: 'POST',
            token,
            loginMode: account.login_mode,
            params,
            retries: 0,
          }
        );
        containerId = res.id;
      } else if (post.post_type === 'image') {
        const res = await graphRequest<{ id: string }>(
          `${account.ig_user_id}/media`,
          {
            method: 'POST',
            token,
            loginMode: account.login_mode,
            params: {
              image_url: post.media_urls[0],
              caption: post.caption || undefined,
            },
            retries: 0,
          }
        );
        containerId = res.id;
      } else {
        const childIds: string[] = [];
        for (const itemUrl of post.media_urls) {
          const child = await graphRequest<{ id: string }>(
            `${account.ig_user_id}/media`,
            {
              method: 'POST',
              token,
              loginMode: account.login_mode,
              params: isVideoUrl(itemUrl)
                ? { is_carousel_item: true, media_type: 'VIDEO', video_url: itemUrl }
                : { is_carousel_item: true, image_url: itemUrl },
              retries: 0,
            }
          );
          await waitForContainerReady(child.id, token, account.login_mode, 45_000);
          childIds.push(child.id);
        }
        const parent = await graphRequest<{ id: string }>(
          `${account.ig_user_id}/media`,
          {
            method: 'POST',
            token,
            loginMode: account.login_mode,
            params: {
              media_type: 'CAROUSEL',
              children: childIds.join(','),
              caption: post.caption || undefined,
            },
            retries: 0,
          }
        );
        containerId = parent.id;
      }

      await execute(
        `UPDATE scheduled_posts SET container_id = $1, updated_at = now() WHERE id = $2::uuid`,
        [containerId, post.id]
      );
    }

    // 3. Poll for FINISHED status (up to ~60s per serverless call; if still processing, cron resumes!)
    const ready = await waitForContainerReady(
      containerId,
      token,
      account.login_mode,
      60_000
    );
    if (ready !== 'FINISHED') {
      await recordAudit('publish', 'info', 'Container still processing; cron will resume', {
        postId: post.id,
        containerId,
      });
      return {
        status: 'processing',
        message: 'Video still processing on Meta servers; next cron cycle will finish publishing.',
      };
    }

    // 4. Publish container
    await execute(
      `UPDATE scheduled_posts SET status = 'publishing', updated_at = now() WHERE id = $1::uuid`,
      [post.id]
    );
    const pubRes = await graphRequest<{ id: string }>(
      `${account.ig_user_id}/media_publish`,
      {
        method: 'POST',
        token,
        loginMode: account.login_mode,
        params: { creation_id: containerId },
        retries: 1,
      }
    );

    let permalink: string | null = null;
    try {
      const info = await graphRequest<{ permalink?: string }>(pubRes.id, {
        token,
        loginMode: account.login_mode,
        params: { fields: 'id,permalink' },
      });
      permalink = info.permalink ?? null;
    } catch {
      /* permalink optional for stories */
    }

    await execute(
      `UPDATE scheduled_posts
       SET status = 'published', published_media_id = $1, permalink = $2, last_error = NULL, is_permanent_error = false, updated_at = now()
       WHERE id = $3::uuid`,
      [pubRes.id, permalink, post.id]
    );

    await recordAudit('publish', 'info', `Published ${post.post_type}`, {
      postId: post.id,
      mediaId: pubRes.id,
      permalink,
    });

    return {
      status: 'published',
      mediaId: pubRes.id,
      permalink: permalink ?? undefined,
    };
  } catch (err) {
    const isMeta = err instanceof MetaApiError;
    const message = err instanceof Error ? err.message : String(err);
    const isPermanent = isMeta ? !err.transient : false;

    await execute(
      `UPDATE scheduled_posts
       SET status = 'failed', last_error = $1, is_permanent_error = $2, updated_at = now()
       WHERE id = $3::uuid`,
      [message, isPermanent, post.id]
    );

    await recordAudit('publish', 'error', `Publish failed: ${message}`, {
      postId: post.id,
      isPermanent,
      code: isMeta ? err.code : undefined,
    });

    return { status: 'failed', message };
  }
}

export async function processDueScheduledPosts(): Promise<
  Array<{ id: string; result: unknown }>
> {
  const gate = await checkActionGate('publish');
  if (!gate.allowed) {
    return [{ id: 'gate', result: { status: 'skipped', reason: gate.reason } }];
  }

  const due = await query<ScheduledPostRow>(
    `SELECT * FROM scheduled_posts
     WHERE (
       (status = 'scheduled' AND (scheduled_for IS NULL OR scheduled_for <= now()))
       OR (status = 'processing' AND container_id IS NOT NULL AND attempts < 4)
     )
     AND is_permanent_error = false
     ORDER BY COALESCE(scheduled_for, created_at) ASC
     LIMIT 5`
  );

  const results: Array<{ id: string; result: unknown }> = [];
  for (const post of due) {
    const result = await publishScheduledPost(post.id);
    results.push({ id: post.id, result });
  }
  return results;
}
