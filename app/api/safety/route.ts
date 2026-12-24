import { NextRequest, NextResponse } from 'next/server';
import { encrypt } from '@/lib/crypto';
import { queryOne } from '@/lib/db';
import {
  getHourlyDmCount,
  getRecentAuditLogs,
  getSafetySettings,
  recordAudit,
  updateSafetySettings,
} from '@/lib/safety';

export const dynamic = 'force-dynamic';

export async function GET() {
  const settings = await getSafetySettings();
  const account = await queryOne<{ id: string }>(
    'SELECT id FROM accounts ORDER BY created_at DESC LIMIT 1'
  );
  const hourlyDmCount = account ? await getHourlyDmCount(account.id) : 0;
  const auditLogs = await getRecentAuditLogs(40);

  return NextResponse.json({
    settings: {
      ...settings,
      encrypted_ai_api_key: settings.encrypted_ai_api_key ? 'CONFIGURED' : null,
      hasEnvAiKey: Boolean(
        (process.env.XAI_API_KEY && process.env.XAI_API_KEY.length > 15) ||
          (process.env.GROK_API_KEY && process.env.GROK_API_KEY.length > 15) ||
          (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.length > 15)
      ),
    },
    hourlyDmCount,
    auditLogs,
  });
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      emergency_kill_switch?: boolean;
      pause_dms?: boolean;
      pause_publishing?: boolean;
      dry_run_mode?: boolean;
      max_dms_per_hour?: number;
      max_follow_reprompts?: number;
      strict_follow_check?: boolean;
      ai_provider?: string;
      ai_model?: string;
      ai_api_key?: string;
      clear_ai_api_key?: boolean;
      welcome_dm_enabled?: boolean;
      welcome_dm_message?: string;
    };

    let encryptedKey: string | null | undefined = undefined;
    if (body.clear_ai_api_key) {
      encryptedKey = null;
    } else if (body.ai_api_key && body.ai_api_key.trim().length > 8) {
      encryptedKey = encrypt(body.ai_api_key.trim());
    }

    const updated = await updateSafetySettings({
      emergency_kill_switch: body.emergency_kill_switch,
      pause_dms: body.pause_dms,
      pause_publishing: body.pause_publishing,
      dry_run_mode: body.dry_run_mode,
      max_dms_per_hour: body.max_dms_per_hour,
      max_follow_reprompts: body.max_follow_reprompts,
      strict_follow_check: body.strict_follow_check,
      ai_provider: body.ai_provider,
      ai_model: body.ai_model,
      encrypted_ai_api_key: encryptedKey,
      welcome_dm_enabled: body.welcome_dm_enabled,
      welcome_dm_message: body.welcome_dm_message,
    });

    await recordAudit('safety', 'info', 'Updated safety & AI settings', {
      emergency_kill_switch: updated.emergency_kill_switch,
      pause_dms: updated.pause_dms,
      pause_publishing: updated.pause_publishing,
      dry_run_mode: updated.dry_run_mode,
      max_dms_per_hour: updated.max_dms_per_hour,
      ai_provider: updated.ai_provider,
      welcome_dm_enabled: updated.welcome_dm_enabled,
    });

    return NextResponse.json({
      settings: {
        ...updated,
        encrypted_ai_api_key: updated.encrypted_ai_api_key ? 'CONFIGURED' : null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
