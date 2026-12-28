import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { gameService } from './game-service'
import type { Player } from '../../../src/features/game/types'

const players = (): Player[] => [
  { id: 'assassin', name: 'Assassino', avatar: 'a', role: 'assassin', isAlive: true, isHost: true, isConnected: true, socketId: 'socket-assassin', token: 't-a' },
  { id: 'doctor', name: 'Medico', avatar: 'd', role: 'doctor', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-doctor', token: 't-d' },
  { id: 'detective', name: 'Detetive', avatar: 'de', role: 'detective', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-detective', token: 't-de' },
  { id: 'citizen', name: 'Cidadao', avatar: 'c', role: 'citizen', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-citizen', token: 't-c' },
]

const createIo = () => {
  const emits: Array<{ target: string; event: string; payload: unknown }> = []
  return {
    emits,
    io: {
      to: (target: string) => ({
        emit: (event: string, payload: unknown) => emits.push({ target, event, payload }),
      }),
    },
  }
}

const forceRoles = (table: Player[]) => {
  table[0].id = 'assassin'
  table[0].role = 'assassin'
  table[1].id = 'doctor'
  table[1].role = 'doctor'
  table[2].id = 'detective'
  table[2].role = 'detective'
  table[3].id = 'citizen'
  table[3].role = 'citizen'
}

describe('gameService simultaneous night', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    gameService.reset('room-1')
  })

  test('night intro advances to simultaneous night actions without revealing a role turn', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    expect(gameService.state('room-1', table).nightTurn).toBe('NIGHT_ACTIONS')
    expect(gameService.state('room-1', table).timer).toBe(45)
  })

  test('night ends only after every living player has acted or continued', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'doctor', type: 'protect' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
    expect(gameService.state('room-1', table).phase).toBe('NIGHT')

    gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
  })

  test('doctor can protect self only three times per game', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)

    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    for (let round = 0; round < 3; round += 1) {
      gameService.advance({ io: io as never, roomId: 'room-1', players: table })
      gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'doctor', type: 'kill' })
      gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'doctor', type: 'protect' })
      gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
      gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })
      gameService.advance({ io: io as never, roomId: 'room-1', players: table })
      gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    }

    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    expect(() =>
      gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'doctor', type: 'protect' }),
    ).toThrow('Você já usou todas as autoproteções')
  })

  const startNight = () => {
    const table = players()
    const { io, emits } = createIo()
    const ctx = { io: io as never, roomId: 'room-1', players: table }
    gameService.start(ctx)
    forceRoles(table)
    gameService.advance(ctx)
    gameService.advance(ctx)
    return { table, ctx, emits }
  }

  test('night ends on its own when someone never acts', () => {
    const { table } = startNight()
    vi.advanceTimersByTime(45_000)
    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
  })

  test('night ends when the only pending player leaves', () => {
    const { table, ctx } = startNight()
    gameService.addNightAction({ ...ctx, actorId: 'assassin', targetId: 'doctor', type: 'kill' })
    gameService.addNightAction({ ...ctx, actorId: 'doctor', targetId: 'doctor', type: 'protect' })
    gameService.addNightAction({ ...ctx, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
    table.splice(3, 1)
    gameService.playerLeft({ ...ctx, playerId: 'citizen' })
    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
  })

  test('bots play whole games alone, and humans alone decide to skip', () => {
    for (let run = 0; run < 30; run += 1) {
      const table = Array.from({ length: 7 }, (_, index) => ({ ...players()[3], id: `bot-${index}`, isBot: true }))
      const { io } = createIo()
      gameService.start({ io: io as never, roomId: 'room-1', players: table })
      vi.advanceTimersByTime(15 * 60_000)
      expect(gameService.state('room-1', table).phase).toBe('GAME_OVER')
      gameService.reset('room-1')
    }

    const { table, ctx } = startNight()
    table.slice(1).forEach((player) => { player.isBot = true })
    vi.advanceTimersByTime(45_000)
    const human = table[0]
    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
    gameService.skip({ ...ctx, playerId: human.id })
    expect(gameService.state('room-1', table).phase).toBe('RESOLUTION')
  })

  test('citizens win when the assassin leaves, and roles are revealed', () => {
    const { table, ctx } = startNight()
    table.splice(0, 1)
    gameService.playerLeft({ ...ctx, playerId: 'assassin' })
    const state = gameService.state('room-1', table)
    expect(state).toMatchObject({ phase: 'GAME_OVER', winner: 'citizens' })
    expect(state.players[0].role).toBe('doctor')
  })

  test('public state never exposes night actions or vote targets', () => {
    const { table, ctx } = startNight()
    gameService.addNightAction({ ...ctx, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    expect(JSON.stringify(gameService.state('room-1', table))).not.toContain('kill')
    vi.advanceTimersByTime(45_000)
    gameService.vote({ ...ctx, voterId: 'doctor', targetId: 'assassin' })
    const state = gameService.state('room-1', table)
    expect(state.votedPlayerIds).toEqual(['doctor'])
    expect(state).not.toHaveProperty('votes')
  })
})
