import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { gameService } from './game-service'
import type { Player } from '../../../src/features/game/types'

const players = (): Player[] => [
  { id: 'assassin', name: 'Assassino', avatar: 'a', role: 'assassin', isAlive: true, isHost: true, isConnected: true, socketId: 'socket-assassin' },
  { id: 'doctor', name: 'Medico', avatar: 'd', role: 'doctor', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-doctor' },
  { id: 'detective', name: 'Detetive', avatar: 'de', role: 'detective', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-detective' },
  { id: 'citizen', name: 'Cidadao', avatar: 'c', role: 'citizen', isAlive: true, isHost: false, isConnected: true, socketId: 'socket-citizen' },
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
    expect(gameService.state('room-1', table).timer).toBe(0)
  })

  test('start cannot restart an already running game', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })

    expect(() => gameService.start({ io: io as never, roomId: 'room-1', players: table })).toThrow('Jogo ja iniciado')
  })

  test('night waits for living players without a night action to continue', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'doctor', type: 'protect' })

    expect(gameService.state('room-1', table).phase).toBe('NIGHT')

    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })

    expect(gameService.state('room-1', table).phase).toBe('NIGHT')

    gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
  })

  test('night result and vote resolution happen through day discussion', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'assassin', type: 'protect' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
    gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
    expect(gameService.state('room-1', table).dayTurn).toBe('DAY_RESULT')
    expect(gameService.state('room-1', table).timer).toBe(10)
    expect(() => gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'assassin', targetId: 'doctor' })).toThrow('Votacao indisponivel agora')

    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')
    expect(gameService.state('room-1', table).dayTurn).toBe('DAY_VOTING')
    gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'assassin', targetId: 'doctor' })
    gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'doctor', targetId: 'assassin' })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')

    gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'detective', targetId: 'assassin' })

    expect(gameService.state('room-1', table).phase).toBe('RESOLUTION')
    expect(gameService.state('room-1', table).lastVoteEliminatedPlayerId).toBe('assassin')
  })

  test('players who voted count as ready for discussion resolution', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'assassin', type: 'protect' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
    gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'assassin', targetId: 'doctor' })
    gameService.skip({ io: io as never, roomId: 'room-1', players: table, playerId: 'doctor' })

    expect(gameService.state('room-1', table).phase).toBe('DAY_DISCUSSION')

    gameService.skip({ io: io as never, roomId: 'room-1', players: table, playerId: 'detective' })

    expect(gameService.state('room-1', table).phase).toBe('RESOLUTION')
  })

  test('a player cannot skip after voting', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'assassin', targetId: 'citizen', type: 'kill' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'assassin', type: 'protect' })
    gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'detective', targetId: 'assassin', type: 'guess-assassin' })
    gameService.continueNight({ io: io as never, roomId: 'room-1', players: table, playerId: 'citizen' })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    gameService.vote({ io: io as never, roomId: 'room-1', players: table, voterId: 'assassin', targetId: 'doctor' })

    expect(() => gameService.skip({ io: io as never, roomId: 'room-1', players: table, playerId: 'assassin' })).toThrow('Voce ja votou')
  })

  test('duplicate phase advance calls do not skip past the next phase', () => {
    const table = players()
    const { io } = createIo()

    gameService.start({ io: io as never, roomId: 'room-1', players: table })
    forceRoles(table)

    gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    expect(gameService.state('room-1', table).phase).toBe('NIGHT')
    expect(gameService.state('room-1', table).nightTurn).toBe('NIGHT_ACTIONS')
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
      gameService.advance({ io: io as never, roomId: 'room-1', players: table })
    }

    gameService.advance({ io: io as never, roomId: 'room-1', players: table })

    expect(() =>
      gameService.addNightAction({ io: io as never, roomId: 'room-1', players: table, actorId: 'doctor', targetId: 'doctor', type: 'protect' }),
    ).toThrow('Voce ja usou todas as autoprotecoes')
  })
})
