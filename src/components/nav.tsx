import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import LogoutButton from './logout-button'
import ThemeToggle from '@/components/theme-toggle' // Import the toggle button

export default async function Nav() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85 transition-colors duration-200">
      <div className="mx-auto flex max-w-7xl h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
        
        {/* Brand Logo */}
        <Link 
          href="/" 
          className="text-xl font-bold tracking-tight text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors duration-150"
        >
          YourSiteName
        </Link>

        {/* Dynamic Navigation Links + Global Action Tray */}
        <div className="flex items-center gap-2 sm:gap-4">
          
          {/* Theme Toggle Button integrated right into the layout array */}
          <div className="pr-1 sm:pr-2 border-r border-slate-200 dark:border-slate-800 flex items-center h-6">
            <ThemeToggle />
          </div>

          {user ? (
            <>
              <Link 
                href="/dashboard"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white transition-all"
              >
                Dashboard
              </Link>
              <Link 
                href="/account"
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white transition-all"
              >
                Account
              </Link>
              
              <div className="pl-1">
                <LogoutButton />
              </div>
            </>
          ) : (
            <>
              {/* Log In */}
              <Link
                href="/login"
                className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white transition-all duration-150"
              >
                Log in
              </Link>
              
              {/* Sign Up */}
              <Link
                href="/signup"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-600/5 hover:bg-blue-500 active:scale-[0.98] transition-all duration-150"
              >
                Sign up
              </Link>
            </>
          )}
        </div>

      </div>
    </nav>
  )
}