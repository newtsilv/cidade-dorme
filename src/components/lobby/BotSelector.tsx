'use client'

import { Button } from '@/components/ui/Button'
import { getSocket } from '@/lib/socket'

type BotSelectorProps = {
  botCount: number
  maxBots: number
}

export function BotSelector({ botCount, maxBots }: BotSelectorProps) {
  const setBots = (count: number) => getSocket().emit('room:setBots', { count })

  return (
    <div className="bg-[#dacbb6]/95 p-4 text-center text-[#171717] shadow-[6px_7px_0_rgba(23,23,23,0.45)] [clip-path:polygon(2%_0,98%_3%,100%_100%,0_96%)]">
      <p className="text-xs font-black uppercase tracking-[0.3em] text-[#5e7381]">Bots na partida</p>
      <div className="my-2 flex items-center justify-center gap-4">
        <Button aria-label="Remover bot" disabled={botCount <= 0} onClick={() => setBots(botCount - 1)}>−</Button>
        <p className="font-display min-w-12 text-4xl font-black" aria-live="polite">{botCount}</p>
        <Button aria-label="Adicionar bot" disabled={botCount >= maxBots} onClick={() => setBots(botCount + 1)}>+</Button>
      </div>
      <p className="text-sm font-bold text-[#171717]/70">{botCount === 0 ? 'Só pessoas de verdade.' : 'Eles agem, conversam e votam sozinhos.'}</p>
    </div>
  )
}
