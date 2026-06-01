import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Assignment submission file upload.
 *
 * - PRIVATE bucket (`submission-files`). Anonymous reads return 403.
 * - Restricted to students enrolled in the cohort.
 * - Path: <tenant_id>/<lesson_id>/<student_id>/<uuid>.<ext>
 *   This scoping lets RLS enforce "students write only under their own
 *   id" and "creators read everything under their tenant_id."
 * - Returns a SIGNED URL with 1-hour expiry for immediate display in the
 *   review flow. The path is also returned so it can be stored in the
 *   submissions table and re-signed on demand later.
 */

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/zip',
]);

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const lessonId = String(formData.get('lesson_id') ?? '');
    const cohortId = String(formData.get('cohort_id') ?? '');

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (!lessonId || !cohortId) {
      return NextResponse.json(
        { error: 'Missing lesson_id or cohort_id' },
        { status: 400 },
      );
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

    // Verify enrolment.
    const { data: enrolment } = await supabase
      .from('cohort_enrolments')
      .select('id')
      .eq('cohort_id', cohortId)
      .eq('student_id', user.id)
      .maybeSingle();
    if (!enrolment) {
      return NextResponse.json(
        { error: 'Not enrolled in this cohort' },
        { status: 403 },
      );
    }

    // Resolve lesson to get tenant_id for path scoping.
    const { data: lesson } = await supabase
      .from('lessons')
      .select('id, tenant_id')
      .eq('id', lessonId)
      .maybeSingle();
    if (!lesson) {
      return NextResponse.json({ error: 'Lesson not found' }, { status: 404 });
    }

    const ext = extensionFor(file.type);
    const objectName = `${crypto.randomUUID()}${ext}`;
    const path = `${lesson.tenant_id}/${lessonId}/${user.id}/${objectName}`;

    const { error: uploadErr } = await supabase.storage
      .from('submission-files')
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

    // For PRIVATE buckets, use createSignedUrl. URL expires in 1 hour; the
    // stored `path` lets the review flow re-sign for the creator later.
    const { data: signedData, error: signedErr } = await supabase.storage
      .from('submission-files')
      .createSignedUrl(path, 3600);
    if (signedErr || !signedData?.signedUrl) {
      return NextResponse.json(
        { error: signedErr?.message ?? 'Failed to create signed URL.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      path,
      signedUrl: signedData.signedUrl,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unknown error during upload';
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
    case 'application/pdf':
      return '.pdf';
    case 'text/plain':
      return '.txt';
    case 'text/markdown':
      return '.md';
    case 'application/zip':
      return '.zip';
    default:
      return '';
  }
}