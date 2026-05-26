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
    <html lang="en">
      <body>
        <Nav />
        {children}
      </body>
    </html>
  )
}