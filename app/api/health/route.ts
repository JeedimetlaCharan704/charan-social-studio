import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db';
import { getSafetySettings } from '@/lib/safety';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const dbCheck = await queryOne<{ ok: number }>('SELECT 1 AS ok');
    const settings = await getSafetySettings();
    const account = await queryOne<{
      id: string;
      ig_username: string;
      login_mode: string;
    }>('SELECT id, ig_username, login_mode FROM accounts ORDER BY created_at DESC LIMIT 1');

    const hasEnvAi = Boolean(
      (process.env.XAI_API_KEY && process.env.XAI_API_KEY.length > 15) ||
        (process.env.GROK_API_KEY && process.env.GROK_API_KEY.length > 15) ||
        (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.length > 15)
    );

    return NextResponse.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: dbCheck?.ok === 1 ? 'connected' : 'error',
      blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      aiConfigured: Boolean(settings.encrypted_ai_api_key || hasEnvAi),
      aiProvider: settings.ai_provider,
      instagramConnected: Boolean(account),
      instagramUsername: account?.ig_username ?? null,
      safety: {
        emergencyKillSwitch: settings.emergency_kill_switch,
        pauseDms: settings.pause_dms,
        pausePublishing: settings.pause_publishing,
        dryRunMode: settings.dry_run_mode,
        maxDmsPerHour: settings.max_dms_per_hour,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
