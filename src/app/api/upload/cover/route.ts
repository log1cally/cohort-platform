import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requireCreator } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Course cover image upload.
 *
 * - Public bucket (`course-covers`). Anyone can view the resulting URL.
 * - Restricted to creators uploading to a course they own. Sets the path
 *   to `<tenant_id>/<course_id>/<uuid>.<ext>` so RLS storage policies
 *   can scope writes by tenant ownership.
 * - Returns a permanent public URL via getPublicUrl.
 */

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export async function POST(req: NextRequest) {
  try {
    const { supabase, org } = await requireCreator();

    const formData = await req.formData();
    const file = formData.get('file');
    const courseId = String(formData.get('course_id') ?? '');

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (!courseId) {
      return NextResponse.json({ error: 'Missing course_id' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `File too large. Max ${MAX_BYTES / 1024 / 1024} MB.` },
        { status: 400 },
      );
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return NextResponse.json(
        { error: `File type ${file.type} not allowed.` },
        { status: 400 },
      );
    }

    // Verify the course belongs to this creator's org. Prevents creators
    // from writing covers to courses they don't own (defence in depth on
    // top of storage RLS).
    const { data: course } = await supabase
      .from('courses')
      .select('id, tenant_id')
      .eq('id', courseId)
      .eq('tenant_id', org.id)
      .maybeSingle();
    if (!course) {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    }

    // Path: <tenant_id>/<course_id>/<uuid>.<ext>
    const ext = extensionFor(file.type);
    const objectName = `${crypto.randomUUID()}${ext}`;
    const path = `${org.id}/${courseId}/${objectName}`;

    const { error: uploadErr } = await supabase.storage
      .from('course-covers')
      .upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type,
      });
    if (uploadErr) {
      return NextResponse.json(
        { error: uploadErr.message },
        { status: 500 },
      );
    }

    // Get the permanent public URL. This is the line that was wrong before
    // — for public buckets you call getPublicUrl, NOT createSignedUrl. The
    // returned URL has the form:
    //   https://<project>.supabase.co/storage/v1/object/public/course-covers/<path>
    // It serves the file directly, no auth, no expiry.
    const { data: urlData } = supabase.storage
      .from('course-covers')
      .getPublicUrl(path);

    if (!urlData?.publicUrl) {
      return NextResponse.json(
        { error: 'File uploaded but public URL could not be generated.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      path,
      publicUrl: urlData.publicUrl,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unknown error during cover upload';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function extensionFor(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
    default:
      return '';
  }
}