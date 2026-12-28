import type { Player } from '../../../src/features/game/types'

const BOT_NAMES = ['Ana', 'Beto', 'Caio', 'Duda', 'Enzo', 'Fabi', 'Gil', 'Hugo', 'Iara', 'Joca', 'Kika', 'Leo', 'Malu', 'Nando', 'Olga', 'Pipo', 'Rita', 'Saulo', 'Tina']
// Ids de AVATARS (src/features/lobby/types.ts), que nao vai para a imagem do back.
const BOT_AVATARS = ['emanuel', 'judas', 'predo', 'luxas', 'paulete', 'sacana', 'maria', 'estevao', 'alexandre', 'newt']
const BOT_LINES = [
  'Eu tava dormindo, juro.',
  'Achei suspeito esse silêncio...',
  'Não fui eu!',
  'Quem tá quieto demais é culpado.',
  'Vou votar no meu instinto.',
  'Ouvi passos de madrugada.',
]

const pick = <T>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)]

export const nextBotIdentity = (players: Player[]): { name: string; avatar: string } => {
  const usedNames = new Set(players.map((player) => player.name))
  const index = Math.max(0, BOT_NAMES.findIndex((name) => !usedNames.has(`Bot ${name}`)))
  return { name: `Bot ${BOT_NAMES[index]}`, avatar: BOT_AVATARS[index % BOT_AVATARS.length] }
}

export const pickBotLine = (): string => pick(BOT_LINES) ?? BOT_LINES[0]

/** Alvo aleatorio: qualquer vivo menos o proprio bot e, para assassinos, menos o cumplice. */
export const pickBotTarget = (players: Player[], bot: Player): Player | undefined =>
  pick(players.filter((player) => player.isAlive && player.id !== bot.id && !(bot.role === 'assassin' && player.role === 'assassin')))

export const botDelay = (minSeconds: number, maxSeconds: number): number =>
  (minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000
