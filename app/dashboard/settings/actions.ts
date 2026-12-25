'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { encrypt } from '@/lib/crypto';
import { execute, queryOne } from '@/lib/db';
import { getGraphBase } from '@/lib/instagram-publisher';
import { saveMetaAppConfig } from '@/lib/meta-config';
import { recordAudit } from '@/lib/safety';

function redirectWithError(message: string): never {
  redirect(`/dashboard/settings?error=${encodeURIComponent(message)}`);
}

export async function saveMetaAppAndConnect(formData: FormData) {
  const appId = String(formData.get('appId') || '').trim();
  const appSecret = String(formData.get('appSecret') || '').trim();
  const startOauth = String(formData.get('startOauth') || '') === '1';

  if (!appId || !appSecret) {
    redirectWithError('Please enter both Instagram App ID and Instagram App Secret.');
  }

  await saveMetaAppConfig(appId, appSecret);
  await recordAudit('auth', 'info', 'Saved Meta App ID & encrypted App Secret', {
    appId,
  });

  revalidatePath('/dashboard/settings');
  revalidatePath('/login');

  if (startOauth) {
    redirect('/api/auth/instagram/start?mode=connect');
  }

  redirect(
    `/dashboard/settings?success=${encodeURIComponent(
      'Meta App ID & App Secret saved. Now click "Connect with Instagram"!'
    )}`
  );
}

export async function saveInstagramCredentials(formData: FormData) {
  const loginMode = String(formData.get('loginMode') || 'instagram') === 'facebook' ? 'facebook' : 'instagram';
  const appId = String(formData.get('appId') || process.env.META_APP_ID || '').trim();
  const appSecret = String(formData.get('appSecret') || process.env.META_APP_SECRET || '').trim();
  const accessToken = String(formData.get('accessToken') || process.env.META_INITIAL_ACCESS_TOKEN || '').trim();
  const pageId = String(formData.get('fbPageId') || '').trim();

  if (!accessToken || !appId || !appSecret) {
    redirectWithError('Please provide Meta App ID, App Secret, and Access Token.');
  }

  let igUserId = '';
  let igUsername = '';
  let resolvedPageId: string | null = pageId || null;

  try {
    const base = getGraphBase(loginMode);
    if (loginMode === 'facebook') {
      const url = new URL(`${base}/me/accounts`);
      url.searchParams.set('fields', 'id,name,access_token,instagram_business_account{id,username}');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url, { cache: 'no-store' });
      const data = (await res.json()) as {
        data?: Array<{
          id: string;
          instagram_business_account?: { id: string; username?: string };
        }>;
        error?: { message?: string };
      };
      if (data.error) {
        redirectWithError(`Facebook Graph API rejected token: ${data.error.message}`);
      }
      const match =
        (pageId ? data.data?.find((p) => p.id === pageId) : null) ||
        data.data?.find((p) => p.instagram_business_account?.id);
      if (!match?.instagram_business_account) {
        redirectWithError('No Facebook Page with a linked Instagram Professional account was found for this token.');
      }
      igUserId = match.instagram_business_account.id;
      igUsername = match.instagram_business_account.username || igUserId;
      resolvedPageId = match.id;
    } else {
      const url = new URL(`${base}/me`);
      url.searchParams.set('fields', 'user_id,id,username');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url, { cache: 'no-store' });
      const data = (await res.json()) as {
        id?: string;
        user_id?: string;
        username?: string;
        error?: { message?: string };
      };
      if (data.error || !(data.user_id || data.id) || !data.username) {
        redirectWithError(
          `Instagram token rejected: ${data.error?.message || 'Missing user_id or username.'}`
        );
      }
      igUserId = data.user_id || data.id!;
      igUsername = data.username!;
    }
  } catch (err) {
    redirectWithError(err instanceof Error ? err.message : String(err));
  }

  await execute(
    `INSERT INTO accounts (
       ig_user_id, ig_username, login_mode, encrypted_access_token,
       fb_page_id, app_id, encrypted_app_secret, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (ig_user_id) DO UPDATE SET
       ig_username = EXCLUDED.ig_username,
       login_mode = EXCLUDED.login_mode,
       encrypted_access_token = EXCLUDED.encrypted_access_token,
       fb_page_id = EXCLUDED.fb_page_id,
       app_id = EXCLUDED.app_id,
       encrypted_app_secret = EXCLUDED.encrypted_app_secret,
       updated_at = now()`,
    [
      igUserId,
      igUsername,
      loginMode,
      encrypt(accessToken),
      resolvedPageId,
      appId,
      encrypt(appSecret),
    ]
  );

  await recordAudit('auth', 'info', `Connected Instagram account @${igUsername}`, {
    igUserId,
    loginMode,
  });

  revalidatePath('/dashboard');
  revalidatePath('/dashboard/scheduler');
  revalidatePath('/dashboard/settings');
  redirect(`/dashboard/settings?success=${encodeURIComponent(`Connected @${igUsername} (${loginMode} login).`)}`);
}

export async function refreshInstagramCredentials(formData: FormData) {
  const accountId = String(formData.get('accountId') || '');
  if (!accountId) {
    redirectWithError('Missing Instagram account id.');
  }

  const token = process.env.META_INITIAL_ACCESS_TOKEN;
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;

  if (!token || !appId || !appSecret) {
    redirectWithError(
      'No META_INITIAL_ACCESS_TOKEN in env. Use the Connect / Update Token form below to paste a fresh token.'
    );
  }

  const account = await queryOne<{ id: string; ig_user_id: string; ig_username: string }>(
    `SELECT id, ig_user_id, ig_username FROM accounts WHERE id = $1::uuid`,
    [accountId]
  );
  if (!account) {
    redirectWithError('Instagram account not found.');
  }

  const meUrl = new URL('https://graph.instagram.com/v22.0/me');
  meUrl.searchParams.set('fields', 'user_id,id,username');
  meUrl.searchParams.set('access_token', token);

  const meRes = await fetch(meUrl, { cache: 'no-store' });
  const meData = (await meRes.json()) as {
    id?: string;
    user_id?: string;
    username?: string;
    error?: { message?: string };
  };

  if (meData.error || !meData.username) {
    redirectWithError(`Instagram token rejected: ${meData.error?.message || 'Unknown error'}`);
  }

  await execute(
    `UPDATE accounts
     SET ig_username = $1, encrypted_access_token = $2, app_id = $3, encrypted_app_secret = $4, updated_at = now()
     WHERE id = $5::uuid`,
    [meData.username, encrypt(token), appId, encrypt(appSecret), account.id]
  );

  revalidatePath('/dashboard');
  revalidatePath('/dashboard/settings');
  redirect(`/dashboard/settings?success=${encodeURIComponent('Instagram credentials refreshed.')}`);
}
