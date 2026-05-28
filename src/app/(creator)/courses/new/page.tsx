import Link from 'next/link';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, Input, Textarea } from '@/components/ui/input';
import { createCourse } from '@/lib/actions/courses';

export const dynamic = 'force-dynamic';

export default async function NewCoursePage() {
  const { org } = await requireCreator();

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="New course"
        description="Give it a title and a short description. You can add lessons and a cover image next."
        actions={
          <Link href="/dashboard">
            <Button variant="ghost">Cancel</Button>
          </Link>
        }
      />

      <Card className="max-w-2xl">
        <CardBody>
          <form action={createCourse} className="space-y-4">
            <Field label="Title" htmlFor="title">
              <Input
                id="title"
                name="title"
                required
                maxLength={120}
                placeholder="Algorithms for working engineers"
              />
            </Field>
            <Field
              label="Description"
              htmlFor="description"
              hint="Optional. Markdown is supported on the course page."
            >
              <Textarea
                id="description"
                name="description"
                rows={5}
                maxLength={2000}
                placeholder="What learners will get out of this course."
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Link href="/dashboard">
                <Button variant="secondary" type="button">
                  Cancel
                </Button>
              </Link>
              <Button type="submit">Create course</Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </CreatorShell>
  );
}
