import { supabase } from '../../supabaseClient'
import { mayBeAnything } from './orderChanges'

// The database tells each person, in a private channel of theirs, that something changed in an order they work with or in what is
// only theirs: notifications, assignments, reviews, returns, profile (ADR 0016). A window has one channel, whatever screens it shows.

// One action writes several times: the screens read once, when it is over.
const SETTLE_MS = 250
// Not every window of the company asks in the same instant.
const SPREAD_MS = 500
// While changes keep coming, a screen reads again no more often than this.
export const MIN_GAP_MS = 4_000
// Without a live channel the screens still read this often; with one, when somebody comes back after being away this long.
export const STALE_MS = 60_000
// Changing pages does not close the channel.
const CLOSE_MS = 5_000
// A page that has just opened reads once more for what changed while it was connecting, but not while the others are opening.
const CATCH_UP_MS = 15_000

const FAILURE_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])
// "Read everything": a change without an order, or one that may have been missed.
const EVERYTHING = { id: null, operation: 'RECONCILE' }

const groups = new Map()
let listening = false

const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
const now = () => performance.now()

async function run(listener) {
  listener.timer = null
  if (isHidden()) return
  const changes = [...listener.pending.values()]
  listener.pending.clear()
  listener.busy = true
  try {
    await listener.onChange({ changes: mayBeAnything(changes) ? [EVERYTHING] : changes })
  } finally {
    listener.busy = false
    listener.lastReadAt = now()
    wake(listener)
  }
}

// Reads soon what is waiting. A hidden page waits until it is seen, and one that is reading, until it finishes.
function wake(listener) {
  if (!listener.pending.size || listener.timer !== null || listener.busy || listener.closed || isHidden()) return
  const soon = SETTLE_MS + Math.random() * SPREAD_MS
  const rest = listener.lastReadAt + listener.gapMs - now()
  listener.timer = window.setTimeout(() => void run(listener), Math.max(soon, rest))
}

function add(listener, change) {
  listener.pending.set(change.id || '*', change)
  wake(listener)
}

const readEverything = (group) => group.listeners.forEach((listener) => add(listener, EVERYTHING))
const listenersOf = (group, table) => [...group.listeners].filter((listener) => listener.table === table)

function comeBack({ type }) {
  if (isHidden()) return
  groups.forEach((group) => group.listeners.forEach((listener) => {
    if (type === 'online' || now() - listener.lastReadAt > STALE_MS) add(listener, EVERYTHING)
    else wake(listener)
  }))
}

function listenToThePage() {
  if (listening || typeof document === 'undefined') return
  document.addEventListener('visibilitychange', comeBack)
  window.addEventListener('focus', comeBack)
  window.addEventListener('online', comeBack)
  listening = true
}

async function connect(group) {
  try {
    await supabase.realtime.setAuth()
  } catch (error) {
    console.warn('No se pudo autorizar Realtime:', error?.message || error)
  }
  if (groups.get(group.userId) !== group) return

  group.channel = supabase
    .channel(`orders:user:${group.userId}`, { config: { private: true } })
    .on('broadcast', { event: 'order_changed' }, (message) => {
      const { order_id: id, operation = 'UPDATE' } = message?.payload || {}
      listenersOf(group, 'orders').forEach((listener) => add(listener, id ? { id, operation } : EVERYTHING))
    })
    .on('broadcast', { event: 'row_changed' }, (message) => {
      const { table, operation, row } = message?.payload || {}
      listenersOf(group, table).forEach((listener) => (listener.onRow && row ? listener.onRow({ operation, row }) : add(listener, EVERYTHING)))
    })
    .subscribe((status, error) => {
      if (groups.get(group.userId) !== group) return
      if (status === 'SUBSCRIBED') {
        group.isLive = true
        window.clearTimeout(group.catchUpTimer)
        if (group.wasLive) readEverything(group)
        else group.catchUpTimer = window.setTimeout(() => readEverything(group), CATCH_UP_MS * (1 + Math.random()))
        group.wasLive = true
      } else if (FAILURE_STATUSES.has(status)) {
        group.isLive = false
        if (status !== 'CLOSED') console.warn(`Realtime en estado ${status}.`, error || '')
      }
    })
}

function close(group) {
  window.clearTimeout(group.closeTimer)
  window.clearTimeout(group.catchUpTimer)
  window.clearInterval(group.pollTimer)
  if (groups.get(group.userId) === group) groups.delete(group.userId)
  if (group.channel) void supabase.removeChannel(group.channel)
}

function getGroup(userId) {
  const existing = groups.get(userId)
  if (existing) return existing
  const group = { userId, listeners: new Set(), channel: null, isLive: false, wasLive: false, closeTimer: null, catchUpTimer: null, pollTimer: null }
  group.pollTimer = window.setInterval(() => { if (!group.isLive) readEverything(group) }, STALE_MS)
  groups.set(userId, group)
  listenToThePage()
  void connect(group)
  return group
}

/**
 * `onChange({ changes })` is asked to read again what the screen shows: changes is [{ id, operation }], the orders that changed, or
 * one without an id when anything may have. The screen makes its first reading by itself. gapMs: for what is expensive to read.
 * table: another one than the orders, of the rows that are only of this person. With onRow({ operation, row }), a change that brings
 * its row (notifications, profiles) is given as it comes, and onChange is only for what may have been missed.
 * Answers how to stop listening.
 */
export function registerRealtimeListener({ userId, onChange, onRow, table = 'orders', gapMs = MIN_GAP_MS }) {
  if (!userId || typeof onChange !== 'function') return () => undefined

  const group = getGroup(userId)
  window.clearTimeout(group.closeTimer)
  const listener = { onChange, onRow, table, gapMs, pending: new Map(), timer: null, busy: false, closed: false, lastReadAt: now() }
  group.listeners.add(listener)

  return () => {
    listener.closed = true
    window.clearTimeout(listener.timer)
    group.listeners.delete(listener)
    window.clearTimeout(group.closeTimer)
    if (!group.listeners.size) group.closeTimer = window.setTimeout(() => close(group), CLOSE_MS)
  }
}

export function __resetRealtimeCoordinatorForTests() {
  groups.forEach((group) => {
    group.listeners.forEach((listener) => window.clearTimeout(listener.timer))
    close(group)
  })
  groups.clear()
}
