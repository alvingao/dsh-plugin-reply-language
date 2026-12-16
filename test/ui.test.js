import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { en } from '../src/client/locales.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundlePath = path.join(root, '.test-ui-bundle-ssr.mjs')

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
  await rm(bundlePath, { force: true })
})

const t = key => en[key] ?? key

function formFrom(snapshot) {
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    mutate: async () => true,
  }
}

const ready = {
  status: 'ready',
  value: { defaultLanguage: '', includeSubagents: true },
  base: undefined,
  user: undefined,
  revision: 1,
  writable: true,
}

test('the conversation control shows the effective language and opens its dialog markup', () => {
  const html = renderToStaticMarkup(createElement(ReplyLanguageControl, {
    useProjection: () => ({ override: null }),
    t,
    execute: async () => ({ ok: true, value: undefined }),
    form: formFrom(ready),
  }))
  assert.match(html, /class="rl-chip"/)
  assert.match(html, /aria-haspopup="dialog"/)
  assert.match(html, /aria-label="Reply language: Automatic \(global default\)"/)
  assert.match(html, /class="rl-chip-badge">Default</)
  assert.match(html, /Use global default/)
  assert.match(html, /Specific language/)
  assert.match(html, /does not cover code, code comments, commit messages, or pull request descriptions/)
  assert.match(html, /<dialog/)
})

test('a fixed conversation override gets a marker and its language label', () => {
  const html = renderToStaticMarkup(createElement(ReplyLanguageControl, {
    useProjection: () => ({ override: { mode: 'fixed', language: 'French' } }),
    t,
    execute: async () => ({ ok: true, value: undefined }),
    form: formFrom(ready),
  }))
  assert.match(html, />French</)
  assert.match(html, /class="rl-chip-badge rl-chip-badge-override">Override</)
  assert.match(html, /aria-label="Reply language: French \(conversation override\)"/)
})

test('an unavailable global setting is shown as unavailable, not Automatic', () => {
  const html = renderToStaticMarkup(createElement(ReplyLanguageControl, {
    useProjection: () => ({ override: null }),
    t,
    execute: async () => ({ ok: true, value: undefined }),
    form: formFrom({ ...ready, status: 'unavailable', value: undefined, writable: false }),
  }))
  assert.match(html, /aria-label="Reply language: Unavailable \(global default\)"/)
  assert.match(html, />Unavailable</)
  assert.match(html, /Current global default: <strong>Unavailable<\/strong>/)
  assert.doesNotMatch(html, /Reply language: Automatic/)
})

test('the conversation control waits for its projection', () => {
  const html = renderToStaticMarkup(createElement(ReplyLanguageControl, {
    useProjection: () => undefined,
    t,
    execute: async () => ({ ok: true, value: undefined }),
    form: formFrom(ready),
  }))
  assert.equal(html, '')
})

test('the settings page renders the global fields from the saved form value', () => {
  const html = renderToStaticMarkup(createElement(ReplyLanguageSettings, {
    t,
    form: formFrom({
      ...ready,
      value: { defaultLanguage: 'Chinese', includeSubagents: false },
    }),
  }))
  assert.match(html, /<h2[^>]*>Reply language<\/h2>/)
  assert.match(html, /Global default/)
  assert.match(html, /value="Chinese"/)
  assert.match(html, /Include subagents/)
  assert.match(html, /does not cover code, code comments, commit messages, or pull request descriptions/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save<\/button>/)
})

test('the settings page reports loading and unavailable states', () => {
  const loading = renderToStaticMarkup(createElement(ReplyLanguageSettings, {
    t,
    form: formFrom({ ...ready, status: 'loading', value: undefined }),
  }))
  assert.match(loading, /Loading settings/)

  const unavailable = renderToStaticMarkup(createElement(ReplyLanguageSettings, {
    t,
    form: formFrom({ ...ready, status: 'unavailable', value: undefined, writable: false }),
  }))
  assert.match(unavailable, /Settings are unavailable on this host/)
})
