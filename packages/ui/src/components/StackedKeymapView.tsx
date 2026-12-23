import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Search,
  Settings,
  X,
} from "lucide-react";
import {
  clampListColumns,
  collectCategoryLegend,
  collectSortedLayers,
  DEFAULT_LIST_COLUMNS,
  findKeyDef,
  formatKeycapActionLines,
  formatCategoryLegendEntry,
  formatLayerLabel,
  formatShortcut,
  getBindingsForLayer,
  getBindingCategoryColor,
  getContrastTextColor,
  getLayerKey,
  isKeyHeldAsModifier,
  normalizeLegendFontSize,
  normalizeModifiers,
  renderKeymapSvg,
  resolveKeymapLayout,
  searchBindings,
  type Binding,
  type KeyboardLayout,
  type KeyDef,
  type Keymap,
  type Modifier,
  type ResolvedLocale,
} from "@keynote/core";
import { pickText, useLocale } from "../i18n/index.js";
import { LayerOrderPanel } from "./LayerOrderPanel.js";
import type {
  DefaultEmbedView,
  ExportImageScale,
  ExportImageTheme,
  FontSetting,
} from "../utils/deviceSettings.js";
import {
  blobToUint8Array,
  copyPngBlobToClipboard,
  getBrowserTextMeasurer,
  svgToPngBlob,
} from "../utils/imageExport.js";

export interface StackedKeyClickContext {
  readonly layer: readonly Modifier[];
  readonly keyDef: KeyDef;
  readonly binding: Binding | undefined;
  readonly anchorEl: HTMLButtonElement;
}

export interface StackedKeymapViewProps {
  readonly keymap: Keymap;
  readonly mode: "reference" | "inline";
  /** 可选过滤层：传入时仅显示该层，未传入时堆叠显示全部有绑定的层 */
  readonly filterLayer?: readonly Modifier[];
  /** 可选额外空层（“添加组合”功能使用） */
  readonly extraLayers?: readonly (readonly Modifier[])[];
  /** 可选点击按键回调（引用模式用于直接弹出编辑窗；内嵌模式留空显示简短提示） */
  readonly onKeyClick?: (ctx: StackedKeyClickContext) => void;
  /** 可选顶栏右侧附加操作区（如“添加组合”按钮） */
  readonly headerActions?: React.ReactNode;
  readonly onSaveLayerOrder?: (order: Keymap["layerOrder"], baseOrder: Keymap["layerOrder"]) => Promise<void>;
  /** 默认视图模式（跟随设备设置） */
  readonly defaultView?: DefaultEmbedView;
  /** 默认紧凑模式（跟随设备设置） */
  readonly defaultCompactMode?: boolean;
  /** 紧凑列表：默认开启流式排布；关闭时按 listColumns 等宽列对齐 */
  readonly compactList?: boolean;
  /** 列对齐模式下的列数（1–6，默认 2） */
  readonly listColumns?: number;
  /** 默认导出倍率 */
  readonly defaultExportScale?: ExportImageScale;
  /** 默认导出背景 */
  readonly defaultExportTheme?: ExportImageTheme;
  /** 导出列表是否附带备注 */
  readonly showNotes?: boolean;
  /** 四字描述模式：键帽仅展示前 4 字（上2下2 / 上2下1 / 底部对齐） */
  readonly fourCharMode?: boolean;
  /** 可选显示语言（默认继承上下文，Obsidian 端随设备设置） */
  readonly locale?: ResolvedLocale;
  /** 可选默认最多展开层数（未传时默认全部展开，不影响插件默认行为） */
  readonly defaultMaxExpandedLayers?: number;
  /** 可选复制提示自动消失毫秒数（未传时常驻直至手动关闭） */
  readonly statusAutoHideMs?: number;
  /** 自定义配列映射（含内嵌自带 customLayout 与 layouts/ 目录加载结果） */
  readonly customLayouts?: Readonly<Record<string, KeyboardLayout>>;
  /** 自定义配列损坏错误信息映射 */
  readonly corruptedLayoutErrors?: Readonly<Record<string, string>>;
  /** 三处字体与字号设置（阶段 4） */
  readonly keyLabelFont?: FontSetting;
  readonly keyActionFont?: FontSetting;
  readonly listFont?: FontSetting;
  readonly legendFontSizePx?: number;
  /** 右上角纯图标设置按钮回调（阶段 4） */
  readonly onOpenSettings?: () => void;
  /** 剪贴板写入 PNG 不可用时的降级保存回调（如 Obsidian 写入仓库文件） */
  readonly onSaveImageFallback?: (
    pngBytes: Uint8Array,
    suggestedFileName: string,
  ) => Promise<string | null>;
  /** 可选导出偏好变更回调（持久化到设备设置） */
  readonly onExportPrefsChange?: (prefs: {
    exportScale: ExportImageScale;
    exportTheme: ExportImageTheme;
  }) => void;
}

interface ComputedLayerGeometry {
  readonly visibleKeys: readonly KeyDef[];
  readonly width: number;
  readonly height: number;
  readonly yOffset: number;
  readonly isTrimmed: boolean;
}

interface CategoryTarget {
  readonly layerKey: string;
  readonly category: string;
}

function isSameCategory(a: CategoryTarget | null, b: CategoryTarget | null): boolean {
  return a !== null && b !== null && a.layerKey === b.layerKey && a.category === b.category;
}

function isFuncRowKey(key: KeyDef): boolean {
  return key.y < 1;
}

function isNavZoneKey(key: KeyDef): boolean {
  return key.x >= 15.25 && key.y <= 2.25;
}

function isArrowZoneKey(key: KeyDef): boolean {
  return key.x >= 15.25 && key.y >= 4.25;
}

/**
 * 紧凑模式按区块裁剪无绑定的 F 区、导航区与方向键区，并重新计算包围盒以便按可用宽度等比放大。
 */
function computeLayerGeometry(
  allKeys: readonly KeyDef[],
  fullWidth: number,
  fullHeight: number,
  boundCodes: ReadonlySet<string>,
  compact: boolean,
): ComputedLayerGeometry {
  if (!compact) {
    return {
      visibleKeys: allKeys,
      width: fullWidth,
      height: fullHeight,
      yOffset: 0,
      isTrimmed: false,
    };
  }

  const hasFuncBinding = allKeys.some(
    (k) => isFuncRowKey(k) && boundCodes.has(k.code),
  );
  const hasNavBinding = allKeys.some(
    (k) => isNavZoneKey(k) && boundCodes.has(k.code),
  );
  const hasArrowBinding = allKeys.some(
    (k) => isArrowZoneKey(k) && boundCodes.has(k.code),
  );
  const showRightBlock = hasNavBinding || hasArrowBinding;

  const visibleKeys = allKeys.filter((k) => {
    if (isFuncRowKey(k)) {
      if (!hasFuncBinding) return false;
      if (k.x >= 15.25 && !hasNavBinding) return false;
      return true;
    }
    if (isNavZoneKey(k)) return hasNavBinding;
    if (isArrowZoneKey(k)) return hasArrowBinding;
    return true;
  });

  const yOffset = hasFuncBinding ? 0 : 1.25;
  const width = showRightBlock ? fullWidth : 15;
  const height = fullHeight - yOffset;
  const isTrimmed = !hasFuncBinding || !hasNavBinding || !hasArrowBinding;

  return { visibleKeys, width, height, yOffset, isTrimmed };
}

export function StackedKeymapView({
  keymap,
  mode,
  filterLayer,
  extraLayers = [],
  onKeyClick,
  headerActions,
  onSaveLayerOrder,
  defaultView = "keyboard-and-list",
  defaultCompactMode = true,
  compactList = true,
  listColumns = DEFAULT_LIST_COLUMNS,
  defaultExportScale = 2,
  defaultExportTheme = "light",
  showNotes = true,
  fourCharMode = false,
  locale: localeProp,
  defaultMaxExpandedLayers,
  statusAutoHideMs,
  customLayouts,
  corruptedLayoutErrors,
  keyLabelFont,
  keyActionFont,
  listFont,
  legendFontSizePx,
  onOpenSettings,
  onSaveImageFallback,
  onExportPrefsChange,
}: StackedKeymapViewProps) {
  const contextLocale = useLocale();
  const locale = localeProp ?? contextLocale;
  const t = (zh: string, en: string) => pickText(locale, zh, en);

  const legendSize = normalizeLegendFontSize(legendFontSizePx);

  const [compactMode, setCompactMode] = useState(defaultCompactMode);
  const [showList, setShowList] = useState(defaultView !== "keyboard-only");
  const [searchQuery, setSearchQuery] = useState("");
  const [orderOpen, setOrderOpen] = useState(false);
  const orderPanelId = useId();
  const [collapsedLayers, setCollapsedLayers] = useState<Set<string>>(() => {
    if (
      defaultMaxExpandedLayers === undefined ||
      filterLayer !== undefined
    ) {
      return new Set();
    }
    const initial = collectSortedLayers(keymap, extraLayers);
    const collapsed = new Set<string>();
    initial.forEach((layer, idx) => {
      if (idx >= defaultMaxExpandedLayers) {
        collapsed.add(getLayerKey(layer));
      }
    });
    return collapsed;
  });
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScale, setExportScale] =
    useState<ExportImageScale>(defaultExportScale);
  const [exportTheme, setExportTheme] =
    useState<ExportImageTheme>(defaultExportTheme);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!exportStatus || !statusAutoHideMs || statusAutoHideMs <= 0) return;
    const timer = window.setTimeout(() => {
      setExportStatus(null);
    }, statusAutoHideMs);
    return () => window.clearTimeout(timer);
  }, [exportStatus, statusAutoHideMs]);
  const [highlighted, setHighlighted] = useState<{
    layerKey: string;
    code: string;
  } | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<CategoryTarget | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CategoryTarget | null>(null);
  const [inspected, setInspected] = useState<{
    layer: Modifier[];
    keyDef: KeyDef;
    binding?: Binding;
  } | null>(null);

  const resolvedLayout = useMemo(
    () =>
      resolveKeymapLayout(keymap.layout, customLayouts, corruptedLayoutErrors),
    [corruptedLayoutErrors, customLayouts, keymap.layout],
  );
  const layout = resolvedLayout.layout;

  const allLayers = useMemo(() => {
    if (filterLayer !== undefined) {
      return [normalizeModifiers(filterLayer)];
    }
    return collectSortedLayers(keymap, extraLayers);
  }, [extraLayers, filterLayer, keymap]);
  const canReorder = filterLayer === undefined && (allLayers.length > 1 || orderOpen) && onSaveLayerOrder;

  const searchMatches = useMemo(
    () => searchBindings(keymap, searchQuery, layout),
    [keymap, layout, searchQuery],
  );

  const hasQuery = searchQuery.trim().length > 0;

  const matchedCodesByLayer = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const match of searchMatches) {
      let set = map.get(match.layerKey);
      if (!set) {
        set = new Set<string>();
        map.set(match.layerKey, set);
      }
      set.add(match.binding.code);
    }
    return map;
  }, [searchMatches]);

  const visibleLayers = useMemo(() => {
    if (!hasQuery) {
      return allLayers;
    }
    return allLayers.filter((layer) => {
      const key = getLayerKey(layer);
      return (matchedCodesByLayer.get(key)?.size ?? 0) > 0;
    });
  }, [allLayers, hasQuery, matchedCodesByLayer]);

  const layerViews = useMemo(() => visibleLayers.map((layer) => {
    const layerKey = getLayerKey(layer);
    const layerBindings = getBindingsForLayer(keymap, layer);
    const heldModSet = new Set<Modifier>(layer);
    const bindingByCode = new Map(layerBindings.map((binding) => [binding.code, binding]));
    const geom = computeLayerGeometry(
      layout.keys,
      layout.width,
      layout.height,
      new Set(bindingByCode.keys()),
      compactMode,
    );
    const categoryLegend = collectCategoryLegend(keymap, layerBindings, geom.visibleKeys, heldModSet);
    return { layer, layerKey, layerBindings, heldModSet, bindingByCode, geom, categoryLegend };
  }), [visibleLayers, keymap, layout, compactMode]);

  const findVisibleCategory = (target: CategoryTarget | null) => {
    if (!target || collapsedLayers.has(target.layerKey)) return undefined;
    return layerViews.find((view) => view.layerKey === target.layerKey)
      ?.categoryLegend.find((entry) => entry.category === target.category);
  };
  const hoveredEntry = findVisibleCategory(hoveredCategory);
  const selectedEntry = findVisibleCategory(selectedCategory);
  const activeCategory = hoveredEntry ? hoveredCategory : selectedEntry ? selectedCategory : null;
  const activeCategoryCodes = hoveredEntry?.keyCodes ?? selectedEntry?.keyCodes;
  const isCategoryPreview = Boolean(hoveredEntry) && !isSameCategory(hoveredCategory, selectedCategory);
  const isCategoryKeyActive = (layerKey: string, code: string) =>
    activeCategory?.layerKey === layerKey && activeCategoryCodes?.includes(code) === true;

  useEffect(() => {
    if (hoveredCategory && !hoveredEntry) setHoveredCategory(null);
    if (selectedCategory && !selectedEntry) setSelectedCategory(null);
  }, [hoveredCategory, hoveredEntry, selectedCategory, selectedEntry]);

  const clearCategoryInteraction = () => {
    setHoveredCategory(null);
    setSelectedCategory(null);
  };

  const toggleCategory = (target: CategoryTarget) => {
    setHoveredCategory(null);
    setSelectedCategory((previous) => isSameCategory(previous, target) ? null : target);
    setHighlighted(null);
    setInspected(null);
  };

  const toggleCollapse = (layerKey: string) => {
    setCollapsedLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layerKey)) {
        next.delete(layerKey);
      } else {
        next.add(layerKey);
      }
      return next;
    });
  };

  const handleCopyImage = async () => {
    if (exportBusy) return;
    const expandedLayers = visibleLayers.filter(
      (layer) => !collapsedLayers.has(getLayerKey(layer)),
    );
    if (expandedLayers.length === 0) {
      setExportStatus(
        t(
          "当前没有展开的修饰键层，请至少展开一个层后再复制图片",
          "No expanded modifier layers. Expand at least one layer before copying.",
        ),
      );
      return;
    }

    setExportBusy(true);
    setExportStatus(null);
    onExportPrefsChange?.({ exportScale, exportTheme });

    try {
      const rendered = renderKeymapSvg({
        keymap,
        layout,
        layers: expandedLayers,
        compactMode,
        includeList: showList,
        includeCategoryLegend: true,
        legendFontSizePx: legendSize,
        compactList,
        listColumns: clampListColumns(listColumns),
        showNotes,
        fourCharMode,
        locale,
        theme: exportTheme,
        fonts: {
          keyLabel: keyLabelFont,
          keyAction: keyActionFont,
          list: listFont,
        },
        measureTextWidth: getBrowserTextMeasurer(),
      });
      const pngBlob = await svgToPngBlob(
        rendered.svg,
        rendered.width,
        rendered.height,
        exportScale,
      );
      const copied = await copyPngBlobToClipboard(pngBlob);
      if (copied) {
        setExportStatus(
          locale === "en"
            ? `Copied image to clipboard (${rendered.layerCount} ${
                rendered.layerCount === 1 ? "layer" : "layers"
              } · ${exportScale}x · ${exportTheme})`
            : `已复制图片到剪贴板（${rendered.layerCount} 层 · ${exportScale}x · ${
                exportTheme === "dark" ? "深色" : "浅色"
              }）`,
        );
        setExportOpen(false);
        return;
      }

      if (onSaveImageFallback) {
        const bytes = await blobToUint8Array(pngBlob);
        const safeApp = keymap.app.replace(/[\\/:*?"<>|]/g, "_").trim() || "keymap";
        const savedPath = await onSaveImageFallback(
          bytes,
          `${safeApp}-${exportScale}x.png`,
        );
        if (savedPath) {
          setExportStatus(
            locale === "en"
              ? `Clipboard image unavailable; saved to vault: ${savedPath}`
              : `当前环境不支持剪贴板图片，已保存到仓库：${savedPath}`,
          );
          setExportOpen(false);
          return;
        }
      }

      setExportStatus(
        t(
          "当前环境不支持剪贴板图片写入，也未配置仓库保存回退",
          "Clipboard image copy is not supported in this environment.",
        ),
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setExportStatus(
        locale === "en"
          ? `Failed to render image: ${detail}`
          : `生成图片失败：${detail}`,
      );
    } finally {
      setExportBusy(false);
    }
  };

  const embedFontVars = useMemo((): CSSProperties => {
    const vars: CSSProperties & Record<string, string> = {};
    if (keyLabelFont?.family) {
      vars["--keynote-font-key-label"] = keyLabelFont.family;
    }
    if (keyLabelFont?.sizePx) {
      vars["--keynote-size-key-label"] = `${Math.min(keyLabelFont.sizePx, 13)}px`;
    }
    if (keyActionFont?.family) {
      vars["--keynote-font-key-action"] = keyActionFont.family;
    }
    if (keyActionFont?.sizePx) {
      vars["--keynote-size-key-action"] = `${Math.min(keyActionFont.sizePx, 13)}px`;
    }
    if (listFont?.family) {
      vars["--keynote-font-list"] = listFont.family;
    }
    if (listFont?.sizePx) {
      vars["--keynote-size-list"] = `${listFont.sizePx}px`;
    }
    vars["--keynote-size-legend"] = `${legendSize}px`;
    return vars;
  }, [keyActionFont, keyLabelFont, listFont, legendSize]);

  return (
    <div
      className="keynote-embed-root"
      style={embedFontVars}
      onMouseDown={(e) => {
        // 阻止点击可视化内部时把 Obsidian 实时预览切回源码模式
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
    >
      {/* Embed Header: App title, Search (flex, zero overlap), Compact/Full toggle, Actions, Inline badge */}
      <div className="keynote-embed-header">
        <div className="keynote-embed-title-group">
          <span className="keynote-embed-app-name">{keymap.app}</span>
          <span className="keynote-embed-count">
            {locale === "en"
              ? `${keymap.bindings.length} shortcuts`
              : `共 ${keymap.bindings.length} 条`}
          </span>
        </div>

        <div className="keynote-embed-controls">
          <div className="keynote-embed-search-wrap">
            <Search
              size={13}
              className="keynote-embed-search-icon"
              aria-hidden="true"
            />
            <input
              type="text"
              role="searchbox"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("搜索快捷键...", "Search shortcuts...")}
              aria-label={t("搜索嵌入键盘快捷键", "Search embedded shortcuts")}
              className="keynote-embed-search-input"
            />
            {hasQuery ? (
              <button
                type="button"
                aria-label={t("清空嵌入搜索", "Clear search")}
                onClick={() => setSearchQuery("")}
                className="keynote-embed-search-clear"
              >
                <X size={12} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="keynote-embed-btn"
            aria-pressed={!compactMode}
            onClick={() => setCompactMode((prev) => !prev)}
            title={
              compactMode
                ? t(
                    "当前为紧凑模式（已隐藏无绑定的功能/导航/方向区），点击切换完整键盘",
                    "Compact mode (unused F/nav/arrow zones hidden). Click for full keyboard.",
                  )
                : t(
                    "当前为完整 ANSI-87 键盘，点击切换紧凑模式",
                    "Full keyboard. Click for compact mode.",
                  )
            }
          >
            {compactMode ? (
              <>
                <Maximize2 size={12} aria-hidden="true" />
                <span>{t("完整键盘", "Full keyboard")}</span>
              </>
            ) : (
              <>
                <Minimize2 size={12} aria-hidden="true" />
                <span>{t("紧凑模式", "Compact")}</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="keynote-embed-btn"
            aria-pressed={showList}
            onClick={() => setShowList((prev) => !prev)}
            title={
              showList
                ? t(
                    "当前显示键盘下方列表，点击切换仅键盘",
                    "Showing list below keyboard. Click to hide list.",
                  )
                : t(
                    "当前仅显示键盘，点击显示下方列表",
                    "Keyboard only. Click to show list.",
                  )
            }
          >
            <List size={12} aria-hidden="true" />
            <span>
              {showList
                ? t("隐藏列表", "Hide list")
                : t("显示列表", "Show list")}
            </span>
          </button>

          <button
            type="button"
            className="keynote-embed-btn"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen((prev) => !prev)}
            title={t(
              "复制当前展开层为 PNG 图片（不支持剪贴板时自动保存到仓库）",
              "Copy expanded layers as PNG image (falls back to saving in vault).",
            )}
          >
            <ImageIcon size={12} aria-hidden="true" />
            <span>{t("复制图片", "Copy image")}</span>
          </button>

          {headerActions}
          {canReorder ? (
            <button type="button" className="keynote-embed-btn" aria-expanded={orderOpen}
              aria-controls={orderOpen ? orderPanelId : undefined} onClick={() => setOrderOpen((open) => !open)}>
              <ListOrdered size={12} aria-hidden="true" />
              {t("调整顺序", "Reorder layers")}
            </button>
          ) : null}

          {mode === "inline" ? (
            <span className="keynote-embed-badge" data-testid="inline-badge">
              {t("内嵌", "Inline")}
            </span>
          ) : null}

          {onOpenSettings ? (
            <button
              type="button"
              className="keynote-embed-icon-btn"
              aria-label={t("打开插件设置", "Open plugin settings")}
              title={t("打开插件设置", "Open plugin settings")}
              onClick={onOpenSettings}
            >
              <Settings size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {canReorder && orderOpen ? (
        <LayerOrderPanel id={orderPanelId} layers={allLayers} savedOrder={keymap.layerOrder} locale={locale}
          onSave={canReorder} onClose={() => setOrderOpen(false)} />
      ) : null}

      {resolvedLayout.fallbackWarning ? (
        <div
          className="keynote-embed-error"
          role="alert"
          style={{ marginBottom: 8 }}
        >
          {resolvedLayout.fallbackWarning}
        </div>
      ) : null}

      {exportOpen ? (
        <div
          className="keynote-embed-add-layer-bar"
          role="region"
          aria-label={t("复制图片选项", "Copy image options")}
          style={{ marginBottom: 8 }}
        >
          <span>{t("倍率：", "Scale:")}</span>
          {([1, 2, 3] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={exportScale === s}
              onClick={() => setExportScale(s)}
              className={`keynote-embed-mod-chip ${
                exportScale === s ? "keynote-embed-mod-chip-active" : ""
              }`}
            >
              {s}x
            </button>
          ))}
          <span style={{ marginLeft: 4 }}>{t("背景：", "Theme:")}</span>
          {(
            [
              ["light", t("浅色", "Light")],
              ["dark", t("深色", "Dark")],
            ] as const
          ).map(([th, label]) => (
            <button
              key={th}
              type="button"
              aria-pressed={exportTheme === th}
              onClick={() => setExportTheme(th)}
              className={`keynote-embed-mod-chip ${
                exportTheme === th ? "keynote-embed-mod-chip-active" : ""
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={exportBusy}
            className="keynote-embed-btn keynote-embed-btn-primary"
            onClick={() => void handleCopyImage()}
          >
            {exportBusy ? t("生成中...", "Rendering...") : t("立即复制", "Copy PNG")}
          </button>
          <button
            type="button"
            disabled={exportBusy}
            className="keynote-embed-btn"
            onClick={() => setExportOpen(false)}
          >
            {t("取消", "Cancel")}
          </button>
        </div>
      ) : null}

      {exportStatus ? (
        <div
          className="keynote-embed-detail"
          role="status"
          style={{ marginBottom: 8 }}
        >
          <div className="keynote-embed-detail-main">
            <span className="keynote-embed-detail-action">{exportStatus}</span>
          </div>
          <button
            type="button"
            aria-label="关闭图片提示"
            onClick={() => setExportStatus(null)}
            className="keynote-embed-icon-btn"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Inline-only compact detail strip when user clicks a key */}
      {!onKeyClick && inspected ? (
        <div className="keynote-embed-detail" role="region" aria-label="按键详情">
          <div className="keynote-embed-detail-main">
            <strong className="keynote-embed-detail-shortcut">
              {formatShortcut(inspected.layer, inspected.keyDef.label)}
            </strong>
            {inspected.binding ? (
              <>
                <span className="keynote-embed-detail-action">
                  {inspected.binding.action || "（未命名操作）"}
                </span>
                {inspected.binding.category ? (
                  <span className="keynote-embed-badge">
                    {inspected.binding.category}
                  </span>
                ) : null}
                {inspected.binding.marker ? (
                  <span className="keynote-embed-detail-marker">
                    {t("标记：", "Marker: ")}{inspected.binding.marker}
                  </span>
                ) : null}
                {inspected.binding.note ? (
                  <span className="keynote-embed-detail-note">
                    {inspected.binding.note}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="keynote-embed-detail-note">未绑定</span>
            )}
          </div>
          <button
            type="button"
            aria-label="关闭按键详情"
            onClick={() => setInspected(null)}
            className="keynote-embed-icon-btn"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Stacked Keyboards */}
      {visibleLayers.length === 0 ? (
        <div className="keynote-embed-empty">
          没有匹配「{searchQuery.trim()}」的快捷键
        </div>
      ) : (
        <div className="keynote-embed-stack">
          {layerViews.map(({ layer, layerKey, layerBindings, heldModSet, bindingByCode, geom, categoryLegend }) => {
            const layerLabel = formatLayerLabel(layer, locale);
            const isCollapsed = collapsedLayers.has(layerKey);
            const matchedCodes = matchedCodesByLayer.get(layerKey);

            return (
              <section
                key={layerKey || "__default__"}
                className="keynote-embed-layer-section"
                data-layer-key={layerKey || "default"}
                data-compact={compactMode ? "true" : "false"}
                aria-label={`${layerLabel}键盘`}
              >
                <button
                  type="button"
                  className="keynote-embed-layer-heading"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleCollapse(layerKey)}
                >
                  <span className="keynote-embed-layer-title">
                    {isCollapsed ? (
                      <ChevronRight size={13} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={13} aria-hidden="true" />
                    )}
                    <span>
                      {locale === "en"
                        ? `${layerLabel} · ${layerBindings.length}`
                        : `${layerLabel} · ${layerBindings.length} 条`}
                    </span>
                  </span>
                  {hasQuery && matchedCodes ? (
                    <span className="keynote-embed-match-count">
                      {locale === "en"
                        ? `${matchedCodes.size} matched`
                        : `命中 ${matchedCodes.size} 项`}
                    </span>
                  ) : null}
                </button>

                {!isCollapsed ? (
                  <>
                    <div className="keynote-embed-stage">
                      <div
                        className="keynote-embed-canvas"
                        style={{
                          aspectRatio: `${geom.width} / ${geom.height}`,
                        }}
                      >
                        {geom.visibleKeys.map((keyDef) => {
                          const isHeldMod = isKeyHeldAsModifier(
                            keyDef,
                            heldModSet,
                          );
                          const binding = isHeldMod
                            ? undefined
                            : bindingByCode.get(keyDef.code);
                          const customHex = binding
                            ? getBindingCategoryColor(keymap, binding.category)
                            : undefined;
                          const boundCustomStyle: CSSProperties | undefined =
                            customHex
                              ? {
                                  backgroundColor: customHex,
                                  borderColor: customHex,
                                  color: getContrastTextColor(customHex),
                                }
                              : undefined;
                          const isMatched = Boolean(
                            matchedCodes?.has(keyDef.code),
                          );
                          const isHighlighted = activeCategory
                            ? isCategoryKeyActive(layerKey, keyDef.code)
                            : (highlighted?.layerKey === layerKey &&
                              highlighted.code === keyDef.code) ||
                            (inspected &&
                              getLayerKey(inspected.layer) === layerKey &&
                              inspected.keyDef.code === keyDef.code);

                          const classes = ["keynote-embed-key"];
                          if (isHeldMod) {
                            classes.push("keynote-embed-key-held");
                          } else if (binding) {
                            classes.push("keynote-embed-key-bound");
                          }
                          if (isMatched) {
                            classes.push("keynote-embed-key-match");
                          }
                          if (isHighlighted) {
                            classes.push("keynote-embed-key-highlighted");
                          }

                          const tooltipText = isHeldMod
                            ? `${keyDef.label}（当前层修饰键）`
                            : binding
                              ? `${formatShortcut(layer, keyDef.label)}：${
                                  binding.action || "（未命名操作）"
                                }${binding.category ? ` [${binding.category}]` : ""}${
                                  binding.marker ? `\n${t("标记：", "Marker: ")}${binding.marker}` : ""
                                }${
                                  binding.note ? `\n${binding.note}` : ""
                                }`
                              : `${formatShortcut(layer, keyDef.label)}（未绑定）`;

                          const isDecal = keyDef.d === true;
                          const hasRot =
                            typeof keyDef.r === "number" && keyDef.r !== 0;
                          const originX =
                            hasRot && keyDef.rx !== undefined
                              ? `${((keyDef.rx - keyDef.x) / keyDef.w) * 100}%`
                              : "0%";
                          const originY =
                            hasRot && keyDef.ry !== undefined
                              ? `${((keyDef.ry - keyDef.y) / keyDef.h) * 100}%`
                              : "0%";

                          return (
                            <div
                              key={`${keyDef.code}-${keyDef.x}-${keyDef.y}`}
                              className="keynote-embed-key-slot"
                              style={{
                                left: `${(keyDef.x / geom.width) * 100}%`,
                                top: `${((keyDef.y - geom.yOffset) / geom.height) * 100}%`,
                                width: `${(keyDef.w / geom.width) * 100}%`,
                                height: `${(keyDef.h / geom.height) * 100}%`,
                                transform: hasRot
                                  ? `rotate(${keyDef.r}deg)`
                                  : undefined,
                                transformOrigin: hasRot
                                  ? `${originX} ${originY}`
                                  : undefined,
                              }}
                            >
                              {isDecal ? (
                                <div
                                  className="keynote-embed-key"
                                  aria-hidden="true"
                                  style={{
                                    borderStyle: "dashed",
                                    opacity: 0.55,
                                    pointerEvents: "none",
                                  }}
                                >
                                  <span className="keynote-embed-key-label">
                                    {keyDef.label}
                                  </span>
                                </div>
                              ) : (
                              <button
                                type="button"
                                disabled={isHeldMod}
                                data-key-code={keyDef.code}
                                data-held-modifier={isHeldMod ? "true" : "false"}
                                data-has-binding={binding ? "true" : "false"}
                                data-highlighted={
                                  isHighlighted ? "true" : "false"
                                }
                                data-search-match={isMatched ? "true" : "false"}
                                title={tooltipText}
                                className={classes.join(" ")}
                                style={boundCustomStyle}
                                onClick={(e) => {
                                  if (isHeldMod) return;
                                  clearCategoryInteraction();
                                  setHighlighted({
                                    layerKey,
                                    code: keyDef.code,
                                  });
                                  if (onKeyClick) {
                                    onKeyClick({
                                      layer,
                                      keyDef,
                                      binding,
                                      anchorEl: e.currentTarget,
                                    });
                                  } else {
                                    setInspected({
                                      layer: [...layer],
                                      keyDef:
                                        findKeyDef(layout, keyDef.code) ??
                                        keyDef,
                                      binding,
                                    });
                                  }
                                }}
                              >
                                <span className="keynote-embed-key-heading">
                                  <span className="keynote-embed-key-label">{keyDef.label}</span>
                                  {binding?.marker ? (
                                    <span className="keynote-embed-key-label keynote-embed-key-marker" title={binding.marker}>{binding.marker}</span>
                                  ) : null}
                                </span>
                                {binding ? (() => {
                                  const actionLayout = formatKeycapActionLines(
                                    binding.action || "（未命名）",
                                    fourCharMode,
                                  );
                                  if (
                                    actionLayout.twoLine &&
                                    actionLayout.lines.length >= 2
                                  ) {
                                    return (
                                      <span className="keynote-embed-key-action keynote-embed-key-action-two-line">
                                        <span>{actionLayout.lines[0]}</span>
                                        <span>{actionLayout.lines[1]}</span>
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="keynote-embed-key-action">
                                      {actionLayout.lines[0] ?? "（未命名）"}
                                    </span>
                                  );
                                })() : null}
                              </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {categoryLegend.length > 0 ? (
                      <div
                        className="keynote-category-legend"
                        role="list"
                        aria-label={`${layerLabel}${t("分类图例", " category legend")}`}
                      >
                        {categoryLegend.map((entry) => {
                          const target = { layerKey, category: entry.category };
                          const isSelected = isSameCategory(selectedCategory, target);
                          return (
                            <div key={entry.category} className="keynote-category-legend-item" role="listitem">
                              <button
                                type="button"
                                className="keynote-category-legend-button"
                                aria-pressed={isSelected}
                                onPointerEnter={(event) => {
                                  if (event.pointerType !== "touch") setHoveredCategory(target);
                                }}
                                onPointerLeave={() => setHoveredCategory((previous) => isSameCategory(previous, target) ? null : previous)}
                                onPointerCancel={() => setHoveredCategory((previous) => isSameCategory(previous, target) ? null : previous)}
                                onClick={() => toggleCategory(target)}
                              >
                                <span
                                  aria-hidden="true"
                                  className="keynote-category-legend-swatch"
                                  style={entry.color ? { backgroundColor: entry.color } : undefined}
                                />
                                <span className="keynote-category-legend-label">
                                  {formatCategoryLegendEntry(entry, locale)}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    {/* Per-layer full shortcut list below keyboard: click to highlight key */}
                    {showList && layerBindings.length > 0 ? (
                      <div
                        className={`keynote-embed-layer-list ${
                          compactList ? "" : "keynote-embed-layer-list-grid"
                        }`}
                        style={
                          compactList
                            ? undefined
                            : ({
                                "--keynote-list-cols": String(
                                  clampListColumns(listColumns),
                                ),
                              } as CSSProperties)
                        }
                        role="list"
                        aria-label={`${layerLabel}快捷键列表`}
                      >
                        {layerBindings.map((binding) => {
                          const keyDef = findKeyDef(layout, binding.code);
                          const isOrphan = !keyDef;
                          const keyLabel = keyDef?.label ?? binding.code;
                          const shortcutText = formatShortcut(layer, keyLabel);
                          const isCategoryMatch = isCategoryKeyActive(layerKey, binding.code);
                          const isItemActive = activeCategory
                            ? isCategoryMatch && !isCategoryPreview
                            : highlighted?.layerKey === layerKey && highlighted.code === binding.code;
                          const isItemPreview = isCategoryMatch && isCategoryPreview;
                          return (
                            <button
                              key={binding.code}
                              type="button"
                              className={`keynote-embed-list-item ${
                                isItemActive ? "keynote-embed-list-item-active" : ""
                              } ${isItemPreview ? "keynote-embed-list-item-preview" : ""}`}
                              onClick={() => {
                                clearCategoryInteraction();
                                setHighlighted({
                                  layerKey,
                                  code: binding.code,
                                });
                              }}
                            >
                              <kbd className="keynote-embed-list-key">
                                {shortcutText}
                              </kbd>
                              <span className="keynote-embed-list-action">
                                {binding.action || "（未命名操作）"}
                                {showNotes && binding.note.trim()
                                  ? ` · ${binding.note.trim()}`
                                  : ""}
                              </span>
                              {isOrphan ? (
                                <span className="keynote-embed-badge">
                                  {t("当前配列无此键", "Not in layout")}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
