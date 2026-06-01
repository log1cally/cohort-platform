import { cn } from '@/lib/utils';
import type { HTMLAttributes } from 'react';

export function Card({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-neutral-200 bg-white shadow-sm',
        'dark:border-slate-800 dark:bg-slate-900 dark:shadow-none',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-5 py-4 border-b border-neutral-200',
        'dark:border-slate-800',
        className,
      )}
      {...props}
    />
  );
}

export function CardBody({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 py-4', className)} {...props} />;
}

export function Badge({
  className,
  variant = 'neutral',
  children,
}: {
  className?: string;
  variant?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  const variants = {
    neutral:
      'bg-neutral-100 text-neutral-700 dark:bg-slate-800 dark:text-slate-300',
    success:
      'bg-green-100 text-green-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    warning:
      'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    danger:
      'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
    info:
      'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}