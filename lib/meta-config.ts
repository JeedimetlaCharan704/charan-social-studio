import { decrypt, encrypt } from '@/lib/crypto';
import { execute, queryOne } from '@/lib/db';
import { DEFAULT_SAFETY_ID } from '@/lib/safety';

export interface MetaAppConfig {
  appId: string;
  appSecret: string;
  source: 'db_settings' | 'db_account' | 'env';
}

export async function getMetaAppConfig(): Promise<MetaAppConfig | null> {
  try {
    const safety = await queryOne<{
      meta_app_id: string | null;
      encrypted_meta_app_secret: string | null;
    }>(
      `SELECT meta_app_id, encrypted_meta_app_secret FROM safety_settings ORDER BY updated_at DESC LIMIT 1`
    );

    if (safety?.meta_app_id && safety?.encrypted_meta_app_secret) {
      return {
        appId: safety.meta_app_id,
        appSecret: decrypt(safety.encrypted_meta_app_secret),
        source: 'db_settings',
      };
    }

    const account = await queryOne<{
      app_id: string | null;
      encrypted_app_secret: string | null;
    }>(
      `SELECT app_id, encrypted_app_secret FROM accounts WHERE app_id IS NOT NULL AND encrypted_app_secret IS NOT NULL ORDER BY created_at DESC LIMIT 1`
    );

    if (account?.app_id && account?.encrypted_app_secret) {
      return {
        appId: account.app_id,
        appSecret: decrypt(account.encrypted_app_secret),
        source: 'db_account',
      };
    }
  } catch {
    /* ignore DB lookup errors if env exists */
  }

  if (process.env.META_APP_ID && process.env.META_APP_SECRET) {
    return {
      appId: process.env.META_APP_ID,
      appSecret: process.env.META_APP_SECRET,
      source: 'env',
    };
  }

  return null;
}

export async function saveMetaAppConfig(appId: string, appSecret: string): Promise<void> {
  const cleanId = appId.trim();
  const cleanSecret = appSecret.trim();
  if (!cleanId || !cleanSecret) {
    throw new Error('Meta App ID and App Secret are required.');
  }

  await execute(
    `INSERT INTO safety_settings (id, meta_app_id, encrypted_meta_app_secret)
     VALUES ($1::uuid, $2, $3)
     ON CONFLICT (id) DO UPDATE SET
       meta_app_id = EXCLUDED.meta_app_id,
       encrypted_meta_app_secret = EXCLUDED.encrypted_meta_app_secret,
       updated_at = now()`,
    [DEFAULT_SAFETY_ID, cleanId, encrypt(cleanSecret)]
  );
}
