# Contributing

## Development

Use Node.js 22 or newer and pnpm.

```sh
pnpm install
pnpm run check
```

Run the built plugin through DSH before you send a change. The package uses the `engines.dsh` range in `package.json`. Increase that range only after you test the new DSH version.

## Design rules

- Keep the language preference as a preference. Do not make it a tool guard or a blocking rule.
- Keep code, code comments, commit messages, and pull request descriptions out of the preference.
- Use DSH session events or plugin configuration for durable state. Do not add an unregistered session event type.
- Keep client styles on the verified `--dsw-alias-*` theme tokens.
- Route user-visible text through the client locale dictionaries.
- Add a test for every behavior change.

## Commits

Use Conventional Commits. For example:

```text
fix: preserve the conversation override after resume
```

Keep each commit focused on one change.

## Pull requests

Include the change summary, the tests that you ran, and any UI verification limit. Do not claim visual verification that you did not perform.
