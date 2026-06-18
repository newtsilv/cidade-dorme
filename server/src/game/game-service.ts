import type { Server } from 'socket.io'
import {
  nextPhase,
  NIGHT_TURN_DURATIONS,
  PHASE_DURATIONS,
  DAY_TURN_DURATIONS,
} from '../../../src/features/game/game-machine'
import {
  assignRoles,
  checkWinner,
  resolveDetectiveGuess,
  resolveNight,
  resolveVote,
  sanitizePlayers,
} from '../../../src/features/game/rules'
import type { DayTurn, GamePhase, GameState, NightAction, NightActionType, NightTurn, Player, Winner } from '../../../src/features/game/types'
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
  dayTurn?: DayTurn
  lastNightEliminatedPlayerId?: string
  lastNightSavedPlayerId?: string
  lastVoteEliminatedPlayerId?: string
  interval?: NodeJS.Timeout
}

const games = new Map<string, InternalGame>()

const buildState = (roomId: string, players: Player[], revealRoles = false): GameState => {
  const game = games.get(roomId)
  return {
    roomId,
    phase: game?.phase ?? 'LOBBY',
    players: sanitizePlayers(players, revealRoles),
    round: game?.round ?? 0,
    timer: game?.timer ?? 0,
    votes: game?.votes ?? {},
    nightActions: game?.nightActions ?? [],
    winner: game?.winner,
    nightTurn: game?.nightTurn,
    dayTurn: game?.dayTurn,
    lastNightEliminatedPlayerId: game?.lastNightEliminatedPlayerId,
    lastNightSavedPlayerId: game?.lastNightSavedPlayerId,
    lastVoteEliminatedPlayerId: game?.lastVoteEliminatedPlayerId,
  }
}

const clearTimer = (game: InternalGame) => {
  if (game.interval) clearInterval(game.interval)
  game.interval = undefined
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
  const vote = resolveVote({ players, votes: game.votes, skippedPlayerIds: [...game.skips] })
  game.lastVoteEliminatedPlayerId = vote.eliminatedPlayerId
  if (vote.eliminatedPlayerId) {
    const eliminated = players.find((player) => player.id === vote.eliminatedPlayerId)
    if (eliminated) eliminated.isAlive = false
    io.to(roomId).emit('game:playerEliminated', { playerId: vote.eliminatedPlayerId, reason: 'vote' })
  }
  if (vote.winner) game.winner = vote.winner
  game.votes = {}
}

const finishDiscussionIfReady = ({ io, players, roomId, game }: { io: Io; players: Player[]; roomId: string; game: InternalGame }) => {
  const readyPlayerIds = new Set([...Object.keys(game.votes), ...game.skips])
  const aliveIds = players.filter((player) => player.isAlive).map((player) => player.id)
  if (aliveIds.every((playerId) => readyPlayerIds.has(playerId))) gameService.advance({ io, players, roomId })
}

export const gameService = {
  start({ io, roomId, players }: { io: Io; roomId: string; players: Player[] }) {
    if (games.has(roomId)) throw new Error('Jogo ja iniciado')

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
      if (player.role) io.to(player.socketId).emit('game:roleAssigned', { role: player.role })
    })
    io.to(roomId).emit('game:started', buildState(roomId, players))
    this.runTimer({ io, players, roomId })
  },

  state(roomId: string, players: Player[], revealRoles = false) {
    return buildState(roomId, players, revealRoles)
  },

  addNightAction({ io, players, roomId, actorId, targetId, type }: { io: Io; players: Player[]; roomId: string; actorId: string; targetId: string; type: NightActionType }) {
    const game = games.get(roomId)
    const actor = players.find((player) => player.id === actorId)
    const target = players.find((player) => player.id === targetId)
    if (!game || game.phase !== 'NIGHT' || game.nightTurn !== 'NIGHT_ACTIONS') throw new Error('Acao noturna indisponivel agora')
    if (game.nightReady.has(actorId)) throw new Error('Acao noturna ja registrada')
    if (!actor?.isAlive || !target?.isAlive) throw new Error('Jogador invalido para acao')
    const actorActionType = actionTypeForRole(actor.role)
    if (!actorActionType || type !== actorActionType) throw new Error('Seu cargo nao tem essa acao')
    if (type === 'kill' && actor.role !== 'assassin') throw new Error('Apenas assassino pode eliminar')
    if (type === 'protect' && actor.role !== 'doctor') throw new Error('Apenas medico pode proteger')
    if (type === 'guess-assassin' && actor.role !== 'detective') throw new Error('Apenas detetive pode palpitar')
    if (type !== 'protect' && actor.id === target.id) throw new Error('Escolha outro jogador')
    if (type === 'protect' && actor.id === target.id) {
      const used = game.doctorSelfProtections[actor.id] ?? 0
      if (used >= 3) throw new Error('Voce ja usou todas as autoprotecoes')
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
    if (!game || game.phase !== 'NIGHT' || game.nightTurn !== 'NIGHT_ACTIONS') throw new Error('Aguarde a noite comecar')
    if (!player?.isAlive) throw new Error('Jogador morto nao participa da noite')
    if (actionTypeForRole(player.role)) throw new Error('Seu cargo precisa escolher uma acao')

    game.nightReady.add(playerId)
    this.finishNightIfReady({ io, players, roomId })
  },

  finishNightIfReady({ io, players, roomId }: { io: Io; players: Player[]; roomId: string }) {
    const game = games.get(roomId)
    if (!game || game.phase !== 'NIGHT') return
    const readyPlayerIds = players
      .filter((player) => player.isAlive)
      .map((player) => player.id)
    if (readyPlayerIds.some((playerId) => !game.nightReady.has(playerId))) return

    this.advance({ io, players, roomId })
  },

  vote({ io, players, roomId, voterId, targetId }: { io: Io; players: Player[]; roomId: string; voterId: string; targetId: string }) {
    const game = games.get(roomId)
    const voter = players.find((player) => player.id === voterId)
    const target = players.find((player) => player.id === targetId)
    if (!game || game.phase !== 'DAY_DISCUSSION' || game.dayTurn !== 'DAY_VOTING') throw new Error('Votacao indisponivel agora')
    if (!voter?.isAlive || !target?.isAlive) throw new Error('Apenas vivos podem votar e receber votos')

    game.votes[voterId] = targetId
    io.to(roomId).emit('game:voteUpdated', { votedPlayerIds: Object.keys(game.votes) })
    finishDiscussionIfReady({ io, players, roomId, game })
  },

  skip({ io, players, roomId, playerId }: { io: Io; players: Player[]; roomId: string; playerId: string }) {
    const game = games.get(roomId)
    const player = players.find((candidate) => candidate.id === playerId)
    if (!game || game.phase !== 'DAY_DISCUSSION' || game.dayTurn !== 'DAY_VOTING') throw new Error('So e possivel pular durante discussao')
    if (!player?.isAlive) throw new Error('Jogador morto nao pode pular')
    if (game.votes[playerId]) throw new Error('Voce ja votou')
    game.skips.add(playerId)
    finishDiscussionIfReady({ io, players, roomId, game })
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
        game.timer = 0
        io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
        return
      }
      const night = resolveNight({ players, actions: game.nightActions })
      game.lastNightEliminatedPlayerId = night.eliminatedPlayerId
      game.lastNightSavedPlayerId = night.savedPlayerId
      if (night.eliminatedPlayerId) {
        const victim = players.find((player) => player.id === night.eliminatedPlayerId)
        if (victim) victim.isAlive = false
        io.to(roomId).emit('game:playerEliminated', { playerId: night.eliminatedPlayerId, reason: 'night' })
      }
      game.nightActions = []
      game.nightReady.clear()
      game.nightTurn = undefined
    }

    if (game.phase === 'DAY_DISCUSSION' && game.dayTurn === 'DAY_RESULT') {
      game.dayTurn = 'DAY_VOTING'
      game.timer = DAY_TURN_DURATIONS.DAY_VOTING
      io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
      this.runTimer({ io, players, roomId })
      return
    }

    if (game.phase === 'DAY_DISCUSSION') {
      resolveDiscussionVotes({ io, players, roomId, game })
    }

    game.winner = game.winner ?? checkWinner(players)
    if (game.winner && phaseBeforeAdvance !== 'DAY_DISCUSSION') {
      game.phase = 'GAME_OVER'
      const state = buildState(roomId, players, true)
      io.to(roomId).emit('game:phaseChanged', state)
      io.to(roomId).emit('game:ended', { winner: game.winner, state })
      return
    }

    game.phase = nextPhase(game.phase)
    if (game.phase === 'NIGHT') {
      game.round += 1
      game.lastNightEliminatedPlayerId = undefined
      game.lastNightSavedPlayerId = undefined
      game.lastVoteEliminatedPlayerId = undefined
      game.nightTurn = 'NIGHT_INTRO'
    }
    if (game.phase === 'DAY_DISCUSSION') {
      game.dayTurn = 'DAY_RESULT'
    } else {
      game.dayTurn = undefined
    }
    game.skips.clear()
    game.timer = game.phase === 'NIGHT' && game.nightTurn
      ? NIGHT_TURN_DURATIONS[game.nightTurn]
      : game.phase === 'DAY_DISCUSSION' && game.dayTurn
        ? DAY_TURN_DURATIONS[game.dayTurn]
        : durationFor(game.phase)
    io.to(roomId).emit('game:phaseChanged', buildState(roomId, players))
    if (game.timer > 0) this.runTimer({ io, players, roomId })
  },

  reset(roomId: string) {
    const game = games.get(roomId)
    if (game) clearTimer(game)
    games.delete(roomId)
  },
}
