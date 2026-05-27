'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function ResetConfirmPage() {
  const router = useRouter()
  const supabase = createClient()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) setError('Reset link is invalid or expired. Request a new one.')
      else setReady(true)
    })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { data, error } = await supabase.auth.updateUser({ password })
    if (error) {
      setError(error.message)
      return
    }
    if (!data.user) {
      setError('No user returned — session was missing.')
      return
    }
    await supabase.auth.signOut() // force re-login with new password
    router.push('/login')
  }

  if (!ready && !error) return <p>Loading…</p>

  return (
    <form onSubmit={handleSubmit}>
      <input
        type="password"
        value={password}
        onChange={e => setPassword(e.target.value)}
        minLength={8}
        required
      />
      <button type="submit" disabled={!ready}>Update password</button>
      {error && <p>{error}</p>}
    </form>
  )
}