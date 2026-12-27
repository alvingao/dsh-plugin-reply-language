# Plugin details

The Plugins page lists the installed `dsh-plugin-reply-language` bundle and shows a details view. The view reads the localized title and description from the bundle `locale/<language>.json` files. It also renders the settings page inside the Plugins view.

## Sub-features

- `details-title` shows the localized bundle title `Reply language` or `回复语言`.
- `details-description` shows the localized bundle description from `meta.description`.
- `details-version` shows the installed plugin version, `0.1.1`.
- `details-status` shows the component `reply-language` as `Running`.
- `details-tabs` offers a `Settings` tab and an `Overview` tab. `Settings` is selected first.
- `details-configure` renders the settings page inside the Plugins view with a `Back to Reply language` button. A save from there writes the same profile fields.

## How to get to it (user POV)

- Open Plugins in the sidebar.
- Choose Reply language under Installed.
- Read the title, the description, and the version. Switch between the Settings and Overview tabs.
- On the Settings tab, choose the button with the visible text `Settings`. Its accessible name is `Configure Reply language`.
- Use that page like the Settings dialog page. Choose Back to Reply language to return.

## Driving it with verify.mjs

Preconditions:

- The run is fresh and `node "$VERIFY" doctor` exits `0` on the conversation view.
- The UI is English and the theme is light.

- **Open the list.** Run `node "$VERIFY" click --role button --name "Plugins"` and take `node "$VERIFY" snapshot --name details-list`. The list has heading `Installed` and button `Reply language`.
- **Open the details.** Run `node "$VERIFY" click --role button --name "Reply language"` and take `node "$VERIFY" snapshot --name details-en`. The snapshot has heading `Reply language`, tab `Settings` selected, tab `Overview`, and button `Configure Reply language`. The text file has the English `meta.description` from `locale/en.json` and version `0.1.1`.
- **Open the inline settings.** Run `node "$VERIFY" click --role button --name "Configure Reply language"`. A snapshot has region `Reply language`, radio `Automatic`, checkbox `Include subagents`, and button `Back to Reply language`. No dialog opens. Select `Specific language`, fill `German`, and Save. `Saved.` shows, and `inspect` reports `defaultLanguage: German`.
- **Return.** Run `node "$VERIFY" click --role button --name "Back to Reply language"` and `node "$VERIFY" expect-aria --role tab --name "Settings"`.
- **Chinese.** Switch the UI to Simplified Chinese with the steps in the [map](README.md). Run `node "$VERIFY" click --role button --name "插件"`, `node "$VERIFY" click --role button --name "回复语言"`, and take `node "$VERIFY" snapshot --name details-zh`. The snapshot has heading `回复语言`, tabs `设置` and `概述`, and button `配置 回复语言`. The text file has the Chinese `meta.description` from `locale/zh.json`.
- **Return to the conversation view.** Run `node "$VERIFY" reload` before any other feature or `doctor`.

## Gotchas

- The title and description come from `meta.title` and `meta.description` in `locale/en.json` and `locale/zh.json`. The bundle version comes from `package.json`.
- The visible text `Settings` belongs to a tab, not a button. `click --role button --name "Settings"` fails here. Use `--role tab`, or use the button `Configure Reply language`.
- `Configure Reply language` does not open a dialog. It renders the settings section inside the Plugins view.
- `Disable` is a DSH host action, not a plugin feature. Do not click it during a run.
- The Plugins view does not render the composer control. `doctor` exits `1` there with a reason. Run `node "$VERIFY" reload` first.
- The host labels `Plugins`, `Installed`, `插件`, and `已安装` belong to DSH. They were confirmed on DSH `0.4.0-rc.1`.
