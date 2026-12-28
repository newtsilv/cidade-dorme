import type { Server } from 'socket.io'
import {
  nextPhase,
  NIGHT_TURN_DURATIONS,
  PHASE_DURATIONS,
} from '../../../src/features/game/game-machine'
import {
  assignRoles,
  checkWinner,
  resolveDetectiveGuess,
  resolveNight,
  resolveVote,
  sanitizePlayers,
} from '../../../src/features/game/rules'
import type { GamePhase, GameState, NightAction, NightActionType, NightTurn, Player, Winner } from '../../../src/features/game/types'
import { createMessage } from '../chat/chat-service'
import { botDelay, pickBotLine, pickBotTarget } from './bots'
import type { ClientToServerEvents, InterServerEvents, ServerToClientEvents, SocketData } from '../socket/events'

type Io = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>

type InternalGame = {
  roomId: string
  phase: GamePhase
  round: number
  timer: number
  votes: Record<string, string>
  skips: Set<string>
  nightReady: Set<string>
  nightActions: NightAction[]
  doctorSelfProtections: Record<string, number>
  winner?: Winner
  nightTurn?: NightTurn
  lastNightEliminatedPlayerId?: string
  lastVoteEliminatedPlayerId?: string
  interval?: NodeJS.Timeout
}

const games = new Map<string, InternalGame>()

const buildState = (roomId: string, players: Player[], revealRoles = false): GameState => {
  const game = games.get(roomId)
  return {
    roomId,
    phase: game?.phase ?? 'LOBBY',
    players: sanitizePlayers(players, revealRoles || game?.phase === 'GAME_OVER'),
    round: game?.round ?? 0,
    timer: game?.timer ?? 0,
    votedPlayerIds: Object.keys(game?.votes ?? {}),
    winner: game?.winner,
    nightTurn: game?.nightTurn,
    lastNightEliminatedPlayerId: game?.lastNightEliminatedPlayerId,
    lastVoteEliminatedPlayerId: game?.lastVoteEliminatedPlayerId,
  }
}

const clearTimer = (game: InternalGame) => {
  if (game.interval) clearInterval(game.interval)
  game.interval = undefined
}

/** Pular depende so das pessoas: os bots sempre concordam. */
const everyoneSkipped = (game: InternalGame, players: Player[]): boolean => {
  const humans = players.filter((player) => player.isAlive && !player.isBot)
  return humans.length > 0 && humans.every((player) => game.skips.has(player.id))
}

const durationFor = (phase: GamePhase): number =>
  phase === 'LOBBY' || phase === 'GAME_OVER' ? 0 : PHASE_DURATIONS[phase]

const actionTypeForRole = (role?: Player['role']): NightActionType | undefined => {
  switch (role) {
    case 'assassin':
      return 'kill'
    case 'doctor':
      return 'protect'
    case 'detective':
      return 'guess-assassin'
    default:
      return undefined
  }
}

const resolveDiscussionVotes = ({ io, players, roomId, game }: { io: Io; players: Player[]; roomId: string; game: InternalGame }) => {
  const vote = resolveVote({ players, votes: game.votes })
  game.lastVoteEliminatedPlayerId = vote.eliminatedPlayerId
  if (vote.eliminatedPlayerId) {
    const eliminated = players.find((player) => player.id === vote.eliminatedPlayerId)
    if (eliminated) eliminated.isAlive = false
    io.to(roomId).emit('game:playerEliminated', { playerId: vote.eliminatedPlayerId, reason: 'vote' })
  }
  if (vote.winner) game.winner = vote.winner
  game.votes = {}
}

const endGame = ({ io, players, roomId, game }: { io: Io; players: Player[]; roomId: string; game: InternalGame }) => {
  if (!game.winner) return
  clearTimer(game)
  game.phase = 'GAME_OVER'
  game.nightTurn = undefined
  game.timer = 0
  const state = buildState(roomId, players, true)
  io.to(roomId).emit('game:phaseChanged', state)
  io.to(roomId).emit('game:ended', { winner: game.winner, state })
}

export const gameService = {
  start({ io, roomId, players }: { io: Io; roomId: string; players: Player[] }) {
    const assignedPlayers = assignRoles(players)
    players.splice(0, players.length, ...assignedPlayers)

    const game: InternalGame = {
      roomId,
      phase: 'REVEAL_ROLES',
      round: 1,
      timer: PHASE_DURATIONS.REVEAL_ROLES,
      votes: {},
      skips: new Set(),
      nightReady: new Set(),
      nightActions: [],
      doctorSelfProtections: {},
    }
    games.set(roomId, game)

    players.forEach((player) => {
      if (player.role) io.to(player.socketId).emit('game:roleAssigned', { role: player.role, allyIds: this.allyIds(players, player) })
    })
    io.to(roomId).emit('game:started', buildState(roomId, players))
    this.runTimer({ io, players, roomId })
  },

  allyIds(players: Player[], player: Player): string[] {
    if (player.role !== 'assassin') return []
    return players.filter((candidate) => candidate.role === 'assassin' && candidate.id !== player.id).map((candidate) => candidate.id)
  },

  hasSubmittedNight(roomId: string, playerId: string): boolean {
    return games.get(roomId)?.nightReady.has(playerId) ?? false
  },

  state(roomId: string, players: Player[], revealRoles = false) {
    return buildState(roomId, players, revealRoles)
  },

  addNightAction({ io, players, roomId, actorId, targetId, type }: { io: Io; players: Player[]; roomId: string; actorId: string; targetId: string; type: NightActionType }) {
    const game = games.get(roomId)
    const actor = players.find((player) => player.id === actorId)
    const target = players.find((player) => player.id === targetId)
    if (!game || game.phase !== 'NIGHT' || game.nightTurn !== 'NIGHT_ACTIONS') throw new Error('Ação noturna indisponível agora')
    if (game.nightReady.has(actorId)) throw new Error('Ação noturna já registrada')
    if (!actor?.isAlive || !target?.isAlive) throw new Error('Jogador inválido para ação')
    const actorActionType = actionTypeForRole(actor.role)
    if (!actorActionType || type !== actorActionType) throw new Error('Seu cargo não tem essa ação')
    if (type === 'kill' && actor.role !== 'assassin') throw new Error('Apenas assassino pode eliminar')
    if (type === 'protect' && actor.role !== 'doctor') throw new Error('Apenas médico pode proteger')
    if (type === 'guess-assassin' && actor.role !== 'detective') throw new Error('Apenas detetive pode palpitar')
    if (type !== 'protect' && actor.id === target.id) throw new Error('Escolha outro jogador')
    if (type === 'kill' && target.role === 'assassin') throw new Error('Você não pode atacar outro assassino')
    if (type === 'protect' && actor.id === target.id) {
      const used = game.doctorSelfProtections[actor.id] ?? 0
      if (used >= 3) throw new Error('Você já usou todas as autoproteções')
      game.doctorSelfProtections[actor.id] = used + 1
    }

    game.nightActions = game.nightActions.filter((action) => action.actorId !== actorId)
    game.nightActions.push({ actorId, targetId, type })
    game.nightReady.add(actorId)

    if (type === 'guess-assassin') {
      io.to(actor.socketId).emit('game:detectiveResult', { targetId, ...resolveDetectiveGuess({ target }) })
    }
    this.finishNightIfReady({ io, players, roomId })
  },

  continueNight({ io, players, roomId, playerId }: { io: Io; players: Player[]; roomId: string; playerId: string }) {
    const game = games.get(roomId)
    const player = players.find((candidate) => candidate.id === playerId)
    if (!game || game.phase !== 'NIGHT' || game.nightTurn !== 'NIGHT_ACTIONS') throw new Error('Aguarde a noite começar')
    if (!player?.isAlive) throw new Error('Jogador morto não participa da noite')
    if (actionTypeForRole(player.role)) throw new Error('Seu cargo precisa escolher uma ação')

    game.nightReady.add(playerId)
    this.finishNightIfReady({ io, players, roomId })
  },

  finishNightIfReady({ io, players, roomId }: { io: Io; players: Player[]; roomId: string }) {
    const game = games.get(roomId)
    if (!game || game.phase !== 'NIGHT') return
    const aliveIds = players.filter((player) => player.isAlive).map((player) => player.id)
    if (aliveIds.some((playerId) => !game.nightReady.has(playerId))) return

    this.advance({ io, players, roomId })
  },

  vote({ io, players, roomId, voterId, targetId }: { io: Io; players: Player[]; roomId: string; voterId: string; targetId: string }) {
    const game = games.get(roomId)
    const voter = players.find((player) => player.id === voterId)
    const target = players.find((player) => player.id === targetId)
    if (!game || game.phase !== 'DAY_DISCUSSION') throw new Error('Votação indisponível agora')
    if (!voter?.isAlive || !target?.isAlive) throw new Error('Apenas vivos podem votar e receber votos')

    game.votes[voterId] = targetId
    const aliveCount = players.filter((player) => player.isAlive).length
    io.to(roomId).emit('game:voteUpdated', { votedPlayerIds: Object.keys(game.votes) })
    if (Object.keys(game.votes).length >= aliveCount) this.advance({ io, players, roomId })
  },

  skip({ io, players, roomId, playerId }: { io: Io; players: Player[]; roomId: string; playerId: string }) {
    const game = games.get(roomId)
    const player = players.find((candidate) => candidate.id === playerId)
    if (!game || game.phase !== 'DAY_DISCUSSION') throw new Error('Só é possível pular durante discussão')
    if (!player?.isAlive) throw new Error('Jogador morto não pode pular')
    game.skips.add(playerId)
    if (everyoneSkipped(game, players)) this.advance({ io, players, roomId })
  },

  runTimer({ io, players, roomId }: { io: Io; players: Player[]; roomId: string }) {
    const game = games.get(roomId)
    if (!game) return
    clearTimer(game)
    game.interval = setInterval(() => {
      game.timer -= 1
      io.to(roomId).emit('game:timerUpdated', { phase: game.phase, timer: game.timer })
      if (game.timer <= 0) this.advance({ io, players, roomId })
    }, 1000)
  },

  advance({ io, players, roomId }: { io: Io; players: Player[]; roomId: string }) {
    const game = games.get(roomId)
    if (!game || game.phase === 'GAME_OVER') return
    clearTimer(game)
    const phaseBeforeAdvance = game.phase

    if (game.phase === 'NIGHT') {
      if (game.nightTurn === 'NIGHT_INTRO') {
        game.nightTurn = 'NIGHT_ACTIONS'
        game.timer = NIGHT_TURN_DURATIONS.NIGHT_ACTIONS
        io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
        this.runTimer({ io, players, roomId })
        this.runBots({ io, players, roomId })
        return
      }
      const night = resolveNight({ players, actions: game.nightActions })
      game.lastNightEliminatedPlayerId = night.eliminatedPlayerId
      if (night.eliminatedPlayerId) {
        const victim = players.find((player) => player.id === night.eliminatedPlayerId)
        if (victim) victim.isAlive = false
        io.to(roomId).emit('game:playerEliminated', { playerId: night.eliminatedPlayerId, reason: 'night' })
      }
      game.nightActions = []
      game.nightReady.clear()
      game.nightTurn = undefined
    }

    if (game.phase === 'DAY_DISCUSSION') {
      resolveDiscussionVotes({ io, players, roomId, game })
    }

    if (game.phase === 'VOTING') {
      resolveDiscussionVotes({ io, players, roomId, game })
    }

    game.winner = game.winner ?? checkWinner(players)
    if (game.winner && phaseBeforeAdvance !== 'DAY_DISCUSSION') {
      endGame({ io, players, roomId, game })
      return
    }

    game.phase = nextPhase(game.phase)
    if (game.phase === 'NIGHT') {
      game.round += 1
      game.lastNightEliminatedPlayerId = undefined
      game.lastVoteEliminatedPlayerId = undefined
      game.nightTurn = 'NIGHT_INTRO'
    }
    game.skips.clear()
    game.timer = game.phase === 'NIGHT' && game.nightTurn ? NIGHT_TURN_DURATIONS[game.nightTurn] : durationFor(game.phase)
    io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
    if (game.timer > 0) this.runTimer({ io, players, roomId })
    if (game.phase === 'DAY_DISCUSSION') this.runBots({ io, players, roomId })
  },

  /** Agenda as jogadas dos bots na fase atual; cada uma so vale se a fase ainda for a mesma. */
  runBots({ io, players, roomId }: { io: Io; players: Player[]; roomId: string }) {
    const game = games.get(roomId)
    if (!game) return
    const { phase, round } = game

    const later = (delay: number, bot: Player, play: () => void) => {
      setTimeout(() => {
        const samePhase = games.get(roomId) === game && game.phase === phase && game.round === round
        if (!samePhase || !bot.isAlive || !players.includes(bot)) return
        try {
          play()
        } catch (error) {
          // Fora de um evento de socket, um erro aqui derrubaria o processo.
          console.error('Jogada de bot falhou', error)
        }
      }, delay)
    }

    players.filter((player) => player.isBot && player.isAlive).forEach((bot) => {
      if (phase === 'NIGHT') {
        later(botDelay(2, 6), bot, () => {
          const type = actionTypeForRole(bot.role)
          const target = pickBotTarget(players, bot)
          if (type && target) this.addNightAction({ io, players, roomId, actorId: bot.id, targetId: target.id, type })
          else if (!type) this.continueNight({ io, players, roomId, playerId: bot.id })
        })
        return
      }

      if (Math.random() < 0.6) {
        later(botDelay(3, 15), bot, () => {
          io.to(roomId).emit('chat:messageReceived', createMessage({ roomId, player: bot, text: pickBotLine() }))
        })
      }
      later(botDelay(15, 35), bot, () => {
        const target = pickBotTarget(players, bot)
        if (target) this.vote({ io, players, roomId, voterId: bot.id, targetId: target.id })
      })
    })
  },

  /** Chamar depois que o jogador ja saiu de `players`. */
  playerLeft({ io, players, roomId, playerId }: { io: Io; players: Player[]; roomId: string; playerId: string }) {
    const game = games.get(roomId)
    if (!game || game.phase === 'GAME_OVER') return

    game.nightReady.delete(playerId)
    game.skips.delete(playerId)
    game.nightActions = game.nightActions.filter((action) => action.actorId !== playerId)
    game.votes = Object.fromEntries(
      Object.entries(game.votes).filter(([voterId, targetId]) => voterId !== playerId && targetId !== playerId),
    )

    // Vitoria ja decidida na votacao: a tela de resultado termina sozinha.
    if (game.winner) return
    game.winner = checkWinner(players)
    if (game.winner) {
      endGame({ io, players, roomId, game })
      return
    }

    io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
    if (game.phase === 'NIGHT' && game.nightTurn === 'NIGHT_ACTIONS') this.finishNightIfReady({ io, players, roomId })
    if (game.phase === 'DAY_DISCUSSION') {
      const aliveCount = players.filter((player) => player.isAlive).length
      if (Object.keys(game.votes).length >= aliveCount || everyoneSkipped(game, players)) this.advance({ io, players, roomId })
    }
  },

  reset(roomId: string) {
    const game = games.get(roomId)
    if (game) clearTimer(game)
    games.delete(roomId)
  },
}
