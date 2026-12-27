# Model guidance

Reply language adds advisory guidance to the model system prompt for each model step. It covers natural-language prose in replies, explanations, summaries, questions, and progress updates. It does not enforce the output language and excludes code, code comments, commit messages, pull request descriptions, reasoning text, tool arguments, identifiers, commands, URLs, and quoted source text.

## Sub-features

- `guidance-fixed` asks the model to use the saved fixed language for prose.
- `guidance-automatic` asks the model to use the primary language of the latest user message, or the previous reply's language when that message has no clear primary language.
- `guidance-one-off` lets an explicit request in the current message win for that reply.
- `guidance-scope` keeps code, technical text, reasoning, and tool arguments outside the preference, and asks to keep technical terms accurate.
- `guidance-subagents` uses the subagent's own override first, then the nearest ancestor override, then the global default when subagent inclusion is on; inclusion off gives subagents no guidance.

## How to get to it (user POV)

- Save a global default in **Settings**, then **Reply language**.
- Set a fixed or Automatic preference with the composer control.
- Send a normal user message in that conversation.
- Start a subagent from that conversation when **Include subagents** is on.

## Driving it with node --test

Preconditions:

- The installed bundle is active in a real DSH Web instance. The UI and session paths in this map prove installation and durable settings.
- A model provider and credentials are required for a live message. The disposable run has no provider account. Do not use a paid request without approval.

- **Rule and Host-wiring checks (verified).** Run `pnpm run check`. Exit code `0` covers the prompt text rules, projection reducer, command validation, Host wiring, bundles, rendered markup, and DOM interactions in the repository test suite. This is not a live model response.
- **Live fixed-language response (`precondition-blocked`).** With a configured provider, save a fixed default and send a normal request in a conversation without an override. Expected answer language: `unverified`. Record the answer and, when available, the captured request or system prompt.
- **Live Automatic response (`precondition-blocked`).** With a configured provider, select Automatic and send normal requests in two languages. Expected answer language and one-off override behavior: `unverified`.
- **Live one-off override (`precondition-blocked`).** Set a fixed preference, then explicitly request another language in one message. Expected one-reply language change without a saved-setting change: `unverified`.
- **Live subagent inheritance (`precondition-blocked`).** Start a subagent from a conversation with an override while Include subagents is on. Expected inherited guidance in the subagent prompt: `unverified`. Repeat with the switch off; expected no guidance from this plugin: `unverified`.
- **No model evidence.** The seeded proof captures no model request or response. Do not report the paths above as verified.

## Gotchas

- Do not infer model behavior from a saved label, a session command event, or a unit test.
- The plugin guidance is advisory. An explicit user request can beat the saved preference.
- The repository test suite uses test doubles for Host context. A real DSH Web install proves loading, not that a model step received the prompt.
- Provider requests are external and may cost money. Do not enable one for the baseline proof.
- Another tool or service with its own prompt can keep its own output language. The plugin does not translate old messages.
