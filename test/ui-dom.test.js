import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'
import { en } from '../src/client/locales.js'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Event = dom.window.Event
globalThis.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })

// jsdom 31 exposes the dialog element and its `open` property, but not these methods.
if (dom.window.HTMLDialogElement.prototype.showModal === undefined) {
  dom.window.HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true
  }
}
if (dom.window.HTMLDialogElement.prototype.close === undefined) {
  dom.window.HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new dom.window.Event('close'))
  }
}

const { act, createElement } = await import('react')
const { createRoot } = await import('react-dom/client')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundlePath = path.join(root, '.test-ui-bundle-dom.mjs')
await build({
  absWorkingDir: root,
  entryPoints: ['src/client/index.jsx'],
  outfile: bundlePath,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  external: ['react', 'react/jsx-runtime'],
  jsx: 'automatic',
  logLevel: 'silent',
})
const { ReplyLanguageControl, ReplyLanguageSettings } = await import(
  `${pathToFileURL(bundlePath).href}?test=${Date.now()}`
)

after(async () => {
  dom.window.close()
  await rm(bundlePath, { force: true })
})

const t = key => en[key] ?? key

const ready = {
  status: 'ready',
  value: { defaultLanguage: '', includeSubagents: true },
  base: undefined,
  user: undefined,
  revision: 1,
  writable: true,
}

function fixedForm(snapshot = ready) {
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    mutate: async () => true,
  }
}

async function mount(element) {
  const container = document.createElement('div')
  document.body.append(container)
  const reactRoot = createRoot(container)
  await act(async () => {
    reactRoot.render(element)
  })
  return {
    container,
    async unmount() {
      await act(async () => reactRoot.unmount())
      container.remove()
    },
  }
}

async function click(element) {
  await act(async () => {
    element.click()
  })
}

async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}

async function clickAndFlush(element) {
  await act(async () => {
    element.click()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

async function renderControl({ override = null, execute } = {}) {
  const calls = []
  const mounted = await mount(createElement(ReplyLanguageControl, {
    useProjection: () => ({ override }),
    t,
    execute: async (line) => {
      calls.push(line)
      if (execute !== undefined) return execute(line)
      return { ok: true, value: { commandId: 'test', result: { kind: 'success', text: 'ok' } } }
    },
    form: fixedForm(),
  }))
  return { ...mounted, calls }
}

test('conversation dialog saves Use global default as a clearing command', async () => {
  const view = await renderControl({ override: { mode: 'fixed', language: 'French' } })
  await click(view.container.querySelector('button.rl-chip'))
  const dialog = view.container.querySelector('dialog')
  assert.equal(dialog.open, true)

  await click(view.container.querySelector('dialog input[value="default"]'))
  await clickAndFlush(view.container.querySelector('dialog button[type="submit"]'))

  assert.deepEqual(view.calls, ['/reply-language default'])
  assert.equal(dialog.open, false)
  assert.equal(view.container.querySelector('[role="status"]').textContent, 'Reply language updated.')
  await view.unmount()
})

test('conversation dialog saves Automatic', async () => {
  const view = await renderControl()
  await click(view.container.querySelector('button.rl-chip'))
  await click(view.container.querySelector('dialog input[value="automatic"]'))
  await clickAndFlush(view.container.querySelector('dialog button[type="submit"]'))
  assert.deepEqual(view.calls, ['/reply-language automatic'])
  await view.unmount()
})

test('conversation dialog validates and trims a free-text fixed language', async () => {
  const view = await renderControl()
  await click(view.container.querySelector('button.rl-chip'))
  await click(view.container.querySelector('dialog input[value="fixed"]'))
  await type(view.container.querySelector('dialog .rl-input'), '  Japanese  ')
  await clickAndFlush(view.container.querySelector('dialog button[type="submit"]'))
  assert.deepEqual(view.calls, ['/reply-language fixed Japanese'])
  await view.unmount()
})

test('conversation dialog keeps its error and does not submit an empty fixed language', async () => {
  const view = await renderControl()
  await click(view.container.querySelector('button.rl-chip'))
  const fixedHint = [...view.container.querySelectorAll('dialog p.rl-choice-note')]
    .find(paragraph => paragraph.textContent === en['mode.fixedHint'])
  await click(fixedHint)
  await clickAndFlush(view.container.querySelector('dialog button[type="submit"]'))

  assert.deepEqual(view.calls, [])
  assert.equal(view.container.querySelector('dialog').open, true)
  const alert = view.container.querySelector('dialog [role="alert"]')
  const input = view.container.querySelector('dialog .rl-input')
  assert.match(alert.textContent, /Enter a language name/)
  assert.equal(input.getAttribute('aria-invalid'), 'true')
  assert.match(input.getAttribute('aria-describedby'), new RegExp(alert.id))
  assert.equal(document.activeElement, input)
  await click(view.container.querySelector('dialog input[value="automatic"]'))
  assert.equal(view.container.querySelector('dialog [role="alert"]'), null)
  await view.unmount()
})

test('conversation dialog shows a host command error and stays open', async () => {
  const view = await renderControl({
    execute: async () => ({
      ok: true,
      value: { commandId: 'test', result: { kind: 'error', text: 'The host refused the change.' } },
    }),
  })
  await click(view.container.querySelector('button.rl-chip'))
  await clickAndFlush(view.container.querySelector('dialog button[type="submit"]'))

  assert.equal(view.container.querySelector('dialog').open, true)
  assert.equal(view.container.querySelector('dialog [role="alert"]').textContent, 'The host refused the change.')
  await view.unmount()
})

test('settings saves both fields in one mutation and reports success', async () => {
  let snapshot = {
    ...ready,
    value: { defaultLanguage: '', includeSubagents: true },
  }
  const listeners = new Set()
  const mutations = []
  const form = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    mutate: async (ops) => {
      mutations.push(ops)
      const value = { ...snapshot.value }
      for (const op of ops) {
        if (op.op === 'set' && op.path[0] === 'defaultLanguage') value.defaultLanguage = op.value
        if (op.op === 'set' && op.path[0] === 'includeSubagents') value.includeSubagents = op.value
      }
      snapshot = { ...snapshot, revision: snapshot.revision + 1, value }
      for (const listener of listeners) listener()
      return true
    },
  }

  const view = await mount(createElement(ReplyLanguageSettings, { t, form }))
  await click(view.container.querySelector('input[type="radio"][value="fixed"]'))
  await type(view.container.querySelector('.rl-input'), 'French')
  await click(view.container.querySelector('input[type="checkbox"]'))
  await clickAndFlush(view.container.querySelector('button[type="submit"]'))

  assert.deepEqual(mutations, [[
    { op: 'set', path: ['defaultLanguage'], value: 'French' },
    { op: 'set', path: ['includeSubagents'], value: false },
  ]])
  assert.deepEqual(snapshot.value, { defaultLanguage: 'French', includeSubagents: false })
  assert.match(view.container.querySelector('[role="status"]').textContent, /Saved/)
  assert.equal(view.container.querySelector('.rl-input').value, 'French')
  assert.equal(view.container.querySelector('button[type="submit"]').disabled, true)
  await view.unmount()
})

test('settings rejects a fixed language with no value before it calls the Host', async () => {
  const mutations = []
  const form = {
    ...fixedForm(),
    mutate: async (ops) => {
      mutations.push(ops)
      return true
    },
  }
  const view = await mount(createElement(ReplyLanguageSettings, { t, form }))
  await click(view.container.querySelector('input[type="radio"][value="fixed"]'))
  await clickAndFlush(view.container.querySelector('button[type="submit"]'))

  assert.deepEqual(mutations, [])
  assert.match(view.container.querySelector('[role="alert"]').textContent, /Enter a language name/)
  await view.unmount()
})
