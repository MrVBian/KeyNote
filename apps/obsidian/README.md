# KeyNote Obsidian 插件

在 Obsidian 笔记中通过 `hotkey` 代码块可视化渲染并管理 KeyNote 快捷键键盘图。插件零 Tauri、零 Node 专有模块依赖，支持桌面端与移动端（`isDesktopOnly: false`）。

每个展开层的配置图下方默认显示分类图例，包含与键帽一致的色块、分类名称和可见绑定数量（不含当前层按住的修饰键与装饰键）。同色或使用默认强调色的分类附带键位名称以便区分。未填写分类的绑定归为「未分类」。隐藏快捷键列表时仍保留图例，复制图片也会包含对应图例。在「字体与字号 → 图例字号」中可单独调整图例字号（默认 10 px），文字与色块同步缩放，复制图片时同样生效。

悬浮图例可预览当前层同类别键位和快捷键列表项，点击图例可锁定高亮，再次点击取消。锁定后悬浮其他图例可临时预览，移出后恢复锁定类别；点击具体键位或列表项则恢复单键选中。图例交互状态不写入配置文件，也不影响复制图片的静态样式。

KeyNote 的插件 ID 为 `keynote`，默认数据目录 `KeyNote/`，仅识别 `hotkey` 代码块。与 MouseKeyNote（`mousehotkey`）及旧版 MameKeyNote（`mamehotkey`）的设置、事件和渲染相互独立，不改写既有笔记和数据。需要复用原有数据时，可在新代码块中直接引用原 JSON / .mamekey 文件路径。

## 代码块语法

### 1. 引用写法（支持随外部 JSON 变更自动刷新）

````markdown
```hotkey
file: KeyNote/SolidWorks.json
layer: Ctrl+Shift
```
````

- `file`：相对于 Obsidian 仓库根目录的路径，支持 `.json` 与 `.mamekey`。
- `layer`：可选；不写则纵向堆叠显示全部有绑定的修饰键层。

### 2. 内嵌写法（只读快照）

````markdown
```hotkey
{
  "version": 1,
  "app": "SolidWorks",
  "layout": "ansi-87",
  "view": { "layer": ["Ctrl"] },
  "bindings": [
    { "mods": ["Ctrl"], "code": "KeyS", "action": "保存", "note": "", "category": "文件" }
  ]
}
```
````

## 构建与手动安装方法

1. 在仓库根目录执行构建：

```bash
pnpm install
pnpm build:obsidian
```

2. 构建会在 `apps/obsidian/` 下生成 `main.js` 和 `styles.css`。
3. 在你的 Obsidian 仓库中创建插件目录：

```text
<你的 Obsidian 仓库>/.obsidian/plugins/keynote/
```

4. 将以下 3 个文件复制到该目录：
   - `apps/obsidian/manifest.json`
   - `apps/obsidian/main.js`
   - `apps/obsidian/styles.css`
5. 重启 Obsidian（或在「设置 → 第三方插件」中点击刷新列表），启用 **KeyNote** 即可生效。
