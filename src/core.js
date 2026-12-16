/**
 * Pure reply-language rules shared by the Host plugin and the Web client.
 *
 * This module has no runtime dependencies. It holds the command grammar,
 * session projection reducer, setting resolution, and model guidance text.
 */

export const COMMAND_NAME = 'reply-language'
export const MAX_LANGUAGE_LENGTH = 80

const INVALID_LANGUAGE_CHARACTER = /[\u0000-\u001f\u007f]/u
const AUTOMATIC = Object.freeze({ mode: 'automatic' })

/**
 * Normalize a language name or tag for storage and prompt use.
 *
 * @param {unknown} value Raw language value.
 * @returns {string | null} A clean value, or null when the value cannot be used.
 */
export function normalizeLanguage(value) {
  if (typeof value !== 'string' || INVALID_LANGUAGE_CHARACTER.test(value)) return null
  const cleaned = value.trim().replace(/\s+/gu, ' ')
  if (cleaned === '' || [...cleaned].length > MAX_LANGUAGE_LENGTH) return null
  return cleaned
}

/**
 * Convert the global language string into a preference.
 *
 * @param {unknown} value Stored global language. An empty value selects Automatic.
 * @returns {{ mode: 'automatic' } | { mode: 'fixed', language: string }} The preference.
 */
export function defaultPreference(value) {
  const language = normalizeLanguage(value)
  return language === null ? AUTOMATIC : { mode: 'fixed', language }
}

/**
 * Parse the arguments of the internal conversation command.
 *
 * @param {unknown} rawInput Text after the command name.
 * @returns {{ ok: true, value: null | { mode: 'automatic' } | { mode: 'fixed', language: string } } | { ok: false, error: string }} The parse result.
 */
export function parseCommandArgs(rawInput) {
  const input = typeof rawInput === 'string' ? rawInput.trim() : ''
  if (input === '') {
    return {
      ok: false,
      error: 'Use /reply-language default, /reply-language automatic, or /reply-language fixed <language>.',
    }
  }

  const match = /^(\S+)(?:\s+([\s\S]*))?$/u.exec(input)
  const action = match?.[1]?.toLowerCase()
  const rest = match?.[2]

  if (action === 'default' || action === 'automatic') {
    if (rest !== undefined) {
      return { ok: false, error: `The ${action} action does not take a value.` }
    }
    return { ok: true, value: action === 'default' ? null : AUTOMATIC }
  }

  if (action === 'fixed') {
    const language = normalizeLanguage(rest)
    if (language === null) {
      return {
        ok: false,
        error: `Provide a language name or tag with 1-${MAX_LANGUAGE_LENGTH} characters and no line breaks.`,
      }
    }
    return { ok: true, value: { mode: 'fixed', language } }
  }

  return {
    ok: false,
    error: 'Unknown reply-language action. Use default, automatic, or fixed <language>.',
  }
}

/**
 * Create the complete command line used by the conversation control.
 *
 * @param {null | { mode: 'automatic' } | { mode: 'fixed', language: string }} preference The selected override.
 * @returns {string} The command line.
 */
export function commandLine(preference) {
  if (preference === null) return `/${COMMAND_NAME} default`
  if (preference.mode === 'automatic') return `/${COMMAND_NAME} automatic`
  return `/${COMMAND_NAME} fixed ${preference.language}`
}

/**
 * Describe a successful conversation-command result.
 *
 * @param {null | { mode: 'automatic' } | { mode: 'fixed', language: string }} preference The selected override.
 * @returns {string} A short result summary.
 */
export function successMessage(preference) {
  if (preference === null) return 'Reply language now uses the global default.'
  if (preference.mode === 'automatic') return 'Reply language now follows the latest user message.'
  return `Reply language is now fixed to ${preference.language}.`
}

/**
 * Initialize the per-session projection state.
 *
 * @returns {{ override: null | { mode: 'automatic' } | { mode: 'fixed', language: string }, pending: Array<{ commandId: string, args: string }> }} Initial state.
 */
export function initialProjectionState() {
  return { override: null, pending: [] }
}

/**
 * Fold one committed session event into the reply-language projection.
 *
 * Only successful calls of the internal command change the override. The
 * command lifecycle is already part of the session format, so this state is
 * durable, forkable, and rebuildable without a new session event type.
 *
 * @param {{ override: null | { mode: 'automatic' } | { mode: 'fixed', language: string }, pending: Array<{ commandId: string, args: string }> }} state Current state.
 * @param {{ type: string, data: any }} event Committed session event.
 * @returns {typeof state} The next state, or the same reference when unchanged.
 */
export function applyProjectionEvent(state, event) {
  if (event.type === 'command/run' && event.data?.name === COMMAND_NAME) {
    return {
      override: state.override,
      pending: [
        ...state.pending,
        {
          commandId: String(event.data.commandId),
          args: typeof event.data.args === 'string' ? event.data.args : '',
        },
      ],
    }
  }

  if (event.type !== 'command/done') return state
  const index = state.pending.findIndex(entry => entry.commandId === String(event.data?.commandId))
  if (index < 0) return state

  const entry = state.pending[index]
  const pending = state.pending.filter((_, candidate) => candidate !== index)
  if (event.data?.kind !== 'success') return { override: state.override, pending }

  const parsed = parseCommandArgs(entry.args)
  return parsed.ok
    ? { override: parsed.value, pending }
    : { override: state.override, pending }
}

/**
 * Project the internal state to the client-visible value.
 *
 * @param {{ override: null | { mode: 'automatic' } | { mode: 'fixed', language: string }, pending: Array<{ commandId: string, args: string }> }} state Projection state.
 * @returns {{ override: null | { mode: 'automatic' } | { mode: 'fixed', language: string } }} Client view.
 */
export function projectionView(state) {
  return { override: state.override }
}

/**
 * Resolve a session override against the global default.
 *
 * @param {null | { mode: 'automatic' } | { mode: 'fixed', language: string }} override Conversation override.
 * @param {unknown} defaultLanguage Global default value.
 * @returns {{ mode: 'automatic' } | { mode: 'fixed', language: string }} The effective preference.
 */
export function resolvePreference(override, defaultLanguage) {
  return override ?? defaultPreference(defaultLanguage)
}

/**
 * Build the system-prompt guidance for one effective preference.
 *
 * @param {null | { mode: 'automatic' } | { mode: 'fixed', language: string }} preference Effective preference; null means no guidance.
 * @returns {string} The guidance section text.
 */
export function buildPolicyText(preference) {
  if (preference === null) return ''

  const lead = preference.mode === 'fixed'
    ? [
      'The user saved this preference for the conversation: ' + JSON.stringify(preference.language) + '.',
      'Use ' + JSON.stringify(preference.language) + ' for natural-language prose in replies, explanations, summaries, questions, and progress updates.',
      'The user can make an explicit request for another reply language in the current message. Follow that request for that reply. That request does not change the saved preference.',
    ].join('\n')
    : [
      'The user saved this preference for the conversation: Automatic.',
      'Use the primary natural language of the latest user message for natural-language prose in replies, explanations, summaries, questions, and progress updates.',
      'If that message asks explicitly for a different reply language, follow that request.',
      'If the latest message has no clear primary natural language, continue in the language of your previous reply.',
    ].join('\n')

  return [
    'Reply-language preference',
    '',
    lead,
    '',
    'This preference does not cover code, code comments, commit messages, or pull request descriptions. Do not translate identifiers, commands, URLs, or quoted source text. Keep technical terms accurate. Reasoning text and tool arguments are outside this preference.',
  ].join('\n')
}
