import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COMMAND_NAME,
  MAX_LANGUAGE_LENGTH,
  applyProjectionEvent,
  buildPolicyText,
  commandLine,
  defaultPreference,
  initialProjectionState,
  normalizeLanguage,
  parseCommandArgs,
  projectionView,
  resolvePreference,
  successMessage,
} from '../src/core.js'

const commandId = value => `command-${value}`

test('normalizeLanguage returns a compact name or tag', () => {
  assert.equal(normalizeLanguage('  Brazilian   Portuguese  '), 'Brazilian Portuguese')
  assert.equal(normalizeLanguage('zh-CN'), 'zh-CN')
  assert.equal(normalizeLanguage('中文（简体）'), '中文（简体）')
})

test('normalizeLanguage rejects unusable values', () => {
  assert.equal(normalizeLanguage(undefined), null)
  assert.equal(normalizeLanguage(''), null)
  assert.equal(normalizeLanguage('   '), null)
  assert.equal(normalizeLanguage('English\nFrench'), null)
  assert.equal(normalizeLanguage('English\u0000'), null)
  assert.equal(normalizeLanguage('x'.repeat(MAX_LANGUAGE_LENGTH + 1)), null)
})

test('defaultPreference maps an empty default to Automatic', () => {
  assert.deepEqual(defaultPreference(''), { mode: 'automatic' })
  assert.deepEqual(defaultPreference('  '), { mode: 'automatic' })
  assert.deepEqual(defaultPreference('Chinese'), { mode: 'fixed', language: 'Chinese' })
})

test('parseCommandArgs accepts the three conversation actions', () => {
  assert.deepEqual(parseCommandArgs(' default '), { ok: true, value: null })
  assert.deepEqual(parseCommandArgs('automatic'), { ok: true, value: { mode: 'automatic' } })
  assert.deepEqual(parseCommandArgs(' fixed  Brazilian   Portuguese '), {
    ok: true,
    value: { mode: 'fixed', language: 'Brazilian Portuguese' },
  })
  assert.deepEqual(parseCommandArgs('fixed zh-Hans'), {
    ok: true,
    value: { mode: 'fixed', language: 'zh-Hans' },
  })
})

test('parseCommandArgs rejects missing, unknown, and extra input', () => {
  assert.equal(parseCommandArgs('').ok, false)
  assert.equal(parseCommandArgs('auto').ok, false)
  assert.equal(parseCommandArgs('default Chinese').ok, false)
  assert.equal(parseCommandArgs('automatic Chinese').ok, false)
  assert.equal(parseCommandArgs('fixed').ok, false)
  assert.equal(parseCommandArgs('fixed Spanish\nFrench').ok, false)
  assert.equal(parseCommandArgs('fixed ' + 'x'.repeat(81)).ok, false)
})

test('commandLine formats every override kind', () => {
  assert.equal(commandLine(null), `/${COMMAND_NAME} default`)
  assert.equal(commandLine({ mode: 'automatic' }), `/${COMMAND_NAME} automatic`)
  assert.equal(commandLine({ mode: 'fixed', language: 'French' }), `/${COMMAND_NAME} fixed French`)
})

test('successMessage describes every override kind', () => {
  assert.match(successMessage(null), /global default/)
  assert.match(successMessage({ mode: 'automatic' }), /latest user message/)
  assert.match(successMessage({ mode: 'fixed', language: 'French' }), /French/)
})

test('a successful command from the reply-language command sets the override', () => {
  let state = initialProjectionState()
  state = applyProjectionEvent(state, {
    type: 'command/run',
    data: { commandId: commandId(1), name: COMMAND_NAME, args: ' fixed French ' },
  })
  assert.equal(projectionView(state).override, null)

  state = applyProjectionEvent(state, {
    type: 'command/done',
    data: { commandId: commandId(1), kind: 'success' },
  })
  assert.deepEqual(projectionView(state), { override: { mode: 'fixed', language: 'French' } })
  assert.deepEqual(state.pending, [])
})

test('a failed command does not change the override', () => {
  let state = {
    override: { mode: 'fixed', language: 'Chinese' },
    pending: [],
  }
  state = applyProjectionEvent(state, {
    type: 'command/run',
    data: { commandId: commandId(2), name: COMMAND_NAME, args: ' automatic' },
  })
  state = applyProjectionEvent(state, {
    type: 'command/done',
    data: { commandId: commandId(2), kind: 'error' },
  })
  assert.deepEqual(projectionView(state), { override: { mode: 'fixed', language: 'Chinese' } })
  assert.deepEqual(state.pending, [])
})

test('a successful command with invalid arguments leaves the override unchanged', () => {
  const original = {
    override: { mode: 'fixed', language: 'English' },
    pending: [],
  }
  let state = applyProjectionEvent(original, {
    type: 'command/run',
    data: { commandId: commandId(3), name: COMMAND_NAME, args: 'fixed' },
  })
  state = applyProjectionEvent(state, {
    type: 'command/done',
    data: { commandId: commandId(3), kind: 'success' },
  })
  assert.deepEqual(projectionView(state), projectionView(original))
})

test('the reducer ignores other commands and unrelated events by identity', () => {
  const original = initialProjectionState()
  assert.equal(applyProjectionEvent(original, { type: 'turn/start', data: {} }), original)
  assert.equal(applyProjectionEvent(original, {
    type: 'command/run',
    data: { commandId: commandId(4), name: 'permission', args: 'full-access' },
  }), original)
  assert.equal(applyProjectionEvent(original, {
    type: 'command/done',
    data: { commandId: commandId(4), kind: 'success' },
  }), original)
})

test('interleaved command completions pair by commandId', () => {
  let state = initialProjectionState()
  for (const [id, args] of [[5, 'fixed French'], [6, 'fixed Chinese']]) {
    state = applyProjectionEvent(state, {
      type: 'command/run',
      data: { commandId: commandId(id), name: COMMAND_NAME, args },
    })
  }
  state = applyProjectionEvent(state, {
    type: 'command/done',
    data: { commandId: commandId(5), kind: 'success' },
  })
  assert.deepEqual(projectionView(state).override, { mode: 'fixed', language: 'French' })
  state = applyProjectionEvent(state, {
    type: 'command/done',
    data: { commandId: commandId(6), kind: 'error' },
  })
  assert.deepEqual(projectionView(state).override, { mode: 'fixed', language: 'French' })
  assert.deepEqual(state.pending, [])
})

test('resolvePreference applies the override before the global default', () => {
  assert.deepEqual(resolvePreference({ mode: 'automatic' }, 'Chinese'), { mode: 'automatic' })
  assert.deepEqual(resolvePreference({ mode: 'fixed', language: 'English' }, 'Chinese'), {
    mode: 'fixed',
    language: 'English',
  })
  assert.deepEqual(resolvePreference(null, 'Chinese'), { mode: 'fixed', language: 'Chinese' })
  assert.deepEqual(resolvePreference(null, ''), { mode: 'automatic' })
})

test('fixed-language guidance names the language and keeps code outside scope', () => {
  const text = buildPolicyText({ mode: 'fixed', language: 'Chinese' })
  assert.match(text, /"Chinese"/)
  assert.match(text, /replies, explanations, summaries, questions, and progress updates/)
  assert.match(text, /explicit request for another reply language/)
  assert.match(text, /does not cover code, code comments, commit messages, or pull request descriptions/)
  assert.match(text, /Reasoning text and tool arguments are outside this preference/)
})

test('automatic guidance uses the latest user message and its explicit request', () => {
  const text = buildPolicyText({ mode: 'automatic' })
  assert.match(text, /Automatic/)
  assert.match(text, /primary natural language of the latest user message/)
  assert.match(text, /explicitly for a different reply language/)
  assert.match(text, /does not cover code, code comments, commit messages, or pull request descriptions/)
})

test('no preference produces no prompt text', () => {
  assert.equal(buildPolicyText(null), '')
})
