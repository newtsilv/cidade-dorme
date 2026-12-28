'use client'

import { motion } from 'framer-motion'
import { PlayerCard } from './PlayerCard'
import { GameBackdrop } from '@/components/layout/GameBackdrop'
import { Button } from '@/components/ui/Button'
import type { NightActionType, NightTurn, PublicPlayer, RoleId } from '@/features/game/types'
import { useGameStore } from '@/features/game/store'
import { formatTimer } from '@/lib/utils'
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

export function NightActionPanel({ players, playerId, role, nightTurn, allyIds, timer, error }: { players: PublicPlayer[]; playerId?: string; role?: RoleId; nightTurn?: NightTurn; allyIds: string[]; timer: number; error?: string }) {
  const { nightSubmitted: submitted, setNightSubmitted, setError } = useGameStore()
  const isAlive = Boolean(players.find((player) => player.id === playerId)?.isAlive)
  const isActing = nightTurn === 'NIGHT_ACTIONS'
  const action = role ? actionDetails[role] : undefined
  const canAct = Boolean(isActing && isAlive && action)
  const canContinue = isActing && isAlive && !action
  const targets = players.filter((player) => player.isAlive && (role === 'doctor' || player.id !== playerId) && !(role === 'assassin' && allyIds.includes(player.id)))

  const handleResponse = (errorOrResponse: unknown, ackResponse?: ActionResponse) => {
    const response = normalizeSocketAck(errorOrResponse, ackResponse)
    if (!response) return setError('Servidor nao respondeu. Tente novamente.')
    if (!response.ok) return setError(response.message)
    setError(undefined)
    setNightSubmitted(true)
  }

  const chooseTarget = (targetId: string) => {
    if (!action || submitted) return
    getSocket().emit('game:nightAction', { targetId, type: action.type }, handleResponse)
  }

  const continueNight = () => {
    if (submitted) return
    getSocket().emit('game:nightContinue', handleResponse)
  }

  return (
    <GameBackdrop className="fixed inset-0 z-40 overflow-hidden px-5 py-8" visibility={canAct ? 'muted' : 'balanced'}>
      <div className="mx-auto flex h-screen max-w-6xl flex-col justify-center">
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
              {!isAlive ? 'Voce esta morto' : action?.title ?? 'Voce ouve barulhos suspeitos'}
            </h1>
            <p className="mt-3 font-bold text-[#dacbb6]/80 [text-shadow:2px_2px_0_#171717]">
              {!isAlive ? 'Aguarde a cidade acordar.' : submitted ? 'Registrado. Aguardando os outros jogadores.' : action?.helper ?? 'Voce ouve barulhos suspeitos pela cidade. Clique para continuar.'}
            </p>
            <p className="font-display mt-2 text-2xl font-black text-[#eac8a6]">{formatTimer(timer)}</p>
            {error ? <p className="mt-2 text-sm font-bold text-red-200">{error}</p> : null}
          </motion.div>
        ) : null}

        {canAct && !submitted ? (
          <div className="grid max-h-[58vh] grid-cols-2 gap-4 overflow-y-auto overscroll-contain p-2 pb-4 sm:grid-cols-3 md:grid-cols-4">
            {targets.map((player) => (
              <div key={player.id}>
                <PlayerCard player={player} onClick={() => chooseTarget(player.id)} />
              </div>
            ))}
          </div>
        ) : null}

        {canContinue && !submitted ? (
          <div className="mt-6 flex justify-center">
            <Button onClick={continueNight}>Continuar</Button>
          </div>
        ) : null}
      </div>
    </GameBackdrop>
  )
}
