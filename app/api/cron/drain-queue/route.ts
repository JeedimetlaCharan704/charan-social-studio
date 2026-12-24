import { NextRequest, NextResponse } from 'next/server';
import { decrypt } from '@/lib/crypto';
import { execute, query, queryOne } from '@/lib/db';
import { getGraphBase } from '@/lib/instagram-publisher';
import {
  checkActionGate,
  getHourlyDmCount,
  recordAudit,
} from '@/lib/safety';

export const dynamic = 'force-dynamic';

interface QueueRow {
  id: string;
  account_id: string;
  contact_id: string;
  automation_id: string | null;
  payload: {
    comment_id?: string;
    message?: string;
    message_payload?: Record<string, unknown>;
    comment_created_time?: number;
    ai_intent?: string;
  };
  attempts: number;
}

async function handleCron(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET not configured on host' },
      { status: 500 }
    );
  }

  const clientSecret =
    request.headers.get('x-cron-secret') ||
    request.headers.get('Authorization')?.replace('Bearer ', '');

  if (!clientSecret || clientSecret !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const gate = await checkActionGate('dm');
  if (!gate.allowed) {
    return NextResponse.json({
      success: true,
      paused: true,
      reason: gate.reason,
      processed: 0,
    });
  }

  const queueItems = await query<QueueRow>(
    `SELECT * FROM send_queue
     WHERE sent = false AND scheduled_for <= now() AND attempts < 5
     ORDER BY scheduled_for ASC
     LIMIT 50`
  );

  const results: Array<Record<string, unknown>> = [];
  const accountSendCounts: Record<string, number> = {};

  for (const item of queueItems) {
    try {
      if (accountSendCounts[item.account_id] === undefined) {
        accountSendCounts[item.account_id] = await getHourlyDmCount(
          item.account_id
        );
      }

      if (accountSendCounts[item.account_id] >= gate.settings.max_dms_per_hour) {
        results.push({ id: item.id, status: 'skipped_hourly_limit_reached' });
        continue;
      }

      const account = await queryOne<{
        encrypted_access_token: string;
        ig_user_id: string;
        login_mode: string;
      }>(
        `SELECT encrypted_access_token, ig_user_id, login_mode FROM accounts WHERE id = $1::uuid`,
        [item.account_id]
      );
      if (!account) {
        throw new Error(`Connected account not found: ${item.account_id}`);
      }

      const commentId = item.payload?.comment_id;
      const message = item.payload?.message;
      const messageBody = item.payload?.message_payload || { text: message };

      if (!commentId || !message) {
        throw new Error('Queue item missing comment_id or message');
      }

      if (item.payload.comment_created_time) {
        const sevenDays = 7 * 24 * 60 * 60;
        if (
          Math.floor(Date.now() / 1000) - item.payload.comment_created_time >
          sevenDays
        ) {
          await execute(
            `UPDATE send_queue SET attempts = 5, last_error = 'Comment older than 7 days' WHERE id = $1::uuid`,
            [item.id]
          );
          results.push({ id: item.id, status: 'failed_comment_too_old' });
          continue;
        }
      }

      if (gate.dryRun) {
        await execute(
          `UPDATE send_queue SET sent = true, attempts = attempts + 1 WHERE id = $1::uuid`,
          [item.id]
        );
        await execute(
          `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
           VALUES ($1::uuid, $2::uuid, 'out', $3, 'dry_run_sent', $4)`,
          [
            item.contact_id,
            item.automation_id,
            `[Dry-Run Queued] ${message}`,
            item.payload.ai_intent ?? null,
          ]
        );
        accountSendCounts[item.account_id]++;
        results.push({ id: item.id, status: 'dry_run_sent' });
        continue;
      }

      const accessToken = decrypt(account.encrypted_access_token);
      const base = getGraphBase(account.login_mode);
      const dmRes = await fetch(`${base}/${account.ig_user_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { comment_id: commentId },
          message: messageBody,
          access_token: accessToken,
        }),
        signal: AbortSignal.timeout(20_000),
      });

      const dmData = (await dmRes.json()) as {
        error?: { message?: string; code?: number };
      };
      if (dmData.error) {
        throw new Error(dmData.error.message || 'Meta API error');
      }

      await execute(
        `UPDATE send_queue SET sent = true, attempts = attempts + 1, last_error = NULL WHERE id = $1::uuid`,
        [item.id]
      );
      await execute(
        `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
         VALUES ($1::uuid, $2::uuid, 'out', $3, 'sent', $4)`,
        [
          item.contact_id,
          item.automation_id,
          message,
          item.payload.ai_intent ?? null,
        ]
      );

      accountSendCounts[item.account_id]++;
      results.push({ id: item.id, status: 'sent' });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const newAttempts = item.attempts + 1;
      await execute(
        `UPDATE send_queue SET attempts = $1, last_error = $2 WHERE id = $3::uuid`,
        [newAttempts, errorMsg, item.id]
      );
      await execute(
        `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
         VALUES ($1::uuid, $2::uuid, 'out', $3, $4)`,
        [
          item.contact_id,
          item.automation_id,
          item.payload?.message || 'Queued DM Delivery Failed',
          newAttempts >= 5
            ? `failed_dropped: ${errorMsg}`
            : `failed_attempt_${newAttempts}: ${errorMsg}`,
        ]
      );
      await recordAudit('dm', 'error', `Queued DM failed: ${errorMsg}`, {
        queueId: item.id,
        attempts: newAttempts,
      });
      results.push({ id: item.id, status: 'failed', error: errorMsg });
    }
  }

  return NextResponse.json({
    success: true,
    processed: results.length,
    results,
  });
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}
