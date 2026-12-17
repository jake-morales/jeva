// The report form's auto-save: device first, then the server.
//
//   typing -> this browser's localStorage (within half a second) -> Supabase (every few seconds)
//
// Text stays in localStorage only until the server has it. Every save names the version it was
// based on, so an old copy of the form can never overwrite newer text: it becomes a conflict for
// the partner to settle. One tab edits a report at a time (Web Locks); the others mirror it.
//
// This file has no React or Supabase in it, so `npm test` can run it in plain Node.

export const SECTIONS = ['summary', 'results', 'next_steps'] as const
export type SectionKey = (typeof SECTIONS)[number]

export const MAX_SECTION_LENGTH = 20_000

/** A section as the server has it. A section that was never saved has no row. */
export interface SectionRow {
  section: SectionKey
  body: string
  version: number
}

export type SaveResult =
  | { kind: 'saved'; version: number }
  /** the server has newer text than the version this save was based on */
  | { kind: 'conflict' }
  /** no answer, or a temporary failure: try again later */
  | { kind: 'unreachable' }
  /** the server said no, and asking again won't help */
  | { kind: 'rejected'; message: string }

export interface DraftServer {
  save(section: SectionKey, body: string, baseVersion: number): Promise<SaveResult>
  /** Current row, null if never saved, undefined if the server can't be reached. */
  fetch(section: SectionKey): Promise<SectionRow | null | undefined>
}

export interface SectionDraft {
  body: string
  /** server version this text is based on; 0 = never saved */
  version: number
  /** has text the server hasn't confirmed */
  dirty: boolean
  /** text sent to the server without an answer yet; it may or may not have arrived */
  pending: string | null
  conflict: { body: string; version: number } | null
  error: string | null
}

export interface DraftState {
  /** waiting: asking for the lock. editor: this tab edits. viewer: another tab does. */
  role: 'waiting' | 'editor' | 'viewer'
  /** the last attempt to reach the server failed, or the browser is offline */
  offline: boolean
  /** false if this browser refused to store text (private mode, full disk) */
  deviceOk: boolean
  sections: Record<SectionKey, SectionDraft>
}

export type SectionStatus = 'empty' | 'saved' | 'saving' | 'device' | 'unsafe' | 'failed' | 'conflict'

export function sectionStatus(state: DraftState, key: SectionKey): SectionStatus {
  const s = state.sections[key]
  if (s.conflict) return 'conflict'
  if (s.error) return 'failed'
  if (!s.dirty) return s.version === 0 ? 'empty' : 'saved'
  if (!state.deviceOk) return 'unsafe'
  return state.offline ? 'device' : 'saving'
}

// ---------------------------------------------------------------------------
// Text waiting on this device
// ---------------------------------------------------------------------------

const PREFIX = 'jeva-draft'
const storageKey = (userId: string, reportId: string, section: SectionKey) => `${PREFIX}:${userId}:${reportId}:${section}`

type Stored = Pick<SectionDraft, 'body' | 'version' | 'pending'>

function readStored(userId: string, reportId: string, section: SectionKey): Stored | null {
  try {
    const raw = localStorage.getItem(storageKey(userId, reportId, section))
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<Stored>
    if (typeof v.body !== 'string' || typeof v.version !== 'number') return null
    return { body: v.body, version: v.version, pending: typeof v.pending === 'string' ? v.pending : null }
  } catch {
    return null
  }
}

/** Text typed on this device that the server never confirmed, for one report. */
export function unsentText(userId: string, reportId: string): { section: SectionKey; body: string }[] {
  return SECTIONS.flatMap((section) => {
    const stored = readStored(userId, reportId, section)
    return stored ? [{ section, body: stored.body }] : []
  })
}

export function discardUnsentText(userId: string, reportId: string, section: SectionKey) {
  localStorage.removeItem(storageKey(userId, reportId, section))
}

export function hasUnsentText(userId: string): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith(`${PREFIX}:${userId}:`))
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------

type Message =
  /** a tab just opened and wants the current text */
  | { type: 'hello' }
  | { type: 'state'; sections: DraftState['sections']; offline: boolean; deviceOk: boolean }
  /** "Edit here" was pressed in another tab */
  | { type: 'request' }
  | { type: 'released' }

const DEVICE_DELAY = 500
const SERVER_DELAY = 3_000
const MAX_RETRY_DELAY = 30_000
const HANDOVER_TIMEOUT = 2_000
/** how long to wait for the lock before saying another tab has it */
const LOCK_GRACE = 250

const openDrafts = new Set<ReportDraft>()

/** Try to send everything typed in this tab, e.g. before signing out. */
export async function flushOpenDrafts() {
  await Promise.all([...openDrafts].map((d) => d.flush()))
}

type Timer = ReturnType<typeof setTimeout>

export class ReportDraft {
  #userId: string
  #reportId: string
  #server: DraftServer
  #name: string
  #state: DraftState
  #listeners = new Set<() => void>()
  #channel: BroadcastChannel | null = null
  #running: Promise<void> | null = null
  #failures = 0
  /** goes up each time this tab becomes the editor, so answers to older saves can be ignored */
  #term = 0
  #deviceTimer: Timer | undefined
  #serverTimer: Timer | undefined
  #graceTimer: Timer | undefined
  #handoverTimer: Timer | undefined
  #stopped = false
  /** cancels a lock request that hasn't been granted */
  #lockAbort: AbortController | null = null
  /** gives the lock back */
  #releaseLock: (() => void) | null = null

  constructor(userId: string, reportId: string, rows: SectionRow[], server: DraftServer) {
    this.#userId = userId
    this.#reportId = reportId
    this.#server = server
    this.#name = `jeva-report:${userId}:${reportId}`
    const sections = Object.fromEntries(
      SECTIONS.map((key) => {
        const row = rows.find((r) => r.section === key)
        return [key, { body: row?.body ?? '', version: row?.version ?? 0, dirty: false, pending: null, conflict: null, error: null }]
      }),
    ) as DraftState['sections']
    this.#state = { role: 'waiting', offline: !isOnline(), deviceOk: true, sections }
    this.#loadDevice()
  }

  // --- for useSyncExternalStore ---

  getState = () => this.#state

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  // --- lifecycle ---

  start() {
    openDrafts.add(this)
    this.#channel = new BroadcastChannel(this.#name)
    this.#channel.onmessage = (e: MessageEvent<Message>) => this.#onMessage(e.data)
    globalThis.addEventListener?.('online', this.#onOnline)
    globalThis.addEventListener?.('offline', this.#onOffline)
    globalThis.addEventListener?.('pagehide', this.#onHide)
    globalThis.document?.addEventListener('visibilitychange', this.#onHide)
    this.#post({ type: 'hello' })
    this.#requestLock()
  }

  /** Leaving the form: keep the text on the device, try to send it once more, then let go of the lock. */
  async stop() {
    if (this.#stopped) return
    this.#stopped = true
    this.#listeners.clear()
    openDrafts.delete(this)
    globalThis.removeEventListener?.('online', this.#onOnline)
    globalThis.removeEventListener?.('offline', this.#onOffline)
    globalThis.removeEventListener?.('pagehide', this.#onHide)
    globalThis.document?.removeEventListener('visibilitychange', this.#onHide)
    clearTimeout(this.#graceTimer)
    clearTimeout(this.#handoverTimer)
    if (this.#state.role === 'editor') {
      this.#saveToDevice()
      await this.#sync(true)
    }
    clearTimeout(this.#deviceTimer)
    clearTimeout(this.#serverTimer)
    this.#lockAbort?.abort()
    this.#releaseLock?.()
    this.#channel?.close()
    this.#channel = null
  }

  // --- what the form does ---

  edit(key: SectionKey, body: string) {
    if (this.#state.role !== 'editor' || this.#stopped) return
    this.#patch(key, { body, dirty: true, error: null })
    // At most this long after a keystroke, even if they never pause.
    this.#deviceTimer ??= setTimeout(() => this.#saveToDevice(), DEVICE_DELAY)
    this.#schedule()
  }

  /** Save now and wait for the server. True when the server has everything. */
  async flush(): Promise<boolean> {
    if (this.#state.role === 'editor') {
      this.#saveToDevice()
      await this.#sync(true)
    }
    return SECTIONS.every((k) => !this.#state.sections[k].dirty)
  }

  resolveConflict(key: SectionKey, keep: 'mine' | 'theirs') {
    const { conflict } = this.#state.sections[key]
    if (!conflict || this.#state.role !== 'editor') return
    if (keep === 'theirs') {
      this.#patch(key, { body: conflict.body, version: conflict.version, dirty: false, pending: null, conflict: null })
    } else {
      this.#patch(key, { version: conflict.version, dirty: true, pending: null, conflict: null })
    }
    this.#saveToDevice()
    void this.#sync()
  }

  /** Newer rows arrived from the server (a refetch). Never touches text that is still unsent. */
  applyServer(rows: SectionRow[]) {
    for (const row of rows) {
      const s = this.#state.sections[row.section]
      if (!s.dirty && row.version > s.version) this.#patch(row.section, { body: row.body, version: row.version })
    }
  }

  /** "Edit here": ask the editing tab to save and let go, then take the lock. */
  takeOver() {
    if (this.#state.role !== 'viewer') return
    this.#post({ type: 'request' })
    clearTimeout(this.#handoverTimer)
    // The other tab may be frozen. Its text is on the device, so carry on without an answer.
    this.#handoverTimer = setTimeout(() => this.#requestLock(true), HANDOVER_TIMEOUT)
  }

  // --- tabs ---

  #requestLock(steal = false) {
    this.#handoverTimer = void clearTimeout(this.#handoverTimer)
    const locks = globalThis.navigator?.locks
    if (!locks) {
      this.#becomeEditor() // very old browser: versions still protect the text
      return
    }
    this.#lockAbort?.abort()
    const abort = new AbortController()
    this.#lockAbort = abort
    let held = false
    locks
      // steal and signal can't be combined; a steal is granted straight away
      .request(this.#name, steal ? { steal: true } : { signal: abort.signal }, () => {
        if (this.#stopped || (!steal && abort.signal.aborted)) return
        held = true
        this.#becomeEditor()
        return new Promise<void>((resolve) => {
          this.#releaseLock = resolve
        })
      })
      .catch(() => {
        // Aborted while waiting (nothing to do), or another tab stole the lock.
        if (held && !this.#stopped) this.#becomeViewer()
      })
    if (!steal) {
      clearTimeout(this.#graceTimer)
      this.#graceTimer = setTimeout(() => {
        if (this.#state.role === 'waiting') this.#set({ role: 'viewer' })
      }, LOCK_GRACE)
    }
  }

  #becomeEditor() {
    clearTimeout(this.#graceTimer)
    this.#handoverTimer = void clearTimeout(this.#handoverTimer)
    this.#term++
    this.#loadDevice() // pick up the last text of the tab that had the lock
    this.#set({ role: 'editor' })
    this.#broadcast()
    void this.#sync()
  }

  /** Stop writing, and queue for the lock so this tab can carry on if the other one closes. */
  #becomeViewer() {
    this.#deviceTimer = void clearTimeout(this.#deviceTimer)
    this.#serverTimer = void clearTimeout(this.#serverTimer)
    this.#releaseLock = null
    this.#set({ role: 'viewer' })
    this.#requestLock()
  }

  #onMessage(msg: Message) {
    const editor = this.#state.role === 'editor'
    if (msg.type === 'state' && !editor) {
      this.#set({ sections: msg.sections, offline: msg.offline, deviceOk: msg.deviceOk })
    } else if (msg.type === 'hello' && editor) {
      this.#broadcast()
    } else if (msg.type === 'request' && editor && !this.#stopped) {
      this.#saveToDevice() // also broadcasts the latest text
      this.#post({ type: 'released' })
      // The lock itself is stolen by the asking tab, so no third tab can slip in between.
    } else if (msg.type === 'released' && this.#handoverTimer) {
      this.#requestLock(true)
    }
  }

  #post(msg: Message) {
    this.#channel?.postMessage(msg)
  }

  #broadcast() {
    const { sections, offline, deviceOk } = this.#state
    this.#post({ type: 'state', sections, offline, deviceOk })
  }

  // --- this device ---

  #loadDevice() {
    for (const key of SECTIONS) {
      const stored = readStored(this.#userId, this.#reportId, key)
      if (stored) this.#patch(key, { ...stored, dirty: true, conflict: null, error: null })
    }
  }

  #saveToDevice() {
    this.#deviceTimer = void clearTimeout(this.#deviceTimer)
    let deviceOk = true
    for (const key of SECTIONS) {
      const { body, version, pending, dirty } = this.#state.sections[key]
      const k = storageKey(this.#userId, this.#reportId, key)
      try {
        if (dirty) localStorage.setItem(k, JSON.stringify({ body, version, pending } satisfies Stored))
        else localStorage.removeItem(k)
      } catch {
        deviceOk = false
      }
    }
    if (deviceOk !== this.#state.deviceOk) this.#set({ deviceOk })
    this.#broadcast()
  }

  #onHide = () => {
    if (this.#state.role !== 'editor') return
    this.#saveToDevice()
    void this.#sync()
  }

  #onOnline = () => {
    this.#failures = 0
    this.#set({ offline: false })
    void this.#sync()
  }

  #onOffline = () => this.#set({ offline: true })

  // --- the server ---

  #canSend(key: SectionKey) {
    const s = this.#state.sections[key]
    return this.#state.role === 'editor' && s.dirty && !s.conflict && !s.error
  }

  #schedule() {
    if (this.#serverTimer !== undefined || this.#stopped || !SECTIONS.some((k) => this.#canSend(k))) return
    const delay = Math.min(SERVER_DELAY * 2 ** this.#failures, MAX_RETRY_DELAY)
    this.#serverTimer = setTimeout(() => void this.#sync(), delay)
  }

  /** One pass at a time. With `drain`, keeps going until the server has everything or can't be reached. */
  async #sync(drain = false): Promise<void> {
    if (this.#running) {
      await this.#running
      if (!drain) return
      return this.#sync(true)
    }
    this.#serverTimer = void clearTimeout(this.#serverTimer)
    this.#running = this.#syncPass(drain)
    try {
      await this.#running
    } finally {
      this.#running = null
      this.#schedule()
    }
  }

  async #syncPass(drain: boolean) {
    if (!isOnline()) {
      this.#set({ offline: true })
      return
    }
    const term = this.#term
    const lostLock = () => this.#state.role !== 'editor' || this.#term !== term
    for (const key of SECTIONS) {
      while (this.#canSend(key)) {
        const { version, pending, body } = this.#state.sections[key]
        // If an earlier send got no answer, repeat exactly that one first. The server treats a
        // repeat as a success, so a lost reply never looks like somebody else's change.
        const sent = pending ?? body
        this.#patch(key, { pending: sent })
        this.#saveToDevice()

        const result = await this.#server.save(key, sent, version)
        if (lostLock()) return // the new editor repeats this

        if (result.kind === 'unreachable') return this.#unreachable()
        if (result.kind === 'conflict') {
          const row = await this.#server.fetch(key)
          if (lostLock()) return
          if (row === undefined) return this.#unreachable()
          const mine = this.#state.sections[key].body
          if (row?.body === mine) this.#patch(key, { version: row.version, dirty: false, pending: null })
          else this.#patch(key, { pending: null, conflict: { body: row?.body ?? '', version: row?.version ?? 0 } })
        } else if (result.kind === 'rejected') {
          this.#patch(key, { pending: null, error: result.message })
        } else {
          const dirty = this.#state.sections[key].body !== sent
          this.#patch(key, { version: result.version, pending: null, dirty })
        }
        this.#failures = 0
        this.#set({ offline: false })
        this.#saveToDevice()
        // Typed more while sending: the next pass takes it, unless someone is waiting for all of it.
        if (result.kind === 'saved' && sent === body && !drain) break
      }
    }
  }

  #unreachable() {
    this.#failures++
    this.#set({ offline: true })
    this.#broadcast()
  }

  // --- state ---

  #patch(key: SectionKey, patch: Partial<SectionDraft>) {
    const { sections } = this.#state
    this.#set({ sections: { ...sections, [key]: { ...sections[key], ...patch } } })
  }

  #set(patch: Partial<DraftState>) {
    this.#state = { ...this.#state, ...patch }
    this.#listeners.forEach((l) => l())
  }
}

function isOnline() {
  return globalThis.navigator?.onLine !== false
}
