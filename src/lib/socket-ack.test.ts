import { describe, expect, it } from 'vitest'
import { normalizeSocketAck } from './socket'

describe('normalizeSocketAck', () => {
  it('returns the acknowledgement value when Socket.IO passes a null error first', () => {
    const response = { ok: true, roomId: 'room-1' }

    expect(normalizeSocketAck(null, response)).toBe(response)
  })

  it('returns undefined when the acknowledgement times out', () => {
    expect(normalizeSocketAck(new Error('operation has timed out'), undefined)).toBeUndefined()
  })
})
