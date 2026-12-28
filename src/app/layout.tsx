import type { Metadata } from 'next'
import { AlertToaster } from '@/components/ui/AlertToaster'
import '@/styles/globals.css'

export const metadata: Metadata = {
  title: 'OxyDorme',
  description: 'MVP multiplayer inspirado em Mafia/Werewolf.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        <AlertToaster />
      </body>
    </html>
  )
}
