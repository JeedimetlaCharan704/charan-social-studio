import { NextRequest, NextResponse } from 'next/server';
import { processDueScheduledPosts } from '@/lib/instagram-publisher';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handlePublishCron(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET not configured on host' },
      { status: 500 }
    );
  }

  const clientSecret =
    request.headers.get('x-cron-secret') ||
    request.headers.get('Authorization')?.replace('Bearer ', '');

  if (!clientSecret || clientSecret !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const results = await processDueScheduledPosts();
    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handlePublishCron(request);
}

export async function GET(request: NextRequest) {
  return handlePublishCron(request);
}
