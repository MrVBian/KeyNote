import { useCallback, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Plus } from "lucide-react";
import { MarkdownRenderChild, normalizePath, Platform, TFile, type App } from "obsidian";
import {
  collectCustomModifiers,
  collectSortedLayers,
  CUSTOM_MODIFIER_PRESETS,
  formatModifierLabel,
  getLayerKey,
  isValidCustomModifierCode,
  layerOrdersEqual,
  MODIFIER_ORDER,
  normalizeModifiers,
  parseCodeBlockContent,
  parseKeymapJson,
  uniqueLayers,
  type Binding,
  type KeyboardLayout,
  type KeyDef,
  type Keymap,
  type Modifier,
  type ParsedCodeBlock,
} from "@keynote/core";
import {
  getResolvedLocale,
  KeyBindingPopover,
  pickText,
  StackedKeymapView,
  type StackedKeyClickContext,
} from "@keynote/ui";
import {
  DEVICE_SETTINGS_CHANGED_EVENT,
  getObsidianDeviceSettings,
  updateObsidianDeviceSettings,
} from "./deviceSettingsStore.js";
import { DeviceSettingsModal } from "./settingsTab.js";
import {
  ensureDataDirExists,
  loadVaultCustomLayouts,
} from "./vaultManager.js";
import { mutateVaultBinding, mutateVaultCategoryColor, mutateVaultLayerOrder } from "./vaultStore.js";

async function savePngFallbackToVault(
  app: App,
  pngBytes: Uint8Array,
  suggestedFileName: string,
): Promise<string> {
  const { dataDir } = getObsidianDeviceSettings(app);
  const exportsDir = await ensureDataDirExists(app, `${dataDir}/exports`);
  const baseName = suggestedFileName.replace(/\.png$/i, "");
  let targetPath = normalizePath(`${exportsDir}/${baseName}.png`);
  let idx = 2;
  while (app.vault.getAbstractFileByPath(targetPath)) {
    targetPath = normalizePath(`${exportsDir}/${baseName} (${idx}).png`);
    idx += 1;
  }
  const buffer = pngBytes.buffer.slice(
    pngBytes.byteOffset,
    pngBytes.byteOffset + pngBytes.byteLength,
  ) as ArrayBuffer;
  await app.vault.createBinary(targetPath, buffer);
  return targetPath;
}

interface ReferenceBlockViewProps {
  readonly app: App;
  readonly filePath: string;
  readonly filterLayer?: ParsedCodeBlock["layer"];
}

interface ActiveEditState {
  readonly anchorEl: HTMLButtonElement;
  readonly layer: readonly Modifier[];
  readonly keyDef: KeyDef;
  readonly baseBinding: Binding | undefined;
}

export function ReferenceBlockView({
  app,
  filePath,
  filterLayer,
}: ReferenceBlockViewProps) {
  const [keymap, setKeymap] = useState<Keymap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [extraLayers, setExtraLayers] = useState<Modifier[][]>([]);
  const [addingCombo, setAddingCombo] = useState(false);
  const [comboDraft, setComboDraft] = useState<Modifier[]>([]);
  const [addingBusy, setAddingBusy] = useState(false);
  const [comboError, setComboError] = useState<string | null>(null);
  const [activeEdit, setActiveEdit] = useState<ActiveEditState | null>(null);
  const [customLayouts, setCustomLayouts] = useState<
    Record<string, KeyboardLayout>
  >({});
  const [corruptedLayoutErrors, setCorruptedLayoutErrors] = useState<
    Record<string, string>
  >({});
  const [deviceSettings, setDeviceSettings] = useState(() =>
    getObsidianDeviceSettings(app),
  );

  useEffect(() => {
    const onSettingsChanged = () => {
      setDeviceSettings(getObsidianDeviceSettings(app));
    };
    window.addEventListener(DEVICE_SETTINGS_CHANGED_EVENT, onSettingsChanged);
    return () => {
      window.removeEventListener(
        DEVICE_SETTINGS_CHANGED_EVENT,
        onSettingsChanged,
      );
    };
  }, [app]);

  const loadFile = useCallback(async () => {
    const { dataDir } = getObsidianDeviceSettings(app);
    try {
      const loadedLayouts = await loadVaultCustomLayouts(app, dataDir);
      setCustomLayouts(loadedLayouts.layouts);
      setCorruptedLayoutErrors(loadedLayouts.errors);
    } catch {
      // ignore layout scan failure
    }
    const abstractFile = app.vault.getAbstractFileByPath(filePath);
    if (!(abstractFile instanceof TFile)) {
      setKeymap(null);
      setError(
        `找不到引用的快捷键文件：${filePath}（请确认路径相对于仓库根目录且文件存在）`,
      );
      setLoading(false);
      return;
    }

    try {
      const raw = await app.vault.read(abstractFile);
      const parsed = parseKeymapJson(raw);
      setKeymap(parsed);
      setError(null);
      setLoading(false);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      setKeymap(null);
      setError(`读取或解析「${filePath}」失败：${detail}`);
      setLoading(false);
    }
  }, [app, filePath]);

  useEffect(() => {
    void loadFile();

    const modifyRef = app.vault.on("modify", (modified) => {
      if (modified instanceof TFile && modified.path === filePath) {
        // 仅刷新后台 keymap 状态，不关闭/清空正在输入中的编辑弹窗
        void loadFile();
      }
    });

    const deleteRef = app.vault.on("delete", (deleted) => {
      if (deleted.path === filePath) {
        setActiveEdit(null);
        void loadFile();
      }
    });

    const renameRef = app.vault.on("rename", (renamed, oldPath) => {
      if (oldPath === filePath || renamed.path === filePath) {
        if (oldPath === filePath && renamed.path !== filePath) {
          setActiveEdit(null);
        }
        void loadFile();
      }
    });

    return () => {
      app.vault.offref(modifyRef);
      app.vault.offref(deleteRef);
      app.vault.offref(renameRef);
    };
  }, [app, filePath, loadFile]);

  const handleKeyClick = useCallback((ctx: StackedKeyClickContext) => {
    setActiveEdit({
      anchorEl: ctx.anchorEl,
      layer: [...ctx.layer],
      keyDef: ctx.keyDef,
      baseBinding: ctx.binding ? structuredClone(ctx.binding) : undefined,
    });
  }, []);

  const handleToggleComboMod = (mod: Modifier) => {
    setComboDraft((prev) =>
      prev.includes(mod)
        ? prev.filter((item) => item !== mod)
        : normalizeModifiers([...prev, mod]),
    );
  };

  const handleConfirmAddLayer = async () => {
    if (addingBusy) return;
    const normalized = normalizeModifiers(comboDraft);
    setComboError(null);
    setAddingBusy(true);
    try {
      if (keymap?.layerOrder) {
        const updated = await mutateVaultLayerOrder(app, filePath, (latest) => latest.layerOrder
          ? collectSortedLayers(latest, [...extraLayers, normalized])
          : undefined);
        setKeymap(updated);
        if (updated.layerOrder) setExtraLayers([]);
        else setExtraLayers((prev) => uniqueLayers([...prev, normalized]));
      } else {
        setExtraLayers((prev) => uniqueLayers([...prev, normalized]));
      }
      setComboDraft([]);
      setAddingCombo(false);
    } catch (failure) {
      setComboError(failure instanceof Error ? failure.message : "添加组合失败");
    } finally {
      setAddingBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="keynote-embed-root">
        <div className="keynote-embed-empty">正在加载 {filePath}...</div>
      </div>
    );
  }

  if (error || !keymap) {
    return (
      <div className="keynote-embed-root">
        <div className="keynote-embed-error" role="alert">
          <div className="keynote-embed-error-title">KeyNote 引用加载失败</div>
          <div>{error ?? "未知错误"}</div>
        </div>
      </div>
    );
  }

  const resolvedLocale = getResolvedLocale(deviceSettings.locale);
  const t = (zh: string, en: string) => pickText(resolvedLocale, zh, en);

  return (
    <>
      <StackedKeymapView
        keymap={keymap}
        mode="reference"
        filterLayer={filterLayer}
        extraLayers={extraLayers}
        onKeyClick={handleKeyClick}
        defaultView={deviceSettings.defaultView}
        defaultCompactMode={deviceSettings.compactMode}
        defaultExportScale={deviceSettings.exportScale}
        defaultExportTheme={deviceSettings.exportTheme}
        compactList={deviceSettings.compactList}
        listColumns={deviceSettings.listColumns}
        showNotes={deviceSettings.showNotes}
        fourCharMode={deviceSettings.fourCharMode}
        locale={resolvedLocale}
        customLayouts={customLayouts}
        corruptedLayoutErrors={corruptedLayoutErrors}
        keyLabelFont={deviceSettings.keyLabelFont}
        keyActionFont={deviceSettings.keyActionFont}
        listFont={deviceSettings.listFont}
        legendFontSizePx={deviceSettings.legendFontSizePx}
        onOpenSettings={() => new DeviceSettingsModal(app).open()}
        onExportPrefsChange={(prefs) =>
          updateObsidianDeviceSettings(app, prefs)
        }
        onSaveImageFallback={(bytes, suggested) =>
          savePngFallbackToVault(app, bytes, suggested)
        }
        onSaveLayerOrder={async (order, baseOrder) => {
          const updated = await mutateVaultLayerOrder(app, filePath, (latest) => {
            if (!layerOrdersEqual(latest.layerOrder, baseOrder)) {
              throw new Error(t("组合顺序已在别处更改，请取消后重新打开。", "Layer order changed elsewhere. Cancel and reopen to try again."));
            }
            return order;
          });
          if (order) {
            setExtraLayers([]);
          } else if (baseOrder) {
            // 恢复默认后仍在当前视图显示此前添加的空层。
            const boundLayers = new Set(updated.bindings.map((binding) => getLayerKey(binding.mods)));
            setExtraLayers((prev) => uniqueLayers([...prev, ...baseOrder].filter((layer) => !boundLayers.has(getLayerKey(layer)))));
          }
          setKeymap(updated);
        }}
        headerActions={
          filterLayer === undefined ? (
            <button
              type="button"
              className="keynote-embed-btn"
              disabled={addingBusy}
              onClick={() => setAddingCombo((prev) => !prev)}
            >
              <Plus size={12} aria-hidden="true" />
              {t("添加组合", "Add layer")}
            </button>
          ) : null
        }
      />

      {addingCombo ? (
        <div
          className="keynote-embed-root"
          style={{ marginTop: 6 }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="keynote-embed-add-layer-bar">
            <span>{t("选择修饰键组合：", "Select modifier combo:")}</span>
            {Array.from(
              new Set<Modifier>([
                ...MODIFIER_ORDER,
                ...collectCustomModifiers(keymap),
                ...CUSTOM_MODIFIER_PRESETS,
              ]),
            ).map((mod) => {
              const active = comboDraft.includes(mod);
              return (
                <button
                  key={mod}
                  type="button"
                  aria-pressed={active}
                  disabled={addingBusy}
                  onClick={() => handleToggleComboMod(mod)}
                  className={`keynote-embed-mod-chip ${
                    active ? "keynote-embed-mod-chip-active" : ""
                  }`}
                >
                  {formatModifierLabel(mod)}
                </button>
              );
            })}
            <button
              type="button"
              className="keynote-embed-btn"
              disabled={addingBusy}
              title={t("按下实体键作为自定义修饰键", "Press a key to add as custom modifier")}
              onKeyDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (
                  e.code !== "Escape" &&
                  !["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"].includes(e.code) &&
                  isValidCustomModifierCode(e.code)
                ) {
                  handleToggleComboMod(e.code);
                }
              }}
            >
              {t("聚焦后按键录入", "Focus & press key")}
            </button>
            <button
              type="button"
              className="keynote-embed-btn keynote-embed-btn-primary"
              disabled={addingBusy}
              onClick={() => void handleConfirmAddLayer()}
            >
              {t("添加空键盘", "Add empty keyboard")}
            </button>
            <button
              type="button"
              className="keynote-embed-btn"
              disabled={addingBusy}
              onClick={() => {
                setAddingCombo(false);
                setComboDraft([]);
                setComboError(null);
              }}
            >
              {t("取消", "Cancel")}
            </button>
          </div>
          {comboError ? <div className="keynote-embed-error" role="alert">{comboError}</div> : null}
        </div>
      ) : null}

      {activeEdit ? (
        <KeyBindingPopover
          key={`${activeEdit.layer.join("+")}::${activeEdit.keyDef.code}`}
          anchorEl={activeEdit.anchorEl}
          layer={activeEdit.layer}
          keyDef={activeEdit.keyDef}
          initialBinding={activeEdit.baseBinding}
          categoryColors={keymap.categoryColors}
          isMobile={Platform.isMobile}
          onChangeCategoryColor={(cat, hex) => {
            void mutateVaultCategoryColor(app, filePath, cat, hex).then(
              (updated) => {
                if (updated) setKeymap(updated);
              },
            );
          }}
          onClose={() => setActiveEdit(null)}
          onDiscardAndRefresh={() => void loadFile()}
          onSave={async (payload, options) => {
            const { result, updatedKeymap } = await mutateVaultBinding(
              app,
              filePath,
              {
                mods: activeEdit.layer,
                code: activeEdit.keyDef.code,
                baseBinding: activeEdit.baseBinding,
                next: {
                  kind: "upsert",
                  action: payload.action,
                  category: payload.category,
                  marker: payload.marker,
                  note: payload.note,
                },
                force: options.force,
              },
            );
            if (result.ok && updatedKeymap) {
              setKeymap(updatedKeymap);
            }
            return result;
          }}
          onDelete={async (options) => {
            const { result, updatedKeymap } = await mutateVaultBinding(
              app,
              filePath,
              {
                mods: activeEdit.layer,
                code: activeEdit.keyDef.code,
                baseBinding: activeEdit.baseBinding,
                next: { kind: "delete" },
                force: options.force,
              },
            );
            if (result.ok && updatedKeymap) {
              setKeymap(updatedKeymap);
            }
            return result;
          }}
        />
      ) : null}
    </>
  );
}

function InlineBlockView({
  app,
  keymap,
  filterLayer,
  customLayout,
}: {
  readonly app: App;
  readonly keymap: Keymap;
  readonly filterLayer?: ParsedCodeBlock["layer"];
  readonly customLayout?: KeyboardLayout;
}) {
  const [deviceSettings, setDeviceSettings] = useState(() =>
    getObsidianDeviceSettings(app),
  );

  useEffect(() => {
    const onSettingsChanged = () => {
      setDeviceSettings(getObsidianDeviceSettings(app));
    };
    window.addEventListener(DEVICE_SETTINGS_CHANGED_EVENT, onSettingsChanged);
    return () => {
      window.removeEventListener(
        DEVICE_SETTINGS_CHANGED_EVENT,
        onSettingsChanged,
      );
    };
  }, [app]);

  const inlineLayouts = customLayout
    ? { [customLayout.id]: customLayout }
    : undefined;
  const resolvedLocale = getResolvedLocale(deviceSettings.locale);

  return (
    <StackedKeymapView
      keymap={keymap}
      mode="inline"
      filterLayer={filterLayer}
      defaultView={deviceSettings.defaultView}
      defaultCompactMode={deviceSettings.compactMode}
      defaultExportScale={deviceSettings.exportScale}
      defaultExportTheme={deviceSettings.exportTheme}
      compactList={deviceSettings.compactList}
      listColumns={deviceSettings.listColumns}
      showNotes={deviceSettings.showNotes}
      fourCharMode={deviceSettings.fourCharMode}
      locale={resolvedLocale}
      customLayouts={inlineLayouts}
      keyLabelFont={deviceSettings.keyLabelFont}
      keyActionFont={deviceSettings.keyActionFont}
      listFont={deviceSettings.listFont}
      legendFontSizePx={deviceSettings.legendFontSizePx}
      onOpenSettings={() => new DeviceSettingsModal(app).open()}
      onExportPrefsChange={(prefs) => updateObsidianDeviceSettings(app, prefs)}
      onSaveImageFallback={(bytes, suggested) =>
        savePngFallbackToVault(app, bytes, suggested)
      }
    />
  );
}

export function renderHotkeyTree(app: App, source: string) {
  let parsed: ParsedCodeBlock;
  try {
    parsed = parseCodeBlockContent(source);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return (
      <div className="keynote-embed-root">
        <div className="keynote-embed-error" role="alert">
          <div className="keynote-embed-error-title">hotkey 代码块解析失败</div>
          <div>{detail}</div>
        </div>
      </div>
    );
  }

  if (parsed.kind === "inline") {
    return (
      <InlineBlockView
        app={app}
        keymap={parsed.keymap}
        filterLayer={parsed.layer}
        customLayout={parsed.customLayout}
      />
    );
  }

  return (
    <ReferenceBlockView
      app={app}
      filePath={parsed.file}
      filterLayer={parsed.layer}
    />
  );
}

export class HotkeyRenderChild extends MarkdownRenderChild {
  private root: Root | null = null;
  private readonly app: App;
  private readonly source: string;

  constructor(containerEl: HTMLElement, app: App, source: string) {
    super(containerEl);
    this.app = app;
    this.source = source;
  }

  override onload(): void {
    this.root = createRoot(this.containerEl);
    this.root.render(renderHotkeyTree(this.app, this.source));
  }

  override onunload(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
  }
}
