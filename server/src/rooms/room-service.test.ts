import { beforeEach, describe, expect, test } from 'vitest'
import { roomService } from './room-service'

describe('roomService connection recovery', () => {
  beforeEach(() => {
    roomService.clear()
  })

  test('marks a player as disconnected without removing them from the room', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })

    const updatedRoom = roomService.disconnect(player.id)

    expect(updatedRoom?.players).toHaveLength(1)
    expect(updatedRoom?.players[0]).toMatchObject({ id: player.id, isConnected: false })
    expect(roomService.getRoom(room.id)?.players).toHaveLength(1)
  })

  test('reconnects an existing player with the new socket id', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    roomService.disconnect(player.id)

    const reconnected = roomService.reconnect({ roomId: room.id, playerId: player.id, token: player.token, socketId: 'socket-2' })

    expect(reconnected?.player).toMatchObject({ id: player.id, socketId: 'socket-2', isConnected: true })
    expect(reconnected?.room.players).toHaveLength(1)
  })

  test('refuses to reconnect without the private token, which is never public', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })

    expect(roomService.reconnect({ roomId: room.id, playerId: player.id, token: 'x', socketId: 'socket-2' })).toBeUndefined()
    expect(JSON.stringify(roomService.publicRoom(room))).not.toContain(player.token)
  })

  test('ignores the late disconnect of a replaced socket', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    roomService.reconnect({ roomId: room.id, playerId: player.id, token: player.token, socketId: 'socket-2' })

    expect(roomService.disconnect(player.id, 'socket-1')).toBeUndefined()
    expect(player.isConnected).toBe(true)
  })

  test('adds and removes bots, and closes the room when only bots remain', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    const botCount = () => room.players.filter((candidate) => candidate.isBot).length
    roomService.setBots(room, 5)
    expect(botCount()).toBe(5)
    expect(new Set(room.players.map((candidate) => candidate.name)).size).toBe(6)
    roomService.setBots(room, 2)
    expect(botCount()).toBe(2)
    expect(() => roomService.setBots(room, 20)).toThrow('no máximo 20')
    expect(() => roomService.setBots(room, Number.NaN)).toThrow('inválida')

    expect(roomService.leave(player.id)).toBeUndefined()
    expect(roomService.getRoom(room.id)).toBeUndefined()
  })

  test('never makes a bot the host', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    roomService.setBots(room, 3)
    const { player: guest } = roomService.joinRoom({ code: room.code, name: 'Guest', avatar: 'newt', socketId: 'socket-2' })
    roomService.leave(player.id)
    expect(room.hostId).toBe(guest.id)
  })

  test('keeps the same players array and passes host on when someone leaves', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    const { player: guest } = roomService.joinRoom({ code: room.code, name: 'Guest', avatar: 'newt', socketId: 'socket-2' })
    const list = room.players
    roomService.leave(player.id)

    expect(room.players).toBe(list)
    expect(room.hostId).toBe(guest.id)
    expect(guest.isHost).toBe(true)
  })
})
