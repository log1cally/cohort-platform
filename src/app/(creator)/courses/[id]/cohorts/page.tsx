import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { createCohort } from '@/lib/actions/cohorts';

export const dynamic = 'force-dynamic';

export default async function NewCohortPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: courseId } = await params;
  const { supabase, org } = await requireCreator();

  // Gate: must have finished Stripe onboarding to open a paid cohort.
  if (!org.stripe_onboarded) redirect('/onboarding/stripe');

  const { data: course } = await supabase
    .from('courses')
    .select('id, title')
    .eq('id', courseId)
    .eq('tenant_id', org.id)
    .single();
  if (!course) notFound();

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Open a cohort"
        description={`A scheduled, paid run of "${course.title}".`}
        actions={
          <Link href={`/courses/${course.id}`}>
            <Button variant="ghost">Back to course</Button>
          </Link>
        }
      />

      <Card className="max-w-2xl">
        <CardBody>
          <form action={createCohort} className="space-y-4">
            <input type="hidden" name="course_id" value={course.id} />

            <Field label="Cohort name" htmlFor="name">
              <Input id="name" name="name" required maxLength={120} placeholder="Spring 2026" />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Start date" htmlFor="start_date">
                <Input id="start_date" name="start_date" type="date" required />
              </Field>
              <Field label="End date" htmlFor="end_date">
                <Input id="end_date" name="end_date" type="date" required />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="Price (in pence)" htmlFor="price_cents" hint="e.g. 49900 = £499.00">
                <Input id="price_cents" name="price_cents" type="number" min={0} step={1} required defaultValue={49900} />
              </Field>
              <Field label="Currency" htmlFor="currency">
                <Input id="currency" name="currency" defaultValue="gbp" maxLength={3} required />
              </Field>
              <Field label="Max seats" htmlFor="max_seats">
                <Input id="max_seats" name="max_seats" type="number" min={1} step={1} required defaultValue={20} />
              </Field>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Link href={`/courses/${course.id}`}>
                <Button type="button" variant="secondary">Cancel</Button>
              </Link>
              <Button type="submit">Create cohort</Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </CreatorShell>
  );
}
