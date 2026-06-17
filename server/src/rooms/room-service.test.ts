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

    const reconnected = roomService.reconnect({ roomId: room.id, playerId: player.id, socketId: 'socket-2' })

    expect(reconnected?.player).toMatchObject({ id: player.id, socketId: 'socket-2', isConnected: true })
    expect(reconnected?.room.players).toHaveLength(1)
  })
})
