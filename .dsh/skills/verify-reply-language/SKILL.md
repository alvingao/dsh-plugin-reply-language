---
name: verify-reply-language
description: Verify the Reply language DSH plugin in the real DeepSeek Harness Web UI with disposable DSH home, profile, workspace, and Chrome. Use for settings, conversation overrides, prompt guidance, and release handoffs.
---

# Verify Reply language

Use this skill to prove the installed `dsh-plugin-reply-language` bundle in a real DSH Web instance. The primary surface is the DSH Web UI. A live model response needs a provider and is `precondition-blocked` in this environment.

Run all commands from the repository root. Set the helper path for the shell:

```sh
VERIFY="$PWD/.dsh/skills/verify-reply-language/scripts/verify.mjs"
```

Read [the feature map](features/README.md) before a drive.

## Launch

Use the DSH shell environment for this workspace. `DSH_INSTALL_DIR` and `DSH_NODE_EXECUTABLE` must identify DSH `0.4.0-rc.1`. Do not use the unrelated `dsh` on `PATH`. Use Node.js 22 or newer. Chrome must be at the default macOS application path or `CHROME_PATH`. Put `zstd` on `PATH` to read session command events.

```sh
node "$VERIFY" launch
```

Add `--run <id>` to name the run. The helper creates `/private/tmp/reply-language-verify-<run-id>/` with a fresh DSH home, Web profile, workspace, and Chrome profile. It runs `pnpm run check` with the run-local DSH environment, installs this repository as a real bundle with `dsh plugin --profile web add`, starts DSH Web on a random `127.0.0.1` port, and opens the token URL in headless Chrome. It then closes the first-use `Preview Notice` and `Get started` dialogs and waits for the composer control.

The helper overrides `DSH_HOME` and removes `DSH_PROFILE`, `DSH_PROFILE_DIR`, `DSH_SESSION_ID`, and `DSH_WEB_URL` from the DSH child environment. It sets `workspace-controller.documentsDirectory` to the run-local documents path. It leaves the `reply-language` row to the installed bundle patch.

Ready means exit code `0`. The command prints JSON with `ok`, `runId`, and `evidenceDir`. The baseline `00-launched.png` and `00-launched.aria.txt` must show the button `Reply language: Automatic (global default)`. Do not sign in, add a key, or send a message.

## Doctor

```sh
node "$VERIFY" doctor
```

Run this first when the page or state looks wrong. Doctor is read-only. It checks both recorded PIDs, the runtime and workspace, the DSH version, the built bundle hashes, the plugin version, the profile bundle link, the bundle or profile row, the run-local documents path, and the Chrome target origin. It also checks that the existing browser session can `GET /` with status `200` and that the composer control is visible.

Doctor writes no file, starts no install, and does not use the token login endpoint. It exits `1` with a reason on failure.

The composer check needs the conversation view. On the Plugins page the composer control is not rendered and `doctor` exits `1` with a reason. Run `node "$VERIFY" reload` to return to the conversation view, then run `doctor` again.

## Drive

Use the matching file in [features](features/README.md) for exact user paths. Use accessible roles and names. `--name` matches the full accessible name. `--name-contains` matches part of it.

```sh
node "$VERIFY" snapshot --name 01-state
node "$VERIFY" screenshot --name 01-state
node "$VERIFY" click --role button --name "Account menu"
node "$VERIFY" click --role menuitem --name "Settings"
node "$VERIFY" click --role button --name "Reply language"
node "$VERIFY" click --role radio --name "Specific language"
node "$VERIFY" fill --role combobox --name "Language" --value "French"
node "$VERIFY" click --role button --name "Save"
node "$VERIFY" expect-text --text "Saved."
node "$VERIFY" expect-aria --role button --name-contains "Reply language: French (global default)"
node "$VERIFY" press --key Escape
node "$VERIFY" reload
node "$VERIFY" inspect
```

The `Language` input has role `combobox`, not `textbox`. Use `--name-contains` for the `Include subagents` checkbox and dynamic `Reply language:` buttons. `expect-text` checks visible text and visible ARIA labels. Both `expect-*` commands accept `--not`.

Use `reload` to revisit the page. It reuses the run target and closes the first-use `Get started` dialog. Do not use a browser reload that leaves that dialog open.

`inspect` prints saved profile settings and session evidence. `override` is replayed from successful `command/run` and `command/done` events. The DSH projection cache field can lag. Do not use that cache as proof.

## Evidence

Proof artifacts stay in `.verify-artifacts/reply-language/<run-id>/`. Cleanup never removes this directory.

- `launch` writes `00-launched.*`.
- `screenshot --name name` writes `name.png`.
- `snapshot --name name` writes `name.aria.json`, `name.aria.txt`, `name.text.txt`, and `name.meta.json`.
- `proof-summary.json` records checks, commands, doctor read-only counts, cleanup, and artifacts.
- `state-after-*.json` files contain observed `inspect` output.

Prove the real user path. Capture the action and the result. Use `inspect` to confirm the saved profile fields and successful session command events. A UI label alone does not prove durable state. Keep before and after artifacts with sequential names.

Check both visible source badges: `Default` and `Override`. Check English and Simplified Chinese in both light and dark themes. Use `pnpm run check` for rule and bundle coverage, not as a substitute for UI proof. Do not claim live model behavior without a captured model request or answer. See [model guidance](features/model-guidance.md).

`proof` checks doctor read-only by comparing repository and runtime snapshots before and after `doctor`. It excludes `.git`, `node_modules`, `.pnpm-store`, `coverage`, the Chrome profile, and `chrome.log`.

## Cleanup

```sh
node "$VERIFY" cleanup
```

Add `--run <id>` for a specific run. Cleanup closes the recorded Chrome process through CDP, stops the recorded DSH PID, and removes only `/private/tmp/reply-language-verify-<run-id>/`. It never kills by process name and never removes evidence.

If state is missing and its runtime directory remains, cleanup refuses to remove it. Run cleanup after every failed drive before another attempt. Confirm that the evidence directory still exists after cleanup.

## Helpers

The skill ships one helper: `.dsh/skills/verify-reply-language/scripts/verify.mjs`. Invoke it with Node. Run `node "$VERIFY" --help` for the command list.

```sh
node "$VERIFY" --help
```

Its commands are `launch`, `doctor`, `reload`, `screenshot`, `snapshot`, `click`, `fill`, `press`, `expect-text`, `expect-aria`, `inspect`, `cleanup`, and `proof`.

Run the complete seeded proof after plugin or harness changes:

```sh
node "$VERIFY" proof
```

`proof` creates a fresh run. It runs launch, doctor, the global settings path, the conversation override path, validation and Escape checks, the English and Simplified Chinese light/dark matrix, and cleanup. It fails on a failed assertion, an ambient DSH target, a doctor write, or missing evidence.

Use `/maintain-verification-skill` to keep this map true when the plugin surface changes.
