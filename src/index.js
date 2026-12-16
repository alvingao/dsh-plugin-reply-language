/**
 * Host plugin: durable reply-language preferences and prompt guidance.
 *
 * Global settings live in this plugin's profile configuration. A conversation
 * override lives in its session log through the existing command lifecycle.
 * The model sees one derived system-prompt section.
 */

import Schema from '@deepseek-ai/schemastery'
import { z } from 'zod'
import {
  COMMAND_NAME,
  applyProjectionEvent,
  buildPolicyText,
  defaultPreference,
  initialProjectionState,
  normalizeLanguage,
  parseCommandArgs,
  projectionView,
  successMessage,
} from './core.js'

const projectionKey = 'replyLanguage'
const sectionName = 'reply-language:policy'

const overrideSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('automatic') }).strict(),
  z.object({ mode: z.literal('fixed'), language: z.string() }).strict(),
])

const projectionStateSchema = z.object({
  override: overrideSchema.nullable(),
  pending: z.array(z.object({
    commandId: z.string(),
    args: z.string(),
  }).strict()),
}).strict()

const projectionViewSchema = z.object({
  override: overrideSchema.nullable(),
}).strict()

export const Config = Schema.object({
  defaultLanguage: Schema.string()
    .default('')
    .description('Default reply language. Leave empty for Automatic.')
    .volatile(),
  includeSubagents: Schema.boolean()
    .default(true)
    .description('Apply the active reply-language preference to subagents.')
    .volatile(),
})

export const inject = ['systemPrompt', 'sessionProjections', 'sessions']

/**
 * Read a field that can be a plain value or a volatile Cordis reference.
 *
 * @param {Record<string, any> | undefined} config Plugin configuration.
 * @param {string} key Field name.
 * @param {any} fallback Value to use when the field is absent.
 * @returns {any} The current value.
 */
function readConfig(config, key, fallback) {
  const raw = config?.[key]
  try {
    const value = raw !== null && typeof raw?.get === 'function' ? raw.get() : raw
    return value ?? fallback
  } catch {
    return fallback
  }
}

/**
 * Register the Host plugin.
 *
 * @param {any} ctx Cordis plugin context.
 * @param {Record<string, any> | undefined} config Parsed plugin configuration.
 */
export async function apply(ctx, config = {}) {
  const globalDefault = () => normalizeLanguage(readConfig(config, 'defaultLanguage', ''))
  const includesSubagents = () => readConfig(config, 'includeSubagents', true) !== false

  const handle = await ctx.sessionProjections.register({
    key: projectionKey,
    stateVersion: 1,
    stateSchema: projectionStateSchema,
    init: initialProjectionState,
    apply: applyProjectionEvent,
    wire: {
      viewSchema: projectionViewSchema,
      view: projectionView,
    },
  })

  /**
   * Find a reply-language override on the nearest live ancestor.
   *
   * @param {any} session Current subagent session.
   * @returns {null | { mode: 'automatic' } | { mode: 'fixed', language: string } | undefined} An override, or undefined.
   */
  function inheritedOverride(session) {
    const visited = new Set([session.id])
    let parentId = session.header?.parentSession
    while (parentId !== undefined && !visited.has(parentId)) {
      visited.add(parentId)
      const parent = ctx.sessions.get(parentId)
      if (parent === undefined) return undefined
      try {
        const override = handle.stateOf(parent).override
        if (override !== null) return override
      } catch {
        // A partially available parent cannot supply a preference.
      }
      parentId = parent.header?.parentSession
    }
    return undefined
  }

  /**
   * Resolve the effective preference for one visible prompt.
   *
   * @param {any} context Prompt assembly context.
   * @returns {null | { mode: 'automatic' } | { mode: 'fixed', language: string }} Effective preference.
   */
  function effectivePreference(context) {
    const session = context.session
    if (session === undefined) return null

    const isSubagent = session.header?.origin === 'subagent'
    if (isSubagent && !includesSubagents()) return null

    const ownOverride = handle.stateOf(session).override
    if (ownOverride !== null) return ownOverride
    if (isSubagent) {
      const parentOverride = inheritedOverride(session)
      if (parentOverride !== undefined) return parentOverride
    }
    return defaultPreference(globalDefault())
  }

  ctx.effect(() => ctx.systemPrompt.section({
    name: sectionName,
    order: ctx.systemPrompt.getSectionOrder('PLAN_POLICY') - 50,
    text: context => buildPolicyText(effectivePreference(context)),
    replacement: 'The reply-language preference changed. Apply the current preference below.',
    retirement: 'The reply-language preference no longer applies.',
  }), 'reply-language: policy section')

  // The Web control uses this command as its Host entry point. It is also
  // valid input from a composer, although it is not part of the documented UI.
  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.effect(() => commandCtx.commands.register({
      name: COMMAND_NAME,
      description: 'Set the reply language for this conversation',
      input: { hint: 'automatic | default | fixed <language>' },
      handler: ({ rawInput }) => {
        const parsed = parseCommandArgs(rawInput)
        if (!parsed.ok) return { kind: 'error', text: parsed.error }
        return { kind: 'success', text: successMessage(parsed.value) }
      },
    }), 'reply-language: conversation command')
  })

  // The plugin ships its own settings page. Suppress the generic form.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'reply-language: settings page policy')
  })
}
