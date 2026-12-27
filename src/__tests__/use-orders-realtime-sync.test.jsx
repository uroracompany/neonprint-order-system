import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { supabase } from '../../supabaseClient'
import useOrdersRealtimeSync from '../hooks/useOrdersRealtimeSync'
import useOwnRowsRealtime from '../hooks/useOwnRowsRealtime'
import { __resetRealtimeCoordinatorForTests, MIN_GAP_MS, STALE_MS } from '../utils/realtimeCoordinator'

vi.mock('../../supabaseClient', () => ({
  supabase: { realtime: { setAuth: vi.fn() }, channel: vi.fn(), removeChannel: vi.fn() },
}))

const EVERYTHING = { changes: [{ id: null, operation: 'RECONCILE' }] }
const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const setVisible = (value) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: value ? 'visible' : 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useOrdersRealtimeSync', () => {
  let channels

  beforeEach(() => {
    vi.useFakeTimers()
    // The most that a window waits to spread the readings.
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    channels = []
    supabase.realtime.setAuth.mockResolvedValue()
    supabase.removeChannel.mockReset()
    supabase.channel.mockReset().mockImplementation((name, options) => {
      const channel = {
        name,
        options,
        on: vi.fn((type, { event }, callback) => { channel[`${type}:${event}`] = callback; return channel }),
        subscribe: vi.fn((callback) => { channel.status = callback; return channel }),
      }
      channels.push(channel)
      return channel
    })
  })

  afterEach(() => {
    setVisible(true)
    __resetRealtimeCoordinatorForTests()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const setup = async (props = {}) => {
    const refreshOrders = vi.fn().mockResolvedValue()
    const view = renderHook(() => useOrdersRealtimeSync({ userId: 'ana', scope: 'quote', refreshOrders, ...props }))
    await pass(0)
    return { refreshOrders, ...view }
  }
  const tell = (id, operation = 'UPDATE') => act(() => channels[0]['broadcast:order_changed']({ payload: { order_id: id, operation } }))
  const connect = async (refreshOrders) => {
    act(() => channels[0].status('SUBSCRIBED'))
    await pass(31_000)
    refreshOrders.mockClear()
    await pass(MIN_GAP_MS)
  }

  it('listens in one private channel, whatever screens the window shows', async () => {
    const one = await setup()
    const other = await setup({ scope: 'invoices' })
    expect(channels).toHaveLength(1)
    expect(channels[0]).toMatchObject({ name: 'orders:user:ana', options: { config: { private: true } } })
    await connect(one.refreshOrders)
    other.refreshOrders.mockClear()
    tell('o1')
    await pass(1_000)
    expect(one.refreshOrders).toHaveBeenCalledExactlyOnceWith({ changes: [{ id: 'o1', operation: 'UPDATE' }] })
    expect(other.refreshOrders).toHaveBeenCalledOnce()
  })

  it('reads once for all that one action writes, and no more often than the gap while changes keep coming', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    tell('o1')
    await pass(100)
    tell('o1')
    tell('o2', 'INSERT')
    await pass(900)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith({ changes: [{ id: 'o1', operation: 'UPDATE' }, { id: 'o2', operation: 'INSERT' }] })

    // The last change is never lost.
    for (let i = 0; i < 10; i += 1) {
      tell('o3')
      await pass(200)
    }
    expect(refreshOrders).toHaveBeenCalledOnce()
    await pass(MIN_GAP_MS)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
    expect(refreshOrders).toHaveBeenLastCalledWith({ changes: [{ id: 'o3', operation: 'UPDATE' }] })
  })

  it('waits for the reading that is on its way before it asks again', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    let finish
    refreshOrders.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    tell('o1')
    await pass(1_000)
    tell('o2')
    await pass(30_000)
    expect(refreshOrders).toHaveBeenCalledOnce()
    await act(async () => finish())
    await pass(MIN_GAP_MS)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
  })

  it('lets an expensive screen read less often', async () => {
    const { refreshOrders } = await setup({ gapMs: 30_000 })
    await pass(30_000)
    refreshOrders.mockClear()
    tell('o1')
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledOnce()
    tell('o2')
    await pass(20_000)
    expect(refreshOrders).toHaveBeenCalledOnce()
    await pass(10_000)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
  })

  it('reads everything when a change does not say its order, and after connecting', async () => {
    const { refreshOrders } = await setup()
    act(() => channels[0].status('SUBSCRIBED'))
    // The first time, later: it is only for what changed while it was connecting.
    await pass(14_000)
    expect(refreshOrders).not.toHaveBeenCalled()
    await pass(17_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
    refreshOrders.mockClear()
    await pass(MIN_GAP_MS)
    tell('o1')
    tell(undefined, 'RECONCILE')
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
    refreshOrders.mockClear()
    act(() => {
      channels[0].status('CHANNEL_ERROR', new Error('sin red'))
      channels[0].status('SUBSCRIBED')
    })
    await pass(MIN_GAP_MS)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
  })

  it('still reads now and then while it cannot connect, and not while it is connected', async () => {
    const { refreshOrders } = await setup()
    act(() => channels[0].status('CHANNEL_ERROR'))
    await pass(STALE_MS + 1_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
    await connect(refreshOrders)
    await pass(STALE_MS * 3)
    expect(refreshOrders).not.toHaveBeenCalled()
  })

  it('gives each screen only the changes of its table', async () => {
    const { refreshOrders } = await setup()
    const refresh = vi.fn().mockResolvedValue()
    const onRow = vi.fn()
    renderHook(() => useOwnRowsRealtime({ userId: 'ana', table: 'order_event_reviews', refresh }))
    renderHook(() => useOwnRowsRealtime({ userId: 'ana', table: 'notifications', refresh: vi.fn(), onRow }))
    await connect(refreshOrders)
    refresh.mockClear()
    const tellRow = (payload) => act(() => channels[0]['broadcast:row_changed']({ payload }))
    tellRow({ table: 'order_event_reviews', operation: 'INSERT' })
    tellRow({ table: 'notifications', operation: 'INSERT', row: { id: 'n1' } })
    expect(onRow).toHaveBeenCalledExactlyOnceWith({ operation: 'INSERT', row: { id: 'n1' } })
    await pass(2_000)
    expect(refresh).toHaveBeenCalledOnce()
    expect(refreshOrders).not.toHaveBeenCalled()
    expect(channels).toHaveLength(1)
  })

  it('keeps a hidden page still and reads what changed when it is seen', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    act(() => setVisible(false))
    tell('o1')
    await pass(20_000)
    expect(refreshOrders).not.toHaveBeenCalled()
    act(() => setVisible(true))
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith({ changes: [{ id: 'o1', operation: 'UPDATE' }] })
  })

  it('does not read again for looking at another window for a moment, but it does after a while away', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    act(() => window.dispatchEvent(new Event('focus')))
    await pass(MIN_GAP_MS)
    expect(refreshOrders).not.toHaveBeenCalled()
    await pass(STALE_MS)
    act(() => window.dispatchEvent(new Event('focus')))
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
    refreshOrders.mockClear()
    await pass(MIN_GAP_MS)
    act(() => window.dispatchEvent(new Event('online')))
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledExactlyOnceWith(EVERYTHING)
  })

  it('keeps the channel when the page changes, and closes it when nobody listens', async () => {
    const first = await setup()
    first.unmount()
    await pass(1_000)
    const second = await setup({ scope: 'delivery' })
    await pass(10_000)
    expect(channels).toHaveLength(1)
    expect(supabase.removeChannel).not.toHaveBeenCalled()
    second.unmount()
    await pass(6_000)
    expect(supabase.removeChannel).toHaveBeenCalledExactlyOnceWith(channels[0])
  })

  it('asks again by itself, each time later, when the server could not answer', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    refreshOrders.mockResolvedValueOnce(false).mockResolvedValueOnce(false)
    tell('o1')
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledOnce()
    await pass(8_000)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
    expect(refreshOrders).toHaveBeenLastCalledWith({ changes: [{ id: 'o1', operation: 'UPDATE' }] })
    await pass(8_000)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
    await pass(8_000)
    expect(refreshOrders).toHaveBeenCalledTimes(3)
    await pass(60_000)
    expect(refreshOrders).toHaveBeenCalledTimes(3)
  })

  it('goes on after a reading that fails', async () => {
    const { refreshOrders } = await setup()
    await connect(refreshOrders)
    refreshOrders.mockRejectedValueOnce(new Error('sin red'))
    tell('o1')
    await pass(1_000)
    await pass(MIN_GAP_MS)
    tell('o1')
    await pass(1_000)
    expect(refreshOrders).toHaveBeenCalledTimes(2)
  })
})
