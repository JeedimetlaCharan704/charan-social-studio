import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { decrypt } from '@/lib/crypto';
import { execute, query, queryOne } from '@/lib/db';
import {
  handleCommentTrigger,
  handleMessageEvent,
  type InstagramAutomation,
} from '@/lib/instagram';
import { recordAudit } from '@/lib/safety';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const verifyToken = process.env.META_VERIFY_TOKEN;

  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    await recordAudit('webhook', 'info', 'Meta webhook verification handshake succeeded');
    return new Response(challenge, { status: 200 });
  }

  return new Response('Verification token mismatch', { status: 403 });
}

async function resolveAppSecret(): Promise<string | null> {
  if (process.env.META_APP_SECRET) {
    return process.env.META_APP_SECRET;
  }
  const account = await queryOne<{ encrypted_app_secret: string | null }>(
    `SELECT encrypted_app_secret FROM accounts WHERE encrypted_app_secret IS NOT NULL ORDER BY created_at DESC LIMIT 1`
  );
  if (!account?.encrypted_app_secret) return null;
  try {
    return decrypt(account.encrypted_app_secret);
  } catch {
    return null;
  }
}

function timingSafeHexMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(request: NextRequest) {
  const appSecret = await resolveAppSecret();
  if (!appSecret) {
    return NextResponse.json(
      { error: 'META_APP_SECRET not configured' },
      { status: 500 }
    );
  }

  const rawBody = await request.text();
  const signatureHeader = request.headers.get('X-Hub-Signature-256');
  if (!signatureHeader) {
    return new Response('Missing signature', { status: 403 });
  }

  const [algorithm, signature] = signatureHeader.split('=');
  if (algorithm !== 'sha256' || !signature) {
    return new Response('Invalid signature format', { status: 403 });
  }

  const expectedSignature = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  if (!timingSafeHexMatch(signature, expectedSignature)) {
    await recordAudit('webhook', 'warn', 'Rejected webhook due to HMAC signature mismatch');
    return new Response('Signature mismatch', { status: 403 });
  }

  let payload: {
    object?: string;
    entry?: Array<{
      id?: string;
      messaging?: Array<{
        sender?: { id?: string; username?: string };
        recipient?: { id?: string };
        message?: {
          mid?: string;
          is_echo?: boolean;
          text?: string;
          quick_reply?: { payload?: string };
          reply_to?: { story?: unknown };
        };
        postback?: { payload?: string; title?: string };
      }>;
      changes?: Array<{
        field?: string;
        value?: {
          id?: string;
          text?: string;
          created_time?: number;
          parent_id?: string;
          media?: { id?: string };
          from?: { id?: string; username?: string };
          sender?: { id?: string };
          recipient?: { id?: string };
          message?: {
            mid?: string;
            is_echo?: boolean;
            text?: string;
            quick_reply?: { payload?: string };
            reply_to?: { story?: unknown };
          };
          postback?: { payload?: string; title?: string };
        };
      }>;
    }>;
  };

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  if (payload.object !== 'instagram') {
    return NextResponse.json({ success: true, message: 'Non-instagram event ignored' });
  }

  const account = await queryOne<{
    id: string;
    webhook_account_id: string | null;
    ig_user_id: string;
    ig_username: string;
  }>(
    `SELECT id, webhook_account_id, ig_user_id, ig_username FROM accounts ORDER BY created_at DESC LIMIT 1`
  );

  if (!account) {
    await recordAudit('webhook', 'warn', 'Webhook received before any Instagram account was connected');
    return NextResponse.json({ success: true, message: 'No connected account' });
  }

  for (const entry of payload.entry || []) {
    const entryId = entry.id;
    if (!entryId) continue;

    if (!account.webhook_account_id) {
      await execute(
        `UPDATE accounts SET webhook_account_id = $1 WHERE id = $2::uuid`,
        [entryId, account.id]
      );
    }

    // A. Direct DMs & Story Replies in entry.messaging
    for (const msg of entry.messaging || []) {
      if (msg.message?.is_echo) continue;
      const mid = msg.message?.mid;
      if (mid) {
        const dup = await queryOne<{ message_id: string }>(
          `INSERT INTO processed_messages (message_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING message_id`,
          [mid]
        );
        if (!dup) continue;
      }

      const senderId = msg.sender?.id;
      const recipientId = msg.recipient?.id;
      const messageText =
        msg.message?.quick_reply?.payload ||
        msg.message?.text ||
        msg.postback?.payload ||
        msg.postback?.title ||
        '';

      if (senderId && recipientId && (msg.message || msg.postback)) {
        try {
          await handleMessageEvent(senderId, recipientId, messageText, {
            isStoryReply: Boolean(msg.message?.reply_to?.story),
            username: msg.sender?.username,
          });
        } catch (err) {
          await recordAudit('webhook', 'error', 'handleMessageEvent failed', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // B. Comments & messages in entry.changes
    for (const change of entry.changes || []) {
      if (change.field === 'messages' && change.value) {
        const mv = change.value;
        if (mv.message?.is_echo) continue;
        const mid = mv.message?.mid;
        if (mid) {
          const dup = await queryOne<{ message_id: string }>(
            `INSERT INTO processed_messages (message_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING message_id`,
            [mid]
          );
          if (!dup) continue;
        }
        const senderId = mv.sender?.id;
        const recipientId = mv.recipient?.id;
        const messageText =
          mv.message?.quick_reply?.payload ||
          mv.message?.text ||
          mv.postback?.payload ||
          mv.postback?.title ||
          '';
        if (senderId && recipientId && (mv.message || mv.postback)) {
          try {
            await handleMessageEvent(senderId, recipientId, messageText, {
              isStoryReply: Boolean(mv.message?.reply_to?.story),
            });
          } catch (err) {
            await recordAudit('webhook', 'error', 'handleMessageEvent (changes) failed', {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        continue;
      }

      if (change.field !== 'comments' || !change.value?.id) continue;

      const commentId = change.value.id;
      const commentValue = change.value;
      const inserted = await queryOne<{ comment_id: string }>(
        `INSERT INTO processed_comments (comment_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING comment_id`,
        [commentId]
      );
      if (!inserted) {
        continue;
      }

      if (commentValue.parent_id) continue;

      const commentFromId = commentValue.from?.id;
      const commentFromUsername = commentValue.from?.username?.toLowerCase();
      const accountUsername = account.ig_username?.toLowerCase();

      const isSelfComment =
        (commentFromId && account.ig_user_id && commentFromId === account.ig_user_id) ||
        (commentFromId &&
          account.webhook_account_id &&
          commentFromId === account.webhook_account_id) ||
        (commentFromId && entryId && commentFromId === entryId) ||
        (accountUsername &&
          commentFromUsername &&
          commentFromUsername === accountUsername);

      if (isSelfComment) continue;

      const mediaId = commentValue.media?.id;
      const commentText = commentValue.text || '';
      if (!mediaId) continue;

      const automations = await query<InstagramAutomation>(
        `SELECT * FROM automations
         WHERE account_id = $1::uuid AND is_active = true AND trigger_type = 'comment'
         ORDER BY CASE WHEN media_scope = 'specific' THEN 0 ELSE 1 END, created_at DESC`,
        [account.id]
      );

      for (const automation of automations) {
        const matchesScope =
          (automation.media_scope === 'specific' &&
            automation.media_id === mediaId) ||
          automation.media_scope === 'any';
        if (!matchesScope) continue;

        const keywordsList = automation.keywords || [];
        const matchesKeyword =
          keywordsList.length === 0 ||
          keywordsList.some((kw) =>
            commentText.toLowerCase().includes(kw.toLowerCase())
          );

        if (matchesKeyword || automation.ai_enabled) {
          try {
            await handleCommentTrigger(
              {
                id: commentId,
                text: commentValue.text,
                created_time: commentValue.created_time,
                parent_id: commentValue.parent_id,
                media: commentValue.media as { id: string } | undefined,
                from: commentValue.from as
                  | { id: string; username: string }
                  | undefined,
              },
              automation
            );
            break;
          } catch (err) {
            await recordAudit('webhook', 'error', 'handleCommentTrigger failed', {
              commentId: commentValue.id,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }
    }
  }

  return NextResponse.json({ success: true });
}
