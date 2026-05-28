import Link from 'next/link';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Badge } from '@/components/ui/card';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const { supabase, org } = await requireCreator();

  const { data: courses } = await supabase
    .from('courses')
    .select('id, title, slug, is_published, created_at')
    .eq('tenant_id', org.id)
    .order('created_at', { ascending: false });

  const list = courses ?? [];

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Dashboard"
        description="Your courses."
        actions={
          <Link href="/courses/new">
            <Button>New course</Button>
          </Link>
        }
      />

      <Card>
        <CardHeader>
          <h2 className="font-medium">Courses</h2>
        </CardHeader>
        <CardBody className="p-0">
          {list.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-neutral-500">No courses yet.</p>
              <div className="mt-4">
                <Link href="/courses/new">
                  <Button>Create your first course</Button>
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-200">
              {list.map((c) => (
                <li
                  key={c.id}
                  className="px-5 py-3 flex items-center justify-between"
                >
                  <div>
                    <Link
                      href={`/courses/${c.id}`}
                      className="font-medium hover:underline"
                    >
                      {c.title}
                    </Link>
                    <div className="text-xs text-neutral-500 mt-0.5">
                      Created {formatDate(c.created_at)}
                    </div>
                  </div>
                  <Badge variant={c.is_published ? 'success' : 'neutral'}>
                    {c.is_published ? 'Published' : 'Draft'}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </CreatorShell>
  );
}
