'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireCreator } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';

const SaveSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().max(20_000),
});

const ApproveSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().min(1).max(20_000),
});

const ReviseSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().min(1).max(20_000),
});

/**
 * Save draft instructor_feedback without changing status. Used when the
 * instructor is editing but hasn't decided to approve or request revision
 * yet.
 */
export async function saveDraft(formData: FormData): Promise<void> {
  const parsed = SaveSchema.safeParse({
    submission_id: formData.get('submission_id'),
    instructor_feedback: formData.get('instructor_feedback'),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input');
  }

  const { supabase, org } = await requireCreator();

  const { error } = await supabase
    .from('submissions')
    .update({ instructor_feedback: parsed.data.instructor_feedback })
    .eq('id', parsed.data.submission_id)
    .eq('tenant_id', org.id);
  if (error) throw new Error(error.message);

  revalidatePath('/courses', 'layout');
}

/**
 * Approve a submission. Sets status='approved', stamps approved_at, then
 * emails the student with the final instructor_feedback.
 */
export async function approveSubmission(formData: FormData): Promise<void> {
  const parsed = ApproveSchema.safeParse({
    submission_id: formData.get('submission_id'),
    instructor_feedback: formData.get('instructor_feedback'),
  });
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ??
        'Instructor feedback is required to approve',
    );
  }

  const { supabase, org } = await requireCreator();

  // Update first so the row reflects approval even if email fails.
  const { data: updated, error } = await supabase
    .from('submissions')
    .update({
      instructor_feedback: parsed.data.instructor_feedback,
      status: 'approved',
      approved_at: new Date().toISOString(),
    })
    .eq('id', parsed.data.submission_id)
    .eq('tenant_id', org.id)
    .select('id, student_id, assignment_id, cohort_id')
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? 'Approval update failed');
  }

  // Send the email. Use the admin client to read auth.users-tied profile
  // and to read lesson/course info regardless of student-side RLS.
  await sendApprovalEmail({
    submissionId: updated.id,
    studentId: updated.student_id,
    assignmentId: updated.assignment_id,
    cohortId: updated.cohort_id,
    feedback: parsed.data.instructor_feedback,
    orgName: org.name,
  }).catch((err) => {
    // Email failure shouldn't roll back the approval. Log; instructor can
    // resend manually if needed.
    console.error('[approve] email send failed:', err);
  });

  revalidatePath('/courses', 'layout');
}

/**
 * Send the submission back to the student for revision. Sets status to
 * 'needs_revision' and emails them with the instructor's note.
 */
export async function requestRevision(formData: FormData): Promise<void> {
  const parsed = ReviseSchema.safeParse({
    submission_id: formData.get('submission_id'),
    instructor_feedback: formData.get('instructor_feedback'),
  });
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? 'A note is required',
    );
  }

  const { supabase, org } = await requireCreator();

  const { data: updated, error } = await supabase
    .from('submissions')
    .update({
      instructor_feedback: parsed.data.instructor_feedback,
      status: 'needs_revision',
    })
    .eq('id', parsed.data.submission_id)
    .eq('tenant_id', org.id)
    .select('id, student_id, assignment_id, cohort_id')
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? 'Update failed');
  }

  await sendRevisionEmail({
    submissionId: updated.id,
    studentId: updated.student_id,
    assignmentId: updated.assignment_id,
    cohortId: updated.cohort_id,
    feedback: parsed.data.instructor_feedback,
    orgName: org.name,
  }).catch((err) => {
    console.error('[revision] email send failed:', err);
  });

  revalidatePath('/courses', 'layout');
}

// ───────────────────────────────────────────────────────────────────────────
// Email helpers — kept inline so this file is the single source of truth for
// what happens at each status transition.
// ───────────────────────────────────────────────────────────────────────────

type EmailContext = {
  submissionId: string;
  studentId: string;
  assignmentId: string;
  cohortId: string;
  feedback: string;
  orgName: string;
};

async function fetchEmailContext(ctx: EmailContext) {
  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  const [studentRes, assignmentRes] = await Promise.all([
    admin
      .from('profiles')
      .select('id, email, full_name')
      .eq('id', ctx.studentId)
      .maybeSingle(),
    admin
      .from('assignments')
      .select('id, lesson_id')
      .eq('id', ctx.assignmentId)
      .maybeSingle(),
  ]);

  const lessonRes = assignmentRes.data
    ? await admin
        .from('lessons')
        .select('id, title, course_id')
        .eq('id', assignmentRes.data.lesson_id)
        .maybeSingle()
    : { data: null };

  const courseRes = lessonRes.data
    ? await admin
        .from('courses')
        .select('title')
        .eq('id', lessonRes.data.course_id)
        .maybeSingle()
    : { data: null };

  return {
    studentEmail: studentRes.data?.email ?? null,
    studentName: studentRes.data?.full_name ?? null,
    lessonTitle: lessonRes.data?.title ?? 'your lesson',
    courseTitle: courseRes.data?.title ?? 'your course',
    lessonUrl: lessonRes.data
      ? `${appUrl}/learn/${ctx.cohortId}/${lessonRes.data.id}`
      : appUrl,
  };
}

async function sendApprovalEmail(ctx: EmailContext) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[approve email] RESEND_API_KEY not set, skipping');
    return;
  }

  const meta = await fetchEmailContext(ctx);
  if (!meta.studentEmail) {
    console.warn('[approve email] no student email, skipping');
    return;
  }

  await resend.emails.send({
    from: FROM_ADDRESS,
    to: meta.studentEmail,
    subject: `Feedback ready: ${meta.lessonTitle}`,
    html: approvalHtml({
      studentName: meta.studentName,
      orgName: ctx.orgName,
      courseTitle: meta.courseTitle,
      lessonTitle: meta.lessonTitle,
      lessonUrl: meta.lessonUrl,
      feedback: ctx.feedback,
    }),
  });
}

async function sendRevisionEmail(ctx: EmailContext) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[revision email] RESEND_API_KEY not set, skipping');
    return;
  }

  const meta = await fetchEmailContext(ctx);
  if (!meta.studentEmail) {
    console.warn('[revision email] no student email, skipping');
    return;
  }

  await resend.emails.send({
    from: FROM_ADDRESS,
    to: meta.studentEmail,
    subject: `Revision requested: ${meta.lessonTitle}`,
    html: revisionHtml({
      studentName: meta.studentName,
      orgName: ctx.orgName,
      courseTitle: meta.courseTitle,
      lessonTitle: meta.lessonTitle,
      lessonUrl: meta.lessonUrl,
      feedback: ctx.feedback,
    }),
  });
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function approvalHtml(p: {
  studentName: string | null;
  orgName: string;
  courseTitle: string;
  lessonTitle: string;
  lessonUrl: string;
  feedback: string;
}): string {
  const greeting = p.studentName ? `Hi ${escapeHtml(p.studentName)},` : 'Hi,';
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5;">
      <p>${greeting}</p>
      <p>Your submission for <strong>${escapeHtml(p.lessonTitle)}</strong> in ${escapeHtml(p.courseTitle)} has been reviewed.</p>
      <div style="background:#f6f6f6;border-left:3px solid #0a0a0a;padding:14px 16px;margin:16px 0;white-space:pre-wrap;">${escapeHtml(p.feedback)}</div>
      <p style="margin: 20px 0;">
        <a href="${p.lessonUrl}" style="background:#0a0a0a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;">
          View on ${escapeHtml(p.orgName)}
        </a>
      </p>
      <p style="color:#666;font-size:13px;margin-top:24px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}

function revisionHtml(p: {
  studentName: string | null;
  orgName: string;
  courseTitle: string;
  lessonTitle: string;
  lessonUrl: string;
  feedback: string;
}): string {
  const greeting = p.studentName ? `Hi ${escapeHtml(p.studentName)},` : 'Hi,';
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5;">
      <p>${greeting}</p>
      <p>Your instructor has asked for a revision on <strong>${escapeHtml(p.lessonTitle)}</strong> in ${escapeHtml(p.courseTitle)}.</p>
      <div style="background:#fffbeb;border-left:3px solid #d97706;padding:14px 16px;margin:16px 0;white-space:pre-wrap;">${escapeHtml(p.feedback)}</div>
      <p style="margin: 20px 0;">
        <a href="${p.lessonUrl}" style="background:#0a0a0a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;">
          Revise submission
        </a>
      </p>
      <p style="color:#666;font-size:13px;margin-top:24px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}
