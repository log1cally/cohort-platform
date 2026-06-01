import Link from 'next/link';
import { cn } from '@/lib/utils';

export function CreatorShell({
  children,
  orgName,
}: {
  children: React.ReactNode;
  orgName?: string;
}) {
  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 dark:bg-slate-950 dark:text-white transition-colors duration-200">
      <header className="border-b border-neutral-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-7xl px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="font-semibold tracking-tight text-neutral-900 dark:text-white"
            >
              Cohort
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <NavLink href="/dashboard">Dashboard</NavLink>
            </nav>
          </div>
          {orgName && (
            <div className="text-xs text-neutral-500 dark:text-slate-400">
              {orgName}
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}

function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'rounded-md px-3 py-1.5 transition-colors',
        'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100',
        'dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800',
      )}
    >
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-neutral-600 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}