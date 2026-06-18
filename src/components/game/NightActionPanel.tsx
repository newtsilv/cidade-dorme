'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/Button'
import { PlayerCard } from './PlayerCard'
import { GameBackdrop } from '@/components/layout/GameBackdrop'
import type { NightActionType, NightTurn, PublicPlayer, RoleId } from '@/features/game/types'
import { getSocket, normalizeSocketAck } from '@/lib/socket'
import type { ActionResponse } from '../../../server/src/socket/events'

const actionDetails: Partial<Record<RoleId, { title: string; helper: string; type: NightActionType }>> = {
  assassin: {
    title: 'Escolha uma vitima',
    helper: 'Escolha uma pessoa para atacar durante a noite.',
    type: 'kill',
  },
  doctor: {
    title: 'Escolha uma protecao',
    helper: 'Escolha uma pessoa para tentar proteger. Voce pode se proteger ate 3 vezes por partida.',
    type: 'protect',
  },
  detective: {
    title: 'Investigue uma pessoa',
    helper: 'Escolha uma pessoa para investigar.',
    type: 'guess-assassin',
  },
}

export function NightActionPanel({ players, playerId, role, nightTurn }: { players: PublicPlayer[]; playerId?: string; role?: RoleId; nightTurn?: NightTurn }) {
  const [submission, setSubmission] = useState<{ nightTurn?: NightTurn; submitted: boolean }>({ submitted: false })
  const action = role ? actionDetails[role] : undefined
  const me = players.find((player) => player.id === playerId)
  const canAct = Boolean(nightTurn === 'NIGHT_ACTIONS' && action)
  const canContinue = Boolean(nightTurn === 'NIGHT_ACTIONS' && me?.isAlive && role && !action)
  const submitted = submission.nightTurn === nightTurn ? submission.submitted : false
  const targets = players.filter((player) => player.isAlive && (role === 'doctor' || player.id !== playerId))

  const chooseTarget = (targetId: string) => {
    if (!action || submitted) return
    getSocket().emit('game:nightAction', { targetId, type: action.type }, (errorOrResponse: unknown, ackResponse?: ActionResponse) => {
      const response = normalizeSocketAck(errorOrResponse, ackResponse)
      if (response?.ok) setSubmission({ nightTurn, submitted: true })
    })
  }

  const continueNight = () => {
    if (!canContinue || submitted) return
    getSocket().emit('game:nightContinue', (errorOrResponse: unknown, ackResponse?: ActionResponse) => {
      const response = normalizeSocketAck(errorOrResponse, ackResponse)
      if (response?.ok) setSubmission({ nightTurn, submitted: true })
    })
  }

  return (
    <GameBackdrop className="fixed inset-0 z-40 overflow-y-auto px-5 py-8" visibility={canAct ? 'muted' : 'balanced'}>
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col justify-center">
        {nightTurn !== 'NIGHT_ACTIONS' ? (
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className="text-center">
            <p className="text-sm font-black uppercase tracking-[0.45em] text-[#eac8a6] [text-shadow:2px_2px_0_#171717]">Noite</p>
            <h1 className="font-display text-6xl font-black leading-none tracking-[-0.07em] text-[#dacbb6] [text-shadow:4px_4px_0_#171717,7px_7px_0_rgba(94,115,129,0.95)] md:text-8xl">A cidade dorme</h1>
          </motion.div>
        ) : null}

        {nightTurn === 'NIGHT_ACTIONS' ? (
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} className={canAct ? 'mb-6 text-center' : 'text-center'}>
            <p className="text-sm font-black uppercase tracking-[0.45em] text-[#eac8a6] [text-shadow:2px_2px_0_#171717]">Noite</p>
            <h1 className="font-display text-5xl font-black leading-none tracking-[-0.07em] text-[#dacbb6] [text-shadow:4px_4px_0_#171717,7px_7px_0_rgba(94,115,129,0.95)] md:text-7xl">
              {action?.title ?? 'Voce ouve barulhos suspeitos'}
            </h1>
            <p className="mt-3 font-bold text-[#dacbb6]/80 [text-shadow:2px_2px_0_#171717]">
              {submitted ? 'Registrado. Aguardando os outros jogadores.' : action?.helper ?? 'Aguarde em silencio enquanto a cidade dorme.'}
            </p>
          </motion.div>
        ) : null}

        {canAct && !submitted ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,12rem))] justify-center gap-4">
            {targets.map((player) => (
              <div key={player.id}>
                <PlayerCard player={player} onClick={() => chooseTarget(player.id)} />
              </div>
            ))}
          </div>
        ) : null}

        {canContinue && !submitted ? (
          <div className="mt-7 flex justify-center">
            <Button onClick={continueNight}>Continuar</Button>
          </div>
        ) : null}

      </div>
    </GameBackdrop>
  )
}
