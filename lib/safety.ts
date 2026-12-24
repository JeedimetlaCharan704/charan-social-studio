import { query, queryOne, execute } from '@/lib/db';

export interface SafetySettings {
  id: string;
  emergency_kill_switch: boolean;
  pause_dms: boolean;
  pause_publishing: boolean;
  dry_run_mode: boolean;
  max_dms_per_hour: number;
  max_follow_reprompts: number;
  strict_follow_check: boolean;
  ai_provider: string;
  ai_model: string;
  encrypted_ai_api_key: string | null;
  welcome_dm_enabled: boolean;
  welcome_dm_message: string;
  updated_at: string;
}

export const DEFAULT_SAFETY_ID = '00000000-0000-0000-0000-000000000001';

export async function getSafetySettings(): Promise<SafetySettings> {
  const existing = await queryOne<SafetySettings>(
    'SELECT * FROM safety_settings ORDER BY updated_at DESC LIMIT 1'
  );
  if (existing) {
    return existing;
  }

  const inserted = await queryOne<SafetySettings>(
    `INSERT INTO safety_settings (id)
     VALUES ($1::uuid)
     ON CONFLICT (id) DO UPDATE SET updated_at = now()
     RETURNING *`,
    [DEFAULT_SAFETY_ID]
  );

  if (!inserted) {
    throw new Error('Failed to initialize safety_settings row.');
  }
  return inserted;
}

export async function updateSafetySettings(
  patch: Partial<{
    emergency_kill_switch: boolean;
    pause_dms: boolean;
    pause_publishing: boolean;
    dry_run_mode: boolean;
    max_dms_per_hour: number;
    max_follow_reprompts: number;
    strict_follow_check: boolean;
    ai_provider: string;
    ai_model: string;
    encrypted_ai_api_key: string | null;
    welcome_dm_enabled: boolean;
    welcome_dm_message: string;
  }>
): Promise<SafetySettings> {
  const current = await getSafetySettings();
  const safeMaxDms = Math.min(
    200,
    Math.max(10, Number(patch.max_dms_per_hour ?? current.max_dms_per_hour))
  );
  const safeReprompts = Math.min(
    3,
    Math.max(0, Number(patch.max_follow_reprompts ?? current.max_follow_reprompts))
  );

  const updated = await queryOne<SafetySettings>(
    `UPDATE safety_settings SET
      emergency_kill_switch = $1,
      pause_dms = $2,
      pause_publishing = $3,
      dry_run_mode = $4,
      max_dms_per_hour = $5,
      max_follow_reprompts = $6,
      strict_follow_check = $7,
      ai_provider = $8,
      ai_model = $9,
      encrypted_ai_api_key = $10,
      welcome_dm_enabled = $11,
      welcome_dm_message = $12,
      updated_at = now()
     WHERE id = $13::uuid
     RETURNING *`,
    [
      patch.emergency_kill_switch ?? current.emergency_kill_switch,
      patch.pause_dms ?? current.pause_dms,
      patch.pause_publishing ?? current.pause_publishing,
      patch.dry_run_mode ?? current.dry_run_mode,
      safeMaxDms,
      safeReprompts,
      patch.strict_follow_check ?? current.strict_follow_check,
      patch.ai_provider ?? current.ai_provider,
      patch.ai_model ?? current.ai_model,
      patch.encrypted_ai_api_key !== undefined
        ? patch.encrypted_ai_api_key
        : current.encrypted_ai_api_key,
      patch.welcome_dm_enabled ?? current.welcome_dm_enabled,
      patch.welcome_dm_message ?? current.welcome_dm_message,
      current.id,
    ]
  );

  if (!updated) {
    throw new Error('Failed to update safety_settings.');
  }
  return updated;
}

export async function recordAudit(
  category: 'safety' | 'dm' | 'publish' | 'ai' | 'webhook' | 'auth' | 'rate_limit',
  level: 'info' | 'warn' | 'error',
  action: string,
  detail: Record<string, unknown> = {}
): Promise<void> {
  try {
    await execute(
      `INSERT INTO audit_log (category, level, action, detail) VALUES ($1, $2, $3, $4::jsonb)`,
      [category, level, action, JSON.stringify(detail)]
    );
  } catch (err) {
    console.error('[Audit Log Error]', err);
  }
}

export async function getRecentAuditLogs(limit = 60) {
  return query<{
    id: string;
    category: string;
    level: string;
    action: string;
    detail: Record<string, unknown>;
    created_at: string;
  }>(`SELECT * FROM audit_log ORDER BY created_at DESC LIMIT $1`, [limit]);
}

export async function getHourlyDmCount(accountId: string): Promise<number> {
  const row = await queryOne<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt
     FROM message_log ml
     JOIN contacts c ON c.id = ml.contact_id
     WHERE ml.direction = 'out'
       AND c.account_id = $1::uuid
       AND ml.status IN ('sent', 'dry_run_sent')
       AND ml.created_at > now() - interval '1 hour'`,
    [accountId]
  );
  return Number(row?.cnt ?? 0);
}

export async function checkActionGate(kind: 'dm' | 'publish'): Promise<{
  allowed: boolean;
  dryRun: boolean;
  reason?: string;
  settings: SafetySettings;
}> {
  const settings = await getSafetySettings();
  if (settings.emergency_kill_switch) {
    return {
      allowed: false,
      dryRun: settings.dry_run_mode,
      reason: 'Emergency Kill Switch is active — all automations are paused.',
      settings,
    };
  }
  if (kind === 'dm' && settings.pause_dms) {
    return {
      allowed: false,
      dryRun: settings.dry_run_mode,
      reason: 'DM automations are paused in Safety Controls.',
      settings,
    };
  }
  if (kind === 'publish' && settings.pause_publishing) {
    return {
      allowed: false,
      dryRun: settings.dry_run_mode,
      reason: 'Content publishing is paused in Safety Controls.',
      settings,
    };
  }
  return {
    allowed: true,
    dryRun: settings.dry_run_mode,
    settings,
  };
}
