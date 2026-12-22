import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function createAudioMock() {
  class AudioContextMock {
    static instances = []

    constructor() {
      this.state = 'suspended'
      this.currentTime = 1
      this.destination = { name: 'destination' }
      this.oscillators = []
      this.gains = []
      this.resumeCalls = 0
      this.closeCalls = 0
      AudioContextMock.instances.push(this)
    }

    resume() {
      this.resumeCalls += 1
      this.state = 'running'
      return Promise.resolve()
    }

    close() {
      this.closeCalls += 1
      this.state = 'closed'
      return Promise.resolve()
    }

    createOscillator() {
      const oscillator = {
        type: 'sine',
        frequency: {
          value: undefined,
          setValueAtTime(value) { this.value = value },
        },
        connect(node) { this.connected = node; return node },
        start(time) { this.startedAt = time },
        stop(time) { this.stoppedAt = time },
      }
      this.oscillators.push(oscillator)
      return oscillator
    }

    createGain() {
      const gain = {
        gain: {
          value: undefined,
          setValueAtTime(value) { this.value = value },
          exponentialRampToValueAtTime(value) { this.value = value },
        },
        connect(node) { this.connected = node; return node },
      }
      this.gains.push(gain)
      return gain
    }
  }
  return AudioContextMock
}

function createHarness(initial = [], initialStatus = []) {
  let definition
  const windowListeners = new Map()
  const window = {
    __ModuleLoader__: { load(value) { definition = value } },
    addEventListener(type, listener) { windowListeners.set(type, listener) },
    removeEventListener(type, listener) {
      if (windowListeners.get(type) === listener) windowListeners.delete(type)
    },
  }
  vm.runInNewContext(source, { window, console }, { filename: 'client.js' })
  assert.ok(definition, 'client module registers a ModuleLoader factory')
  const hookStates = []
  let hookCursor = 0
  const React = {
    createElement: (...args) => args,
    useState(initial) {
      const index = hookCursor++
      if (!(index in hookStates)) hookStates[index] = initial
      return [
        hookStates[index],
        (value) => {
          hookStates[index] = typeof value === 'function' ? value(hookStates[index]) : value
        },
      ]
    },
  }
  const plugin = definition.factory((specifier) => {
    assert.equal(specifier, 'react')
    return React
  })

  const AudioContextMock = createAudioMock()
  window.AudioContext = AudioContextMock

  let snapshot = new Map(initial.map(item => [item.sessionId, item]))
  const pendingListeners = new Set()
  const pendingInteractions = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      pendingListeners.add(listener)
      return () => { pendingListeners.delete(listener) }
    },
  }
  const setPending = (items) => {
    snapshot = new Map(items.map(item => [item.sessionId, item]))
    for (const listener of [...pendingListeners]) listener()
  }

  let statusSnapshot = new Map(initialStatus.map(([sessionId, status]) => [sessionId, status]))
  const statusListeners = new Set()
  const sessionStatus = {
    getSnapshot: () => statusSnapshot,
    subscribe: (listener) => {
      statusListeners.add(listener)
      return () => { statusListeners.delete(listener) }
    },
  }
  const setStatus = (items) => {
    statusSnapshot = new Map(items)
    for (const listener of [...statusListeners]) listener()
  }

  const cleanups = []
  const effects = []
  const localeRegistrations = []
  const slots = []
  const ctx = {
    effect(execute, label) {
      const cleanup = execute()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
      effects.push(label)
      return cleanup
    },
    locale: {
      register(namespace, dictionaries) {
        localeRegistrations.push([namespace, dictionaries])
        return () => {}
      },
    },
    slots: {
      inject(name, callback) {
        const cleanup = callback()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
        return cleanup
      },
      register(options, component) {
        slots.push({ options, component })
        return () => {}
      },
    },
    uiSession: { pendingInteractions, sessionStatus },
  }

  plugin.apply(ctx)
  const renderSettingsRow = (t) => {
    hookCursor = 0
    return slots[0].component({ t })
  }
  return {
    definition,
    plugin,
    ctx,
    window,
    windowListeners,
    AudioContextMock,
    pendingListeners,
    setPending,
    statusListeners,
    setStatus,
    cleanups,
    effects,
    localeRegistrations,
    slots,
    renderSettingsRow,
  }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

test('manifest and metadata are complete', () => {
  const manifest = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
  assert.equal(manifest.name, 'dsh-confirmation-chime')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.4')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-session',
    '@deepseek-ai/dsh-client-ui-session-status',
  ])
  for (const locale of ['en', 'zh']) {
    const messages = JSON.parse(readFileSync(`${root}locale/${locale}.json`, 'utf8'))
    assert.ok(messages.meta.title.length > 0)
    assert.ok(messages.meta.description.length > 0)
  }
  assert.match(readFileSync(`${root}icon.svg`, 'utf8'), /width="36" height="36" viewBox="0 0 36 36"/)
  assert.match(readFileSync(`${root}cordis.patch.yml`, 'utf8'), /id: approval-chime/)
})

test('registers a localized settings row with a sample button', () => {
  const harness = createHarness()
  assert.equal(harness.definition.id, 'dsh-confirmation-chime')
  assert.deepEqual([...harness.plugin.inject], ['uiSession', 'slots', 'locale', 'uiSession.sessionStatus'])
  assert.equal(harness.localeRegistrations.length, 1)
  assert.equal(harness.localeRegistrations[0][0], 'approvalChime')
  assert.deepEqual(Object.keys(harness.localeRegistrations[0][1]), ['zh', 'en'])
  assert.equal(harness.slots.length, 1)
  assert.equal(harness.slots[0].options.name, 'settings.general.group.notifications.item')
  assert.equal(harness.slots[0].options.id, 'approval-chime')
  assert.equal(harness.slots[0].options.locale, 'approvalChime')
  assert.equal(typeof harness.slots[0].component, 'function')
  assert.equal(harness.AudioContextMock.instances.length, 0, 'no AudioContext before a sound is needed')
})

test('a newly pending interaction plays two notes, once per new key', async () => {
  const harness = createHarness()
  assert.equal(harness.AudioContextMock.instances.length, 0)

  harness.setPending([{ key: 'approval:1', kind: 'approval', sessionId: 's1', toolName: 'bash' }])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 1)
  const audio = harness.AudioContextMock.instances[0]
  assert.equal(audio.oscillators.length, 2)
  assert.deepEqual(audio.oscillators.map(item => item.frequency.value), [880, 1174.66])
  assert.deepEqual(audio.oscillators.map(item => item.type), ['sine', 'sine'])
  assert.ok(audio.oscillators.every(item => item.startedAt > audio.currentTime))

  harness.setPending([{ key: 'approval:1', kind: 'approval', sessionId: 's1', toolName: 'bash' }])
  await flush()
  assert.equal(audio.oscillators.length, 2, 'an unchanged snapshot does not chime again')

  harness.setPending([
    { key: 'approval:1', kind: 'approval', sessionId: 's1', toolName: 'bash' },
    { key: 'question:s2:call-1', kind: 'question', sessionId: 's2' },
  ])
  await flush()
  assert.equal(audio.oscillators.length, 4, 'a new key in any session adds one chime')

  harness.setPending([])
  await flush()
  assert.equal(audio.oscillators.length, 4, 'removing a request is not itself a chime')
})

test('a snapshot that already had pending work at activation is only a baseline', async () => {
  const harness = createHarness([{ key: 'approval:1', kind: 'approval', sessionId: 's1' }])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 0, 'no chime for work that predates activation')
  harness.setPending([
    { key: 'approval:1', kind: 'approval', sessionId: 's1' },
    { key: 'question:s1:call-2', kind: 'plan-review', sessionId: 's1' },
  ])
  await flush()
  assert.equal(harness.AudioContextMock.instances[0].oscillators.length, 2)
})

test('a turn that goes from running to idle plays one chime', async () => {
  const harness = createHarness()
  harness.setStatus([['s1', { running: true }]])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 0, 'starting a turn is not a chime')

  harness.setStatus([['s1', { running: false }]])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 1)
  const audio = harness.AudioContextMock.instances[0]
  assert.equal(audio.oscillators.length, 2)

  harness.setStatus([['s1', { running: false }]])
  await flush()
  assert.equal(audio.oscillators.length, 2, 'an unchanged status does not chime again')

  harness.setStatus([['s1', { running: true }]])
  await flush()
  assert.equal(audio.oscillators.length, 2)
  harness.setStatus([['s1', { running: false }]])
  await flush()
  assert.equal(audio.oscillators.length, 4, 'the next finished turn chimes again')
})

test('a pending card is not double-chimed when the turn also goes idle', async () => {
  const harness = createHarness()
  harness.setStatus([['s1', { running: true }]])
  await flush()

  const pending = { key: 'question:s1:call-1', kind: 'question', sessionId: 's1' }
  harness.setPending([pending])
  await flush()
  const audio = harness.AudioContextMock.instances[0]
  assert.equal(audio.oscillators.length, 2)

  harness.setStatus([['s1', { running: false, pendingInteraction: pending }]])
  await flush()
  assert.equal(audio.oscillators.length, 2, 'the pending card already alerted for this state')
})

test('status that predates activation is only a baseline', async () => {
  const harness = createHarness([], [['s1', { running: false }]])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 0)
  harness.setStatus([['s1', { running: false }]])
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 0)
})

test('the settings row shows localized copy and its sample button plays the chime', async () => {
  const harness = createHarness()
  const [namespace, dictionaries] = harness.localeRegistrations[0]
  assert.equal(namespace, 'approvalChime')
  const t = key => dictionaries.zh[key]
  const rendered = harness.renderSettingsRow(t)
  const findButton = (node) => {
    if (!Array.isArray(node)) return undefined
    if (node[0] === 'button') return node
    for (const child of node.slice(2)) {
      const button = findButton(child)
      if (button !== undefined) return button
    }
    return undefined
  }
  const button = findButton(rendered)
  assert.ok(button, 'the row renders a button')
  assert.equal(button[1].type, 'button')
  assert.equal(button[2], '试听')
  assert.equal(button[1]['aria-label'], '试听确认提示音')
  assert.match(JSON.stringify(rendered), /确认提示音/)
  button[1].onClick()
  await flush()
  assert.equal(harness.AudioContextMock.instances.length, 1)
  assert.equal(harness.AudioContextMock.instances[0].oscillators.length, 2)
  assert.match(JSON.stringify(harness.renderSettingsRow(t)), /已播放提示音/)

  const noAudio = createHarness()
  delete noAudio.window.AudioContext
  const noAudioT = key => noAudio.localeRegistrations[0][1].zh[key]
  const noAudioButton = findButton(noAudio.renderSettingsRow(noAudioT))
  noAudioButton[1].onClick()
  await flush()
  assert.match(JSON.stringify(noAudio.renderSettingsRow(noAudioT)), /无法播放提示音/)
})

test('gestures warm the AudioContext and teardown releases listeners and audio', async () => {
  const harness = createHarness()
  const pointerdown = harness.windowListeners.get('pointerdown')
  assert.equal(typeof pointerdown, 'function')
  pointerdown()
  assert.equal(harness.AudioContextMock.instances.length, 1)
  assert.equal(harness.AudioContextMock.instances[0].state, 'running')
  assert.equal(harness.AudioContextMock.instances[0].oscillators.length, 0)

  for (const cleanup of [...harness.cleanups].reverse()) cleanup()
  assert.equal(harness.windowListeners.size, 0)
  assert.equal(harness.pendingListeners.size, 0)
  assert.equal(harness.statusListeners.size, 0)
  assert.equal(harness.AudioContextMock.instances[0].state, 'closed')

  harness.setPending([{ key: 'approval:2', kind: 'approval', sessionId: 's1' }])
  assert.equal(harness.AudioContextMock.instances[0].oscillators.length, 0, 'no sound after teardown')
})
