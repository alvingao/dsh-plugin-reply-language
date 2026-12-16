/** Web client: conversation selector and the Reply language settings page. */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  commandLine,
  defaultPreference,
  normalizeLanguage,
} from '../core.js'
import { en, LANGUAGE_KEYS, NS, zh } from './locales.js'
import { CSS } from './styles.js'

const ENTRY_ID = 'reply-language'
const SETTINGS_SECTION_ID = 'reply-language'

export const inject = ['slots', 'locale', 'remote', 'remote.commands', 'configForms']

function useFormSnapshot(form) {
  const subscribe = useCallback(listener => form.subscribe(listener), [form])
  const getSnapshot = useCallback(() => form.getSnapshot(), [form])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

function reactId(prefix) {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/gu, '')}`
}

function preferenceLabel(preference, t) {
  return preference.mode === 'automatic' ? t('mode.automatic') : preference.language
}

function draftFromValues(value) {
  const normalized = normalizeLanguage(value?.defaultLanguage)
  return {
    mode: normalized === null ? 'automatic' : 'fixed',
    language: normalized ?? '',
    includeSubagents: value?.includeSubagents !== false,
  }
}

function sameDraft(left, right) {
  return left.mode === right.mode
    && left.includeSubagents === right.includeSubagents
    && (left.mode === 'fixed' ? left.language === right.language : true)
}

function GlobeIcon() {
  return (
    <svg className="rl-chip-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M2.3 8h11.4M8 2c1.6 1.6 2.4 3.6 2.4 6S9.6 12.4 8 14C6.4 12.4 5.6 10.4 5.6 8S6.4 3.6 8 2Z"
        stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Radio choices shared by the conversation dialog and the settings page.
 */
function LanguageOptions({
  mode,
  language,
  onModeChange,
  onLanguageChange,
  t,
  allowDefault,
  defaultLabel,
  disabled,
  idPrefix,
  errorId,
  invalid,
  languageInputRef,
}) {
  const listId = `${idPrefix}-languages`
  const name = `${idPrefix}-mode`
  const languages = LANGUAGE_KEYS.map(key => t(key))
  const selectFromCard = (value) => (event) => {
    if (disabled || event.target.closest('input, label, button, a')) return
    onModeChange(value)
  }

  return (
    <div className="rl-choices">
      {allowDefault ? (
        <div
          className={`rl-choice${mode === 'default' ? ' rl-choice-selected' : ''}`}
          data-disabled={disabled ? 'true' : undefined}
          onClick={selectFromCard('default')}
        >
          <input
            id={`${idPrefix}-default`}
            type="radio"
            name={name}
            value="default"
            checked={mode === 'default'}
            disabled={disabled}
            aria-describedby={`${idPrefix}-default-hint ${idPrefix}-default-current`}
            onChange={() => onModeChange('default')}
          />
          <div className="rl-choice-body">
            <label className="rl-choice-title" htmlFor={`${idPrefix}-default`}>{t('mode.default')}</label>
            <p className="rl-choice-note" id={`${idPrefix}-default-hint`}>{t('mode.defaultHint')}</p>
            <p className="rl-inline-value" id={`${idPrefix}-default-current`}>
              {t('mode.defaultCurrent')} <strong>{defaultLabel}</strong>
            </p>
          </div>
        </div>
      ) : null}

      <div
        className={`rl-choice${mode === 'automatic' ? ' rl-choice-selected' : ''}`}
        data-disabled={disabled ? 'true' : undefined}
        onClick={selectFromCard('automatic')}
      >
        <input
          id={`${idPrefix}-automatic`}
          type="radio"
          name={name}
          value="automatic"
          checked={mode === 'automatic'}
          disabled={disabled}
          aria-describedby={`${idPrefix}-automatic-hint`}
          onChange={() => onModeChange('automatic')}
        />
        <div className="rl-choice-body">
          <label className="rl-choice-title" htmlFor={`${idPrefix}-automatic`}>{t('mode.automatic')}</label>
          <p className="rl-choice-note" id={`${idPrefix}-automatic-hint`}>{t('mode.automaticHint')}</p>
        </div>
      </div>

      <div
        className={`rl-choice${mode === 'fixed' ? ' rl-choice-selected' : ''}`}
        data-disabled={disabled ? 'true' : undefined}
        onClick={selectFromCard('fixed')}
      >
        <input
          id={`${idPrefix}-fixed`}
          type="radio"
          name={name}
          value="fixed"
          checked={mode === 'fixed'}
          disabled={disabled}
          aria-describedby={`${idPrefix}-fixed-hint`}
          onChange={() => onModeChange('fixed')}
        />
        <div className="rl-choice-body">
          <label className="rl-choice-title" htmlFor={`${idPrefix}-fixed`}>{t('mode.fixed')}</label>
          <p className="rl-choice-note" id={`${idPrefix}-fixed-hint`}>{t('mode.fixedHint')}</p>
          {mode === 'fixed' ? (
            <div className="rl-language-field">
              <label className="rl-small-label" htmlFor={`${idPrefix}-language`}>{t('mode.fixedLabel')}</label>
              <input
                id={`${idPrefix}-language`}
                className="rl-input"
                type="text"
                value={language}
                maxLength={80}
                list={listId}
                placeholder={t('mode.fixedPlaceholder')}
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                ref={languageInputRef}
                aria-invalid={invalid ? 'true' : undefined}
                aria-describedby={`${idPrefix}-fixed-hint${errorId === undefined ? '' : ` ${errorId}`}`}
                onChange={event => onLanguageChange(event.target.value)}
              />
              <datalist id={listId}>
                {languages.map(item => <option key={item} value={item} />)}
              </datalist>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * Native modal dialog for the conversation-level override.
 */
function ConversationLanguageDialog({
  open,
  onClose,
  currentOverride,
  defaultLabel,
  onApply,
  t,
}) {
  const dialogRef = useRef(null)
  const titleId = reactId('rl-dialog-title')
  const descId = reactId('rl-dialog-desc')
  const fieldId = reactId('rl-dialog-fields')
  const errorId = reactId('rl-dialog-error')
  const languageInputRef = useRef(null)
  const [mode, setMode] = useState('default')
  const [language, setLanguage] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [fieldError, setFieldError] = useState(false)

  useEffect(() => {
    if (!open) return
    setMode(currentOverride === null ? 'default' : currentOverride.mode)
    setLanguage(currentOverride?.mode === 'fixed' ? currentOverride.language : '')
    setError(null)
    setFieldError(false)
    setSaving(false)
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) return
    if (open) {
      if (!dialog.open) dialog.showModal()
    } else if (dialog.open) {
      dialog.close()
    }
  }, [open])

  const close = () => {
    if (!saving) onClose()
  }

  const changeMode = (next) => {
    setMode(next)
    setError(null)
    setFieldError(false)
  }

  const changeLanguage = (next) => {
    setLanguage(next)
    setError(null)
    setFieldError(false)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (saving) return

    let preference
    if (mode === 'default') {
      preference = null
    } else if (mode === 'automatic') {
      preference = { mode: 'automatic' }
    } else {
      const clean = normalizeLanguage(language)
      if (clean === null) {
        setError(t('mode.fixedRequired'))
        setFieldError(true)
        languageInputRef.current?.focus()
        return
      }
      preference = { mode: 'fixed', language: clean }
    }

    setSaving(true)
    setError(null)
    setFieldError(false)
    let failure
    try {
      failure = await onApply(preference)
    } catch {
      failure = t('dialog.error.generic')
    }
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className="rl-dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <form className="rl-dialog-form" onSubmit={submit} noValidate>
        <div className="rl-dialog-head">
          <div>
            <h2 className="rl-dialog-title" id={titleId}>{t('dialog.title')}</h2>
            <p className="rl-dialog-desc" id={descId}>{t('dialog.description')}</p>
          </div>
          <button
            type="button"
            className="rl-icon-button"
            aria-label={t('dialog.close')}
            disabled={saving}
            onClick={close}
          >
            ×
          </button>
        </div>

        <LanguageOptions
          mode={mode}
          language={language}
          onModeChange={changeMode}
          onLanguageChange={changeLanguage}
          t={t}
          allowDefault
          defaultLabel={defaultLabel}
          disabled={saving}
          idPrefix={fieldId}
          errorId={fieldError ? errorId : undefined}
          invalid={fieldError}
          languageInputRef={languageInputRef}
        />
        <p className="rl-dialog-scope">{t('dialog.scope')}</p>
        {error !== null ? <p className="rl-error" id={errorId} role="alert">{error}</p> : null}

        <div className="rl-dialog-footer">
          <button type="button" className="rl-button" disabled={saving} onClick={close}>
            {t('dialog.cancel')}
          </button>
          <button type="submit" className="rl-button rl-button-primary" disabled={saving}>
            {saving ? t('dialog.saving') : t('dialog.save')}
          </button>
        </div>
      </form>
    </dialog>
  )
}

/**
 * Compact composer control. A visible badge marks the setting source.
 */
export function ReplyLanguageControl({ useProjection, t, execute, form }) {
  const projected = useProjection('replyLanguage')
  const config = useFormSnapshot(form)
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (announcement === '') return
    const timer = setTimeout(() => setAnnouncement(''), 4000)
    return () => clearTimeout(timer)
  }, [announcement])

  if (projected === undefined) return null
  const override = projected.override ?? null
  const defaultLoading = config.status === 'loading'
  const configReady = config.status === 'ready' && config.value !== undefined && config.value !== null
  const configuredDefault = configReady ? defaultPreference(config.value.defaultLanguage) : null
  const displayedDefault = defaultLoading
    ? t('selector.loading')
    : configuredDefault !== null
      ? preferenceLabel(configuredDefault, t)
      : t('selector.unavailable')
  const currentLabel = override !== null ? preferenceLabel(override, t) : displayedDefault
  const marker = override === null ? t('selector.defaultMarker') : t('selector.overrideMarker')

  const apply = async (preference) => {
    setAnnouncement('')
    try {
      const result = await execute(commandLine(preference))
      if (!result?.ok) {
        const code = result?.error?.code
        return t('dialog.error.generic') + (code ? ` (${code})` : '')
      }
      if (result.value === undefined) return t('dialog.error.unavailable')
      if (result.value.result?.kind !== 'success') {
        return result.value.result?.text ?? t('dialog.error.generic')
      }
      setAnnouncement(t('selector.saved'))
      return null
    } catch {
      return t('dialog.error.generic')
    }
  }

  return (
    <>
      <style>{CSS}</style>
      <button
        type="button"
        className="rl-chip"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t('selector.aria')}: ${currentLabel} (${marker})`}
        title={`${t('selector.aria')}: ${currentLabel} (${marker}). ${t('selector.hint')}`}
        onClick={() => setOpen(true)}
      >
        <GlobeIcon />
        <span className="rl-chip-text">{currentLabel}</span>
        <span className={`rl-chip-badge${override === null ? '' : ' rl-chip-badge-override'}`}>
          {override === null ? t('selector.defaultShort') : t('selector.overrideShort')}
        </span>
      </button>
      <span className="rl-sr-only" role="status" aria-live="polite">{announcement}</span>
      <ConversationLanguageDialog
        open={open}
        onClose={() => setOpen(false)}
        currentOverride={override}
        defaultLabel={displayedDefault}
        onApply={apply}
        t={t}
      />
    </>
  )
}

/**
 * Global settings page for the default language and subagent coverage.
 */
export function ReplyLanguageSettings({ t, form }) {
  const snapshot = useFormSnapshot(form)
  const savedValue = snapshot.status === 'ready' && snapshot.value !== undefined && snapshot.value !== null
    ? snapshot.value
    : null
  const [editedDraft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const titleId = reactId('rl-settings-title')
  const fieldId = reactId('rl-settings-fields')
  const subagentsId = reactId('rl-settings-subagents')

  const baseline = savedValue !== null ? draftFromValues(savedValue) : null
  const draft = snapshot.status === 'ready' ? editedDraft ?? baseline : null
  const editable = snapshot.status === 'ready' && snapshot.writable === true && draft !== null
  const dirty = editedDraft !== null && baseline !== null && !sameDraft(editedDraft, baseline)

  const change = (next) => {
    setDraft(next)
    setNotice(null)
  }

  const discard = () => {
    if (baseline !== null) setDraft({ ...baseline })
    setNotice(null)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (draft === null || !editable || saving) return

    let language = ''
    if (draft.mode === 'fixed') {
      const clean = normalizeLanguage(draft.language)
      if (clean === null) {
        setNotice({ kind: 'error', text: t('mode.fixedRequired') })
        return
      }
      language = clean
    }

    setSaving(true)
    setNotice(null)
    try {
      const accepted = await form.mutate([
        { op: 'set', path: ['defaultLanguage'], value: language },
        { op: 'set', path: ['includeSubagents'], value: draft.includeSubagents },
      ])
      if (!accepted) {
        setNotice({ kind: 'error', text: t('settings.error') })
        return
      }
      setDraft(null)
      setNotice({ kind: 'success', text: t('settings.saved') })
    } catch {
      setNotice({ kind: 'error', text: t('settings.error') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rl-settings" aria-labelledby={titleId}>
      <style>{CSS}</style>
      <header className="rl-settings-head">
        <h2 className="rl-settings-title" id={titleId}>{t('settings.title')}</h2>
        <p className="rl-settings-intro">{t('settings.intro')}</p>
      </header>

      {snapshot.status === 'unavailable' || (snapshot.status === 'ready' && savedValue === null)
        ? <p className="rl-error" role="alert">{t('settings.unavailable')}</p>
        : null}
      {snapshot.status === 'loading' && draft === null
        ? <p className="rl-settings-message" role="status">{t('settings.loading')}</p>
        : null}

      {draft !== null ? (
        <form className="rl-settings-form" onSubmit={submit} noValidate>
          <div className="rl-card">
            <fieldset className="rl-fieldset" disabled={!editable || saving}>
              <legend>{t('settings.defaultLegend')}</legend>
              <p className="rl-fieldset-hint">{t('settings.defaultHint')}</p>
              <LanguageOptions
                mode={draft.mode}
                language={draft.language}
                onModeChange={mode => change({ ...draft, mode })}
                onLanguageChange={language => change({ ...draft, language })}
                t={t}
                allowDefault={false}
                disabled={!editable || saving}
                idPrefix={fieldId}
              />
            </fieldset>

            <hr className="rl-divider" />

            <label className="rl-check-row" htmlFor={subagentsId}>
              <input
                id={subagentsId}
                type="checkbox"
                checked={draft.includeSubagents}
                disabled={!editable || saving}
                onChange={event => change({ ...draft, includeSubagents: event.target.checked })}
              />
              <span className="rl-check-body">
                <span className="rl-check-title">{t('settings.subagentsLabel')}</span>
                <span className="rl-choice-note">{t('settings.subagentsHint')}</span>
              </span>
            </label>

            <p className="rl-settings-scope">{t('settings.scope')}</p>
          </div>

          {!snapshot.writable ? <p className="rl-settings-message">{t('settings.readonly')}</p> : null}

          <div className="rl-actions">
            <button
              type="submit"
              className="rl-button rl-button-primary"
              disabled={!editable || saving || !dirty}
            >
              {saving ? t('settings.saving') : t('settings.save')}
            </button>
            {dirty ? (
              <button type="button" className="rl-button" disabled={saving} onClick={discard}>
                {t('settings.discard')}
              </button>
            ) : null}
            {notice !== null ? (
              <span
                className={`rl-notice rl-notice-${notice.kind}`}
                role={notice.kind === 'error' ? 'alert' : 'status'}
              >
                {notice.text}
              </span>
            ) : null}
          </div>
          <p className="rl-settings-message">{t('settings.conversationHint')}</p>
        </form>
      ) : null}
    </section>
  )
}

function HiddenCommand() {
  return null
}

/**
 * Mount the conversation selector, settings page, and command-row suppressor.
 *
 * @param {any} ctx Client plugin context.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'reply-language: dictionaries')
  const t = ctx.locale.bind(NS)
  const form = ctx.configForms.get(ENTRY_ID)

  ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
    name: 'conversation.input.left',
    id: 'reply-language',
    order: 15,
    locale: NS,
    inject: sessionId => ({
      form,
      execute: line => ctx.remote.commands.execute(sessionId, line, []),
    }),
  }, ReplyLanguageControl))

  // The internal command is a Host entry point, not a chat feature. Its
  // successful state change is visible in the selector and settings page.
  ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({
    name: 'conversation.chat.commandview',
    key: 'reply-language',
    locale: NS,
  }, HiddenCommand))

  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SETTINGS_SECTION_ID,
    order: 35,
    label: () => t('settings.nav'),
    locale: NS,
    inject: () => ({ form }),
  }, ReplyLanguageSettings))
}
