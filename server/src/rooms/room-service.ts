import { sanitizePlayers } from '../../../src/features/game/rules'
import { MAX_PLAYERS, type Player, type Room } from '../../../src/features/game/types'
import { nextBotIdentity } from '../game/bots'
import { createId, createRoomCode } from '../utils/ids'
import type { PublicRoom } from '../socket/events'

const rooms = new Map<string, Room>()

const toPublicRoom = (room: Room, revealRoles = false): PublicRoom => ({
  ...room,
  players: sanitizePlayers(room.players, revealRoles),
})

export const roomService = {
  createRoom({ name, avatar, socketId }: { name: string; avatar: string; socketId: string }) {
    const playerId = createId()
    const roomId = createId()
    const player: Player = {
      id: playerId,
      name,
      avatar,
      isAlive: true,
      isHost: true,
      isConnected: true,
      socketId,
      token: createId(),
    }
    const room: Room = {
      id: roomId,
      code: createRoomCode(),
      hostId: playerId,
      players: [player],
      status: 'lobby',
      createdAt: new Date().toISOString(),
    }

    rooms.set(room.id, room)
    return { room, player }
  },

  joinRoom({ code, name, avatar, socketId }: { code: string; name: string; avatar: string; socketId: string }) {
    const room = [...rooms.values()].find((candidate) => candidate.code === code.toUpperCase())
    if (!room) throw new Error('Sala não encontrada')
    if (room.status !== 'lobby') throw new Error('Esta sala já está em jogo')
    if (room.players.length >= MAX_PLAYERS) throw new Error('Esta sala está cheia')

    const player: Player = {
      id: createId(),
      name,
      avatar,
      isAlive: true,
      isHost: false,
      isConnected: true,
      socketId,
      token: createId(),
    }
    room.players.push(player)
    return { room, player }
  },

  setBots(room: Room, count: number) {
    if (room.status !== 'lobby') throw new Error('Só dá para mudar os bots antes da partida')
    const humans = room.players.filter((player) => !player.isBot).length
    if (!Number.isInteger(count) || count < 0) throw new Error('Quantidade de bots inválida')
    if (humans + count > MAX_PLAYERS) throw new Error(`A sala aceita no máximo ${MAX_PLAYERS} jogadores`)

    let botCount = room.players.length - humans
    for (; botCount > count; botCount -= 1) {
      room.players.splice(room.players.findLastIndex((player) => player.isBot), 1)
    }
    for (; botCount < count; botCount += 1) {
      room.players.push({
        id: createId(),
        ...nextBotIdentity(room.players),
        isAlive: true,
        isHost: false,
        isConnected: true,
        isBot: true,
        socketId: '',
        token: createId(),
      })
    }
  },

  getRoom(roomId?: string) {
    return roomId ? rooms.get(roomId) : undefined
  },

  getRoomByPlayer(playerId?: string) {
    if (!playerId) return undefined
    return [...rooms.values()].find((room) => room.players.some((player) => player.id === playerId))
  },

  updateAvatar(playerId: string, avatar: string) {
    const room = this.getRoomByPlayer(playerId)
    const player = room?.players.find((candidate) => candidate.id === playerId)
    if (!room || !player) throw new Error('Jogador não encontrado')
    player.avatar = avatar
    return room
  },

  disconnect(playerId?: string, socketId?: string) {
    const room = this.getRoomByPlayer(playerId)
    const player = room?.players.find((candidate) => candidate.id === playerId)
    if (!room || !player) return undefined
    // O jogador ja voltou por outra conexao: a queda da antiga nao conta.
    if (socketId && player.socketId !== socketId) return undefined

    player.isConnected = false
    return room
  },

  reconnect({ roomId, playerId, token, socketId }: { roomId: string; playerId: string; token: string; socketId: string }) {
    const room = this.getRoom(roomId)
    const player = room?.players.find((candidate) => candidate.id === playerId)
    if (!room || !player || player.token !== token) return undefined

    const previousSocketId = player.socketId
    player.socketId = socketId
    player.isConnected = true
    return { room, player, previousSocketId }
  },

  leave(playerId?: string) {
    const room = this.getRoomByPlayer(playerId)
    if (!room || !playerId) return undefined

    // Altera a lista no lugar: os timers da partida guardam referencia a este array.
    room.players.splice(room.players.findIndex((player) => player.id === playerId), 1)
    const nextHost = room.players.find((player) => !player.isBot)
    if (!nextHost) {
      rooms.delete(room.id)
      return undefined
    }

    if (room.hostId === playerId) {
      room.hostId = nextHost.id
      room.players.forEach((player) => {
        player.isHost = player.id === nextHost.id
      })
    }

    return room
  },

  resetForReplay(roomId: string) {
    const room = this.getRoom(roomId)
    if (!room) return undefined

    room.status = 'lobby'
    const hostStillHere = room.players.some((player) => player.id === room.hostId)
    room.players.forEach((player, index) => {
      player.previousRole = player.role
      player.role = undefined
      player.isAlive = true
      player.isHost = hostStillHere ? player.id === room.hostId : index === 0
    })
    if (!hostStillHere) room.hostId = room.players[0]?.id ?? room.hostId

    return room
  },

  publicRoom: toPublicRoom,

  clear() {
    rooms.clear()
  },
}
