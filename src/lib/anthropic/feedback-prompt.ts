/**
 * Builds the prompt for Claude to draft assignment feedback.
 *
 * Design notes:
 * - System prompt sets the role and the tone (constructive, specific).
 * - User prompt includes the assignment prompt, rubric, the student's
 *   submission text, and any file URL.
 * - We instruct Claude to produce feedback in a consistent shape so the
 *   instructor sees a predictable structure they can edit.
 */

export type FeedbackPromptInput = {
  assignmentPrompt: string;
  rubric: string | null;
  studentResponse: string;
  fileUrl: string | null;
  courseTitle: string;
  lessonTitle: string;
};

export function buildSystemPrompt(): string {
  return `You are an experienced teaching assistant helping a course instructor draft feedback for a student's assignment submission.

Your feedback should be:
- Specific and actionable, not generic praise
- Constructive — celebrate what works, identify what could improve, suggest concrete next steps
- Calibrated to the rubric the instructor provided
- Written directly to the student (use "you", not "the student")
- ~150-300 words; tight, not padded

Structure your response with three short sections:
**What's working** — 2-3 specific strengths
**Where to focus** — 1-3 areas for improvement, with concrete suggestions
**Next steps** — what they should try in the next iteration or assignment

This is a DRAFT for the instructor to review and edit. Be honest but kind; the instructor will refine before sending to the student.`;
}

export function buildUserPrompt(input: FeedbackPromptInput): string {
  const parts: string[] = [];

  parts.push(`Course: ${input.courseTitle}`);
  parts.push(`Lesson: ${input.lessonTitle}`);
  parts.push('');
  parts.push('## Assignment prompt');
  parts.push(input.assignmentPrompt);

  if (input.rubric && input.rubric.trim().length > 0) {
    parts.push('');
    parts.push('## Rubric');
    parts.push(input.rubric);
  }

  parts.push('');
  parts.push('## Student submission');
  parts.push(input.studentResponse);

  if (input.fileUrl) {
    parts.push('');
    parts.push(
      `(The student also attached a file: ${input.fileUrl} — you cannot open it directly, so base your feedback primarily on the text above. You may note "I'd want to review the attached file as well" if relevant.)`,
    );
  }

  parts.push('');
  parts.push(
    'Draft feedback for this submission following the structure in your instructions.',
  );

  return parts.join('\n');
}
