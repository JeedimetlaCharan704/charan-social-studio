import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { encrypt } from '@/lib/crypto';
import { execute, queryOne } from '@/lib/db';
import { getMetaAppConfig } from '@/lib/meta-config';
import { recordAudit } from '@/lib/safety';

export const dynamic = 'force-dynamic';

function signValue(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function failRedirect(origin: string, mode: string, msg: string) {
  const dest = mode === 'login' ? '/login' : '/dashboard/settings';
  return NextResponse.redirect(
    `${origin}${dest}?error=${encodeURIComponent(msg)}`
  );
}

export async function GET(request: NextRequest) {
  const origin = (
    process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin
  ).replace(/\/$/, '');

  const returnedState = request.nextUrl.searchParams.get('state') || '';
  const mode = returnedState.endsWith('.login') ? 'login' : 'connect';

  const oauthError =
    request.nextUrl.searchParams.get('error_description') ||
    request.nextUrl.searchParams.get('error');
  if (oauthError) {
    return failRedirect(origin, mode, `Instagram OAuth error: ${oauthError}`);
  }

  const rawCode = (request.nextUrl.searchParams.get('code') || '').replace(
    /#_$/,
    ''
  );
  if (!rawCode) {
    return failRedirect(origin, mode, 'Missing Instagram authorization code.');
  }

  const metaConfig = await getMetaAppConfig();
  if (!metaConfig) {
    return failRedirect(
      origin,
      mode,
      'Meta App ID & App Secret are not configured.'
    );
  }

  // Verify CSRF state cookie
  const storedCookie = cookies().get('ig_oauth_state')?.value || '';
  cookies().set('ig_oauth_state', '', { path: '/', maxAge: 0 });
  const parts = storedCookie.split('.');
  const expectedSig =
    parts.length === 3
      ? signValue(
          `${parts[0]}.${parts[1]}`,
          process.env.ENCRYPTION_KEY || metaConfig.appSecret
        )
      : '';
  if (
    parts.length !== 3 ||
    `${parts[0]}.${parts[1]}` !== returnedState ||
    parts[2] !== expectedSig
  ) {
    return failRedirect(origin, mode, 'OAuth state mismatch. Please try again.');
  }

  const redirectUri = `${origin}/api/auth/instagram/callback`;

  try {
    // 1. Exchange code for short-lived token
    const tokenForm = new URLSearchParams({
      client_id: metaConfig.appId,
      client_secret: metaConfig.appSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code: rawCode,
    });

    const shortRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenForm.toString(),
      cache: 'no-store',
    });
    const shortJson = (await shortRes.json()) as {
      access_token?: string;
      data?: Array<{ access_token?: string }>;
      error_message?: string;
      error?: { message?: string };
    };

    const shortToken =
      shortJson.access_token || shortJson.data?.[0]?.access_token;
    if (!shortToken) {
      return failRedirect(
        origin,
        mode,
        shortJson.error_message ||
          shortJson.error?.message ||
          'Failed to exchange Instagram authorization code.'
      );
    }

    // 2. Upgrade to 60-day long-lived token
    const longUrl = new URL('https://graph.instagram.com/access_token');
    longUrl.searchParams.set('grant_type', 'ig_exchange_token');
    longUrl.searchParams.set('client_secret', metaConfig.appSecret);
    longUrl.searchParams.set('access_token', shortToken);

    const longRes = await fetch(longUrl.toString(), { cache: 'no-store' });
    const longJson = (await longRes.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };

    const finalToken = longJson.access_token || shortToken;
    const expiresAt = longJson.expires_in
      ? new Date(Date.now() + longJson.expires_in * 1000).toISOString()
      : new Date(Date.now() + 60 * 86_400_000).toISOString();

    // 3. Fetch Instagram profile
    const meUrl = new URL('https://graph.instagram.com/v22.0/me');
    meUrl.searchParams.set('fields', 'user_id,id,username,account_type');
    meUrl.searchParams.set('access_token', finalToken);

    const meRes = await fetch(meUrl.toString(), { cache: 'no-store' });
    const me = (await meRes.json()) as {
      user_id?: string;
      id?: string;
      username?: string;
      account_type?: string;
      error?: { message?: string };
    };

    const igUserId = me.user_id || me.id;
    const igUsername = me.username;
    if (!igUserId || !igUsername) {
      return failRedirect(
        origin,
        mode,
        me.error?.message || 'Could not read Instagram profile from Meta API.'
      );
    }

    // Security check for tool login mode: only owner account may sign into dashboard
    const allowedHandle = (
      process.env.ALLOWED_IG_USERNAME || 'charan_.exe_'
    ).toLowerCase();
    const existingOwner = await queryOne<{ ig_user_id: string; ig_username: string }>(
      `SELECT ig_user_id, ig_username FROM accounts ORDER BY created_at DESC LIMIT 1`
    );

    if (mode === 'login') {
      const matchesOwner = existingOwner
        ? existingOwner.ig_user_id === igUserId ||
          existingOwner.ig_username.toLowerCase() === igUsername.toLowerCase()
        : igUsername.toLowerCase() === allowedHandle;

      if (!matchesOwner) {
        await recordAudit('auth', 'warn', 'Rejected unauthorized IG dashboard login', {
          attemptedUsername: igUsername,
        });
        return failRedirect(
          origin,
          'login',
          `Account @${igUsername} is not authorized to unlock this private studio.`
        );
      }
    }

    // 4. Upsert encrypted credentials in Neon Postgres
    await execute(
      `INSERT INTO accounts (
         ig_user_id, ig_username, login_mode, encrypted_access_token,
         token_expires_at, app_id, encrypted_app_secret, updated_at
       )
       VALUES ($1, $2, 'instagram', $3, $4::timestamptz, $5, $6, now())
       ON CONFLICT (ig_user_id) DO UPDATE SET
         ig_username = EXCLUDED.ig_username,
         login_mode = 'instagram',
         encrypted_access_token = EXCLUDED.encrypted_access_token,
         token_expires_at = EXCLUDED.token_expires_at,
         app_id = EXCLUDED.app_id,
         encrypted_app_secret = EXCLUDED.encrypted_app_secret,
         updated_at = now()`,
      [
        igUserId,
        igUsername,
        encrypt(finalToken),
        expiresAt,
        metaConfig.appId,
        encrypt(metaConfig.appSecret),
      ]
    );

    // 5. Subscribe account to comments & messages webhooks (best-effort)
    try {
      const subRes = await fetch(
        `https://graph.instagram.com/v22.0/${igUserId}/subscribed_apps?subscribed_fields=comments,messages&access_token=${encodeURIComponent(
          finalToken
        )}`,
        { method: 'POST', cache: 'no-store' }
      );
      const subJson = await subRes.json();
      await recordAudit('webhook', 'info', 'Subscribed Instagram account to webhooks', {
        igUsername,
        response: subJson,
      });
    } catch {
      /* webhook subscription can also be done in Meta App Dashboard */
    }

    await recordAudit('auth', 'info', `Connected @${igUsername} via Instagram OAuth`, {
      igUserId,
      mode,
    });

    // 6. Grant dashboard session cookie (when logging in via IG, or refresh existing session)
    const dashboardPassword = process.env.DASHBOARD_PASSWORD;
    if (mode === 'login' && dashboardPassword) {
      const maxAge = 7 * 24 * 60 * 60;
      const exp = String(Date.now() + maxAge * 1000);
      const sessionSig = crypto
        .createHash('sha256')
        .update(`${exp}:${dashboardPassword}`)
        .digest('hex');
      cookies().set('autodmx_session', `${exp}.${sessionSig}`, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge,
      });
      return NextResponse.redirect(`${origin}/dashboard`);
    }

    return NextResponse.redirect(
      `${origin}/dashboard/settings?success=${encodeURIComponent(
        `Connected @${igUsername} via Instagram OAuth (60-day token stored encrypted).`
      )}`
    );
  } catch (err) {
    return failRedirect(
      origin,
      mode,
      err instanceof Error ? err.message : 'Instagram OAuth failed'
    );
  }
}
