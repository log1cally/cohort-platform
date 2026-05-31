import Link from 'next/link';
import { requireCreator } from '@/lib/auth';
import { CreatorShell } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { createCourse } from '@/lib/actions/courses';

export const dynamic = 'force-dynamic';

export default async function NewCoursePage() {
  const { org } = await requireCreator();

  return (
    // Full-screen canvas background that adapts to Dark Mode shifts cleanly
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-50">
      <CreatorShell orgName={org.name}>
        
        {/* Simplified header layout (No global multi-layer navigation header bar items) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">New course</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Give it a title and a short description. You can add lessons and a cover image next.
            </p>
          </div>
          <div>
            <Link href="/dashboard">
              <Button variant="ghost" className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                Cancel
              </Button>
            </Link>
          </div>
        </div>

        {/* Input Card Container */}
        <div className="max-w-2xl mt-6 rounded-2xl bg-white shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
          <div className="p-6">
            <form action={createCourse} className="space-y-6">
              
              {/* Title Field using the classic plain string strategy */}
              <Field label="Title" htmlFor="title">
                <Input
                  id="title"
                  name="title"
                  required
                  maxLength={120}
                  placeholder="Algorithms for working engineers"
                  className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white transition-all"
                />
              </Field>

              {/* Description Field using the new ReactNode label injection strategy */}
              <Field 
                htmlFor="description"
                label={
                  <div className="flex justify-between items-center w-full">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Description
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 normal-case tracking-normal font-normal">
                      Optional. Markdown is supported on the course page.
                    </span>
                  </div>
                }
              >
                <Textarea
                  id="description"
                  name="description"
                  rows={5}
                  maxLength={2000}
                  placeholder="What learners will get out of this course."
                  className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white transition-all"
                />
              </Field>

              {/* Form Actions Panel */}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <Link href="/dashboard">
                  <Button variant="secondary" type="button" className="inline-flex h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50 active:scale-[0.98] transition-all duration-150 cursor-pointer">
                    Cancel
                  </Button>
                </Link>
                <Button type="submit" className="inline-flex h-[38px] items-center justify-center rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 active:scale-[0.98] transition-all cursor-pointer">
                  Create course
                </Button>
              </div>
            </form>
          </div>
        </div>
      </CreatorShell>
    </div>
  );
}