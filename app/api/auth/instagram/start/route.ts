import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { getMetaAppConfig } from '@/lib/meta-config';

export const dynamic = 'force-dynamic';

const SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
  'instagram_business_manage_comments',
  'instagram_business_manage_messages',
].join(',');

function signState(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export async function GET(request: NextRequest) {
  const mode =
    request.nextUrl.searchParams.get('mode') === 'login' ? 'login' : 'connect';
  const origin = (
    process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin
  ).replace(/\/$/, '');

  const metaConfig = await getMetaAppConfig();
  if (!metaConfig) {
    const dest = mode === 'login' ? '/login' : '/dashboard/settings';
    return NextResponse.redirect(
      `${origin}${dest}?error=${encodeURIComponent(
        'Meta App ID & App Secret are not configured yet. Save them in Settings first.'
      )}`
    );
  }

  const statePayload = `${crypto.randomBytes(16).toString('hex')}.${mode}`;
  const stateSig = signState(
    statePayload,
    process.env.ENCRYPTION_KEY || metaConfig.appSecret
  );
  const signedState = `${statePayload}.${stateSig}`;

  cookies().set('ig_oauth_state', signedState, {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 600,
  });

  const redirectUri = `${origin}/api/auth/instagram/callback`;
  const authUrl = new URL('https://api.instagram.com/oauth/authorize');
  authUrl.searchParams.set('enable_fb_login', '0');
  authUrl.searchParams.set('force_authentication', '1');
  authUrl.searchParams.set('client_id', metaConfig.appId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', SCOPES);
  authUrl.searchParams.set('state', statePayload);

  return NextResponse.redirect(authUrl.toString());
}
