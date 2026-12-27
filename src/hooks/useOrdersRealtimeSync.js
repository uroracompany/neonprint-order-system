import { useEffect, useRef } from 'react'
import { registerRealtimeListener } from '../utils/realtimeCoordinator'

/**
 * Reads a screen again when an order of this person changes. `refreshOrders({ changes })` and gapMs: as in registerRealtimeListener.
 * scope: the name of the screen, for the log.
 */
export default function useOrdersRealtimeSync({ userId, scope, refreshOrders, gapMs }) {
  const refreshRef = useRef(refreshOrders)
  useEffect(() => {
    refreshRef.current = refreshOrders
  }, [refreshOrders])

  useEffect(() => {
    if (!userId || !scope) return undefined
    return registerRealtimeListener({
      userId,
      gapMs,
      onChange: async (change) => {
        try {
          await refreshRef.current?.(change)
        } catch (error) {
          console.warn(`No se pudo reconciliar ${scope} en tiempo real:`, error?.message || error)
        }
      },
    })
  }, [gapMs, scope, userId])
}
