// Auto-save rules for the report form: what happens to text when connections, tabs and
// computers misbehave. Runs in plain Node, which has real Web Locks and BroadcastChannel.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'

import { ReportDraft, hasUnsentText, sectionStatus, unsentText } from '../src/lib/report-draft.ts'
import type { DraftServer, SaveResult, SectionKey, SectionRow } from '../src/lib/report-draft.ts'

const USER = 'user'
let REPORT = ''
let online = true
let store: Map<string, string>
let drafts: ReportDraft[] = []
let reportCount = 0

Object.defineProperty(globalThis.navigator, 'onLine', { configurable: true, get: () => online })

beforeEach(() => {
  REPORT = `report-${reportCount++}`
  online = true
  store = new Map()
  // Object.keys(localStorage) lists the stored keys in a browser, so the fake does the same.
  const methods: Record<string, unknown> = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  const fake = new Proxy({}, {
    get: (_t, k) => methods[k as string],
    ownKeys: () => [...store.keys()],
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: fake })
})

afterEach(async () => {
  online = false // nothing left to send
  await Promise.all(drafts.map((d) => d.stop()))
  drafts = []
})

/** Behaves like save_report_section. `mode` makes the connection fail before or after the save lands. */
class FakeServer implements DraftServer {
  rows = new Map<SectionKey, SectionRow>()
  mode: 'ok' | 'down' | 'reply-lost' | 'reject' = 'ok'
  calls: string[] = []

  async save(section: SectionKey, body: string, base: number): Promise<SaveResult> {
    this.calls.push(body)
    if (this.mode === 'down') return { kind: 'unreachable' }
    if (this.mode === 'reject') return { kind: 'rejected', message: 'Cannot edit a report that is submitted' }
    const row = this.rows.get(section)
    let version = row?.version ?? 0
    if (row?.body !== body) {
      if (version !== base) return { kind: 'conflict' }
      version++
      this.rows.set(section, { section, body, version })
    }
    return this.mode === 'reply-lost' ? { kind: 'unreachable' } : { kind: 'saved', version }
  }

  async fetch(section: SectionKey) {
    return this.mode === 'down' ? undefined : (this.rows.get(section) ?? null)
  }
}

async function until(check: () => boolean, what: string) {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.fail(`timed out waiting for: ${what}`)
}

function open(server: FakeServer) {
  const d = new ReportDraft(USER, REPORT, [...server.rows.values()], server)
  drafts.push(d)
  d.start()
  return d
}

async function openEditor(server: FakeServer) {
  const d = open(server)
  await until(() => d.getState().role === 'editor', 'the lock')
  return d
}

const summary = (d: ReportDraft) => d.getState().sections.summary

test('saves to the device, then the server, then clears the device copy', async () => {
  const server = new FakeServer()
  const d = await openEditor(server)
  d.edit('summary', 'Hello')
  assert.equal(sectionStatus(d.getState(), 'summary'), 'saving')
  await until(() => hasUnsentText(USER), 'the device copy')
  assert.equal(await d.flush(), true)
  assert.equal(server.rows.get('summary')?.body, 'Hello')
  assert.equal(sectionStatus(d.getState(), 'summary'), 'saved')
  assert.equal(hasUnsentText(USER), false)
})

test('offline text survives closing the page and syncs after reopening', async () => {
  const server = new FakeServer()
  const first = await openEditor(server)
  online = false
  first.edit('summary', 'Typed offline')
  assert.equal(await first.flush(), false)
  assert.equal(sectionStatus(first.getState(), 'summary'), 'device')
  await first.stop()
  assert.deepEqual(unsentText(USER, REPORT), [{ section: 'summary', body: 'Typed offline' }])

  online = true
  const second = await openEditor(server)
  assert.equal(summary(second).body, 'Typed offline')
  assert.equal(await second.flush(), true)
  assert.equal(server.rows.get('summary')?.body, 'Typed offline')
})

test('a save whose reply was lost is not mistaken for a conflict', async () => {
  const server = new FakeServer()
  const d = await openEditor(server)
  server.mode = 'reply-lost'
  d.edit('summary', 'One')
  assert.equal(await d.flush(), false)
  d.edit('summary', 'One two')
  server.mode = 'ok'
  assert.equal(await d.flush(), true)
  assert.equal(summary(d).conflict, null)
  assert.deepEqual(server.rows.get('summary'), { section: 'summary', body: 'One two', version: 2 })
})

test('the same holds when the page was closed before the reply', async () => {
  const server = new FakeServer()
  const first = await openEditor(server)
  server.mode = 'reply-lost'
  first.edit('summary', 'One')
  await first.flush()
  first.edit('summary', 'One two')
  online = false
  await first.stop()
  online = true
  server.mode = 'ok'
  const second = await openEditor(server)
  assert.equal(await second.flush(), true)
  assert.equal(summary(second).conflict, null)
  assert.equal(server.rows.get('summary')?.body, 'One two')
})

for (const keep of ['mine', 'theirs'] as const) {
  test(`newer text from another computer is a conflict; keeping ${keep}`, async () => {
    const server = new FakeServer()
    const d = await openEditor(server)
    d.edit('summary', 'Office')
    await d.flush()
    server.rows.set('summary', { section: 'summary', body: 'Home', version: 2 })
    d.edit('summary', 'Office, later')
    assert.equal(await d.flush(), false)
    assert.equal(server.rows.get('summary')?.body, 'Home') // not overwritten
    assert.equal(summary(d).conflict?.body, 'Home')
    assert.equal(summary(d).body, 'Office, later')

    d.resolveConflict('summary', keep)
    assert.equal(await d.flush(), true)
    const expected = keep === 'mine' ? 'Office, later' : 'Home'
    assert.equal(summary(d).body, expected)
    assert.equal(server.rows.get('summary')?.body, expected)
  })
}

test('a refused save keeps the text and waits for the next edit', async () => {
  const server = new FakeServer()
  const d = await openEditor(server)
  server.mode = 'reject'
  d.edit('summary', 'Too late')
  assert.equal(await d.flush(), false)
  assert.equal(sectionStatus(d.getState(), 'summary'), 'failed')
  assert.equal(server.calls.length, 1)
  assert.equal(unsentText(USER, REPORT)[0]?.body, 'Too late')
})

test('a refetch updates saved text but never unsent text', async () => {
  const server = new FakeServer()
  const d = await openEditor(server)
  online = false
  d.edit('summary', 'Mine')
  d.applyServer([
    { section: 'summary', body: 'Other', version: 3 },
    { section: 'results', body: 'New results', version: 1 },
  ])
  assert.equal(summary(d).body, 'Mine')
  assert.equal(d.getState().sections.results.body, 'New results')
})

test('a second tab is read-only, mirrors the first, and can take over', async () => {
  const server = new FakeServer()
  const a = await openEditor(server)
  const b = open(server)
  await until(() => b.getState().role === 'viewer', 'the second tab to be read-only')

  online = false // the tabs must work together without a connection
  a.edit('summary', 'From tab A')
  await until(() => summary(b).body === 'From tab A', 'the text in the second tab')
  b.edit('summary', 'Ignored')
  assert.equal(summary(b).body, 'From tab A')

  a.edit('summary', 'From tab A, last words') // not on the device yet
  b.takeOver()
  await until(() => b.getState().role === 'editor', 'the second tab to take over')
  await until(() => a.getState().role === 'viewer', 'the first tab to become read-only')
  assert.equal(summary(b).body, 'From tab A, last words')

  b.edit('summary', 'From tab B')
  await until(() => summary(a).body === 'From tab B', 'the text back in the first tab')
  online = true
  assert.equal(await b.flush(), true)
  assert.equal(server.rows.get('summary')?.body, 'From tab B')
})

test('when the editing tab closes, the other carries on', async () => {
  const server = new FakeServer()
  const a = await openEditor(server)
  const b = open(server)
  await until(() => b.getState().role === 'viewer', 'the second tab to be read-only')
  online = false
  a.edit('summary', 'Unsent')
  await a.stop()
  await until(() => b.getState().role === 'editor', 'the second tab to take over')
  assert.equal(summary(b).body, 'Unsent')
  assert.equal(summary(b).dirty, true)
})

test('says so when the browser refuses to store text', async () => {
  const server = new FakeServer()
  const d = await openEditor(server)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => null, removeItem() {}, setItem() { throw new Error('QuotaExceededError') } },
  })
  online = false
  d.edit('summary', 'Nowhere to go')
  await d.flush()
  assert.equal(sectionStatus(d.getState(), 'summary'), 'unsafe')
})
