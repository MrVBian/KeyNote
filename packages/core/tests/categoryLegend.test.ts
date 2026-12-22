import { expect, it } from "vitest";
import { collectCategoryLegend, formatCategoryLegendEntry, type Keymap, type KeyDef } from "../src/index.js";

it("counts visible, non-held keys and displays only category names and counts", () => {
  const makeKey = (code: string, label: string, extra: Partial<KeyDef> = {}): KeyDef => ({ code, label, x: 0, y: 0, w: 1, h: 1, ...extra });
  const visible = [
    makeKey("ControlLeft", "Ctrl", { modifier: "Ctrl" }),
    makeKey("ShiftLeft", "Shift", { modifier: "Shift" }),
    makeKey("ShiftRight", "Shift", { modifier: "Shift" }),
    makeKey("ShiftRight", "Shift", { modifier: "Shift" }),
    makeKey("KeyA", "A", { d: true }),
    makeKey("KeyB", "B"),
  ];
  const keymap: Keymap = {
    version: 1, app: "CAD", layout: "ansi-87",
    categoryColors: { 编辑: "#15803D", 视图: "#15803d" },
    bindings: [
      { mods: ["Ctrl"], code: "ControlLeft", action: "按住", note: "", category: "修饰键" },
      { mods: ["Ctrl"], code: "ShiftLeft", action: "左切换", note: "", category: "编辑" },
      { mods: ["Ctrl"], code: "ShiftRight", action: "右切换", note: "", category: "视图" },
      { mods: ["Ctrl"], code: "KeyA", action: "装饰", note: "", category: "装饰" },
      { mods: ["Ctrl"], code: "KeyB", action: "默认", note: "", category: "" },
      { mods: ["Ctrl"], code: "KeyC", action: "不可见", note: "", category: "隐藏" },
    ],
  };
  const entries = collectCategoryLegend(keymap, keymap.bindings, visible, new Set(["Ctrl"]));
  expect(entries.map(({ keyCodes }) => keyCodes)).toEqual([["ShiftLeft"], ["ShiftRight"], ["KeyB"]]);
  expect(entries.map((entry) => formatCategoryLegendEntry(entry, "zh"))).toEqual([
    "编辑（1）", "视图（1）", "未分类（1）",
  ]);
  expect(entries.map((entry) => formatCategoryLegendEntry(entry, "en"))).toEqual([
    "编辑 (1)", "视图 (1)", "Uncategorized (1)",
  ]);
});
