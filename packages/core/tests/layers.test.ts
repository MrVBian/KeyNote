import { describe, expect, it } from "vitest";
import {
  collectSortedLayers, duplicateKeymap, parseKeymapJson, serializeKeymap, sortLayers, upsertBinding, type Keymap,
} from "../src/index.js";

describe("layers sorting", () => {
  it("orders layers by base -> single mod -> multi mod, with Ctrl/Shift/Alt/Meta order", () => {
    const sorted = sortLayers([
      ["Alt", "Ctrl"],
      ["Meta"],
      ["Shift", "Ctrl"],
      ["Alt"],
      [],
      ["Shift"],
      ["Ctrl"],
      ["Alt", "Shift"],
      ["Ctrl", "Shift", "Alt"],
    ]);

    expect(sorted).toEqual([
      [],
      ["Ctrl"],
      ["Shift"],
      ["Alt"],
      ["Meta"],
      ["Ctrl", "Shift"],
      ["Ctrl", "Alt"],
      ["Shift", "Alt"],
      ["Ctrl", "Shift", "Alt"],
    ]);
  });

  it("returns a single base layer when keymap has no bindings", () => {
    const empty: Keymap = {
      version: 1,
      app: "Empty",
      layout: "ansi-87",
      bindings: [],
    };
    expect(collectSortedLayers(empty)).toEqual([[]]);
  });

  it("round-trips the custom order, including empty layers, and appends freshly bound combinations", () => {
    const original: Keymap = {
      version: 1, app: "Test", layout: "ansi-87", bindings: [],
      customModifiers: ["Space"], layerOrder: [["Space"], ["Alt", "Ctrl"], [], ["Ctrl", "Alt"]],
    };
    const copy = duplicateKeymap(parseKeymapJson(serializeKeymap(original)), "Copy");
    const withShift = upsertBinding(copy, { mods: ["Shift"], code: "KeyS", action: "Save", note: "", category: "" });
    const withCtrl = upsertBinding(withShift, { mods: ["Ctrl"], code: "KeyS", action: "Save", note: "", category: "" });
    const reloaded = parseKeymapJson(serializeKeymap(withCtrl));
    expect(reloaded.layerOrder).toEqual([["Space"], ["Ctrl", "Alt"], [], ["Shift"], ["Ctrl"]]);
    expect(collectSortedLayers(reloaded, [["Meta"], []])).toEqual([...reloaded.layerOrder!, ["Meta"]]);
    expect(() => serializeKeymap({ ...original, layerOrder: [["Undeclared"]] })).toThrow(/layerOrder/);
  });
});
