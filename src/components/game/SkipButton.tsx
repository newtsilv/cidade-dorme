'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { getSocket } from '@/lib/socket'

export function SkipButton({ disabled }: { disabled?: boolean }) {
  const [skipped, setSkipped] = useState(false)
  const isDisabled = disabled || skipped

  const skip = () => {
    if (isDisabled) return
    setSkipped(true)
    getSocket().emit('game:skip')
  }

  return (
    <Button variant={skipped ? 'ghost' : 'secondary'} disabled={isDisabled} onClick={skip}>
      {skipped ? 'Voce pulou' : 'Pular discussão/votação'}
    </Button>
  )
}
