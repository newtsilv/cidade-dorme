import { beforeEach, describe, expect, test } from 'vitest'
import { useGameStore } from './store'

describe('alerts', () => {
  beforeEach(() => useGameStore.setState({ alerts: [] }))

  test('does not repeat a message that is already on screen', () => {
    const { showAlert } = useGameStore.getState()
    showAlert('Sala não encontrada')
    showAlert('Sala não encontrada')
    expect(useGameStore.getState().alerts).toHaveLength(1)
  })

  test('keeps the three most recent alerts and dismisses by id', () => {
    const { showAlert, dismissAlert } = useGameStore.getState()
    ;['a', 'b', 'c', 'd'].forEach(showAlert)
    expect(useGameStore.getState().alerts.map((alert) => alert.message)).toEqual(['b', 'c', 'd'])
    dismissAlert(useGameStore.getState().alerts[0].id)
    expect(useGameStore.getState().alerts.map((alert) => alert.message)).toEqual(['c', 'd'])
  })
})
