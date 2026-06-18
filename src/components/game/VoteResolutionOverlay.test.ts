import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { VoteResolutionOverlay } from './VoteResolutionOverlay'
import type { GameState } from '@/features/game/types'

const state: GameState = {
  roomId: 'room-1',
  phase: 'RESOLUTION',
  players: [],
  round: 1,
  timer: 10,
  votes: {},
  nightActions: [],
}

describe('VoteResolutionOverlay', () => {
  test('does not render a placeholder card when nobody is eliminated', () => {
    const html = renderToStaticMarkup(createElement(VoteResolutionOverlay, { game: state }))

    expect(html).toContain('Ninguem foi eliminado.')
    expect(html).not.toContain('card-back')
  })
})
