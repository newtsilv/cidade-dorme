'use client'

import { io, type Socket } from 'socket.io-client'
import type { ClientToServerEvents, ServerToClientEvents } from '../../server/src/socket/events'

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | undefined

export const getSocketUrl = (): string => process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000'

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
  }
  return socket
}
