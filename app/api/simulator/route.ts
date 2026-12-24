import { NextRequest, NextResponse } from 'next/server';
import { classifyCommentIntent } from '@/lib/ai';
import { encrypt } from '@/lib/crypto';
import { execute, query, queryOne } from '@/lib/db';
import {
  handleCommentTrigger,
  handleMessageEvent,
  type InstagramAutomation,
} from '@/lib/instagram';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      mode:
        | 'classify_only'
        | 'simulate_comment'
        | 'simulate_follow_tap'
        | 'simulate_dm'
        | 'seed_demo_workspace';
      text?: string;
      username?: string;
      senderId?: string;
      isFollowing?: boolean;
      requiresFollow?: boolean;
    };

    if (body.mode === 'classify_only') {
      const classification = await classifyCommentIntent(body.text || '');
      return NextResponse.json({ classification });
    }

    if (body.mode === 'seed_demo_workspace') {
      let account = await queryOne<{ id: string; ig_username: string }>(
        'SELECT id, ig_username FROM accounts ORDER BY created_at DESC LIMIT 1'
      );
      if (!account) {
        account = await queryOne<{ id: string; ig_username: string }>(
          `INSERT INTO accounts (ig_user_id, ig_username, login_mode, encrypted_access_token)
           VALUES ('demo_ig_charan_exe', 'charan_.exe_', 'instagram', $1)
           ON CONFLICT (ig_user_id) DO UPDATE SET updated_at = now()
           RETURNING id, ig_username`,
          [encrypt('sandbox_demo_token_replace_with_meta_oauth')]
        );
      }

      const existingRule = await queryOne<{ id: string }>(
        `SELECT id FROM automations WHERE account_id = $1::uuid AND name = 'AI Comment-to-DM (Global Demo)'`,
        [account!.id]
      );
      if (!existingRule) {
        await execute(
          `INSERT INTO automations (
             account_id, name, trigger_type, media_scope, keywords,
             public_reply_variants, message, links, requires_follow,
             follow_prompt_message, ai_enabled, ai_intents, is_active
           )
           VALUES (
             $1::uuid,
             'AI Comment-to-DM (Global Demo)',
             'comment',
             'any',
             ARRAY['GOOGLE', 'LINK'],
             ARRAY['Sent you a DM! Check your inbox', 'Check your DMs!'],
             'Awesome! Thanks for connecting. Here is your registration link:',
             ARRAY['https://example.com/register'],
             true,
             'Hey! Follow @charan_.exe_ first and tap I followed! below to unlock your link.',
             true,
             $2::jsonb,
             true
           )`,
          [
            account!.id,
            JSON.stringify({
              LINK: {
                enabled: true,
                requires_follow: true,
                message: 'Here is the link you asked for!',
                links: ['https://example.com/register'],
              },
              PRICE: {
                enabled: true,
                requires_follow: false,
                message: 'Full access is completely free for community members!',
                links: [],
              },
              DETAILS: {
                enabled: true,
                requires_follow: false,
                message: 'Here are the full event details and schedule:',
                links: ['https://example.com/details'],
              },
              GREETING: {
                enabled: true,
                requires_follow: false,
                message: 'Hey! Thanks for the support — reply LINK anytime if you need the resource!',
                links: [],
              },
            }),
          ]
        );
      }
      return NextResponse.json({ success: true, account });
    }

    const account = await queryOne<{ id: string; ig_user_id: string }>(
      'SELECT id, ig_user_id FROM accounts ORDER BY created_at DESC LIMIT 1'
    );
    if (!account) {
      return NextResponse.json(
        { error: 'No account in DB yet. Click "Seed Sandbox Account & AI Rule" first.' },
        { status: 400 }
      );
    }

    const simSenderId = body.senderId || 'sim_user_1001';
    const simUsername = body.username || 'test_creator_fan';

    if (typeof body.isFollowing === 'boolean') {
      await execute(
        `INSERT INTO contacts (account_id, igsid, username, follows_business)
         VALUES ($1::uuid, $2, $3, $4)
         ON CONFLICT (account_id, igsid) DO UPDATE
         SET follows_business = EXCLUDED.follows_business, last_interaction_at = now()`,
        [account.id, simSenderId, simUsername, body.isFollowing]
      );
    }

    if (body.mode === 'simulate_comment') {
      const automations = await query<InstagramAutomation>(
        `SELECT * FROM automations
         WHERE account_id = $1::uuid AND is_active = true AND trigger_type = 'comment'
         ORDER BY CASE WHEN media_scope = 'specific' THEN 0 ELSE 1 END, created_at DESC`,
        [account.id]
      );
      if (!automations.length) {
        return NextResponse.json(
          { error: 'No active comment automations found. Seed demo rule or create one.' },
          { status: 400 }
        );
      }

      const targetAuto = { ...automations[0] };
      if (typeof body.requiresFollow === 'boolean') {
        targetAuto.requires_follow = body.requiresFollow;
      }

      const result = await handleCommentTrigger(
        {
          id: `sim_comment_${Date.now()}`,
          text: body.text || 'GOOGLE',
          created_time: Math.floor(Date.now() / 1000),
          media: { id: targetAuto.media_id || 'sim_reel_1' },
          from: { id: simSenderId, username: simUsername },
        },
        targetAuto,
        { forceDryRun: true }
      );

      const recentLogs = await query(
        `SELECT ml.direction, ml.content, ml.status, ml.ai_intent, ml.created_at
         FROM message_log ml
         JOIN contacts c ON c.id = ml.contact_id
         WHERE c.igsid = $1
         ORDER BY ml.created_at DESC LIMIT 8`,
        [simSenderId]
      );

      return NextResponse.json({ result, recentLogs });
    }

    if (body.mode === 'simulate_follow_tap' || body.mode === 'simulate_dm') {
      const result = await handleMessageEvent(
        simSenderId,
        account.ig_user_id,
        body.mode === 'simulate_follow_tap' ? 'I_FOLLOWED' : body.text || 'Hi!',
        { username: simUsername, forceDryRun: true }
      );

      const recentLogs = await query(
        `SELECT ml.direction, ml.content, ml.status, ml.ai_intent, ml.created_at
         FROM message_log ml
         JOIN contacts c ON c.id = ml.contact_id
         WHERE c.igsid = $1
         ORDER BY ml.created_at DESC LIMIT 8`,
        [simSenderId]
      );

      return NextResponse.json({ result, recentLogs });
    }

    return NextResponse.json({ error: 'Unknown simulator mode' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
