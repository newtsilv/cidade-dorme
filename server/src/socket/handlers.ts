import type { Server, Socket } from 'socket.io'
import { createMessage } from '../chat/chat-service'
import { gameService } from '../game/game-service'
import { roomService } from '../rooms/room-service'
import type { NightActionType } from '../../../src/features/game/types'
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from './events'

type Io = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>
type Payload = Record<string, unknown>
type Ack = (response: unknown) => void

/** Queda de conexao: tempo para o sinal voltar. */
const DISCONNECT_GRACE_MS = 30_000
/** Aba fechada: so o bastante para uma pagina recarregada reconectar. */
const CLOSED_TAB_GRACE_MS = 6_000
const MAX_AVATAR_LENGTH = 40
const CHAT_INTERVAL_MS = 500
const NIGHT_ACTION_TYPES: NightActionType[] = ['kill', 'protect', 'guess-assassin']
const pendingDisconnects = new Map<string, NodeJS.Timeout>()

const readString = (payload: Payload, key: string): string => {
  const value = payload[key]
  if (typeof value !== 'string') throw new Error('Dados inválidos')
  return value
}

const readName = (payload: Payload): string => {
  const name = readString(payload, 'name').trim()
  if (name.length < 2 || name.length > 24) throw new Error('Nome deve ter entre 2 e 24 caracteres')
  return name
}

const readAvatar = (payload: Payload): string => readString(payload, 'avatar').slice(0, MAX_AVATAR_LENGTH)

const readNightActionType = (payload: Payload): NightActionType => {
  const type = NIGHT_ACTION_TYPES.find((candidate) => candidate === payload.type)
  if (!type) throw new Error('Dados inválidos')
  return type
}

const emitRoom = (io: Io, roomId: string) => {
  const room = roomService.getRoom(roomId)
  if (room) io.to(room.id).emit('room:updated', roomService.publicRoom(room))
}

const cancelPendingDisconnect = (playerId: string) => {
  const pending = pendingDisconnects.get(playerId)
  if (pending) clearTimeout(pending)
  pendingDisconnects.delete(playerId)
}

const removePlayer = (io: Io, playerId: string) => {
  cancelPendingDisconnect(playerId)
  const roomId = roomService.getRoomByPlayer(playerId)?.id
  if (!roomId) return

  const room = roomService.leave(playerId)
  if (!room) {
    gameService.reset(roomId)
    return
  }
  gameService.playerLeft({ io, players: room.players, roomId, playerId })
  emitRoom(io, roomId)
}

export const registerSocketHandlers = (io: Io) => {
  io.on('connection', (socket) => {
    let lastChatAt = 0

    // O conteudo vem da rede e pode ser qualquer coisa: nada aqui pode lancar para fora,
    // porque uma excecao nao tratada derruba o processo e todas as salas.
    const handle = (event: keyof ClientToServerEvents, run: (payload: Payload, ack: Ack) => void) => {
      const untypedSocket = socket as unknown as Socket
      untypedSocket.on(event, (...args: unknown[]) => {
        const last = args.at(-1)
        const ack: Ack = typeof last === 'function' ? (last as Ack) : () => undefined
        const payload = args[0] && typeof args[0] === 'object' ? (args[0] as Payload) : {}
        try {
          run(payload, ack)
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Erro inesperado'
          ack({ ok: false, message })
          socket.emit('error', { message })
        }
      })
    }

    const currentSession = () => {
      const room = roomService.getRoom(socket.data.roomId)
      const player = room?.players.find((candidate) => candidate.id === socket.data.playerId)
      if (!room || !player) throw new Error('Sala não encontrada')
      return { room, player }
    }

    const leave = () => {
      const { playerId, roomId } = socket.data
      socket.data.playerId = undefined
      socket.data.roomId = undefined
      if (roomId) socket.leave(roomId)
      if (playerId) removePlayer(io, playerId)
    }

    const enterRoom = ({ room, player }: ReturnType<typeof roomService.createRoom>, ack: Ack) => {
      socket.data.playerId = player.id
      socket.data.roomId = room.id
      socket.join(room.id)
      ack({ ok: true, roomId: room.id, code: room.code, playerId: player.id, token: player.token, room: roomService.publicRoom(room) })
      emitRoom(io, room.id)
    }

    handle('player:reconnect', (payload, ack) => {
      const roomId = readString(payload, 'roomId')
      const playerId = readString(payload, 'playerId')
      const reconnected = roomService.reconnect({ roomId, playerId, token: readString(payload, 'token'), socketId: socket.id })
      if (!reconnected) {
        ack({ ok: false, message: 'Sua sessão nesta sala expirou' })
        return
      }
      cancelPendingDisconnect(playerId)

      const { room, player, previousSocketId } = reconnected
      if (previousSocketId !== socket.id) io.in(previousSocketId).disconnectSockets(true)
      socket.data.playerId = playerId
      socket.data.roomId = roomId
      socket.join(roomId)
      emitRoom(io, roomId)

      const state = gameService.state(roomId, room.players)
      if (player.role) socket.emit('game:roleAssigned', { role: player.role, allyIds: gameService.allyIds(room.players, player) })
      if (state.phase !== 'LOBBY') socket.emit('game:phaseChanged', state)
      ack({ ok: true, phase: state.phase, nightSubmitted: gameService.hasSubmittedNight(roomId, playerId) })
    })

    handle('room:create', (payload, ack) => {
      const input = { name: readName(payload), avatar: readAvatar(payload), socketId: socket.id }
      leave()
      enterRoom(roomService.createRoom(input), ack)
    })

    handle('room:join', (payload, ack) => {
      const input = { code: readString(payload, 'code').trim(), name: readName(payload), avatar: readAvatar(payload), socketId: socket.id }
      const previousPlayerId = socket.data.playerId
      const previousRoomId = socket.data.roomId
      const joined = roomService.joinRoom(input)
      if (previousPlayerId) removePlayer(io, previousPlayerId)
      if (previousRoomId && previousRoomId !== joined.room.id) socket.leave(previousRoomId)
      enterRoom(joined, ack)
    })

    handle('player:updateAvatar', (payload, ack) => {
      const { room, player } = currentSession()
      roomService.updateAvatar(player.id, readAvatar(payload))
      emitRoom(io, room.id)
      ack({ ok: true })
    })

    handle('room:setBots', (payload, ack) => {
      const { room, player } = currentSession()
      if (room.hostId !== player.id) throw new Error('Apenas o host pode mudar os bots')
      roomService.setBots(room, Number(payload.count))
      emitRoom(io, room.id)
      ack({ ok: true })
    })

    handle('game:start', (_payload, ack) => {
      const { room, player } = currentSession()
      if (room.hostId !== player.id) throw new Error('Apenas o host pode iniciar')
      if (room.status !== 'lobby') throw new Error('A partida já começou')
      if (room.players.length < 4) throw new Error('Mínimo de 4 jogadores para iniciar')
      room.status = 'playing'
      gameService.start({ io, roomId: room.id, players: room.players })
      emitRoom(io, room.id)
      ack({ ok: true })
    })

    handle('game:nightAction', (payload, ack) => {
      const { room, player } = currentSession()
      gameService.addNightAction({
        io,
        players: room.players,
        roomId: room.id,
        actorId: player.id,
        targetId: readString(payload, 'targetId'),
        type: readNightActionType(payload),
      })
      ack({ ok: true })
    })

    handle('game:nightContinue', (_payload, ack) => {
      const { room, player } = currentSession()
      gameService.continueNight({ io, players: room.players, roomId: room.id, playerId: player.id })
      ack({ ok: true })
    })

    handle('game:vote', (payload, ack) => {
      const { room, player } = currentSession()
      gameService.vote({ io, players: room.players, roomId: room.id, voterId: player.id, targetId: readString(payload, 'targetId') })
      ack({ ok: true })
    })

    handle('game:skip', (_payload, ack) => {
      const { room, player } = currentSession()
      gameService.skip({ io, players: room.players, roomId: room.id, playerId: player.id })
      ack({ ok: true })
    })

    handle('chat:message', (payload, ack) => {
      const { room, player } = currentSession()
      const text = readString(payload, 'text')
      if (!player.isAlive) throw new Error('Jogadores mortos não podem conversar')
      if (gameService.state(room.id, room.players).phase !== 'DAY_DISCUSSION') throw new Error('Chat liberado apenas durante discussão')
      if (Date.now() - lastChatAt < CHAT_INTERVAL_MS) throw new Error('Calma! Espere um instante para enviar outra mensagem')
      lastChatAt = Date.now()
      if (text.trim()) io.to(room.id).emit('chat:messageReceived', createMessage({ roomId: room.id, player, text }))
      ack({ ok: true })
    })

    handle('game:replay', (_payload, ack) => {
      const { room } = currentSession()
      // Outro jogador ja levou a sala de volta ao lobby.
      if (room.status === 'lobby') {
        ack({ ok: true })
        return
      }
      if (gameService.state(room.id, room.players).phase !== 'GAME_OVER') throw new Error('A partida ainda não terminou')
      gameService.reset(room.id)
      const resetRoom = roomService.resetForReplay(room.id)
      if (!resetRoom) throw new Error('Sala não encontrada')
      io.to(resetRoom.id).emit('game:replayed', roomService.publicRoom(resetRoom))
      emitRoom(io, resetRoom.id)
      ack({ ok: true })
    })

    handle('player:leave', (_payload, ack) => {
      leave()
      ack({ ok: true })
    })

    socket.on('disconnect', (reason) => {
      const { playerId } = socket.data
      const room = roomService.disconnect(playerId, socket.id)
      if (!room || !playerId) return

      emitRoom(io, room.id)
      cancelPendingDisconnect(playerId)
      const grace = reason === 'client namespace disconnect' ? CLOSED_TAB_GRACE_MS : DISCONNECT_GRACE_MS
      pendingDisconnects.set(playerId, setTimeout(() => removePlayer(io, playerId), grace))
    })
  })
}
