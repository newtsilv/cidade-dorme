import { beforeEach, describe, expect, test } from 'vitest'
import { roomService } from './room-service'

describe('roomService replay', () => {
  beforeEach(() => {
    roomService.clear()
  })

  test('resets the same room to lobby for another match', () => {
    const { room, player } = roomService.createRoom({ name: 'Host', avatar: 'emanuel', socketId: 'socket-1' })
    room.status = 'finished'
    player.role = 'assassin'
    player.isAlive = false

    const resetRoom = roomService.resetForReplay(room.id)

    expect(resetRoom).toMatchObject({ id: room.id, code: room.code, status: 'lobby' })
    expect(resetRoom?.players[0]).toMatchObject({ id: player.id, isAlive: true, isHost: true })
    expect(resetRoom?.players[0].role).toBeUndefined()
  })
})
