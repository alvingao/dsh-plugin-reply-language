# Reply language verification map

This directory is the maintained source for verifying the user-facing behavior of Reply language in DeepSeek Harness. Read this index first, then use the matching feature file as the recipe.

## Baseline preconditions

- Run from the repository root with `VERIFY="$PWD/.dsh/skills/verify-reply-language/scripts/verify.mjs"`.
- Use the DSH shell environment: `DSH_INSTALL_DIR` and `DSH_NODE_EXECUTABLE` must point to DSH `0.4.0-rc.1`.
- Run `node "$VERIFY" launch` for a fresh disposable run. Run `node "$VERIFY" doctor` and require exit code `0`.
- The baseline is a fresh DSH home, the `Default workspace`, English UI, light theme, global default `Automatic`, and `Include subagents` enabled. The conversation has no override.
- No provider account is configured. Do not sign in or send a message. The first-use `Get started` dialog appears after reload; `node "$VERIFY" reload` closes it.
- The seeded proof uses the default workspace under `/private/tmp/reply-language-verify-<run-id>/`. It never uses the real workspace or OS folder picker.
- Start each feature from this baseline unless its preconditions say otherwise. Run `node "$VERIFY" cleanup` after a failed attempt before you start again.

## Driving conventions

- Use accessible roles and names. `--name` is an exact match. `--name-contains` is a substring match.
- The `Language` input has role `combobox`, not `textbox`.
- Use `expect-aria` and `expect-text` for state checks. Do not rely on fixed sleeps.
- Use `snapshot` for the accessibility tree and visible text. Use `screenshot` for the visible surface.
- Use `inspect` after a save. Compare the saved profile fields and the successful session command events with the UI.
- Do not type the internal `/reply-language` command. The composer control calls it. The Web client hides its command rows.
- Use a new `launch` for a new baseline. Do not reuse a run after cleanup.
- `doctor` needs the conversation view. The Plugins view does not render the composer control. Run `node "$VERIFY" reload` before `doctor` from that view.

## Cross-cutting UI matrix

Check the main paths in English light first. Then switch the DSH UI to Simplified Chinese and the dark theme:

```sh
node "$VERIFY" click --role button --name "Account menu"
node "$VERIFY" click --role menuitem --name "Settings"
node "$VERIFY" click --role button --name "General"
node "$VERIFY" click --role button --name "English"
node "$VERIFY" click --role menuitem --name "中文"
node "$VERIFY" click --role button --name "深色"
node "$VERIFY" click --role button --name "回复语言"
```

The localized settings view must show heading `回复语言` and `全局默认`. After you press Escape, the composer control must have the visible label `回复语言: French (全局默认)`.

From the Chinese dark home, run these commands for Chinese light:

```sh
node "$VERIFY" click --role button --name "账号菜单"
node "$VERIFY" click --role menuitem --name "设置"
node "$VERIFY" click --role button --name "通用设置"
node "$VERIFY" click --role button --name "浅色"
node "$VERIFY" click --role button --name "回复语言"
```

From the Chinese light home, run these commands for English dark:

```sh
node "$VERIFY" click --role button --name "账号菜单"
node "$VERIFY" click --role menuitem --name "设置"
node "$VERIFY" click --role button --name "通用设置"
node "$VERIFY" click --role button --name "中文"
node "$VERIFY" click --role menuitem --name "English"
node "$VERIFY" click --role button --name "Dark"
node "$VERIFY" click --role button --name "Reply language"
```

The `proof` command runs all four language/theme combinations.

The labels `Account menu`, `Settings`, `General`, `English`, `Dark`, `账号菜单`, `设置`, `通用设置`, `中文`, `深色`, and `浅色` belong to the DSH Web host. This plugin does not define them. They were confirmed on DSH `0.4.0-rc.1`. Check them again after a DSH upgrade.

## Proof and skip reporting

- Record the feature ID, entry point, run ID, and artifacts with every report.
- Capture the action and the resulting state. Verify UI state and durable side effects.
- Treat an unmet precondition as a failed path. Record the attempted command and reason.
- Do not report a skipped path as verified through another path.
- The live model guidance path needs a provider. Mark it `precondition-blocked` and `unverified`; do not claim a model response from UI evidence.
- Keep evidence after cleanup. The accepted location is `.verify-artifacts/reply-language/<run-id>/`.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, and `Gotchas`.

## Features

- [Global reply-language settings](global-settings.md) covers the default mode, fixed language, include-subagent switch, validation, discard, and reload persistence.
- [Conversation override](conversation-override.md) covers fixed, Automatic, clearing, validation, Escape, persistence, and session evidence.
- [Model guidance](model-guidance.md) covers prompt rules, scope limits, and live checks blocked by the missing provider.
- [Plugin details](plugin-details.md) covers the localized bundle title, description, version, status, tabs, and the inline settings route.
