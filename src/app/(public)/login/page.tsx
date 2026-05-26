'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function SignupPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'creator' | 'student'>('student')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const supabase = createClient()

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { role },
        emailRedirectTo: `${location.origin}/auth/callback`,
      },
    })

    if (error) setError(error.message)
    else setSent(true)
  }

  if (sent) {
    return <p>Check your email to confirm your account.</p>
  }

  return (
    <form onSubmit={handleSubmit}>
      <input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
      <input type="password" value={password} onChange={e => setPassword(e.target.value)} required />
      <select value={role} onChange={e => setRole(e.target.value as 'creator' | 'student')}>
        <option value="student">Student</option>
        <option value="creator">Creator</option>
      </select>
      <button type="submit">Sign up</button>
      {error && <p>{error}</p>}
    </form>
  )
}