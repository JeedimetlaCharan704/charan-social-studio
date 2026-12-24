import { NextRequest, NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  const linkId = params.id;

  try {
    const trackData = await queryOne<{
      automation_id: string;
      original_url: string;
    }>(
      `SELECT automation_id, original_url FROM tracked_links WHERE id = $1::uuid`,
      [linkId]
    );

    if (!trackData) {
      return new Response('Link Not Found', { status: 404 });
    }

    await execute(
      `INSERT INTO link_clicks (automation_id, url) VALUES ($1::uuid, $2)`,
      [trackData.automation_id, trackData.original_url]
    );

    return NextResponse.redirect(trackData.original_url, 307);
  } catch (err) {
    console.error('[Redirect Route Error]', err);
    return new Response('Internal Server Error', { status: 500 });
  }
}
