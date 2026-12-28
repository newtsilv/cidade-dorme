'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { loadSession } from '@/lib/session'
import { getSocket, normalizeSocketAck } from '@/lib/socket'
import type { ReconnectResponse } from '../../../../server/src/socket/events'
import { useGameStore } from '../store'

export const useSocketEvents = () => {
  const router = useRouter()
  const { roomId: routeRoomId } = useParams<{ roomId?: string }>()

  useEffect(() => {
    const socket = getSocket()
    const store = useGameStore.getState()
    const reconnectSession = () => {
      const { session } = useGameStore.getState()
      if (!session) return
      socket.emit('player:reconnect', session, (errorOrResponse: unknown, ackResponse?: ReconnectResponse) => {
        const response = normalizeSocketAck(errorOrResponse, ackResponse)
        if (!response) return
        if (!response.ok) {
          useGameStore.getState().resetSession()
          useGameStore.getState().showAlert(response.message)
          router.replace('/')
          return
        }
        useGameStore.getState().setNightSubmitted(response.nightSubmitted)
        const path = response.phase === 'LOBBY' ? `/room/${session.roomId}` : `/game/${session.roomId}`
        if (window.location.pathname !== path) router.replace(path)
      })
    }

    // Pagina recarregada: a memoria sumiu, mas a sessao desta aba continua salva.
    if (routeRoomId && !store.session) {
      const saved = loadSession(routeRoomId)
      if (saved) {
        store.startSession(saved)
        if (socket.connected) reconnectSession()
      } else {
        router.replace('/')
      }
    }

    socket.on('connect', reconnectSession)
    socket.on('room:updated', (room) => useGameStore.getState().setRoom(room))
    socket.on('game:started', (game) => {
      useGameStore.getState().setGame(game)
      router.push(`/game/${game.roomId}`)
    })
    socket.on('game:replayed', (room) => {
      const current = useGameStore.getState()
      current.setRoom(room)
      current.setGame(undefined)
      current.setOwnRole(undefined)
      current.setDetectiveResult(undefined)
      current.clearMessages()
      router.push(`/room/${room.id}`)
    })
    socket.on('game:roleAssigned', ({ role, allyIds }) => useGameStore.getState().setOwnRole(role, allyIds))
    socket.on('game:phaseChanged', (game) => {
      const current = useGameStore.getState()
      // Na mesma noite (ex.: alguem saiu) a acao ja registrada continua valendo.
      const sameNight = current.game?.phase === game.phase && current.game.nightTurn === game.nightTurn && current.game.round === game.round
      if (!sameNight) {
        current.setNightSubmitted(false)
        if (game.phase === 'NIGHT') current.setDetectiveResult(undefined)
      }
      current.setGame(game)
    })
    socket.on('game:timerUpdated', ({ timer }) => {
      const current = useGameStore.getState().game
      if (current) useGameStore.getState().setGame({ ...current, timer })
    })
    socket.on('game:voteUpdated', ({ votedPlayerIds }) => {
      const current = useGameStore.getState().game
      if (current) useGameStore.getState().setGame({ ...current, votedPlayerIds })
    })
    socket.on('game:ended', ({ state }) => useGameStore.getState().setGame(state))
    socket.on('game:detectiveResult', (result) => useGameStore.getState().setDetectiveResult(result))
    socket.on('chat:messageReceived', (message) => useGameStore.getState().addMessage(message))
    socket.on('error', ({ message }) => useGameStore.getState().showAlert(message))
    // O cliente tenta reconectar sozinho; avisa uma vez por queda, nao a cada tentativa.
    let warnedOffline = false
    const warnOffline = () => {
      if (warnedOffline) return
      warnedOffline = true
      useGameStore.getState().showAlert('Sem conexão com o servidor. Tentando reconectar...')
    }
    const clearOfflineWarning = () => {
      warnedOffline = false
    }
    socket.on('connect_error', warnOffline)
    socket.on('connect', clearOfflineWarning)

    return () => {
      socket.off('connect', reconnectSession)
      socket.off('room:updated')
      socket.off('game:started')
      socket.off('game:replayed')
      socket.off('game:roleAssigned')
      socket.off('game:phaseChanged')
      socket.off('game:timerUpdated')
      socket.off('game:voteUpdated')
      socket.off('game:ended')
      socket.off('game:detectiveResult')
      socket.off('chat:messageReceived')
      socket.off('error')
      socket.off('connect_error', warnOffline)
      socket.off('connect', clearOfflineWarning)
    }
  }, [router, routeRoomId])
}
