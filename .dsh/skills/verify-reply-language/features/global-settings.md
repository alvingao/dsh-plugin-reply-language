# Global reply-language settings

Global reply-language settings select the fallback language preference for assistant replies and progress updates in conversations without an override. The page also controls whether subagents receive the active preference. Both fields save in one update.

## Sub-features

- `settings-automatic` selects Automatic for conversations without an override.
- `settings-fixed` accepts a free-text language name or tag; the suggestions are optional.
- `settings-subagents` toggles Include subagents for all subagents.
- `settings-save` saves both fields and shows `Saved.`.
- `settings-validate` rejects a blank fixed language and clears the error after an edit.
- `settings-discard` restores the last saved values.
- `settings-reload` keeps both fields after a page reload.

## How to get to it (user POV)

- Open the account menu in the sidebar.
- Choose Settings.
- Choose Reply language in the settings navigation.
- Use Save, Discard changes, or Escape from that page.

## Driving it with verify.mjs

Preconditions:

- The run is fresh and `node "$VERIFY" doctor` exits `0`.
- The baseline settings are Automatic and Include subagents is on.

- **Open the page.** Run `node "$VERIFY" click --role button --name "Account menu"`, `node "$VERIFY" click --role menuitem --name "Settings"`, and `node "$VERIFY" click --role button --name "Reply language"`. Take `node "$VERIFY" snapshot --name settings-baseline`. The snapshot has heading `Reply language`, radio `Automatic`, radio `Specific language`, and a disabled `Save` button.
- **Save a fixed default.** Run `node "$VERIFY" click --role radio --name "Specific language"`, `node "$VERIFY" fill --role combobox --name "Language" --value "French"`, `node "$VERIFY" click --role button --name "Save"`, and `node "$VERIFY" expect-text --text "Saved."`. A screenshot shows French and `Saved.`. Run `node "$VERIFY" inspect`. The saved profile has `defaultLanguage: French` and `includeSubagents: true`.
- **Check the composer and Escape.** Run `node "$VERIFY" press --key Escape`, `node "$VERIFY" expect-aria --role dialog --name "Settings" --not`, and `node "$VERIFY" expect-aria --role button --name-contains "Reply language: French (global default)"`. The Settings dialog closes and the composer shows French with Default.
- **Reload.** Run `node "$VERIFY" reload` and `node "$VERIFY" expect-aria --role button --name-contains "Reply language: French (global default)"`. The same default remains after reload.
- **Validate and discard.** Reopen the page with the three clicks above. Run `node "$VERIFY" click --role radio --name "Specific language"`, `node "$VERIFY" fill --role combobox --name "Language" --value ""`, `node "$VERIFY" click --role button --name "Save"`, and `node "$VERIFY" expect-text --text "Enter a language name or tag."`. Then run `node "$VERIFY" fill --role combobox --name "Language" --value "Spanish"` and `node "$VERIFY" expect-text --text "Enter a language name or tag." --not`. The error clears. Run `node "$VERIFY" click --role button --name "Discard changes"`. A snapshot has the Language value French, and Save is disabled again.
- **Change subagent coverage.** Run `node "$VERIFY" click --role checkbox --name-contains "Include subagents"`, `node "$VERIFY" click --role button --name "Save"`, and `node "$VERIFY" expect-text --text "Saved."`. Run `node "$VERIFY" inspect`. The saved profile has `includeSubagents: false`, and `defaultLanguage` is still French. A screenshot shows the unchecked box and `Saved.`.

## Gotchas

- The Language input renders as `combobox`, not `textbox`, because it has a datalist.
- Save starts disabled. Select or edit a field before you click it.
- Discard changes appears only for a changed draft.
- The Include subagents checkbox name includes its helper sentence. Use `--name-contains "Include subagents"`.
- The account menu is the bottom sidebar control. Do not use the separate More menu.
- After Save, an existing conversation override still wins over this global default.
