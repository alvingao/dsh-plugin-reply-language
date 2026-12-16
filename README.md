# Reply language

Reply language is a DeepSeek Harness plugin. It guides the language of assistant replies and progress updates. Users choose a global default, and each conversation can have its own override.

The plugin covers natural-language prose only. It does not control code, code comments, commit messages, or pull request descriptions. The preference is model guidance, not a hard enforcement layer. A user can explicitly ask for another reply language once. That request does not change the saved setting.

## Preview

![Reply language settings page](docs/reply-language-settings.png)

![A conversation with a fixed French override selected](docs/reply-language-selector.png)

## Use

### Global default

Open **Settings**, then select **Reply language**.

- Choose **Automatic** to follow the primary natural language of the latest user message.
- Choose **Specific language**, then enter any language name or tag. The input offers common languages as suggestions.
- Use **Include subagents** to control whether subagents receive a reply-language preference. This option is global.
- Select **Save** to apply both fields in one configuration update.

The initial default is **Automatic**. Subagent coverage is initially on.

### Conversation override

Use the language control beside the message composer. The control has a globe icon and shows the current preference.

- **Use global default** removes the conversation override.
- **Automatic** follows the latest user message for this conversation.
- **Specific language** sets a fixed language for this conversation.

The control shows an **Override** or **Default** badge. **Override** means this conversation has its own setting. **Default** means it uses the global default. The override stays with the conversation when the user reopens it. An explicit one-off language request in a message does not change the override.

The selector uses the plugin's `reply-language` command as its Host entry point. The command accepts `default`, `automatic`, or `fixed <language>`. The Web client hides these command rows in the conversation.

## Resolution

The plugin resolves one effective preference for each model step.

1. A conversation override wins over the global default.
2. Without an override, the global default applies.
3. When **Include subagents** is on, a subagent with no own override uses the nearest ancestor override. If there is none, it uses the global default.
4. When **Include subagents** is off, subagents receive no reply-language guidance from this plugin.

In **Automatic** mode, an agent uses the primary natural language of the latest user message that it receives. An explicit request in that message for another reply language wins for that reply.

The system prompt tells the agent to keep the following outside this preference:

- Code, code comments, commit messages, and pull request descriptions
- Reasoning text and tool arguments
- Identifiers, commands, URLs, and quoted source text

The plugin does not translate old messages. It does not change the output language of another tool or service that has its own prompt.

## Configuration

The plugin registers one Host row with the id `reply-language`.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `defaultLanguage` | string | `""` | The global reply language. An empty string selects Automatic. |
| `includeSubagents` | boolean | `true` | Apply the active preference to subagents. |

Both fields are volatile. A saved change applies at the next model step and does not reload the plugin.

The global settings use the active DSH profile configuration. A conversation override uses the existing `command/run` and `command/done` session events. The plugin adds no session event type. The projection rebuilds from the session log after resume or fork. The plugin makes no network request.

## Install

This directory is an installable DSH bundle. In the DSH Web interface, open **Plugins**, select **Add plugin**, and select this directory. The plugin is installed in the active DSH profile.

The package declares DSH compatibility as `^0.3.0-rc.3`. Version 0.1.0 was built and checked against DSH 0.3.0-rc.3.

## Verification

The 0.1.0 build passed the Node check suite. It was also exercised in an isolated DSH 0.3.0-rc.3 Web profile with a fresh DSH home and a separate browser profile. The checks covered English and Simplified Chinese UI copy, light and dark themes, global settings save and reload, fixed and automatic conversation overrides, clearing an override, Escape dismissal, and the installed plugin entry and detail page.

The automated suite does not require a browser or a network connection. It covers core rules, Host wiring, generated bundles, server-rendered components, and DOM interactions.

## Development

The project requires Node.js 22 or newer and pnpm.

```sh
pnpm install
pnpm run check
```

`pnpm run check` builds the Host and Web client bundles, runs the unit and bundle tests, and checks both generated files with Node.

Key files:

| Path | Purpose |
|---|---|
| `src/core.js` | Pure command parser, projection reducer, and prompt text |
| `src/index.js` | Host plugin, session projection, prompt section, and command |
| `src/client/index.jsx` | Conversation control and settings page |
| `src/client/styles.js` | Theme-token styles |
| `src/client/locales.js` | English and Simplified Chinese UI copy |
| `scripts/build.mjs` | esbuild Host and `__ModuleLoader__` client builds |
| `test/` | Node tests for behavior and generated bundles |

The Web client bundle uses the DSH `window.__ModuleLoader__.load` format. It imports only `react` and `react/jsx-runtime` from the host module table. The Host keeps `zod` and `@deepseek-ai/schemastery` as package dependencies.

## License

MIT. See [LICENSE](LICENSE).
