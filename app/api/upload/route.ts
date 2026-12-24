import { put } from '@vercel/blob';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextRequest, NextResponse } from 'next/server';
import { recordAudit } from '@/lib/safety';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') || '';

  // Direct multipart upload (images / videos under ~4.5MB)
  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof File)) {
        return NextResponse.json({ error: 'Missing file' }, { status: 400 });
      }
      const blob = await put(`media/${Date.now()}-${file.name}`, file, {
        access: 'public',
        addRandomSuffix: true,
      });
      await recordAudit('publish', 'info', 'Uploaded media to Vercel Blob', {
        url: blob.url,
        size: file.size,
        type: file.type,
      });
      return NextResponse.json({ url: blob.url, pathname: blob.pathname });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Upload failed' },
        { status: 500 }
      );
    }
  }

  // Client upload token flow (supports large Reel/Story MP4 videos straight to Vercel Blob)
  try {
    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        return {
          allowedContentTypes: [
            'image/jpeg',
            'image/png',
            'image/webp',
            'video/mp4',
            'video/quicktime',
          ],
          maximumSizeInBytes: 100 * 1024 * 1024, // 100 MB
        };
      },
      onUploadCompleted: async ({ blob }) => {
        await recordAudit('publish', 'info', 'Completed client Blob media upload', {
          url: blob.url,
        });
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Blob token generation failed' },
      { status: 400 }
    );
  }
}
