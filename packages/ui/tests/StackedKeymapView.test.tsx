// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANSI_87_LAYOUT, type Keymap } from "@keynote/core";
import { KeyBindingPopover, StackedKeymapView } from "../src/index.js";
import { DEVICE_SETTINGS_CHANGED_EVENT, getObsidianDeviceSettings, resetObsidianDeviceSettings, updateObsidianDeviceSettings } from "../../../apps/obsidian/src/deviceSettingsStore.js";

afterEach(() => {
  cleanup();
});

const MULTI_LAYER_KEYMAP: Keymap = {
  version: 1,
  app: "SolidWorks",
  layout: "ansi-87",
  bindings: [
    {
      mods: ["Ctrl", "Shift"],
      code: "KeyP",
      action: "命令面板",
      note: "跨层测试备注",
      category: "导航",
    },
    {
      mods: ["Ctrl"],
      code: "KeyS",
      action: "保存",
      note: "保存零件",
      category: "文件",
    },
    {
      mods: [],
      code: "KeyF",
      action: "整屏显示",
      note: "",
      category: "视图",
    },
  ],
};

it("loads, saves and resets legend size without replacing existing Obsidian preferences", () => {
  const app = { vault: { getName: () => "Legend Settings" } } as Parameters<typeof getObsidianDeviceSettings>[0];
  const storageKey = "keynote.device-settings.v1:obsidian:Legend Settings";
  const legacyKey = "mamekeynote.device-settings.v1:obsidian:Legend Settings";
  const mouseKey = "mousekeynote.device-settings.v1:obsidian:Legend Settings";
  const legacySettings = JSON.stringify({ dataDir: "Legacy", legendFontSizePx: 22 });
  const mouseSettings = JSON.stringify({ dataDir: "MouseKeyNote", legendFontSizePx: 8 });
  const stored = new Map([[legacyKey, legacySettings], [mouseKey, mouseSettings]]);
  const ownEvent = vi.fn();
  const otherEvent = vi.fn();
  const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
    },
  });
  window.addEventListener(DEVICE_SETTINGS_CHANGED_EVENT, ownEvent);
  window.addEventListener("mousekeynote:device-settings-changed", otherEvent);
  window.addEventListener("mamekeynote:device-settings-changed", otherEvent);
  try {
    expect(DEVICE_SETTINGS_CHANGED_EVENT).toBe("keynote:device-settings-changed");
    expect(getObsidianDeviceSettings(app)).toMatchObject({ dataDir: "KeyNote", legendFontSizePx: 10 });
    stored.set(storageKey, JSON.stringify({ dataDir: "快捷键", listFont: { family: "Inter", sizePx: 16 } }));
    expect(getObsidianDeviceSettings(app)).toMatchObject({ dataDir: "快捷键", legendFontSizePx: 10, listFont: { family: "Inter", sizePx: 16 } });
    updateObsidianDeviceSettings(app, { legendFontSizePx: 18 });
    expect(getObsidianDeviceSettings(app)).toMatchObject({ legendFontSizePx: 18, dataDir: "快捷键", listFont: { sizePx: 16 } });
    stored.set(storageKey, JSON.stringify({ legendFontSizePx: 99 }));
    expect(getObsidianDeviceSettings(app).legendFontSizePx).toBe(10);
    resetObsidianDeviceSettings(app);
    expect(getObsidianDeviceSettings(app)).toMatchObject({ dataDir: "KeyNote", legendFontSizePx: 10 });
    expect(stored.get(legacyKey)).toBe(legacySettings);
    expect(stored.get(mouseKey)).toBe(mouseSettings);
    expect(ownEvent).toHaveBeenCalledTimes(2);
    expect(otherEvent).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener(DEVICE_SETTINGS_CHANGED_EVENT, ownEvent);
    window.removeEventListener("mousekeynote:device-settings-changed", otherEvent);
    window.removeEventListener("mamekeynote:device-settings-changed", otherEvent);
    if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
    else Reflect.deleteProperty(window, "localStorage");
  }
});

describe("StackedKeymapView (Obsidian embed renderer)", () => {
  it("renders a marker beside the key label, reveals its full text and searches it by layer", async () => {
    const user = userEvent.setup();
    const keymap: Keymap = { ...MULTI_LAYER_KEYMAP, bindings: [
      { ...MULTI_LAYER_KEYMAP.bindings[1]!, action: "保存文件", marker: "常用长标记123" },
      { ...MULTI_LAYER_KEYMAP.bindings[2]!, code: "KeyS", marker: "2D" },
      MULTI_LAYER_KEYMAP.bindings[0]!,
    ] };
    const { container } = render(<StackedKeymapView keymap={keymap} mode="inline" fourCharMode />);
    const key = container.querySelector<HTMLButtonElement>('[data-layer-key="Ctrl"] [data-key-code="KeyS"]')!;
    expect(key.querySelector(".keynote-embed-key-marker")).toHaveTextContent("常用长标记123");
    expect(key.querySelector(".keynote-embed-key-action-two-line")).toHaveTextContent("保存文件");
    expect(key.title).toContain("常用长标记123");
    expect(container.querySelector('[data-layer-key="default"] [data-key-code="KeyS"] .keynote-embed-key-marker')).toHaveTextContent("2D");
    expect(container.querySelector('[data-layer-key="Ctrl+Shift"] [data-key-code="KeyP"] .keynote-embed-key-marker')).toBeNull();
    await user.type(screen.getByRole("searchbox"), "长标记123");
    expect(container.querySelectorAll("[data-layer-key]")).toHaveLength(1);
    await user.click(key);
    expect(screen.getByRole("region", { name: "按键详情" })).toHaveTextContent("常用长标记123");
  });
  it("keeps layer order in draft until Done, supports moving the base layer and restoring defaults", async () => {
    const user = userEvent.setup();
    const save = vi.fn(async () => {});
    const props = { keymap: MULTI_LAYER_KEYMAP, mode: "reference" as const, locale: "en" as const, onSaveLayerOrder: save };
    const { container, rerender } = render(<StackedKeymapView {...props} />);
    const order = () => Array.from(container.querySelectorAll("[data-layer-key]"), (row) => row.getAttribute("data-layer-key"));
    const open = () => user.click(screen.getByRole("button", { name: "Reorder layers" }));
    await open();
    await user.click(screen.getByRole("button", { name: "Move Base down" }));
    expect(order()).toEqual(["default", "Ctrl", "Ctrl+Shift"]);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save).not.toHaveBeenCalled();

    await open();
    await user.click(screen.getByRole("button", { name: "Move Base down" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    const savedOrder = [["Ctrl"], [], ["Ctrl", "Shift"]];
    expect(save).toHaveBeenCalledWith(savedOrder, undefined);
    rerender(<StackedKeymapView {...props} keymap={{ ...MULTI_LAYER_KEYMAP, layerOrder: savedOrder }} />);
    expect(order()).toEqual(["Ctrl", "default", "Ctrl+Shift"]);
    await open();
    await user.click(screen.getByRole("button", { name: "Restore default" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(save).toHaveBeenLastCalledWith(undefined, savedOrder);
    rerender(<StackedKeymapView {...props} filterLayer={["Ctrl"]} />);
    expect(screen.queryByRole("button", { name: "Reorder layers" })).not.toBeInTheDocument();
  });

  it("reorders a layer with touch pointer events", async () => {
    const user = userEvent.setup();
    const save = vi.fn(async () => {});
    render(<StackedKeymapView keymap={MULTI_LAYER_KEYMAP} mode="reference" locale="en" onSaveLayerOrder={save} />);
    await user.click(screen.getByRole("button", { name: "Reorder layers" }));
    const list = within(screen.getByRole("region", { name: "Reorder layers" })).getByRole("list");
    Object.defineProperty(list, "setPointerCapture", { value: vi.fn() });
    const hitTest = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
    const target = within(list).getByText("Ctrl + Shift");
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => target });
    try {
      const pointer = (name: string, element: Element) => {
        const event = new MouseEvent(name, { bubbles: true, button: 0 });
        Object.defineProperties(event, { pointerType: { value: "touch" }, pointerId: { value: 1 } });
        fireEvent(element, event);
      };
      pointer("pointerdown", screen.getByRole("button", { name: "Drag Base" }));
      pointer("pointermove", list);
      pointer("pointerup", list);
    } finally {
      if (hitTest) Object.defineProperty(document, "elementFromPoint", hitTest);
      else Reflect.deleteProperty(document, "elementFromPoint");
    }
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(save).toHaveBeenCalledWith([["Ctrl"], ["Ctrl", "Shift"], []], undefined);
  });
  it("previews and locks the exact category in its own layer, including the shortcut list", async () => {
    const user = userEvent.setup();
    const onKeyClick = vi.fn();
    const keymap: Keymap = {
      version: 1, app: "CAD", layout: "ansi-87",
      categoryColors: { 编辑: "#15803d", 视图: "#15803d" },
      bindings: [
        { mods: [], code: "KeyA", action: "撤销", note: "", category: "编辑" },
        { mods: [], code: "KeyS", action: "重做", note: "", category: "编辑" },
        { mods: [], code: "KeyD", action: "旋转", note: "", category: "视图" },
        { mods: [], code: "KeyF", action: "保存", note: "", category: "" },
        { mods: [], code: "Numpad1", action: "隐藏编辑", note: "", category: "编辑" },
        { mods: ["Ctrl"], code: "KeyA", action: "组合编辑", note: "", category: "编辑" },
      ],
    };
    const { container } = render(<StackedKeymapView keymap={keymap} mode="reference" onKeyClick={onKeyClick} />);
    const region = screen.getByRole("region", { name: "默认层键盘" });
    const legend = within(region).getByRole("list", { name: "默认层分类图例" });
    expect(legend).not.toHaveTextContent("Numpad1");
    const edit = within(legend).getByRole("button", { name: "编辑（2）" });
    const view = within(legend).getByRole("button", { name: "视图（1）" });
    const uncategorized = within(legend).getByRole("button", { name: "未分类（1）" });
    const ctrlEdit = within(screen.getByRole("list", { name: "Ctrl分类图例" })).getByRole("button");
    const list = within(region).getByRole("list", { name: "默认层快捷键列表" });
    const undo = within(list).getByRole("button", { name: /撤销/ });
    const redo = within(list).getByRole("button", { name: /重做/ });
    const rotate = within(list).getByRole("button", { name: /旋转/ });
    const highlightedKeys = () => Array.from(container.querySelectorAll<HTMLButtonElement>('button[data-highlighted="true"]'), (key) => [
      key.closest<HTMLElement>("[data-layer-key]")?.dataset.layerKey,
      key.dataset.keyCode,
    ]);

    await user.hover(edit);
    expect(highlightedKeys()).toEqual([["default", "KeyA"], ["default", "KeyS"]]);
    expect(undo).toHaveClass("keynote-embed-list-item-preview");
    expect(redo).toHaveClass("keynote-embed-list-item-preview");
    expect(rotate).not.toHaveClass("keynote-embed-list-item-preview");
    expect(edit).toHaveAttribute("aria-pressed", "false");
    expect(legend.querySelector(".keynote-category-legend-swatch")).toHaveStyle({ backgroundColor: "#15803d" });
    await user.unhover(edit);
    expect(highlightedKeys()).toEqual([]);

    await user.click(edit);
    await user.unhover(edit);
    expect(edit).toHaveAttribute("aria-pressed", "true");
    expect(undo).toHaveClass("keynote-embed-list-item-active");
    expect(redo).toHaveClass("keynote-embed-list-item-active");
    expect(highlightedKeys()).toEqual([["default", "KeyA"], ["default", "KeyS"]]);
    await user.hover(view);
    expect(highlightedKeys()).toEqual([["default", "KeyD"]]);
    expect(undo).not.toHaveClass("keynote-embed-list-item-active");
    expect(rotate).toHaveClass("keynote-embed-list-item-preview");
    await user.unhover(view);
    expect(highlightedKeys()).toEqual([["default", "KeyA"], ["default", "KeyS"]]);

    await user.click(ctrlEdit);
    await user.unhover(ctrlEdit);
    expect(edit).toHaveAttribute("aria-pressed", "false");
    expect(ctrlEdit).toHaveAttribute("aria-pressed", "true");
    expect(highlightedKeys()).toEqual([["Ctrl", "KeyA"]]);
    await user.click(ctrlEdit);
    expect(ctrlEdit).toHaveAttribute("aria-pressed", "false");
    expect(highlightedKeys()).toEqual([]);

    uncategorized.focus();
    await user.keyboard("[Space]");
    expect(uncategorized).toHaveAttribute("aria-pressed", "true");
    expect(highlightedKeys()).toEqual([["default", "KeyF"]]);
    await user.click(rotate);
    expect(uncategorized).toHaveAttribute("aria-pressed", "false");
    expect(highlightedKeys()).toEqual([["default", "KeyD"]]);
    expect(onKeyClick).not.toHaveBeenCalled();
    await user.click(edit);
    await user.click(region.querySelector<HTMLButtonElement>('button[data-key-code="KeyF"]')!);
    expect(edit).toHaveAttribute("aria-pressed", "false");
    expect(highlightedKeys()).toEqual([["default", "KeyF"]]);
    expect(onKeyClick).toHaveBeenCalledTimes(1);
  });

  it("keeps legends visible without the list and respects font, search, and folded layers", async () => {
    const user = userEvent.setup();
    const props = { keymap: MULTI_LAYER_KEYMAP, mode: "inline" as const, defaultView: "keyboard-only" as const };
    const { container, rerender } = render(<StackedKeymapView {...props} />);
    const root = container.querySelector<HTMLElement>(".keynote-embed-root")!;
    expect(root.style.getPropertyValue("--keynote-size-legend")).toBe("10px");
    expect(screen.queryByRole("list", { name: "默认层快捷键列表" })).not.toBeInTheDocument();
    const legendButton = () => within(screen.getByRole("list", { name: "默认层分类图例" })).getByRole("button");
    expect(legendButton()).toHaveTextContent("视图（1）");
    rerender(<StackedKeymapView {...props} legendFontSizePx={18} listFont={{ family: "Inter", sizePx: 12 }} />);
    expect(root.style.getPropertyValue("--keynote-size-legend")).toBe("18px");
    expect(root.style.getPropertyValue("--keynote-font-list")).toBe("Inter");
    expect(root.style.getPropertyValue("--keynote-size-list")).toBe("12px");
    await user.click(legendButton());
    const key = () => container.querySelector('button[data-key-code="KeyF"]');
    expect(key()).toHaveAttribute("data-highlighted", "true");
    await user.type(screen.getByRole("searchbox"), "整屏显示");
    expect(key()).toHaveAttribute("data-search-match", "true");
    expect(key()).toHaveAttribute("data-highlighted", "true");
    const heading = screen.getByRole("button", { name: /默认层 · 1 条/ });
    await user.click(heading);
    expect(screen.queryByRole("list", { name: "默认层分类图例" })).not.toBeInTheDocument();
    await user.click(heading);
    expect(legendButton()).toHaveAttribute("aria-pressed", "false");
    expect(key()).toHaveAttribute("data-highlighted", "false");
    expect(key()).toHaveAttribute("data-search-match", "true");
    await user.click(legendButton());
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "命令面板");
    expect(screen.queryByRole("list", { name: "默认层分类图例" })).not.toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox"));
    expect(legendButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("stacks layers in canonical order, marks held modifiers disabled, and shows inline badge", () => {
    render(<StackedKeymapView keymap={MULTI_LAYER_KEYMAP} mode="inline" />);

    expect(screen.getByTestId("inline-badge")).toHaveTextContent("内嵌");

    const sections = screen.getAllByRole("region", { name: /键盘$/ });
    expect(sections.map((el) => el.getAttribute("data-layer-key"))).toEqual([
      "default",
      "Ctrl",
      "Ctrl+Shift",
    ]);

    // In Ctrl layer, both ControlLeft and ControlRight are held & disabled without "按住" text
    const ctrlSection = sections[1]!;
    const leftCtrl = ctrlSection.querySelector(
      'button[data-key-code="ControlLeft"]',
    );
    const rightCtrl = ctrlSection.querySelector(
      'button[data-key-code="ControlRight"]',
    );
    expect(leftCtrl).toHaveAttribute("data-held-modifier", "true");
    expect(leftCtrl).toBeDisabled();
    expect(leftCtrl).not.toHaveTextContent("按住");
    expect(rightCtrl).toHaveAttribute("data-held-modifier", "true");
    expect(rightCtrl).toBeDisabled();

    // Default compact mode hides unbound F-row / Nav / Arrow zones (61 keys in main block)
    expect(ctrlSection.querySelector('button[data-key-code="F1"]')).toBeNull();
    expect(ctrlSection.querySelector('button[data-key-code="Home"]')).toBeNull();
    expect(ctrlSection.querySelector('button[data-key-code="ArrowUp"]')).toBeNull();
  });

  it("toggles between compact mode and full keyboard, and highlights key when clicking layer list item", async () => {
    const user = userEvent.setup();
    render(<StackedKeymapView keymap={MULTI_LAYER_KEYMAP} mode="inline" />);

    // Toggle to full keyboard -> F1, Home, ArrowUp appear
    await user.click(screen.getByRole("button", { name: "完整键盘" }));
    const ctrlSection = screen.getByRole("region", { name: "Ctrl键盘" });
    expect(ctrlSection.querySelector('button[data-key-code="F1"]')).not.toBeNull();
    expect(ctrlSection.querySelector('button[data-key-code="Home"]')).not.toBeNull();
    expect(ctrlSection.querySelector('button[data-key-code="ArrowUp"]')).not.toBeNull();

    // Click item in per-layer shortcut list -> highlights KeyS on Ctrl keyboard
    const list = screen.getByRole("list", { name: "Ctrl快捷键列表" });
    await user.click(within(list).getByRole("button", { name: /保存/ }));
    const keyS = ctrlSection.querySelector('button[data-key-code="KeyS"]');
    expect(keyS).toHaveAttribute("data-highlighted", "true");
  });

  it("supports collapsing individual layers, searching with hiding non-matching layers, and inspecting key details", async () => {
    const user = userEvent.setup();
    render(<StackedKeymapView keymap={MULTI_LAYER_KEYMAP} mode="reference" />);

    // Collapse Ctrl layer
    const ctrlToggle = screen.getByRole("button", { name: /Ctrl · 1 条/ });
    await user.click(ctrlToggle);
    expect(ctrlToggle).toHaveAttribute("aria-expanded", "false");

    // Search "命令面板" -> hides default and Ctrl layers, keeps only Ctrl+Shift
    const searchInput = screen.getByLabelText("搜索嵌入键盘快捷键");
    await user.type(searchInput, "命令面板");
    const visibleSections = screen.getAllByRole("region", { name: /键盘$/ });
    expect(visibleSections).toHaveLength(1);
    expect(visibleSections[0]).toHaveAttribute("data-layer-key", "Ctrl+Shift");

    // Click matched key to inspect full note & category
    const keyP = visibleSections[0]!.querySelector(
      'button[data-key-code="KeyP"]',
    );
    await user.click(keyP!);
    const detail = screen.getByRole("region", { name: "按键详情" });
    expect(within(detail).getByText("命令面板")).toBeInTheDocument();
    expect(within(detail).getByText("跨层测试备注")).toBeInTheDocument();
  });

  it("renders a single default keyboard when keymap has no bindings or when filterLayer is set", () => {
    const empty: Keymap = {
      version: 1,
      app: "空白软件",
      layout: "ansi-87",
      bindings: [],
    };
    const { rerender } = render(
      <StackedKeymapView keymap={empty} mode="reference" />,
    );
    expect(screen.getAllByRole("region", { name: /键盘$/ })).toHaveLength(1);

    rerender(
      <StackedKeymapView
        keymap={MULTI_LAYER_KEYMAP}
        mode="reference"
        filterLayer={["Ctrl"]}
      />,
    );
    const filtered = screen.getAllByRole("region", { name: /键盘$/ });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toHaveAttribute("data-layer-key", "Ctrl");
  });
});

describe("KeyBindingPopover (Obsidian reference editor)", () => {
  const keyS = ANSI_87_LAYOUT.keys.find((k) => k.code === "KeyS")!;

  it("saves marker-only edits and clears an existing marker", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => ({ ok: true as const }));
    const props = { anchorEl: document.body, layer: ["Ctrl"], keyDef: keyS,
      initialBinding: { ...MULTI_LAYER_KEYMAP.bindings[1]!, marker: "常用" }, onSave,
      onDelete: vi.fn(async () => ({ ok: true as const })), onClose: vi.fn(), onDiscardAndRefresh: vi.fn() };
    render(<KeyBindingPopover {...props} />);
    const marker = screen.getByLabelText("标记");
    expect(marker).toHaveValue("常用");
    await user.clear(marker);
    await user.type(marker, "2D{Enter}");
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ marker: "2D" }), { force: false });
    await user.clear(marker);
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(onSave).toHaveBeenLastCalledWith({ action: "保存", category: "文件", note: "保存零件" }, { force: false });
  });

  it("saves on Enter in text input, cancels on Esc, and saves on outside click when dirty", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => ({ ok: true as const }));
    const onDelete = vi.fn(async () => ({ ok: true as const }));
    const onClose = vi.fn();

    render(
      <KeyBindingPopover
        anchorEl={document.body}
        layer={["Ctrl"]}
        keyDef={keyS}
        initialBinding={{
          mods: ["Ctrl"],
          code: "KeyS",
          action: "保存",
          category: "文件",
          note: "",
        }}
        onSave={onSave}
        onDelete={onDelete}
        onClose={onClose}
        onDiscardAndRefresh={vi.fn()}
      />,
    );

    const actionInput = screen.getByLabelText("操作名");
    await user.clear(actionInput);
    await user.type(actionInput, "快速保存{Enter}");

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        { action: "快速保存", category: "文件", note: "" },
        { force: false },
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("handles external conflict without silent overwrite and preserves input on write error", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        kind: "conflict" as const,
        message: "目标绑定已被外部修改",
        remoteBinding: {
          mods: ["Ctrl"],
          code: "KeyS",
          action: "其他笔记保存",
          category: "文件",
          note: "",
        },
      })
      .mockResolvedValueOnce({ ok: true as const });
    const onClose = vi.fn();

    const anchor = document.createElement("button");
    document.body.appendChild(anchor);

    render(
      <KeyBindingPopover
        anchorEl={anchor}
        layer={["Ctrl"]}
        keyDef={keyS}
        initialBinding={{
          mods: ["Ctrl"],
          code: "KeyS",
          action: "保存",
          category: "文件",
          note: "",
        }}
        onSave={onSave}
        onDelete={vi.fn(async () => ({ ok: true as const }))}
        onClose={onClose}
        onDiscardAndRefresh={vi.fn()}
      />,
    );

    const actionInput = screen.getByLabelText("操作名");
    await user.clear(actionInput);
    await user.type(actionInput, "插件保存");

    // Click outside triggers save because form is dirty
    fireEvent.mouseDown(document.body);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("目标绑定已被外部修改");
    expect(alert).toHaveTextContent("其他笔记保存");
    expect(actionInput).toHaveValue("插件保存");

    // Choose Overwrite -> calls onSave with force: true
    await user.click(screen.getByRole("button", { name: "覆盖写入" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenLastCalledWith(
        { action: "插件保存", category: "文件", note: "" },
        { force: true },
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("toggles per-layer list view and opens image copy options bar", async () => {
    const user = userEvent.setup();
    render(<StackedKeymapView keymap={MULTI_LAYER_KEYMAP} mode="inline" />);

    expect(screen.getByRole("list", { name: "默认层快捷键列表" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "隐藏列表" }));
    expect(screen.queryByRole("list", { name: "默认层快捷键列表" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "复制图片" }));
    expect(screen.getByRole("region", { name: "复制图片选项" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2x" })).toHaveAttribute("aria-pressed", "true");
  });

  it("renders pure icon settings button with aria-label and applies custom font CSS variables", async () => {
    const user = userEvent.setup();
    const onOpenSettings = vi.fn();
    const { container } = render(
      <StackedKeymapView
        keymap={MULTI_LAYER_KEYMAP}
        mode="inline"
        keyLabelFont={{ family: "Fira Code", sizePx: 11 }}
        keyActionFont={{ family: "Microsoft YaHei", sizePx: 12 }}
        listFont={{ family: "Inter", sizePx: 14 }}
        onOpenSettings={onOpenSettings}
      />,
    );

    const settingsBtn = screen.getByRole("button", { name: "打开插件设置" });
    expect(settingsBtn).toHaveAttribute("title", "打开插件设置");
    await user.click(settingsBtn);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    const rootEl = container.querySelector(".keynote-embed-root") as HTMLElement;
    expect(rootEl.style.getPropertyValue("--keynote-font-key-label")).toBe("Fira Code");
    expect(rootEl.style.getPropertyValue("--keynote-font-key-action")).toBe("Microsoft YaHei");
    expect(rootEl.style.getPropertyValue("--keynote-font-list")).toBe("Inter");
  });

  it("renders English UI when locale is set to en", () => {
    render(
      <StackedKeymapView
        keymap={MULTI_LAYER_KEYMAP}
        mode="inline"
        locale="en"
        onOpenSettings={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Copy image" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide list" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Full keyboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open plugin settings" })).toBeInTheDocument();
    expect(screen.getByTestId("inline-badge")).toHaveTextContent("Inline");
  });
});
