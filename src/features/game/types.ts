export type GamePhase =
  | 'LOBBY'
  | 'REVEAL_ROLES'
  | 'NIGHT'
  | 'DAY_DISCUSSION'
  | 'VOTING'
  | 'RESOLUTION'
  | 'GAME_OVER'

export type RoleId = 'citizen' | 'assassin' | 'detective' | 'doctor' | 'liar'

export type NightTurn = 'NIGHT_INTRO' | 'NIGHT_ACTIONS' | 'ASSASSIN_TURN' | 'DOCTOR_TURN' | 'DETECTIVE_TURN' | 'NIGHT_END'

export type Team = 'citizens' | 'assassins' | 'solo'

export type ActionType = 'kill' | 'protect' | 'guess-assassin' | 'none'

export type Winner = 'citizens' | 'assassins' | 'liar'

export type Role = {
  id: RoleId
  name: string
  description: string
  team: Team
  actionType: ActionType
}

export type Player = {
  id: string
  name: string
  avatar: string
  role?: RoleId
  /** Cargo da partida anterior, usado so para variar o sorteio. */
  previousRole?: RoleId
  isAlive: boolean
  isHost: boolean
  isConnected: boolean
  isBot?: boolean
  socketId: string
  /** Segredo de reconexao. Nunca enviar para outros jogadores. */
  token: string
}

export type PublicPlayer = Omit<Player, 'role' | 'previousRole' | 'socketId' | 'token'> & {
  role?: RoleId
}

export const MAX_PLAYERS = 20

export type RoomStatus = 'lobby' | 'playing' | 'finished'

export type Room = {
  id: string
  code: string
  hostId: string
  players: Player[]
  status: RoomStatus
  createdAt: string
}

export type NightActionType = 'kill' | 'protect' | 'guess-assassin'

export type NightAction = {
  actorId: string
  targetId: string
  type: NightActionType
}

export type GameState = {
  roomId: string
  phase: GamePhase
  players: PublicPlayer[]
  round: number
  timer: number
  votedPlayerIds: string[]
  winner?: Winner
  nightTurn?: NightTurn
  lastNightEliminatedPlayerId?: string
  lastVoteEliminatedPlayerId?: string
}

export type ChatMessage = {
  id: string
  roomId: string
  playerId: string
  playerName: string
  text: string
  createdAt: string
}
