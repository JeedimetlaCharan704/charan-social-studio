import { classifyCommentIntent, type CommentIntent } from '@/lib/ai';
import { decrypt, encrypt } from '@/lib/crypto';
import { execute, query, queryOne } from '@/lib/db';
import { getGraphBase, MetaApiError } from '@/lib/instagram-publisher';
import {
  checkActionGate,
  getHourlyDmCount,
  getSafetySettings,
  recordAudit,
} from '@/lib/safety';

const GRAPH_VERSION = 'v22.0';

export interface InstagramComment {
  id: string;
  text?: string;
  created_time?: number;
  parent_id?: string;
  media?: {
    id: string;
  };
  from?: {
    id: string;
    username: string;
  };
}

export interface AiIntentRule {
  enabled?: boolean;
  message?: string;
  links?: string[];
  requires_follow?: boolean;
}

export interface InstagramAutomation {
  id: string;
  account_id: string;
  name: string;
  trigger_type: string;
  media_scope: string;
  media_id: string | null;
  keywords: string[];
  public_reply_variants?: string[];
  message?: string | null;
  links?: string[] | null;
  requires_follow?: boolean;
  follow_prompt_message?: string | null;
  ai_enabled?: boolean;
  ai_intents?: Partial<Record<CommentIntent, AiIntentRule>> | null;
  is_active?: boolean;
}

interface AccountRow {
  id: string;
  ig_user_id: string;
  ig_username: string;
  login_mode: string;
  encrypted_access_token: string;
  webhook_account_id: string | null;
}

interface ContactRow {
  id: string;
  account_id: string;
  igsid: string;
  username: string;
  follows_business: boolean | null;
  welcomed_at: string | null;
}

interface ConversationStateRow {
  id: string;
  contact_id: string;
  automation_id: string;
  current_step: string;
  reprompt_count: number;
  window_expires_at: string;
  automation_name: string;
  automation_message: string | null;
  automation_links: string[] | null;
  automation_requires_follow: boolean;
  automation_follow_prompt_message: string | null;
  automation_ai_enabled: boolean;
  automation_ai_intents: Partial<Record<CommentIntent, AiIntentRule>> | null;
}

async function fetchWithBackoff(
  url: string,
  options: RequestInit,
  retries = 3,
  delay = 1000
): Promise<Response> {
  try {
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429 && retries > 0) {
      await recordAudit('rate_limit', 'warn', 'Meta DM API 429; backing off', {
        delay,
      });
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithBackoff(url, options, retries - 1, delay * 2);
    }
    return res;
  } catch (err) {
    if (retries > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithBackoff(url, options, retries - 1, delay * 2);
    }
    throw err;
  }
}

export async function buildFinalMessagePayload(params: {
  automationId: string;
  message?: string | null;
  links?: string[] | null;
}): Promise<{
  text: string;
  messagePayload: Record<string, unknown>;
}> {
  const finalMsg = params.message || '';
  const links = (params.links || []).filter((l) => l.trim().length > 0);
  let plainText = finalMsg;
  const trackingLinks: string[] = [];
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  ).replace(/\/$/, '');

  if (links.length > 0) {
    for (const link of links) {
      const inserted = await queryOne<{ id: string }>(
        `INSERT INTO tracked_links (automation_id, original_url) VALUES ($1::uuid, $2) RETURNING id`,
        [params.automationId, link]
      );
      if (inserted?.id) {
        trackingLinks.push(`${siteUrl}/r/${inserted.id}`);
      } else {
        trackingLinks.push(link);
      }
    }
    plainText = (finalMsg ? `${finalMsg}\n\n` : '') + trackingLinks.join('\n');
  }

  if (trackingLinks.length > 0) {
    const templateButtons = trackingLinks.slice(0, 3).map((url, idx) => ({
      type: 'web_url',
      url,
      title: trackingLinks.length === 1 ? 'Open Link' : `Open Link ${idx + 1}`,
    }));
    const templateText = (
      finalMsg.trim() || 'Here is your requested link:'
    ).slice(0, 640);
    return {
      text: plainText,
      messagePayload: {
        attachment: {
          type: 'template',
          payload: {
            template_type: 'button',
            text: templateText,
            buttons: templateButtons,
          },
        },
      },
    };
  }

  return {
    text: plainText || 'Thanks for connecting!',
    messagePayload: { text: plainText || 'Thanks for connecting!' },
  };
}

export function buildFollowPrompt(
  followPromptMessage: string | null | undefined,
  igUsername?: string,
  buttonTitle = 'I followed!'
): {
  text: string;
  messagePayload: Record<string, unknown>;
} {
  let followPrompt =
    followPromptMessage ||
    'Hey! Thanks for commenting. Follow my account first to unlock your link.';
  if (igUsername) {
    followPrompt += `\n\n👉 Follow @${igUsername} and tap "${buttonTitle}" below.`;
  }
  return {
    text: followPrompt,
    messagePayload: {
      text: followPrompt,
      quick_replies: [
        {
          content_type: 'text',
          title: buttonTitle,
          payload: 'I_FOLLOWED',
        },
      ],
    },
  };
}

async function checkFollowStatus(params: {
  senderId: string;
  accessToken: string;
  loginMode: string;
  contactId: string;
  automationId: string;
  failOpenOnError: boolean;
  dryRun: boolean;
}): Promise<{ following: boolean; verified: boolean; reason: string }> {
  if (params.dryRun) {
    const contact = await queryOne<{ follows_business: boolean | null }>(
      'SELECT follows_business FROM contacts WHERE id = $1::uuid',
      [params.contactId]
    );
    const simFollowing = contact?.follows_business === true;
    await execute(
      `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
       VALUES ($1::uuid, $2::uuid, 'out', $3, $4)`,
      [
        params.contactId,
        params.automationId,
        `[Dry-Run] Follow status simulated as ${simFollowing}`,
        simFollowing ? 'follow_passed' : 'follow_failed',
      ]
    );
    return {
      following: simFollowing,
      verified: true,
      reason: 'Simulated in Dry-Run mode',
    };
  }

  try {
    const base = getGraphBase(params.loginMode);
    const res = await fetchWithBackoff(
      `${base}/${params.senderId}?fields=is_user_follow_business&access_token=${encodeURIComponent(
        params.accessToken
      )}`,
      { method: 'GET', cache: 'no-store' }
    );
    const data = (await res.json()) as {
      is_user_follow_business?: boolean;
      error?: { message?: string; code?: number };
    };

    if (data.error || data.is_user_follow_business === undefined) {
      const reason =
        data.error?.message ||
        'is_user_follow_business unavailable (DM consent or permission required)';
      await recordAudit('dm', 'warn', 'Follow check returned unavailable', {
        senderId: params.senderId,
        reason,
        failOpen: params.failOpenOnError,
      });

      if (params.failOpenOnError) {
        await execute(
          `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
           VALUES ($1::uuid, $2::uuid, 'out', $3, 'follow_passed')`,
          [
            params.contactId,
            params.automationId,
            `Follow check passed (fallback on error: ${reason})`,
          ]
        );
        return { following: true, verified: false, reason };
      }

      await execute(
        `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
         VALUES ($1::uuid, $2::uuid, 'out', $3, 'follow_failed')`,
        [
          params.contactId,
          params.automationId,
          `Follow verification pending (${reason})`,
        ]
      );
      return { following: false, verified: false, reason };
    }

    const isFollowing = Boolean(data.is_user_follow_business);
    await execute(
      `UPDATE contacts SET follows_business = $1 WHERE id = $2::uuid`,
      [isFollowing, params.contactId]
    );
    await execute(
      `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
       VALUES ($1::uuid, $2::uuid, 'out', $3, $4)`,
      [
        params.contactId,
        params.automationId,
        isFollowing ? 'Follow check passed' : 'Follow check failed',
        isFollowing ? 'follow_passed' : 'follow_failed',
      ]
    );

    return {
      following: isFollowing,
      verified: true,
      reason: isFollowing ? 'Verified follower' : 'User is not following yet',
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    await recordAudit('dm', 'error', 'Follow check exception', { reason });
    return { following: params.failOpenOnError, verified: false, reason };
  }
}

export async function dispatchInstagramDm(params: {
  igUserId: string;
  loginMode: string;
  accessToken: string;
  contactId: string;
  automationId: string | null;
  recipient: { comment_id: string } | { id: string };
  messagePayload: Record<string, unknown>;
  fallbackText: string;
  aiIntent?: string;
  dryRun: boolean;
}): Promise<{ ok: boolean; status: string; error?: string }> {
  if (params.dryRun) {
    await execute(
      `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
       VALUES ($1::uuid, $2::uuid, 'out', $3, 'dry_run_sent', $4)`,
      [
        params.contactId,
        params.automationId,
        `[Dry-Run] ${params.fallbackText}`,
        params.aiIntent ?? null,
      ]
    );
    await recordAudit('dm', 'info', 'Dry-run simulated DM send', {
      recipient: params.recipient,
      text: params.fallbackText,
      aiIntent: params.aiIntent,
    });
    return { ok: true, status: 'dry_run_sent' };
  }

  const base = getGraphBase(params.loginMode);
  const sendRequest = async (msgObj: Record<string, unknown>) => {
    const res = await fetchWithBackoff(`${base}/${params.igUserId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: params.recipient,
        message: msgObj,
        access_token: params.accessToken,
      }),
    });
    return (await res.json()) as {
      message_id?: string;
      error?: { message?: string; code?: number };
    };
  };

  let dmData = await sendRequest(params.messagePayload);

  if (dmData.error && 'attachment' in params.messagePayload && params.fallbackText) {
    dmData = await sendRequest({ text: params.fallbackText });
  }

  if (dmData.error) {
    const errMsg = dmData.error.message || 'Unknown Meta DM error';
    await execute(
      `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
       VALUES ($1::uuid, $2::uuid, 'out', $3, $4, $5)`,
      [
        params.contactId,
        params.automationId,
        params.fallbackText,
        `failed: ${errMsg}`,
        params.aiIntent ?? null,
      ]
    );
    await recordAudit('dm', 'error', `Meta DM send failed: ${errMsg}`, {
      code: dmData.error.code,
      recipient: params.recipient,
    });
    return { ok: false, status: 'failed', error: errMsg };
  }

  await execute(
    `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
     VALUES ($1::uuid, $2::uuid, 'out', $3, 'sent', $4)`,
    [
      params.contactId,
      params.automationId,
      params.fallbackText,
      params.aiIntent ?? null,
    ]
  );
  return { ok: true, status: 'sent' };
}

async function sendOrQueueReply(params: {
  account: AccountRow;
  accessToken: string;
  contactId: string;
  comment: InstagramComment;
  automation: InstagramAutomation;
  text: string;
  messagePayload: Record<string, unknown>;
  aiIntent?: string;
  maxDmsPerHour: number;
  dryRun: boolean;
}) {
  const currentHourSends = await getHourlyDmCount(params.account.id);

  if (currentHourSends < params.maxDmsPerHour) {
    await dispatchInstagramDm({
      igUserId: params.account.ig_user_id,
      loginMode: params.account.login_mode,
      accessToken: params.accessToken,
      contactId: params.contactId,
      automationId: params.automation.id,
      recipient: { comment_id: params.comment.id },
      messagePayload: params.messagePayload,
      fallbackText: params.text,
      aiIntent: params.aiIntent,
      dryRun: params.dryRun,
    });
    return 'dispatched';
  }

  await execute(
    `INSERT INTO send_queue (account_id, contact_id, automation_id, payload, scheduled_for)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4::jsonb, now() + interval '5 minutes')`,
    [
      params.account.id,
      params.contactId,
      params.automation.id,
      JSON.stringify({
        comment_id: params.comment.id,
        message: params.text,
        message_payload: params.messagePayload,
        comment_created_time: params.comment.created_time,
        ai_intent: params.aiIntent,
      }),
    ]
  );
  await recordAudit('rate_limit', 'warn', 'Hourly DM limit reached; queued reply', {
    currentHourSends,
    maxDmsPerHour: params.maxDmsPerHour,
    commentId: params.comment.id,
  });
  return 'queued';
}

async function upsertContact(params: {
  accountId: string;
  igsid: string;
  username?: string;
}): Promise<ContactRow> {
  const existing = await queryOne<ContactRow>(
    `SELECT * FROM contacts WHERE account_id = $1::uuid AND igsid = $2`,
    [params.accountId, params.igsid]
  );
  if (existing) {
    const updated = await queryOne<ContactRow>(
      `UPDATE contacts
       SET last_interaction_at = now(),
           username = COALESCE(NULLIF($1, ''), username)
       WHERE id = $2::uuid
       RETURNING *`,
      [params.username || '', existing.id]
    );
    return updated ?? existing;
  }

  const inserted = await queryOne<ContactRow>(
    `INSERT INTO contacts (account_id, igsid, username, last_interaction_at)
     VALUES ($1::uuid, $2, $3, now())
     RETURNING *`,
    [params.accountId, params.igsid, params.username || `user_${params.igsid.slice(-6)}`]
  );
  if (!inserted) {
    throw new Error('Failed to create contact.');
  }
  return inserted;
}

export async function handleCommentTrigger(
  comment: InstagramComment,
  automation: InstagramAutomation,
  options: { forceDryRun?: boolean } = {}
) {
  const gate = await checkActionGate('dm');
  if (!gate.allowed) {
    await recordAudit('dm', 'warn', 'Comment trigger blocked by safety gate', {
      commentId: comment.id,
      reason: gate.reason,
    });
    return { status: 'blocked', reason: gate.reason };
  }

  const dryRun = options.forceDryRun ?? gate.dryRun;

  const account = await queryOne<AccountRow>(
    `SELECT id, ig_user_id, ig_username, login_mode, encrypted_access_token, webhook_account_id
     FROM accounts WHERE id = $1::uuid`,
    [automation.account_id]
  );
  if (!account) {
    throw new Error(`Account not found: ${automation.account_id}`);
  }

  const accessToken = dryRun
    ? 'dry-run-token'
    : decrypt(account.encrypted_access_token);

  if (comment.parent_id) {
    return { status: 'skipped', reason: 'Threaded reply skipped' };
  }

  if (
    comment.from?.username &&
    account.ig_username &&
    comment.from.username.toLowerCase() === account.ig_username.toLowerCase()
  ) {
    return { status: 'skipped', reason: 'Self-comment skipped' };
  }

  const replies = automation.public_reply_variants || [];
  if (
    replies.some(
      (v) => v.trim().toLowerCase() === (comment.text || '').trim().toLowerCase()
    )
  ) {
    return { status: 'skipped', reason: 'Matched public reply variant' };
  }

  if (comment.created_time) {
    const sevenDays = 7 * 24 * 60 * 60;
    if (Math.floor(Date.now() / 1000) - comment.created_time > sevenDays) {
      return { status: 'skipped', reason: 'Comment older than 7 days' };
    }
  }

  // AI Intent Classification (when enabled on automation)
  let detectedIntent: CommentIntent | undefined;
  let intentRule: AiIntentRule | undefined;
  if (automation.ai_enabled && comment.text) {
    const aiResult = await classifyCommentIntent(comment.text);
    detectedIntent = aiResult.intent;
    await recordAudit('ai', 'info', `Classified comment as ${aiResult.intent}`, {
      commentId: comment.id,
      provider: aiResult.provider,
      model: aiResult.model,
      confidence: aiResult.confidence,
      reason: aiResult.reason,
    });

    if (aiResult.intent === 'SPAM') {
      return { status: 'ignored_spam', intent: aiResult.intent };
    }

    const mapped = automation.ai_intents?.[aiResult.intent];
    if (mapped && mapped.enabled !== false && mapped.message) {
      intentRule = mapped;
    }
  }

  // Optional Public Reply
  if (replies.length > 0) {
    const randomReply = replies[Math.floor(Math.random() * replies.length)];
    if (dryRun) {
      await recordAudit('dm', 'info', 'Dry-run simulated public comment reply', {
        commentId: comment.id,
        reply: randomReply,
      });
    } else {
      const base = getGraphBase(account.login_mode);
      await fetchWithBackoff(`${base}/${comment.id}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: randomReply,
          access_token: accessToken,
        }),
      });
    }
  }

  if (!comment.from?.id) {
    throw new Error('Comment payload missing from.id');
  }

  const contact = await upsertContact({
    accountId: account.id,
    igsid: comment.from.id,
    username: comment.from.username,
  });

  await execute(
    `INSERT INTO message_log (contact_id, automation_id, direction, content, status, ai_intent)
     VALUES ($1::uuid, $2::uuid, 'in', $3, 'comment_received', $4)`,
    [contact.id, automation.id, comment.text || '', detectedIntent ?? null]
  );

  const effectiveRequiresFollow =
    intentRule?.requires_follow ?? automation.requires_follow ?? false;
  const effectiveMessage = intentRule?.message ?? automation.message;
  const effectiveLinks = intentRule?.links ?? automation.links;

  let messageText = '';
  let messagePayload: Record<string, unknown> = {};
  let nextStep = 'completed';

  if (effectiveRequiresFollow) {
    const followCheck = await checkFollowStatus({
      senderId: comment.from.id,
      accessToken,
      loginMode: account.login_mode,
      contactId: contact.id,
      automationId: automation.id,
      failOpenOnError: false,
      dryRun,
    });

    if (followCheck.following) {
      const finalMsg = await buildFinalMessagePayload({
        automationId: automation.id,
        message: effectiveMessage,
        links: effectiveLinks,
      });
      messageText = finalMsg.text;
      messagePayload = finalMsg.messagePayload;
      nextStep = 'completed';
    } else {
      const prompt = buildFollowPrompt(
        automation.follow_prompt_message,
        account.ig_username
      );
      messageText = prompt.text;
      messagePayload = prompt.messagePayload;
      nextStep = 'awaiting_follow_recheck';
    }
  } else {
    const finalMsg = await buildFinalMessagePayload({
      automationId: automation.id,
      message: effectiveMessage,
      links: effectiveLinks,
    });
    messageText = finalMsg.text;
    messagePayload = finalMsg.messagePayload;
    nextStep = 'completed';
  }

  const delivery = await sendOrQueueReply({
    account,
    accessToken,
    contactId: contact.id,
    comment,
    automation,
    text: messageText,
    messagePayload,
    aiIntent: detectedIntent,
    maxDmsPerHour: gate.settings.max_dms_per_hour,
    dryRun,
  });

  const existingState = await queryOne<{ id: string }>(
    `SELECT id FROM conversation_state WHERE contact_id = $1::uuid AND automation_id = $2::uuid`,
    [contact.id, automation.id]
  );

  if (existingState) {
    await execute(
      `UPDATE conversation_state
       SET current_step = $1, reprompt_count = 0, window_expires_at = now() + interval '24 hours'
       WHERE id = $2::uuid`,
      [nextStep, existingState.id]
    );
  } else {
    await execute(
      `INSERT INTO conversation_state (contact_id, automation_id, current_step, reprompt_count, window_expires_at)
       VALUES ($1::uuid, $2::uuid, $3, 0, now() + interval '24 hours')`,
      [contact.id, automation.id, nextStep]
    );
  }

  return {
    status: delivery,
    nextStep,
    detectedIntent: detectedIntent ?? null,
    dryRun,
  };
}

export async function handleMessageEvent(
  senderId: string,
  recipientId: string,
  text: string,
  options: { isStoryReply?: boolean; username?: string; forceDryRun?: boolean } = {}
) {
  const gate = await checkActionGate('dm');
  if (!gate.allowed) {
    await recordAudit('dm', 'warn', 'Incoming DM blocked by safety gate', {
      senderId,
      reason: gate.reason,
    });
    return { status: 'blocked', reason: gate.reason };
  }

  const dryRun = options.forceDryRun ?? gate.dryRun;

  const account = await queryOne<AccountRow>(
    `SELECT id, ig_user_id, ig_username, login_mode, encrypted_access_token, webhook_account_id
     FROM accounts ORDER BY created_at DESC LIMIT 1`
  );
  if (!account) {
    return { status: 'no_account' };
  }

  const accessToken = dryRun
    ? 'dry-run-token'
    : decrypt(account.encrypted_access_token);

  const contact = await upsertContact({
    accountId: account.id,
    igsid: senderId,
    username: options.username,
  });

  const activeStates = await query<ConversationStateRow>(
    `SELECT
       cs.id,
       cs.contact_id,
       cs.automation_id,
       cs.current_step,
       cs.reprompt_count,
       cs.window_expires_at,
       a.name AS automation_name,
       a.message AS automation_message,
       a.links AS automation_links,
       a.requires_follow AS automation_requires_follow,
       a.follow_prompt_message AS automation_follow_prompt_message,
       a.ai_enabled AS automation_ai_enabled,
       a.ai_intents AS automation_ai_intents
     FROM conversation_state cs
     JOIN automations a ON a.id = cs.automation_id
     WHERE cs.contact_id = $1::uuid
       AND cs.window_expires_at > now()
     ORDER BY cs.created_at DESC`,
    [contact.id]
  );

  const primaryAutomationId = activeStates[0]?.automation_id ?? null;

  await execute(
    `INSERT INTO message_log (contact_id, automation_id, direction, content, status)
     VALUES ($1::uuid, $2::uuid, 'in', $3, $4)`,
    [
      contact.id,
      primaryAutomationId,
      text,
      options.isStoryReply ? 'story_reply_received' : 'dm_received',
    ]
  );

  // 1. Check if user is tapping "I followed!" for pending Follow-Gate states
  const pendingFollowStates = activeStates.filter(
    (s) => s.current_step === 'awaiting_follow_recheck'
  );

  const normalized = text.trim().toLowerCase();
  const isTapFollowed =
    text.trim() === 'I_FOLLOWED' ||
    normalized === 'i followed!' ||
    normalized === 'i followed! ✅' ||
    normalized === 'i followed' ||
    normalized === 'followed' ||
    normalized === 'done';

  if (pendingFollowStates.length > 0 && isTapFollowed) {
    const followCheck = await checkFollowStatus({
      senderId,
      accessToken,
      loginMode: account.login_mode,
      contactId: contact.id,
      automationId: pendingFollowStates[0].automation_id,
      failOpenOnError: !gate.settings.strict_follow_check,
      dryRun,
    });

    if (followCheck.following) {
      for (const state of pendingFollowStates) {
        const claimed = await queryOne<{ id: string }>(
          `UPDATE conversation_state
           SET current_step = 'completed'
           WHERE id = $1::uuid AND current_step = 'awaiting_follow_recheck'
           RETURNING id`,
          [state.id]
        );
        if (!claimed) continue;

        const finalMsg = await buildFinalMessagePayload({
          automationId: state.automation_id,
          message: state.automation_message,
          links: state.automation_links,
        });

        await dispatchInstagramDm({
          igUserId: account.ig_user_id,
          loginMode: account.login_mode,
          accessToken,
          contactId: contact.id,
          automationId: state.automation_id,
          recipient: { id: senderId },
          messagePayload: finalMsg.messagePayload,
          fallbackText: finalMsg.text,
          dryRun,
        });
      }
      return { status: 'follow_verified_links_sent', count: pendingFollowStates.length };
    }

    // Not following yet — re-prompt up to max_follow_reprompts
    const topState = pendingFollowStates[0];
    if (topState.reprompt_count < gate.settings.max_follow_reprompts) {
      await execute(
        `UPDATE conversation_state SET reprompt_count = reprompt_count + 1 WHERE id = $1::uuid`,
        [topState.id]
      );
      const reprompt = buildFollowPrompt(
        "I couldn't verify your follow yet. Please follow my account and tap the button again!",
        account.ig_username,
        'I followed! ✅'
      );
      await dispatchInstagramDm({
        igUserId: account.ig_user_id,
        loginMode: account.login_mode,
        accessToken,
        contactId: contact.id,
        automationId: topState.automation_id,
        recipient: { id: senderId },
        messagePayload: reprompt.messagePayload,
        fallbackText: reprompt.text,
        dryRun,
      });
      return { status: 'follow_reprompted', attempt: topState.reprompt_count + 1 };
    }

    await recordAudit('dm', 'info', 'Max follow re-prompts reached; stopping to avoid spam', {
      contactId: contact.id,
    });
    return { status: 'follow_max_reprompts_reached' };
  }

  // 2. Welcome DM for first-time user-initiated DM or Story Reply
  const settings = await getSafetySettings();
  if (!contact.welcomed_at && settings.welcome_dm_enabled && settings.welcome_dm_message) {
    await execute(`UPDATE contacts SET welcomed_at = now() WHERE id = $1::uuid`, [
      contact.id,
    ]);
    await dispatchInstagramDm({
      igUserId: account.ig_user_id,
      loginMode: account.login_mode,
      accessToken,
      contactId: contact.id,
      automationId: null,
      recipient: { id: senderId },
      messagePayload: { text: settings.welcome_dm_message },
      fallbackText: settings.welcome_dm_message,
      dryRun,
    });
    return { status: 'welcome_dm_sent' };
  }

  // 3. Active DM or Story Reply keyword/AI automations
  const dmAutomations = await query<InstagramAutomation>(
    `SELECT * FROM automations
     WHERE account_id = $1::uuid
       AND is_active = true
       AND trigger_type = ANY($2::text[])
     ORDER BY created_at DESC`,
    [account.id, options.isStoryReply ? ['story_reply', 'dm'] : ['dm']]
  );

  for (const auto of dmAutomations) {
    const keywords = auto.keywords || [];
    const matchedKeyword =
      keywords.length === 0 ||
      keywords.some((kw) => normalized.includes(kw.toLowerCase()));

    if (!matchedKeyword && !auto.ai_enabled) continue;

    let detectedIntent: CommentIntent | undefined;
    let intentRule: AiIntentRule | undefined;
    if (auto.ai_enabled && text) {
      const aiRes = await classifyCommentIntent(text);
      detectedIntent = aiRes.intent;
      if (aiRes.intent === 'SPAM') {
        return { status: 'ignored_spam', intent: 'SPAM' };
      }
      const mapped = auto.ai_intents?.[aiRes.intent];
      if (mapped && mapped.enabled !== false && mapped.message) {
        intentRule = mapped;
      } else if (!matchedKeyword) {
        continue;
      }
    }

    const finalMsg = await buildFinalMessagePayload({
      automationId: auto.id,
      message: intentRule?.message ?? auto.message,
      links: intentRule?.links ?? auto.links,
    });

    await dispatchInstagramDm({
      igUserId: account.ig_user_id,
      loginMode: account.login_mode,
      accessToken,
      contactId: contact.id,
      automationId: auto.id,
      recipient: { id: senderId },
      messagePayload: finalMsg.messagePayload,
      fallbackText: finalMsg.text,
      aiIntent: detectedIntent,
      dryRun,
    });
    return { status: 'dm_automation_sent', automationId: auto.id, intent: detectedIntent };
  }

  return { status: 'no_matching_dm_rule' };
}

export async function initializeAccountIfNeeded(): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const row = await queryOne<{ cnt: string }>(
      'SELECT COUNT(*)::text AS cnt FROM accounts'
    );
    if (Number(row?.cnt ?? 0) > 0) {
      return { success: true };
    }

    const token = process.env.META_INITIAL_ACCESS_TOKEN;
    const appId = process.env.META_APP_ID;
    const appSecret = process.env.META_APP_SECRET;

    if (!token || !appId || !appSecret) {
      return {
        success: false,
        error:
          'Connect your Instagram Professional account in Settings (or configure META_APP_ID, META_APP_SECRET, and META_INITIAL_ACCESS_TOKEN).',
      };
    }

    const meRes = await fetch(
      `https://graph.instagram.com/${GRAPH_VERSION}/me?fields=id,username&access_token=${encodeURIComponent(
        token
      )}`,
      { cache: 'no-store' }
    );
    const meData = (await meRes.json()) as {
      id?: string;
      username?: string;
      error?: { message?: string };
    };

    if (meData.error || !meData.id || !meData.username) {
      throw new MetaApiError(
        meData.error?.message || 'Could not verify Instagram token',
        meRes.status
      );
    }

    await execute(
      `INSERT INTO accounts (ig_user_id, ig_username, login_mode, encrypted_access_token, app_id, encrypted_app_secret)
       VALUES ($1, $2, 'instagram', $3, $4, $5)
       ON CONFLICT (ig_user_id) DO UPDATE
       SET ig_username = EXCLUDED.ig_username,
           encrypted_access_token = EXCLUDED.encrypted_access_token,
           app_id = EXCLUDED.app_id,
           encrypted_app_secret = EXCLUDED.encrypted_app_secret,
           updated_at = now()`,
      [meData.id, meData.username, encrypt(token), appId, encrypt(appSecret)]
    );

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
