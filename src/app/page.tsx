// src/app/page.tsx
import Link from 'next/link'

export default function HomePage() {
  return (
    <main>
      <h1>YourSiteName</h1>
      <p>The platform for teaching cohort-based courses.</p>

      <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
        <Link href="/signup">Start teaching</Link>
        <Link href="/learn">Browse courses</Link>
      </div>
    </main>
  )
}