# KeyNote

[简体中文](README.md) | **English**

KeyNote is an Obsidian plugin for documenting and editing keyboard shortcut maps on desktop and mobile. Click keycaps to organize shortcuts for any application; data is stored in local vault JSON files. It documents shortcuts without changing actual system or application key bindings.

## Development setup and build

Install Node.js 22 or newer and Git. Run these commands from the project root to install the pnpm version declared in `package.json`, install dependencies, and build the plugin.

```bash
npm install --global "$(node -p "require('./package.json').packageManager")"
pnpm install --frozen-lockfile
pnpm run check:all
pnpm run pack:obsidian
```

The package command creates `dist/obsidian-release/` containing `manifest.json`, `main.js`, and `styles.css`. For development, `pnpm run build` builds directly to `apps/obsidian/`; use `pnpm test` or `pnpm test:watch` for tests.

## Install the plugin

Copy the three packaged files into `<Vault>/.obsidian/plugins/keynote/`, reload Obsidian, and enable **KeyNote** under Community plugins. To update, replace the same files and reload the plugin. See `manifest.json` for the minimum supported Obsidian version.

## Usage

1. Open a note and run **KeyNote: Insert shortcut code block** from the command palette.
2. Select or create a software profile, and choose the editable reference mode.
3. In Live Preview or Reading view, click a keycap to edit its action, category, category color, marker, and note. Save your changes.
4. Use **KeyNote: Manage shortcut software files** to manage profiles independently of notes.

Reference blocks can be written directly. Paths are relative to the vault; the default data directory is `KeyNote/`.

````markdown
```hotkey
file: KeyNote/SolidWorks.json
```
````

Add `layer: Ctrl+Shift` to display only one combination. Inline JSON blocks are read-only snapshots. Multiple reference blocks pointing to one file share data and order. Existing JSON and `.mamekey` files can be referenced directly.

- **Add layer / Reorder layers:** Add modifier combinations, then use drag handles or arrow buttons to adjust their order. Save or restore default order. New combinations append to the custom order.
- **Marker:** Enter short labels such as `New`, `★`, or `2D`. They appear at the top right of keycaps, remain searchable, and are included in exports. Markers are independent per layer.
- **Search and export:** Filter layers and highlight matched shortcuts; copy expanded, visible layers as a PNG image with the selected scale and theme, with a vault save fallback.
- **Import KLE:** Import Keyboard Layout Editor JSON from the software manager, repair unmatched or duplicate keys, and save custom layouts in the data directory's `layouts/` subdirectory.
- **Settings:** Configure compact view, list layout, fonts, two-row text, and language per device.

The optional `layerOrder` and `bindings[].marker` fields are backward compatible. See [example keymaps](data/examples/) and the [release workflow](docs/发布流程.md).

## Project structure

- `apps/obsidian/`: plugin integration, vault storage, settings, styles and build.
- `packages/core/`: pure TypeScript keymap and layout logic, JSON validation, search and SVG rendering.
- `packages/ui/`: keyboard view, key editor, layer ordering, KLE importer and image export.
- `config/ssot.yaml`: canonical plugin metadata. Run `pnpm run sync:ssot` after editing it.

## License and credits

[MIT](LICENSE). Upstream attribution and sponsorship information are recorded in [config/ssot.yaml](config/ssot.yaml).
