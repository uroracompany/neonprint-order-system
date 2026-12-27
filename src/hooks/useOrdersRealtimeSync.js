import { useEffect, useRef } from 'react'
import { registerRealtimeListener } from '../utils/realtimeCoordinator'

const FIRST_RETRY_MS = 5_000
const LAST_RETRY_MS = 60_000

/**
 * Reads a screen again when an order of this person changes. `refreshOrders({ changes })` and gapMs: as in registerRealtimeListener.
 * If it answers false, because the server did not, it is asked again, each time later, until it can. scope: the name of the screen,
 * for the log.
 */
export default function useOrdersRealtimeSync({ userId, scope, refreshOrders, gapMs }) {
  const refreshRef = useRef(refreshOrders)
  useEffect(() => {
    refreshRef.current = refreshOrders
  }, [refreshOrders])

  useEffect(() => {
    if (!userId || !scope) return undefined
    let timer = null
    let closed = false
    let retryMs = FIRST_RETRY_MS
    const read = async (change) => {
      clearTimeout(timer)
      let wasRead = false
      try {
        wasRead = await refreshRef.current?.(change) !== false
      } catch (error) {
        console.warn(`No se pudo reconciliar ${scope} en tiempo real:`, error?.message || error)
      }
      if (closed) return
      clearTimeout(timer)
      if (wasRead) {
        retryMs = FIRST_RETRY_MS
        return
      }
      // Not every window of the company tries in the same instant.
      timer = setTimeout(() => void read(change), retryMs * (1 + Math.random() / 2))
      retryMs = Math.min(retryMs * 2, LAST_RETRY_MS)
    }
    const stop = registerRealtimeListener({ userId, gapMs, onChange: read })
    return () => {
      closed = true
      clearTimeout(timer)
      stop()
    }
  }, [gapMs, scope, userId])
}
