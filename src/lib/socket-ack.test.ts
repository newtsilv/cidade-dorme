import { describe, expect, it } from 'vitest'
import { cleanSocketUrl, normalizeSocketAck } from './socket'

describe('normalizeSocketAck', () => {
  it('returns the acknowledgement value when Socket.IO passes a null error first', () => {
    const response = { ok: true, roomId: 'room-1' }

    expect(normalizeSocketAck(null, response)).toBe(response)
  })

  it('returns undefined when the acknowledgement times out', () => {
    expect(normalizeSocketAck(new Error('operation has timed out'), undefined)).toBeUndefined()
  })
})

describe('cleanSocketUrl', () => {
  it('removes characters pasted by accident after the address', () => {
    expect(cleanSocketUrl(' https://jogo.example.com:8443. ')).toBe('https://jogo.example.com:8443')
    expect(cleanSocketUrl('https://jogo.example.com:8443/')).toBe('https://jogo.example.com:8443')
    expect(cleanSocketUrl('http://localhost:4000')).toBe('http://localhost:4000')
  })
})
