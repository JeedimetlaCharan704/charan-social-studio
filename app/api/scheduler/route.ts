import { NextRequest, NextResponse } from 'next/server';
import { execute, query, queryOne } from '@/lib/db';
import {
  computePostFingerprint,
  getPublishingQuota,
  listUserMedia,
  publishScheduledPost,
  validatePostInput,
  type AccountRecord,
  type PostType,
  type ScheduledPostRow,
} from '@/lib/instagram-publisher';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const includeIgMedia = request.nextUrl.searchParams.get('includeIgMedia') === '1';

  const posts = await query<ScheduledPostRow>(
    `SELECT * FROM scheduled_posts ORDER BY COALESCE(scheduled_for, created_at) DESC LIMIT 100`
  );

  const account = await queryOne<AccountRecord>(
    `SELECT * FROM accounts ORDER BY created_at DESC LIMIT 1`
  );

  let igReels: unknown[] = [];
  let quota: { quotaUsage: number; quotaTotal: number | null } | null = null;
  let igSyncError: string | null = null;

  if (account && includeIgMedia) {
    try {
      const [media, q] = await Promise.all([
        listUserMedia(account, 24),
        getPublishingQuota(account),
      ]);
      igReels = media.filter(
        (m) => m.media_type === 'VIDEO' || m.media_product_type === 'REELS'
      );
      quota = q;
    } catch (err) {
      igSyncError = err instanceof Error ? err.message : String(err);
    }
  }

  return NextResponse.json({
    posts,
    igReels,
    quota,
    igSyncError,
    accountConnected: Boolean(account),
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      postType?: PostType;
      sourceType?: 'upload' | 'url' | 'repost_reel_story';
      sourceMediaId?: string | null;
      mediaUrls?: string[];
      coverUrl?: string | null;
      caption?: string | null;
      shareToFeed?: boolean;
      scheduledFor?: string | null;
      action?: 'draft' | 'schedule' | 'publish_now';
    };

    const postType = body.postType || 'reel';
    const sourceType = body.sourceType || 'upload';
    const mediaUrls = (body.mediaUrls || []).map((u) => u.trim()).filter(Boolean);
    const caption = postType === 'story' ? null : body.caption || null;

    validatePostInput({ postType, mediaUrls, caption });

    const account = await queryOne<{ id: string }>(
      'SELECT id FROM accounts ORDER BY created_at DESC LIMIT 1'
    );

    const fingerprint = computePostFingerprint(postType, mediaUrls);
    const action = body.action || (body.scheduledFor ? 'schedule' : 'draft');
    const initialStatus = action === 'draft' ? 'draft' : 'scheduled';

    const created = await queryOne<ScheduledPostRow>(
      `INSERT INTO scheduled_posts (
         account_id, post_type, source_type, source_media_id, media_urls,
         cover_url, caption, share_to_feed, fingerprint, status, scheduled_for
       )
       VALUES ($1::uuid, $2, $3, $4, $5::text[], $6, $7, $8, $9, $10, $11::timestamptz)
       RETURNING *`,
      [
        account?.id ?? null,
        postType,
        sourceType,
        body.sourceMediaId ?? null,
        mediaUrls,
        body.coverUrl || null,
        caption,
        body.shareToFeed ?? true,
        fingerprint,
        initialStatus,
        body.scheduledFor ? new Date(body.scheduledFor).toISOString() : null,
      ]
    );

    if (!created) {
      return NextResponse.json(
        { error: 'Failed to create scheduled post' },
        { status: 500 }
      );
    }

    if (action === 'publish_now') {
      const result = await publishScheduledPost(created.id);
      const updated = await queryOne<ScheduledPostRow>(
        'SELECT * FROM scheduled_posts WHERE id = $1::uuid',
        [created.id]
      );
      return NextResponse.json({ post: updated ?? created, publishResult: result });
    }

    return NextResponse.json({ post: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      status?: string;
      scheduledFor?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }
    await execute(
      `UPDATE scheduled_posts
       SET status = COALESCE($1, status),
           scheduled_for = COALESCE($2::timestamptz, scheduled_for),
           updated_at = now()
       WHERE id = $3::uuid`,
      [body.status ?? null, body.scheduledFor ?? null, body.id]
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
