# Reply language plugin

Project guidance for agent sessions.

## Design invariants

- Keep the reply-language setting advisory. An explicit request for another reply language can override it for that reply without changing the saved setting.
- Apply it only to natural-language prose in assistant replies and progress updates. It must not affect code, code comments, commit messages, pull request descriptions, reasoning text, or tool arguments.
- Do not translate identifiers, commands, URLs, or quoted source text. Keep technical terms accurate.
- Keep the global default and per-conversation override layers. Keep subagent inclusion as a global-only setting.
- Keep `defaultLanguage` and `includeSubagents` volatile. A change must apply without a plugin reload.
- When subagent inclusion is on, a subagent uses its own override first, then the nearest ancestor override, then the global default. When it is off, give subagents no reply-language guidance.
- Store a conversation override in the session log through the existing `command/run` and `command/done` lifecycle and the `replyLanguage` projection. Do not add a session event type or move this state to process memory.
- Accept free-text language names and tags. Offer the common languages as suggestions only.
- Keep UI copy in English and Simplified Chinese. Use verified `--dsw-alias-*` theme tokens for UI colors.
- Show the setting source as visible text (`Default` or `Override`), not only as a color or dot.

## Verification

- Run `pnpm run check` after behavior, bundle, or UI changes. It builds both bundles, runs the tests, and syntax-checks the generated files.
- Use a real DSH instance for service-injection and UI checks. Mocked contexts can pass while `inject` misses a required service.
- When a client module calls `ctx.remote.<namespace>`, include both `remote` and `remote.<namespace>` in `inject`.
- For settings-write checks, install the plugin as a real bundle. If a CLI `--patch` overlay declares the plugin row or overrides its config, settings writes fail with `settings/rejected`. An overlay that only touches other rows does not block them.
- Keep UI end-to-end checks in a disposable `DSH_HOME`, profile, and browser. Do not drive the OS workspace picker in automation. DSH selects the native or in-page picker at Host boot from launch facts, with no runtime switch. A separate profile or browser does not isolate an OS dialog. Seed a test workspace and session, or start the Host so the picker resolves to `browse`.
- Test selection, validation, error clearing, Escape, and success feedback. Check English and Simplified Chinese in light and dark themes.
