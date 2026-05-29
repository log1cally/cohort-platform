'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function ResetConfirmPage() {
  const router = useRouter()
  const supabase = createClient()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [loadingSubmit, setLoadingSubmit] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        setError('Reset link is invalid or expired. Request a new one.')
      } else {
        setReady(true)
      }
    })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoadingSubmit(true)
    
    const { data, error } = await supabase.auth.updateUser({ password })
    if (error) {
      setError(error.message)
      setLoadingSubmit(false)
      return
    }
    if (!data.user) {
      setError('No user returned — session was missing.')
      setLoadingSubmit(false)
      return
    }
    await supabase.auth.signOut() // force re-login with new password
    router.push('/login')
  }

  // 1. Beautiful Centered Animated Loading State
  if (!ready && !error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600 dark:border-slate-800 dark:border-t-blue-400" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Verifying security token...</p>
        </div>
      </div>
    )
  }

  // 2. Beautiful Form Layout
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 px-4 py-12 dark:from-slate-900 dark:to-slate-950">
      <div className="w-full max-w-md space-y-8 rounded-2xl bg-white p-8 shadow-xl shadow-slate-200/50 dark:bg-slate-900 dark:shadow-none border border-slate-100 dark:border-slate-800">
        
        {/* Header */}
        <div className="text-center">
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Secure your account
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Please type your brand new password below
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <div className="space-y-4 rounded-md">
            
            {/* New Password Field */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                New password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                minLength={8}
                required
                disabled={!ready}
                className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500 transition-all duration-200 disabled:opacity-60"
              />
            </div>
          </div>

          {/* Error Message Contextual Action Switch */}
          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-500 dark:bg-red-950/50 dark:text-red-400 border border-red-100 dark:border-red-900/50">
              <div className="flex items-start gap-2">
                <span className="mt-0.5">⚠️</span>
                <div className="space-y-2">
                  <p>{error}</p>
                  {/* If token expired, give them a subtle button to fix it instantly */}
                  {!ready && (
                    <Link 
                      href="/reset" 
                      className="inline-block text-xs font-bold uppercase tracking-wider text-red-600 underline hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                    >
                      Request another link →
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div>
            <button
              type="submit"
              disabled={!ready || loadingSubmit}
              className="flex w-full justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none transition-all duration-150"
            >
              {loadingSubmit ? 'Saving password...' : 'Update password'}
            </button>
          </div>
        </form>
        
      </div>
    </div>
  )
}