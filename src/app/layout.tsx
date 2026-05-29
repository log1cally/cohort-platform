// src/app/layout.tsx
import type { Metadata } from 'next'
import Nav from '@/components/nav'
import './globals.css'

export const metadata: Metadata = {
  title: 'YourSiteName',
  description: 'Teach and take cohort-based courses.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    // 1. "suppressHydrationWarning" prevents errors if you add a dark/light mode toggle provider later
    <html lang="en" suppressHydrationWarning>
      {/* 2. "antialiased" gives you that smooth, modern font rendering Tailwind is famous for */}
      <body className="antialiased">
        <Nav />
        {children}
      </body>
    </html>
  )
}