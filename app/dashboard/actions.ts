'use server';

import { revalidatePath } from 'next/cache';
import { execute, queryOne } from '@/lib/db';

export type AutomationInput = {
  accountId: string;
  name: string;
  triggerType: 'comment' | 'dm' | 'story_reply' | 'story_mention';
  mediaScope: 'specific' | 'any' | 'next';
  mediaId: string | null;
  keywords: string[];
  publicReplyVariants: string[];
  message: string;
  links: string[];
  requiresFollow: boolean;
  followPromptMessage?: string | null;
  aiEnabled?: boolean;
  aiIntents?: Record<string, unknown>;
  isActive: boolean;
};

export async function savePostAutomation(input: AutomationInput) {
  const account = await queryOne<{ id: string }>(
    `SELECT id FROM accounts WHERE id = $1::uuid`,
    [input.accountId]
  );

  if (!account) {
    throw new Error('Account not found.');
  }

  const existingAutomation =
    input.mediaScope === 'specific' && input.mediaId
      ? await queryOne<{ id: string }>(
          `SELECT id FROM automations
           WHERE account_id = $1::uuid AND media_id = $2 AND media_scope = 'specific'
           LIMIT 1`,
          [input.accountId, input.mediaId]
        )
      : null;

  if (existingAutomation) {
    await execute(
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
       WHERE id = $14::uuid`,
      [
        input.name,
        input.triggerType,
        input.mediaScope,
        input.mediaId,
        input.keywords,
        input.publicReplyVariants,
        input.message,
        input.links,
        input.requiresFollow,
        input.followPromptMessage || null,
        input.aiEnabled ?? false,
        JSON.stringify(input.aiIntents ?? {}),
        input.isActive,
        existingAutomation.id,
      ]
    );
  } else {
    await execute(
      `INSERT INTO automations (
         account_id, name, trigger_type, media_scope, media_id, keywords,
         public_reply_variants, message, links, requires_follow, follow_prompt_message,
         ai_enabled, ai_intents, is_active
       )
       VALUES ($1::uuid, $2, $3, $4, $5, $6::text[], $7::text[], $8, $9::text[], $10, $11, $12, $13::jsonb, $14)`,
      [
        input.accountId,
        input.name,
        input.triggerType,
        input.mediaScope,
        input.mediaId,
        input.keywords,
        input.publicReplyVariants,
        input.message,
        input.links,
        input.requiresFollow,
        input.followPromptMessage || null,
        input.aiEnabled ?? false,
        JSON.stringify(input.aiIntents ?? {}),
        input.isActive,
      ]
    );
  }

  revalidatePath('/dashboard');
  return { success: true };
}
