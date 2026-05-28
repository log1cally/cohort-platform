'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const supabase = createClient()

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      if (error.message === 'Email not confirmed') {
        setError('Please confirm your email before signing in. Check your inbox (and spam folder) for the confirmation link.')
      } else {
        setError(error.message)
      }
      return
    }

    // Determine destination by checking org ownership
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single()

          // --- debug ---
      console.log('[login] user id:', data.user.id)
      console.log('[login] profile:', profile)

      console.log('[login] role read as:', profile?.role)
      const dest = profile?.role === 'creator' ? '/dashboard' : '/learn'
      console.log('[login] redirecting to:', dest)
      // --- end debug ---

    router.push(profile?.role === 'creator' ? '/dashboard' : '/learn')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit}>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
      <input type="password" value={password} onChange={e => setPassword(e.target.value)} required />
      <button type="submit">Sign in</button>
      {error && <p>{error}</p>}
    </form>
  )
}