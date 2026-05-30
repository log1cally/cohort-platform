import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  ANTHROPIC_MODEL,
  MAX_OUTPUT_TOKENS,
} from '@/lib/anthropic/client';
import {
  buildSystemPrompt,
  buildUserPrompt,
} from '@/lib/anthropic/feedback-prompt';
import Anthropic from '@anthropic-ai/sdk';


export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60; // give Claude room; Hobby plan caps at 60s

/**
 * Draft AI feedback for a submission.
 *
 * POST /api/ai/feedback
 * Body: { submission_id: string }
 *
 * Auth (either is sufficient):
 *   - Header `x-internal-secret: <AI_FEEDBACK_SECRET>` (for server-to-server
 *     calls from the submit action).
 *   - A signed-in user who owns the submission's tenant (for an instructor
 *     "Re-draft" button in the browser).
 *
 * On success: writes ai_feedback, sets status='ai_drafted', returns the draft.
 * Does NOT email — the email is sent only after instructor approval.
 */
export async function POST(req: NextRequest) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: 'ANTHROPIC_API_KEY not configured' },
      { status: 500 },
    );
  }

  const body = await req.json().catch(() => null);
  const submissionId =
    body && typeof body.submission_id === 'string' ? body.submission_id : null;
  if (!submissionId) {
    return NextResponse.json({ error: 'submission_id required' }, { status: 400 });
  }

  // Auth: either the internal secret OR an org owner via session.
  const internalSecret = req.headers.get('x-internal-secret');
  const expected = process.env.AI_FEEDBACK_SECRET;
  const hasInternalAuth =
    Boolean(expected) && internalSecret === expected;

  let isOwner = false;
  if (!hasInternalAuth) {
    const userSupabase = await createClient();
    const {
      data: { user },
    } = await userSupabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // Check the user owns the org that owns this submission. RLS on
    // submissions would also enforce this on read, but we want a clear
    // error message rather than "submission not found".
    const { data: row } = await userSupabase
      .from('submissions')
      .select('id, tenant_id, organisations:organisations!submissions_tenant_id_fkey(owner_user_id)')
      .eq('id', submissionId)
      .maybeSingle();
    const org = row?.organisations
      ? Array.isArray(row.organisations)
        ? row.organisations[0]
        : row.organisations
      : null;
    isOwner = Boolean(org && org.owner_user_id === user.id);
    if (!isOwner) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const admin = createAdminClient();

  // Pull the submission + assignment + lesson + course context.
  const { data: submission, error: sErr } = await admin
    .from('submissions')
    .select(
      'id, content_md, files, assignment_id, tenant_id, status',
    )
    .eq('id', submissionId)
    .maybeSingle();
  if (sErr) {
    return NextResponse.json({ error: sErr.message }, { status: 500 });
  }
  if (!submission) {
    return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
  }

  // Don't re-draft an already-approved submission.
  if (submission.status === 'approved') {
    return NextResponse.json(
      { error: 'Submission already approved' },
      { status: 409 },
    );
  }

  const { data: assignment } = await admin
    .from('assignments')
    .select('id, prompt, rubric, lesson_id')
    .eq('id', submission.assignment_id)
    .maybeSingle();
  if (!assignment) {
    return NextResponse.json({ error: 'Assignment missing' }, { status: 500 });
  }

  const { data: lesson } = await admin
    .from('lessons')
    .select('id, title, course_id')
    .eq('id', assignment.lesson_id)
    .maybeSingle();
  const { data: course } = lesson
    ? await admin
        .from('courses')
        .select('id, title')
        .eq('id', lesson.course_id)
        .maybeSingle()
    : { data: null };

  // Build prompts.
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt({
    assignmentPrompt: assignment.prompt ?? '',
    rubric: assignment.rubric,
    studentResponse: submission.content_md ?? '',
    courseTitle: course?.title ?? '(course)',
    lessonTitle: lesson?.title ?? '(lesson)',
  });

  // Call Claude.
  let draftText = '';
  try {
    const client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY ?? 'missing',
    });
    const response = await client.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      thinking: {
        type: 'adaptive'
      },
      output_config: {
        effort: 'high'
      }
    });
    
    // response.content is an array of content blocks. Pull text blocks.
    draftText = response.content
      .filter((b): b is { type: 'text'; text: string; citations: any[] } => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    if (!draftText) {
      return NextResponse.json(
        { error: 'AI returned empty response' },
        { status: 502 },
      );
    }
  } catch (err) {
    // ADD THIS LINE so you can read the true message in your Vercel console!
    console.error("[ANTHROPIC CRASH REASON]:", err);

    const msg = err instanceof Error ? err.message : 'AI call failed';
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  // Save draft + transition status. Use 'ai_drafted' so the instructor
  // knows there's a fresh AI draft waiting; if instructor_feedback exists
  // already from a prior approval cycle, leave it (they may want to keep
  // their edits and just refresh the AI alongside).
  const { error: upErr } = await admin
    .from('submissions')
    .update({
      ai_feedback: draftText,
      status: 'ai_drafted',
    })
    .eq('id', submissionId);
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ai_feedback: draftText });
}
