import type { RoleId } from './types'

const roleImages: Record<RoleId, string> = {
  assassin: '/avatars/assassino.webp',
  detective: '/avatars/detetive.png',
  doctor: '/avatars/medico.png',
  citizen: '/avatars/cidadao.webp',
  liar: '/avatars/mentiroso.webp',
}

export const getRoleImagePath = (roleId: RoleId) => roleImages[roleId]
