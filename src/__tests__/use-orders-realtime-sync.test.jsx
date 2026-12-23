import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../supabaseClient'
import useOrdersRealtimeSync from '../hooks/useOrdersRealtimeSync'
import { __resetRealtimeCoordinatorForTests } from '../utils/realtimeCoordinator'

vi.mock('../../supabaseClient', () => ({
  supabase: {
    realtime: { setAuth: vi.fn() },
    channel: vi.fn(),
    removeChannel: vi.fn(),
  },
}))

const flushConnection = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('useOrdersRealtimeSync', () => {
  let channels

  beforeEach(() => {
    vi.useFakeTimers()
    channels = []
    supabase.realtime.setAuth.mockResolvedValue()
    supabase.removeChannel.mockResolvedValue()
    supabase.channel.mockImplementation((name, options) => {
      const handlers = { broadcast: [], postgres_changes: [] }
      const channel = {
        name,
        options,
        handlers,
        statusCallback: null,
        on: vi.fn((type, filter, callback) => {
          handlers[type].push({ filter, callback })
          return channel
        }),
        subscribe: vi.fn((callback) => {
          channel.statusCallback = callback
          return channel
        }),
      }
      channels.push(channel)
      return channel
    })
  })

  afterEach(() => {
    __resetRealtimeCoordinatorForTests()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shares one Broadcast and one Postgres Changes channel for the same user', async () => {
    const firstRefresh = vi.fn().mockResolvedValue()
    const secondRefresh = vi.fn().mockResolvedValue()
    const first = renderHook(() => useOrdersRealtimeSync({ userId: 'user-1', scope: 'quote', refreshOrders: firstRefresh }))
    const second = renderHook(() => useOrdersRealtimeSync({ userId: 'user-1', scope: 'delivery', refreshOrders: secondRefresh }))
    await flushConnection()

    expect(supabase.channel).toHaveBeenCalledTimes(2)
    expect(channels[0].name).toBe('orders:user:user-1')
    expect(channels[1].name).toBe('realtime:data:user-1:orders')

    act(() => {
      channels[0].handlers.broadcast[0].callback({
        payload: { order_id: 'order-1', operation: 'UPDATE' },
      })
    })
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(firstRefresh).toHaveBeenCalledTimes(1)
    expect(secondRefresh).toHaveBeenCalledTimes(1)

    // Broadcast is primary and Postgres Changes is the fallback. The fallback
    // copy of the same update must not cause a second full reconciliation.
    act(() => {
      channels[1].handlers.postgres_changes[0].callback({
        eventType: 'UPDATE', new: { id: 'order-1' },
      })
    })
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(firstRefresh).toHaveBeenCalledTimes(1)
    expect(secondRefresh).toHaveBeenCalledTimes(1)
    // A rapid second UPDATE could be a real new write, not the fallback copy.
    // The trailing reconciliation reads the final value once the burst settles.
    await act(async () => vi.advanceTimersByTimeAsync(850))
    expect(firstRefresh).toHaveBeenCalledTimes(2)
    expect(secondRefresh).toHaveBeenCalledTimes(2)
    first.unmount()
    second.unmount()
  })

  it('does not lose a second update of the same order within the duplicate window', async () => {
    const refreshOrders = vi.fn().mockResolvedValue()
    renderHook(() => useOrdersRealtimeSync({ userId: 'quote-rapid-updates', scope: 'quote', refreshOrders }))
    await flushConnection()
    const emit = () => channels[0].handlers.broadcast[0].callback({ payload: { order_id: 'order-1', operation: 'UPDATE' } })
    act(emit)
    await act(async () => vi.advanceTimersByTimeAsync(100))
    expect(refreshOrders).toHaveBeenCalledTimes(1)
    act(emit)
    await act(async () => vi.advanceTimersByTimeAsync(850))
    expect(refreshOrders).toHaveBeenCalledTimes(2)
    expect(refreshOrders).toHaveBeenLastCalledWith(expect.objectContaining({ changes: [{ table: 'orders', id: null, operation: 'RECONCILE' }] }))
  })

  it('reconciles once after the initial subscription and again after a reconnect', async () => {
    const refreshOrders = vi.fn().mockResolvedValue()
    const { unmount } = renderHook(() => useOrdersRealtimeSync({
      userId: 'user-2', scope: 'quote', refreshOrders,
    }))
    await flushConnection()

    act(() => {
      channels.forEach(channel => channel.statusCallback('SUBSCRIBED'))
    })
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(refreshOrders).toHaveBeenCalledTimes(1)
    expect(refreshOrders).toHaveBeenLastCalledWith(expect.objectContaining({
      tables: new Set(['orders']),
      changes: [{ table: 'orders', id: null, operation: 'RECONCILE' }],
    }))

    refreshOrders.mockClear()
    act(() => {
      channels[0].statusCallback('TIMED_OUT', new Error('connection lost'))
      channels[0].statusCallback('SUBSCRIBED')
    })
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(refreshOrders).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('reconciles once when online, focused, or visible without a buffered event', async () => {
    const refreshOrders = vi.fn().mockResolvedValue()
    renderHook(() => useOrdersRealtimeSync({
      userId: 'user-recovery-events', scope: 'designer', refreshOrders,
    }))
    await flushConnection()

    act(() => channels.forEach(channel => channel.statusCallback('SUBSCRIBED')))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    refreshOrders.mockClear()

    act(() => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(refreshOrders).toHaveBeenCalledTimes(1)
    expect(refreshOrders).toHaveBeenCalledWith(expect.objectContaining({
      tables: new Set(['orders']),
      changes: [{ table: 'orders', id: null, operation: 'RECONCILE' }],
    }))
  })

  it('reconciles a listener that joins an already subscribed user group', async () => {
    const firstRefresh = vi.fn().mockResolvedValue()
    const secondRefresh = vi.fn().mockResolvedValue()
    renderHook(() => useOrdersRealtimeSync({
      userId: 'user-late-listener', scope: 'quote', refreshOrders: firstRefresh,
    }))
    await flushConnection()

    act(() => channels.forEach(channel => channel.statusCallback('SUBSCRIBED')))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    firstRefresh.mockClear()

    renderHook(() => useOrdersRealtimeSync({
      userId: 'user-late-listener', scope: 'delivery', refreshOrders: secondRefresh,
    }))
    await act(async () => vi.advanceTimersByTimeAsync(100))

    expect(secondRefresh).toHaveBeenCalledTimes(1)
    expect(firstRefresh).toHaveBeenCalledTimes(1)
  })

  it('defers a real change received while hidden until the document becomes visible', async () => {
    const refreshOrders = vi.fn().mockResolvedValue()
    renderHook(() => useOrdersRealtimeSync({
      userId: 'user-3', scope: 'production', refreshOrders,
      tables: ['orders', 'order_production_files'],
    }))
    await flushConnection()
    act(() => channels.forEach(channel => channel.statusCallback('SUBSCRIBED')))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    refreshOrders.mockClear()

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    act(() => channels[1].handlers.postgres_changes.find(({ filter }) => filter.table === 'order_production_files').callback({
      eventType: 'UPDATE', new: { id: 'file-1' },
    }))
    await act(async () => vi.advanceTimersByTimeAsync(200))
    expect(refreshOrders).not.toHaveBeenCalled()

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    await act(async () => vi.advanceTimersByTimeAsync(100))
    expect(refreshOrders).toHaveBeenCalledTimes(1)
    const changeSet = refreshOrders.mock.calls[0][0]
    expect(changeSet.tables).toEqual(new Set(['orders', 'order_production_files']))
    expect(changeSet.changes).toContainEqual({
      table: 'order_production_files', id: 'file-1', operation: 'UPDATE',
    })
    expect(changeSet.changes).toContainEqual({
      table: 'order_production_files', id: null, operation: 'RECONCILE',
    })
  })
})
