import { Plugin } from "obsidian";
import { CODEBLOCK_LANGUAGE } from "@keynote/core";
import { getResolvedLocale, pickText } from "@keynote/ui";
import { HotkeyRenderChild } from "./codeblockRenderer.js";
import { getObsidianDeviceSettings } from "./deviceSettingsStore.js";
import { createHotkeyLivePreviewExtension } from "./livePreviewExtension.js";
import { InsertCodeBlockModal, SoftwareManagerModal } from "./modals.js";
import { KeyNoteSettingTab } from "./settingsTab.js";

export default class KeyNotePlugin extends Plugin {
  override onload(): void {
    const locale = getResolvedLocale(
      getObsidianDeviceSettings(this.app).locale,
    );
    const t = (zh: string, en: string) => pickText(locale, zh, en);

    this.registerMarkdownCodeBlockProcessor(
      CODEBLOCK_LANGUAGE,
      (source, el, ctx) => {
        const child = new HotkeyRenderChild(el, this.app, source);
        ctx.addChild(child);
      },
    );

    // 实时预览下保持面板稳定渲染，光标移入或点击左侧留白不切回源码，仅悬停点击右上角 </> 才编辑源码
    this.registerEditorExtension(
      createHotkeyLivePreviewExtension(this.app),
    );

    this.addSettingTab(
      new KeyNoteSettingTab(this.app, this, () => {
        new SoftwareManagerModal(this.app).open();
      }),
    );

    this.addCommand({
      id: "insert-hotkey-codeblock",
      name: t("插入快捷键代码块", "Insert shortcut code block"),
      callback: () => {
        new InsertCodeBlockModal(this.app).open();
      },
    });

    this.addCommand({
      id: "manage-hotkey-files",
      name: t("管理快捷键软件文件", "Manage shortcut software files"),
      callback: () => {
        new SoftwareManagerModal(this.app).open();
      },
    });
  }
}
