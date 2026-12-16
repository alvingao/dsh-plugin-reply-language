import assert from 'node:assert/strict'
import test from 'node:test'
import { Config, apply } from '../src/index.js'
import {
  COMMAND_NAME,
  applyProjectionEvent,
  initialProjectionState,
} from '../src/core.js'

function session(id, extra = {}) {
  return {
    id,
    header: {
      id,
      origin: undefined,
      parentSession: undefined,
      ...extra,
    },
  }
}

function appendCommand(sessionObject, id, args, kind = 'success') {
  let state = sessionObject.projectionState ?? initialProjectionState()
  for (const event of [
    {
      type: 'command/run',
      data: { commandId: `command-${id}`, name: COMMAND_NAME, args },
    },
    {
      type: 'command/done',
      data: { commandId: `command-${id}`, kind },
    },
  ]) {
    state = applyProjectionEvent(state, event)
  }
  sessionObject.projectionState = state
}

async function setup(initial = {}) {
  const settings = {
    defaultLanguage: initial.defaultLanguage ?? 'Chinese',
    includeSubagents: initial.includeSubagents ?? true,
  }
  const config = {
    defaultLanguage: { get: () => settings.defaultLanguage },
    includeSubagents: { get: () => settings.includeSubagents },
  }
  let section
  let projection
  const commandHandlers = new Map()
  const sessionObjects = new Map()
  const ownerFiber = { name: 'plugin fiber' }
  let configuredPolicy

  const handle = {
    stateOf(current) {
      current.projectionState ??= initialProjectionState()
      return current.projectionState
    },
  }

  const ctx = {
    fiber: ownerFiber,
    effect(callback) {
      return callback()
    },
    systemPrompt: {
      getSectionOrder(name) {
        assert.equal(name, 'PLAN_POLICY')
        return 500
      },
      section(definition) {
        section = definition
        return () => {}
      },
    },
    sessionProjections: {
      async register(definition) {
        projection = definition
        return handle
      },
    },
    sessions: {
      get(id) {
        return sessionObjects.get(id)
      },
    },
    inject(dependencies, callback) {
      if (dependencies.includes('commands')) {
        callback({
          effect: fn => fn(),
          commands: {
            register(definition) {
              commandHandlers.set(definition.name, definition.handler)
              return () => {}
            },
          },
        })
      }
      if (dependencies.includes('settings')) {
        callback({
          effect: fn => fn(),
          settings: {
            configure(policy, owner) {
              assert.equal(owner, ownerFiber)
              configuredPolicy = policy
              return () => {}
            },
          },
        })
      }
    },
  }

  await apply(ctx, config)

  return {
    ctx,
    settings,
    section,
    projection,
    commandHandlers,
    sessionObjects,
    configuredPolicy,
    policyText(current) {
      return section.text({ session: current })
    },
  }
}

test('Config declares editable fields with the agreed defaults', () => {
  const parsed = Config({})
  assert.equal(parsed.defaultLanguage.get(), '')
  assert.equal(parsed.includeSubagents.get(), true)
})

test('the Host plugin registers one projection, policy section, command, and settings policy', async () => {
  const harness = await setup()
  assert.equal(harness.projection.key, 'replyLanguage')
  assert.equal(harness.projection.stateVersion, 1)
  assert.deepEqual(harness.projection.init(), initialProjectionState())
  assert.equal(harness.projection.apply, applyProjectionEvent)
  assert.equal(harness.section.name, 'reply-language:policy')
  assert.equal(harness.section.order, 450)
  assert.equal(harness.section.replacement, 'The reply-language preference changed. Apply the current preference below.')
  assert.equal(harness.section.retirement, 'The reply-language preference no longer applies.')
  assert.equal(harness.configuredPolicy.auto, false)
  assert.equal(harness.commandHandlers.size, 1)
  assert.equal(harness.projection.wire.view(initialProjectionState()).override, null)
})

test('the global default applies to a main conversation without an override', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese' })
  const root = session('root')
  assert.match(harness.policyText(root), /"Chinese"/)

  harness.settings.defaultLanguage = ''
  assert.match(harness.policyText(root), /Automatic/)
})

test('a settled successful override wins over the global default', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese' })
  const root = session('root')
  appendCommand(root, 1, 'fixed French')
  assert.match(harness.policyText(root), /"French"/)
  assert.doesNotMatch(harness.policyText(root), /"Chinese"/)

  appendCommand(root, 2, 'automatic')
  assert.match(harness.policyText(root), /Automatic/)
})

test('an error result leaves the previous preference in force', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese' })
  const root = session('root')
  appendCommand(root, 1, 'fixed French')
  appendCommand(root, 2, 'fixed Spanish', 'error')
  assert.match(harness.policyText(root), /"French"/)
})

test('the command handler validates input and reports success', async () => {
  const harness = await setup()
  const handler = harness.commandHandlers.get(COMMAND_NAME)
  assert.deepEqual(handler({ rawInput: ' fixed Japanese ' }), {
    kind: 'success',
    text: 'Reply language is now fixed to Japanese.',
  })
  assert.deepEqual(handler({ rawInput: 'default' }), {
    kind: 'success',
    text: 'Reply language now uses the global default.',
  })
  assert.equal(handler({ rawInput: 'fixed' }).kind, 'error')
})

test('subagents follow the nearest ancestor override while inclusion is on', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese', includeSubagents: true })
  const root = session('root')
  const child = session('child', { origin: 'subagent', parentSession: 'root' })
  harness.sessionObjects.set('root', root)
  appendCommand(root, 1, 'fixed English')
  assert.match(harness.policyText(child), /"English"/)

  appendCommand(child, 2, 'fixed Japanese')
  assert.match(harness.policyText(child), /"Japanese"/)
})

test('subagents fall back to the global default when no ancestor has an override', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese', includeSubagents: true })
  harness.sessionObjects.set('root', session('root'))
  const child = session('child', { origin: 'subagent', parentSession: 'root' })
  assert.match(harness.policyText(child), /"Chinese"/)
})

test('the global subagent switch removes all guidance from subagents only', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese', includeSubagents: false })
  harness.sessionObjects.set('root', session('root'))
  const child = session('child', { origin: 'subagent', parentSession: 'root' })
  appendCommand(child, 1, 'fixed Japanese')
  assert.equal(harness.policyText(child), '')
  assert.match(harness.policyText(session('ordinary')), /"Chinese"/)
})

test('a missing parent falls back to the global default without failing assembly', async () => {
  const harness = await setup({ defaultLanguage: 'Chinese', includeSubagents: true })
  const child = session('child', { origin: 'subagent', parentSession: 'missing' })
  assert.match(harness.policyText(child), /"Chinese"/)
})

test('prompt assembly without a session receives no guidance', async () => {
  const harness = await setup()
  assert.equal(harness.section.text({}), '')
})
