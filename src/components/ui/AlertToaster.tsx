'use client'

import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useGameStore, type GameAlert } from '@/features/game/store'

const ALERT_DURATION_MS = 5_000

function AlertCard({ alert }: { alert: GameAlert }) {
  const dismissAlert = useGameStore((state) => state.dismissAlert)

  useEffect(() => {
    const timeout = setTimeout(() => dismissAlert(alert.id), ALERT_DURATION_MS)
    return () => clearTimeout(timeout)
  }, [alert.id, dismissAlert])

  return (
    <motion.div
      layout
      role="alert"
      initial={{ opacity: 0, y: -24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -24 }}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-[1rem_1.25rem_0.9rem_1.1rem] border-2 border-[#171717] bg-red-900 px-4 py-3 text-[#eac8a6] shadow-[6px_7px_0_#171717]"
    >
      <p className="flex-1 text-sm font-bold">{alert.message}</p>
      <button type="button" aria-label="Fechar alerta" className="-m-2 cursor-pointer p-2 text-sm font-black leading-none" onClick={() => dismissAlert(alert.id)}>
        ✕
      </button>
    </motion.div>
  )
}

export function AlertToaster() {
  const alerts = useGameStore((state) => state.alerts)

  return (
    <div className="pointer-events-none fixed inset-x-4 top-4 z-[200] mx-auto flex max-w-md flex-col gap-3">
      <AnimatePresence>
        {alerts.map((alert) => (
          <AlertCard key={alert.id} alert={alert} />
        ))}
      </AnimatePresence>
    </div>
  )
}
