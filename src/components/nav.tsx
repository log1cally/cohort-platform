import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import LogoutButton from './logout-button'

export default async function Nav() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  return (
    <nav style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '1rem 2rem',
      borderBottom: '1px solid #eee',
    }}>
      <Link href="/" style={{ fontWeight: 'bold', textDecoration: 'none' }}>
        YourSiteName
      </Link>

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        {user ? (
          <>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/account">Account</Link>
            <LogoutButton />
          </>
        ) : (
          <>
            <Link
              href="/login"
              style={{
                padding: '0.5rem 1rem',
                textDecoration: 'none',
                color: '#333',
              }}
            >
              Log in
            </Link>
            <Link
              href="/signup"
              style={{
                padding: '0.5rem 1rem',
                background: '#0070f3',
                color: 'white',
                textDecoration: 'none',
                borderRadius: '6px',
              }}
            >
              Sign up
            </Link>
          </>
        )}
      </div>
    </nav>
  )
}