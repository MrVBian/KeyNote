# Hunyuan / WorkBuddy 执行守则

本文件为 KeyNote 仓库的专属执行约束，须与根目录 `AGENTS.md` 和 `docs/发布流程.md` 同时遵守。每次开工前先通读本文件。

## 执行模式与仓库卫生

1. 禁止创建 `.workbuddy/` 任务书或回执目录，禁止派发 `qoder` / `codebuddy` 等外部子代理；由当前主代理直接完成读写、测试、构建和交付。
2. 禁止提交临时截图、脚本、压缩包或构建产物；文件统一 UTF-8（无 BOM）和 LF 换行。
3. 明确任务连续完成「修改 → 验证 → 构建 → 交付」，除非需要用户补充必要信息或批准不可逆操作。合并独立的文件读取与检查，避免重复探查。

## 质量与防退化

1. 公共版本与元数据使用 `config/ssot.yaml`，所有生成文件由 `pnpm run sync:ssot` 同步。
2. 重构须保留现有插件能力，核对并清理废弃 props、imports、变量和状态；界面文案应与实际行为一致。
3. 合理处理自定义配列几何，不能用固定标准键盘坐标误裁小配列；以实际可见键位计算包围盒。
4. `packages/ui` 中新增或修改的可见文案、ARIA 标签与提示需使用 `t(zh, en)` 保持双语同步。
5. 涉及核心逻辑、解析、UI 交互或缺陷修复时，补充有效单测并通过 `pnpm run check:all`，禁止削弱有效断言。

## 插件构建与发布

1. 改动影响 `packages/core`、`packages/ui` 或 `apps/obsidian` 时，交付前执行 `pnpm run build:obsidian`。安装仅在用户授权后执行，并且只复制插件三件套到指定仓库的 `.obsidian/plugins/keynote/`。
2. 发版执行 `pnpm run check:ssot:release` 和 `pnpm run pack:obsidian`，核对 `dist/obsidian-release/` 的三件套和 SHA256；遵守 `docs/发布流程.md`。
3. 仅当用户明确要求推送或发版时才执行远端操作。访问 GitHub 前可根据设备配置设置网络代理，不得沿用上游仓库作为默认发布目标。
4. 提交身份遵循 `AGENTS.md`：`git -c user.name="Hunyuan Hy" -c user.email="hunyuan-hy@agent.local" commit -m "..."`。

交付时简洁汇报完成事项、测试与构建结果、提交哈希；发版时附发布资产校验结果和链接。
