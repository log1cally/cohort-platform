import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card, CardBody } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function PublicOrgPage({
  params,
}: {
  params: Promise<{ org_slug: string }>;
}) {
  const { org_slug } = await params;
  const supabase = await createClient();

  // Resolve the org by its globally-unique slug.
  const { data: org } = await supabase
    .from('organisations')
    .select('id, name, slug')
    .eq('slug', org_slug)
    .maybeSingle();

  if (!org) notFound();

  // Published courses for this org (anon read allowed by RLS).
  const { data: courses } = await supabase
    .from('courses')
    .select('id, title, slug, description, cover_image_url')
    .eq('tenant_id', org.id)
    .eq('is_published', true)
    .order('created_at', { ascending: false });

  const list = courses ?? [];

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <main className="mx-auto max-w-4xl px-6 py-10">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-white">
          {org.name}
        </h1>
        <p className="mt-2 text-sm text-neutral-500 dark:text-slate-400">
          Courses
        </p>

        {list.length === 0 ? (
          <Card className="mt-6">
            <CardBody className="text-sm text-neutral-500 dark:text-slate-400">
              No published courses yet.
            </CardBody>
          </Card>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {list.map((c) => (
              <Link key={c.id} href={`/c/${org.slug}/${c.slug}`}>
                <Card className="h-full hover:shadow-md dark:hover:shadow-none dark:hover:border-slate-700 transition group">
                  {c.cover_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.cover_image_url}
                      alt={c.title}
                      className="w-full aspect-[16/9] object-cover rounded-t-lg"
                    />
                  ) : (
                    <div className="w-full aspect-[16/9] bg-slate-100 dark:bg-slate-800 rounded-t-lg flex items-center justify-center text-slate-300 dark:text-slate-700 text-4xl">
                      📚
                    </div>
                  )}
                  <CardBody>
                    <div className="font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {c.title}
                    </div>
                    {c.description && (
                      <p className="mt-1 text-sm text-neutral-600 dark:text-slate-400 line-clamp-3">
                        {c.description}
                      </p>
                    )}
                  </CardBody>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}