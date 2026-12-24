import { NextRequest, NextResponse } from 'next/server';
import { execute, query, queryOne } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const account = await queryOne<{ id: string }>(
    'SELECT id FROM accounts ORDER BY created_at DESC LIMIT 1'
  );
  if (!account) {
    return NextResponse.json({ automations: [], accountConnected: false });
  }
  const automations = await query(
    `SELECT * FROM automations WHERE account_id = $1::uuid ORDER BY created_at DESC`,
    [account.id]
  );
  return NextResponse.json({ automations, accountConnected: true });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      id?: string;
      name: string;
      triggerType: 'comment' | 'dm' | 'story_reply' | 'story_mention';
      mediaScope: 'specific' | 'any' | 'next';
      mediaId?: string | null;
      keywords?: string[];
      publicReplyVariants?: string[];
      message?: string;
      links?: string[];
      requiresFollow?: boolean;
      followPromptMessage?: string | null;
      aiEnabled?: boolean;
      aiIntents?: Record<string, unknown>;
      isActive?: boolean;
    };

    const account = await queryOne<{ id: string }>(
      'SELECT id FROM accounts ORDER BY created_at DESC LIMIT 1'
    );
    if (!account) {
      return NextResponse.json(
        { error: 'Connect an Instagram account in Settings first (or seed a sandbox account in Simulator).' },
        { status: 400 }
      );
    }

    if (body.id) {
      const updated = await queryOne(
        `UPDATE automations SET
          name = $1,
          trigger_type = $2,
          media_scope = $3,
          media_id = $4,
          keywords = $5::text[],
          public_reply_variants = $6::text[],
          message = $7,
          links = $8::text[],
          requires_follow = $9,
          follow_prompt_message = $10,
          ai_enabled = $11,
          ai_intents = $12::jsonb,
          is_active = $13,
          updated_at = now()
         WHERE id = $14::uuid
         RETURNING *`,
        [
          body.name,
          body.triggerType,
          body.mediaScope,
          body.mediaId ?? null,
          body.keywords ?? [],
          body.publicReplyVariants ?? [],
          body.message ?? '',
          body.links ?? [],
          body.requiresFollow ?? false,
          body.followPromptMessage ?? null,
          body.aiEnabled ?? false,
          JSON.stringify(body.aiIntents ?? {}),
          body.isActive ?? true,
          body.id,
        ]
      );
      return NextResponse.json({ automation: updated });
    }

    const inserted = await queryOne(
      `INSERT INTO automations (
         account_id, name, trigger_type, media_scope, media_id, keywords,
         public_reply_variants, message, links, requires_follow, follow_prompt_message,
         ai_enabled, ai_intents, is_active
       )
       VALUES ($1::uuid, $2, $3, $4, $5, $6::text[], $7::text[], $8, $9::text[], $10, $11, $12, $13::jsonb, $14)
       RETURNING *`,
      [
        account.id,
        body.name,
        body.triggerType,
        body.mediaScope,
        body.mediaId ?? null,
        body.keywords ?? [],
        body.publicReplyVariants ?? [],
        body.message ?? '',
        body.links ?? [],
        body.requiresFollow ?? false,
        body.followPromptMessage ?? null,
        body.aiEnabled ?? false,
        JSON.stringify(body.aiIntents ?? {}),
        body.isActive ?? true,
      ]
    );
    return NextResponse.json({ automation: inserted });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  }
  await execute('DELETE FROM automations WHERE id = $1::uuid', [id]);
  return NextResponse.json({ success: true });
}
