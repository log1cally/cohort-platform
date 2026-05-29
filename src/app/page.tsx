// src/app/page.tsx
import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-slate-50 px-6 py-24 text-center dark:bg-slate-950">
      
      {/* 1. Fancy background ambient glow grids */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] dark:bg-[linear-gradient(to_right,#ffffff05_1px,transparent_1px),linear-gradient(to_bottom,#ffffff05_1px,transparent_1px)]" />
      
      <div className="absolute top-1/4 left-1/2 -z-10 h-[400px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500/10 blur-[120px] dark:bg-blue-500/5" />

      {/* 2. Main Content Wrapper */}
      <div className="max-w-3xl space-y-6">
        
        {/* Brand Tag/Badge */}
        <div className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50/50 px-3 py-1 text-xs font-semibold text-blue-600 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-400">
          🚀 Next-gen education platform
        </div>

        {/* Hero Title */}
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl dark:text-white">
          YourSiteName
        </h1>

        {/* Supporting Subtitle */}
        <p className="mx-auto max-w-xl text-lg text-slate-600 sm:text-xl dark:text-slate-400 leading-relaxed">
          The ultimate platform for designing, launching, and teaching immersive,{' '}
          <span className="font-semibold text-slate-900 dark:text-white decoration-blue-500 underline-offset-4 decoration-2 underline">
            cohort-based courses
          </span>
          .
        </p>

        {/* 3. CTA Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          
          {/* Primary CTA (Creator Link) */}
          <Link 
            href="/signup"
            className="group flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-blue-600/10 hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.98] transition-all duration-150"
          >
            Start teaching
            <svg 
              className="h-4 w-4 transform transition-transform group-hover:translate-x-0.5" 
              fill="none" 
              stroke="currentColor" 
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
            </svg>
          </Link>

          {/* Secondary CTA (Student Link) */}
          <Link 
            href="/learn"
            className="flex w-full sm:w-auto items-center justify-center rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-base font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-300 active:scale-[0.98] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition-all duration-150"
          >
            Browse courses
          </Link>

        </div>
      </div>

    </main>
  )
}