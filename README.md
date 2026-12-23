# KeyNote

**简体中文** | [English](README.en.md)

KeyNote 是一款 Obsidian 插件（支持桌面与移动设备），用于将各种软件的快捷键记录在可点击的键盘图上。可以直接在笔记中创建和编辑键位、管理修饰键组合、搜索快捷键及复制高清图片。数据使用仓库内的 JSON 文件保存，不会改变软件实际的快捷键设置。

## 环境安装与编译

开发环境：Node.js 22 或以上、pnpm（项目要求的版本见 `package.json` 的 `packageManager` 字段）、Git。无需安装独立应用的构建工具。

在仓库根目录执行：

```bash
# 安装项目指定版本的 pnpm（如果尚未安装）
npm install --global "$(node -p "require('./package.json').packageManager")"

# 安装锁定的依赖
pnpm install --frozen-lockfile

# 运行完整质量检查和单元测试
pnpm run check:all

# 编译并打包插件
pnpm run pack:obsidian
```

打包完成后，`dist/obsidian-release/` 中包含安装所需的全部文件：

```text
dist/obsidian-release/
├── manifest.json
├── main.js
└── styles.css
```

日常开发也可以执行 `pnpm run build`（等同于 `pnpm run build:obsidian`），构建产物位于 `apps/obsidian/`。`pnpm test` 运行测试，`pnpm test:watch` 持续监听测试。

## 安装到 Obsidian

1. 打开你的 Obsidian 仓库，在其中创建 `.obsidian/plugins/keynote/` 目录。
2. 将打包生成的三个文件复制到该目录。
3. 重启 Obsidian，进入「设置 → 第三方插件」，启用 **KeyNote**。

更新插件时，重新编译并覆盖这三个文件，再重新加载插件即可。Obsidian 的最低兼容版本以 `manifest.json` 为准。

## 使用方法

### 新建软件与插入键盘图

1. 打开任意笔记，按 `Ctrl + P`（macOS 使用 `Cmd + P`）打开命令面板。
2. 执行「KeyNote: 插入快捷键代码块」。选择已有软件，或者通过「+ 新建软件」创建一个文件。
3. 选择「引用写法（可编辑，随文件同步）」，点击「插入代码块」。
4. 在实时预览或阅读视图中点击键帽，编辑操作名、分类、分类颜色、标记和备注，点击保存或按 Enter（单行输入框中）。

也可以直接执行「KeyNote: 管理快捷键软件文件」，集中新建、重命名、复制、删除软件文件或编辑其键盘图。

### 引用与内嵌代码块

默认数据目录为 `KeyNote/`。引用块中的路径相对于当前 Obsidian 仓库根目录：

````markdown
```hotkey
file: KeyNote/SolidWorks.json
```
````

同一个 JSON 文件可以被多篇笔记引用，编辑后各处自动刷新。若只想显示某个组合层，可增加 `layer`：

````markdown
```hotkey
file: KeyNote/SolidWorks.json
layer: Ctrl+Shift
```
````

内嵌写法将 JSON 直接写在笔记中，适合保存只读快照：

````markdown
```hotkey
{
  "version": 1,
  "app": "SolidWorks",
  "layout": "ansi-87",
  "bindings": [
    { "mods": ["Ctrl"], "code": "KeyS", "action": "保存", "category": "文件", "marker": "常用", "note": "保存当前文档" }
  ]
}
```
````

可以将 [示例快捷键文件](data/examples/) 复制到仓库数据目录后开始使用。已有 JSON 或 `.mamekey` 数据也可直接引用；插件只识别 `hotkey` 围栏。

### 组合层排序与按键标记

- **添加组合**：点击「添加组合」，选择 Ctrl、Shift、Alt、Meta 或自定义修饰键，添加空键盘并编辑其键位。
- **调整顺序**：当引用块包含多个组合层时，点击「调整顺序」，拖拽或点击上下箭头调整，默认层也可参与排序。点击「完成」自动保存；「恢复默认」可移除自定义排序。新增组合追加在已自定义顺序的末尾。
- **标记**：点击键帽，在「标记」输入 `常用`、`新增`、`★` 或 `2D` 等短文字。标记显示在键帽右上角，支持搜索、不同层独立设置及图片导出，清空后移除。

排序和标记分别保存在 JSON 的可选 `layerOrder` 和 `bindings[].marker` 字段中，原有文件无需迁移。

### 搜索、导出与自定义配列

- 在键盘上方搜索快捷键、分类、标记、备注或按键名称，自动筛选组合层并高亮对应按键。
- 点击分类图例可锁定当前类别的高亮；点击键位可查看完整内容或打开编辑窗。
- 点击「复制图片」，选择深色或浅色背景及倍率。导出只包含当前展开且未被筛除的层，支持复制失败时保存至仓库的 `exports/` 子目录。
- 在快捷键管理器中点击「导入 KLE」，选择或粘贴 Keyboard Layout Editor 的 JSON，修正未识别或重复按键后保存。自定义配列存放在数据目录的 `layouts/` 子目录。
- 通过插件设置调整数据目录、紧凑模式、四字双排、列表、字体字号和语言，这些设备设置单独保存在本地。

## 工程目录

| 路径 | 用途 |
| --- | --- |
| `apps/obsidian/` | Obsidian 插件入口、Vault 读写、设置、样式及打包配置 |
| `packages/core/` | 纯 TypeScript 数据解析、键位与层管理、搜索、配列、SVG 渲染 |
| `packages/ui/` | 键盘图、按键编辑、排序面板、KLE 导入与图片导出 |
| `data/examples/` | 快捷键 JSON 示例 |
| `config/ssot.yaml` | 版本与插件公共元数据唯一权威源 |
| `scripts/` | 质量门禁、元数据同步及插件打包 |

发版流程见 [发布流程](docs/发布流程.md)。

## 许可与来源

[MIT](LICENSE)。项目来源及作者、赞助信息见 [config/ssot.yaml](config/ssot.yaml)。
