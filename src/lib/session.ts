export type PlayerSession = { roomId: string; playerId: string; token: string }

const SESSION_KEY = 'cidade-dorme:session'

export const saveSession = (session: PlayerSession): void => {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    // Armazenamento bloqueado: o jogo segue, so nao sobrevive a um recarregamento.
  }
}

export const loadSession = (roomId: string): PlayerSession | undefined => {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? 'null') as PlayerSession | null
    return saved?.roomId === roomId && saved.playerId && saved.token ? saved : undefined
  } catch {
    return undefined
  }
}

export const clearSession = (): void => {
  try {
    window.sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Nada para limpar.
  }
}
