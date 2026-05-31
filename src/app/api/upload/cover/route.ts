import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif'
]);

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const form = await req.formData();
  const file = form.get('file');
  
  // 1. Switched from lesson_id to course_id
  const courseId = String(form.get('course_id') ?? '');
  
  if (!(file instanceof File) || !courseId) {
    return NextResponse.json({ error: 'Missing file or course_id' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File too large (max 10MB)' }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return NextResponse.json({ error: `Unsupported file type: ${file.type}` }, { status: 400 });
  }

  // 2. Query your courses table (or whatever holds your course tenant metadata)
  const { data: course, error: cErr } = await supabase
    .from('courses')
    .select('id, tenant_id') // Adjust fields if your schema varies
    .eq('id', courseId)
    .single();

  if (cErr || !course) {
    return NextResponse.json({ error: 'Course not available' }, { status: 403 });
  }

  // 3. Generate file path extension safely
  const ext = file.name.includes('.')
    ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
    : 'bin';
  const safeExt = ext.replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  
  // 4. Saving into a public/private asset path structuralized by course
  const path = `${course.tenant_id}/courses/${course.id}/${crypto.randomUUID()}.${safeExt}`;

  // 5. Upload to your storage bucket (Make sure 'course-assets' bucket exists or change to yours)
  const { error: upErr } = await supabase.storage
    .from('course-assets') 
    .upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });
    
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  // 6. Return publicUrl or signedUrl back to your component
  // Note: Your frontend component expects 'json.publicUrl', so let's match that key name!
  const { data } = supabase.storage
    .from('course-assets')
    .getPublicUrl(path);

  return NextResponse.json({ publicUrl: data.publicUrl });
}