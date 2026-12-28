'use client'

import { io, type Socket } from 'socket.io-client'
import type { ClientToServerEvents, ServerToClientEvents } from '../../server/src/socket/events'

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | undefined

/** Tolera espacos, barra ou ponto colados sem querer no fim do endereco. */
export const cleanSocketUrl = (url: string): string => url.trim().replace(/[./\s]+$/, '')

export const getSocketUrl = (): string => cleanSocketUrl(process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000')

export const normalizeSocketAck = <T>(errorOrResponse: unknown, response?: T): T | undefined => {
  if (response !== undefined) return response
  if (errorOrResponse instanceof Error || errorOrResponse == null) return undefined

  return errorOrResponse as T
}

export const getSocket = (): Socket<ServerToClientEvents, ClientToServerEvents> => {
  if (!socket) {
    socket = io(getSocketUrl(), {
      autoConnect: true,
      // Sem `retries`: ele reenvia eventos e segura a fila, duplicando chat e votos.
      ackTimeout: 10_000,
      reconnectionDelayMax: 10_000,
      timeout: 20_000,
    })
    const currentSocket = socket
    // Fechar a aba avisa o servidor na hora. Recarregar tambem passa por aqui, e a pagina nova reconecta.
    window.addEventListener('pagehide', () => currentSocket.disconnect())
    // Voltou pelo historico do navegador, com a pagina ainda em memoria.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) currentSocket.connect()
    })
  }
  return socket
}
