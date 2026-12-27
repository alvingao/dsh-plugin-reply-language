# Conversation override

The composer control sets a reply-language preference for one conversation. A fixed language, Automatic, or the global default can apply. The control shows a visible Default or Override badge, and the value survives reload.

## Sub-features

- `override-open` opens a dialog from the control beside the composer.
- `override-initial` opens the dialog with the current preference selected.
- `override-fixed` saves a free-text language, trims it, collapses whitespace, and shows Override.
- `override-automatic` follows the primary language of the latest user message and shows Override.
- `override-clear` returns to the global default and shows Default.
- `override-validate` rejects a blank fixed language, sets invalid state, and clears the error on edit.
- `override-escape` closes the dialog without a change.
- `override-reload` keeps the saved value after reload.

## How to get to it (user POV)

- Use the globe control beside the message composer. Its visible badge says Default or Override.
- Choose Use global default, Automatic, or Specific language in the dialog.
- Enter a language name or tag for Specific language.
- Choose Save, Cancel, or Close, press Escape, or click outside the dialog. Only Save changes the preference.

## Driving it with verify.mjs

Preconditions:

- Finish [Global reply-language settings](global-settings.md) first. The global default is French, `Include subagents` is off, and Settings is closed.
- English and the light theme are active. No conversation override exists.

- **Open the dialog.** Run `node "$VERIFY" click --role button --name-contains "Reply language:"` and take a snapshot. The dialog is named `Reply language` and offers `Use global default`, `Automatic`, and `Specific language`. The composer button is `Reply language: French (global default)`.
- **Reject a blank fixed language.** Run `node "$VERIFY" click --role radio --name "Specific language"`, `node "$VERIFY" click --role button --name "Save"`, and `node "$VERIFY" expect-text --text "Enter a language name or tag."`. A snapshot has the Language combobox marked `invalid=true`.
- **Save a fixed language.** Run `node "$VERIFY" fill --role combobox --name "Language" --value "Japanese"` and `node "$VERIFY" expect-text --text "Enter a language name or tag." --not`. Save with `node "$VERIFY" click --role button --name "Save"`. Run `node "$VERIFY" expect-text --text "Reply language updated."` and `node "$VERIFY" expect-aria --role button --name-contains "Reply language: Japanese (conversation override)"`. Run `node "$VERIFY" inspect`. It reports the override as fixed Japanese. The session command events include successful `command/done` text `Reply language is now fixed to Japanese.`.
- **Reload the fixed value.** Run `node "$VERIFY" reload` and `node "$VERIFY" expect-aria --role button --name-contains "Reply language: Japanese (conversation override)"`. A screenshot shows Japanese with Override.
- **Switch to Automatic.** Run `node "$VERIFY" click --role button --name-contains "Reply language:"`, `node "$VERIFY" click --role radio --name "Automatic"`, and `node "$VERIFY" click --role button --name "Save"`. Expect `Reply language updated.` and the accessible name `Reply language: Automatic (conversation override)`. `inspect` reports override mode automatic. The successful command text is `Reply language now follows the latest user message.`.
- **Clear to the global default.** Run `node "$VERIFY" click --role button --name-contains "Reply language:"`, `node "$VERIFY" click --role radio --name "Use global default"`, and `node "$VERIFY" click --role button --name "Save"`. Expect `Reply language updated.` and the accessible name `Reply language: French (global default)`. `inspect` reports no override. The successful command text is `Reply language now uses the global default.`.
- **Cancel with Escape.** Run `node "$VERIFY" click --role button --name-contains "Reply language:"`, `node "$VERIFY" click --role radio --name "Automatic"`, and `node "$VERIFY" press --key Escape`. The dialog closes. The composer still shows `Reply language: French (global default)`, and `inspect` still reports no override.

## Gotchas

- The Language input has role `combobox`, not `textbox`, because it has a datalist.
- The input has `maxLength=80`. The message `Use 80 characters or fewer.` never shows. A value that bypasses the input gets the blank-language error.
- Save trims the language and collapses runs of whitespace. Pure whitespace is blank.
- While the global default loads, the control shows `Loading...`. Without a ready configuration it shows `Unavailable`. Wait for the language name before you assert.
- A failed command keeps the dialog open with `The reply language did not change. Try again.` The control does not change.
- Cancel, Close, Escape, and a backdrop click do not save. The dialog reopens from the current override.
- The fixed-language error uses the same text as the settings error: `Enter a language name or tag.`.
- The status `Reply language updated.` is screen-reader-only and clears after about four seconds. Assert it before reload.
- The first-use `Get started` dialog appears after a manual reload. Use `node "$VERIFY" reload`.
- Automatic is a saved override. Use global default is the clearing action.
- A global default change does not replace an existing override.
- `inspect.override` comes from successful session command events. The DSH projection cache field can lag.
- A one-off language request in a message is model guidance, not an override change. See [Model guidance](model-guidance.md).
