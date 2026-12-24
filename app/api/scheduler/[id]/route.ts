import { NextRequest, NextResponse } from 'next/server';
import { execute } from '@/lib/db';
import { publishScheduledPost } from '@/lib/instagram-publisher';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      force?: boolean;
    };
    const result = await publishScheduledPost(params.id, {
      force: Boolean(body.force),
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  await execute('DELETE FROM scheduled_posts WHERE id = $1::uuid', [params.id]);
  return NextResponse.json({ success: true });
}
