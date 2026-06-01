'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { requireCreator } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { resend, FROM_ADDRESS } from '@/lib/resend/client';

// ─── Schemas ────────────────────────────────────────────────────────────────

const SaveDraftSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().max(20_000),
});

const ApproveSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().min(1).max(20_000),
});

const RevisionSchema = z.object({
  submission_id: z.string().uuid(),
  instructor_feedback: z.string().min(1).max(20_000),
});

// ─── Save draft (no email, no status change) ────────────────────────────────

export async function saveDraft(formData: FormData): Promise<void> {
  const parsed = SaveDraftSchema.safeParse({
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
}

// ─── Approve (sets status, sends email) ─────────────────────────────────────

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

  // Send the approval email. Failures are logged but don't roll back the
  // approval — the instructor can resend manually if needed.
  await sendApprovalEmail({
    submissionId: updated.id,
    studentId: updated.student_id,
    assignmentId: updated.assignment_id,
    cohortId: updated.cohort_id,
    feedback: parsed.data.instructor_feedback,
    orgName: org.name,
  }).catch((err) => {
    console.error('[approve] email send failed:', err);
  });

  revalidatePath('/courses', 'layout');
}

// ─── Request revision (sets status, sends email) ────────────────────────────

export async function requestRevision(formData: FormData): Promise<void> {
  const parsed = RevisionSchema.safeParse({
    submission_id: formData.get('submission_id'),
    instructor_feedback: formData.get('instructor_feedback'),
  });
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ??
        'Feedback is required to request revision',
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
    throw new Error(error?.message ?? 'Revision request failed');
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

// ─── Email senders ──────────────────────────────────────────────────────────

type EmailContext = {
  submissionId: string;
  studentId: string;
  assignmentId: string;
  cohortId: string;
  feedback: string;
  orgName: string;
};

async function sendApprovalEmail(ctx: EmailContext): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY not set; skipping');
    return;
  }

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  // Look up the student's email + the lesson context for the link target.
  const [profileRes, assignmentRes] = await Promise.all([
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

  const profile = profileRes.data;
  const assignment = assignmentRes.data;

  if (!profile?.email) {
    console.warn('[email] no email for student', ctx.studentId);
    return;
  }
  if (!assignment) {
    console.warn('[email] assignment not found');
    return;
  }

  const lessonUrl = `${appUrl}/learn/${ctx.cohortId}/${assignment.lesson_id}`;

  await resend.emails.send({
    from: FROM_ADDRESS,
    to: profile.email,
    subject: `Your assignment was approved — ${ctx.orgName}`,
    html: approvalHtml({
      studentName: profile.full_name,
      orgName: ctx.orgName,
      feedback: ctx.feedback,
      lessonUrl,
    }),
  });

  console.log(`[approve] email sent to ${profile.email}`);
}

async function sendRevisionEmail(ctx: EmailContext): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY not set; skipping');
    return;
  }

  const admin = createAdminClient();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');

  const [profileRes, assignmentRes] = await Promise.all([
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

  const profile = profileRes.data;
  const assignment = assignmentRes.data;

  if (!profile?.email) {
    console.warn('[email] no email for student', ctx.studentId);
    return;
  }
  if (!assignment) {
    console.warn('[email] assignment not found');
    return;
  }

  const lessonUrl = `${appUrl}/learn/${ctx.cohortId}/${assignment.lesson_id}`;

  await resend.emails.send({
    from: FROM_ADDRESS,
    to: profile.email,
    subject: `Revision requested on your assignment — ${ctx.orgName}`,
    html: revisionHtml({
      studentName: profile.full_name,
      orgName: ctx.orgName,
      feedback: ctx.feedback,
      lessonUrl,
    }),
  });

  console.log(`[revision] email sent to ${profile.email}`);
}

// ─── HTML templates ────────────────────────────────────────────────────────

function approvalHtml(p: {
  studentName: string | null;
  orgName: string;
  feedback: string;
  lessonUrl: string;
}): string {
  const greeting = p.studentName ? `Hi ${escapeHtml(p.studentName)},` : 'Hi,';
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5; color: #1e293b;">
      <p>${greeting}</p>
      <p>Your instructor has reviewed and approved your assignment.</p>

      <div style="background:#f0fdf4;border-left:4px solid #10b981;padding:16px 20px;border-radius:8px;margin:20px 0;white-space:pre-wrap;color:#065f46;">
${escapeHtml(p.feedback)}
      </div>

      <p style="margin: 28px 0;">
        <a href="${p.lessonUrl}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
          View on ${escapeHtml(p.orgName)}
        </a>
      </p>

      <p style="color:#64748b;font-size:13px;margin-top:32px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}

function revisionHtml(p: {
  studentName: string | null;
  orgName: string;
  feedback: string;
  lessonUrl: string;
}): string {
  const greeting = p.studentName ? `Hi ${escapeHtml(p.studentName)},` : 'Hi,';
  return `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; line-height: 1.5; color: #1e293b;">
      <p>${greeting}</p>
      <p>Your instructor has reviewed your submission and would like a revision before approval.</p>

      <div style="background:#fffbeb;border-left:4px solid #f59e0b;padding:16px 20px;border-radius:8px;margin:20px 0;white-space:pre-wrap;color:#78350f;">
${escapeHtml(p.feedback)}
      </div>

      <p style="margin: 28px 0;">
        <a href="${p.lessonUrl}" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">
          Update your submission
        </a>
      </p>

      <p style="color:#64748b;font-size:13px;margin-top:32px;">— ${escapeHtml(p.orgName)}</p>
    </div>
  `;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}