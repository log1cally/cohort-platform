import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/zip',
  'application/x-zip-compressed',
]);

/**
 * Upload a submission attachment to the PRIVATE `submission-files` bucket.
 *
 * Path layout: <tenant_id>/<lesson_id>/<student_id>/<uuid>.<ext>
 * Storage RLS:
 *   - student inserts where segment[3] = auth.uid()
 *   - owner reads where segment[1] = their org (via is_org_owner)
 *
 * Returns { path, name, size } so the client can pass it to submitAssignment.
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');
  const lessonId = String(form.get('lesson_id') ?? '');
  if (!(file instanceof File) || !lessonId) {
    return NextResponse.json({ error: 'Missing file or lesson_id' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: `Unsupported file type: ${file.type}` }, { status: 400 });
  }

  // Need tenant_id for path (segment[1]). Read it from the lesson — RLS
  // allows reading the lesson only if it's unlocked for this student, so
  // this also doubles as an enrolment+drip check.
  const { data: lesson, error: lErr } = await supabase
    .from('lessons')
    .select('id, tenant_id')
    .eq('id', lessonId)
    .single();
  if (lErr || !lesson) {
    return NextResponse.json(
      { error: 'Lesson not available' },
      { status: 403 },
    );
  }

  const ext = file.name.includes('.')
    ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
    : 'bin';
  const uuid = crypto.randomUUID();
  const path = `${lesson.tenant_id}/${lesson.id}/${user.id}/${uuid}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('submission-files')
    .upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  return NextResponse.json({
    path,
    name: file.name,
    size: file.size,
  });
}
