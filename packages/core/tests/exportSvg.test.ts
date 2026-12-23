import { describe, expect, it, vi } from "vitest";
import {
  clampListColumns,
  escapeXml,
  estimateTextWidth,
  formatKeycapActionLines,
  renderKeymapSvg,
  truncateTextToWidth,
  type Keymap,
} from "../src/index.js";

const SAMPLE_KEYMAP: Keymap = {
  version: 1,
  app: "SolidWorks <2026> & CAD",
  layout: "ansi-87",
  bindings: [
    {
      mods: [],
      code: "KeyF",
      action: "整屏显示全部实体模型并自适应居中",
      note: "视图缩放",
      category: "视图",
    },
    {
      mods: ["Ctrl"],
      code: "KeyS",
      action: "保存 & 导出",
      note: "",
      category: "文件",
    },
    {
      mods: ["Ctrl", "Shift"],
      code: "KeyE",
      action: "拉伸切除",
      note: "特征操作",
      category: "特征",
    },
  ],
};

describe("exportSvg (pure core SVG renderer)", () => {
  it("exports right-aligned markers, truncates long text and keeps action lines intact", () => {
    const keymap: Keymap = { ...SAMPLE_KEYMAP, bindings: [
      { ...SAMPLE_KEYMAP.bindings[0]!, action: "保存文件", marker: "常用" },
      { ...SAMPLE_KEYMAP.bindings[1]!, marker: "AB<CD>EXTREME-LONG-MARKER" },
    ] };
    const { svg } = renderKeymapSvg({ keymap, includeList: false, fourCharMode: true });
    expect(svg).toMatch(/<text[^>]*text-anchor="end"[^>]*>常用<\/text>/);
    expect(svg).toMatch(/<text[^>]*text-anchor="end"[^>]*>[^<]*…<\/text>/);
    expect(svg).not.toContain("EXTREME-LONG-MARKER");
    expect(svg).toContain(">保存</text>");
    expect(svg).toContain(">文件</text>");
  });
  it("exports the configured order when the caller includes all layers", () => {
    const { svg } = renderKeymapSvg({ keymap: { ...SAMPLE_KEYMAP, layerOrder: [["Ctrl", "Shift"], [], ["Ctrl"]] } });
    expect(svg.match(/(?:Ctrl \+ Shift|默认层|Ctrl) · 1 条/g)).toEqual([
      "Ctrl + Shift · 1 条", "默认层 · 1 条", "Ctrl · 1 条",
    ]);
  });
  it("escapes XML special characters safely", () => {
    expect(escapeXml(`A & B <C> "D" 'E'`)).toBe(
      "A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;",
    );
  });

  it("handles CJK width estimation and custom injected text measurer for truncation", () => {
    const cnW = estimateTextWidth("整屏显示", 12);
    const enW = estimateTextWidth("View", 12);
    expect(cnW).toBeGreaterThan(enW);

    const customMeasure = vi.fn((text: string, size: number) => text.length * size);
    const truncated = truncateTextToWidth(
      "这是一段非常非常长的中文操作名称",
      60,
      12,
      "sans-serif",
      customMeasure,
    );
    expect(customMeasure).toHaveBeenCalled();
    expect(truncated.endsWith(".")).toBe(true);
    expect(truncated.length).toBeLessThan("这是一段非常非常长的中文操作名称".length);
  });

  it("stiches only expanded/visible layers tightly (omits collapsed middle layer)", () => {
    const full = renderKeymapSvg({
      keymap: SAMPLE_KEYMAP,
      layers: [[], ["Ctrl"], ["Ctrl", "Shift"]],
      includeList: true,
      theme: "light",
    });

    // 模拟 b 层（Ctrl）收起，只输出 a（默认层）和 c（Ctrl+Shift）
    const stitched = renderKeymapSvg({
      keymap: SAMPLE_KEYMAP,
      layers: [[], ["Ctrl", "Shift"]],
      includeList: true,
      theme: "light",
    });

    expect(stitched.layerCount).toBe(2);
    expect(stitched.height).toBeLessThan(full.height);
    expect(stitched.svg).toContain("默认层 · 1 条");
    expect(stitched.svg).toContain("Ctrl + Shift · 1 条");
    expect(stitched.svg).not.toContain("Ctrl · 1 条");
    expect(stitched.svg).not.toContain("保存 &amp; 导出");
    // XML 转义正确
    expect(stitched.svg).toContain("SolidWorks &lt;2026&gt; &amp; CAD");
    // 不包含按钮/搜索框/折叠箭头等交互标签
    expect(stitched.svg).not.toContain("<button");
    expect(stitched.svg).not.toContain("<input");
  });

  it("toggles per-layer binding list and light/dark themes", () => {
    const withList = renderKeymapSvg({
      keymap: SAMPLE_KEYMAP,
      layers: [["Ctrl"]],
      includeList: true,
      theme: "light",
    });
    const withoutList = renderKeymapSvg({
      keymap: SAMPLE_KEYMAP,
      layers: [["Ctrl"]],
      includeList: false,
      theme: "dark",
    });

    expect(withList.height).toBeGreaterThan(withoutList.height);
    expect(withList.svg).toContain("Ctrl + S");
    expect(withoutList.svg).not.toContain("Ctrl + S");
    expect(withList.svg).toContain('fill="#ffffff"');
    expect(withoutList.svg).toContain('fill="#1b1e24"');
  });

  it("formats fourCharMode keycap lines (4->2+2, 3->2+1, 2->bottom single, >4->first 4 only)", () => {
    expect(formatKeycapActionLines("线条", true)).toEqual({
      lines: ["线条"],
      twoLine: false,
    });
    expect(formatKeycapActionLines("命令板", true)).toEqual({
      lines: ["命令", "板"],
      twoLine: true,
    });
    expect(formatKeycapActionLines("重复上次操作", true)).toEqual({
      lines: ["重复", "上次"],
      twoLine: true,
    });
    expect(formatKeycapActionLines("重复上次操作", false)).toEqual({
      lines: ["重复上次操作"],
      twoLine: false,
    });
    // 英文按单词双排（两词一上一下，单词过长用英文句号 . 缩略，单词为 1 个时底部对齐）
    expect(formatKeycapActionLines("Center Rect", true)).toEqual({
      lines: ["Center", "Rect"],
      twoLine: true,
    });
    expect(formatKeycapActionLines("Circle", true)).toEqual({
      lines: ["Circle"],
      twoLine: false,
    });
    expect(formatKeycapActionLines("Construction Line", true)).toEqual({
      lines: ["Const.", "Line"],
      twoLine: true,
    });

    const svgFour = renderKeymapSvg({
      keymap: SAMPLE_KEYMAP,
      layers: [[]],
      fourCharMode: true,
      includeList: true,
    });
    // 键帽上拆成「整屏」「显示」两行，下方列表仍保留完整操作名
    expect(svgFour.svg).toContain(">整屏</text>");
    expect(svgFour.svg).toContain(">显示</text>");
    expect(svgFour.svg).toContain("整屏显示全部实体模型并自适应居中");
  });

  it("supports compact flowing list and column-aligned grid list with clamped columns", () => {
    expect(clampListColumns(0)).toBe(1);
    expect(clampListColumns(99)).toBe(6);
    expect(clampListColumns(undefined)).toBe(2);
    expect(clampListColumns(3.6)).toBe(4);

    const multiKeymap: Keymap = {
      version: 1,
      app: "Blender",
      layout: "ansi-87",
      bindings: [
        { mods: [], code: "KeyG", action: "Grab", note: "", category: "" },
        { mods: [], code: "KeyR", action: "Rotate", note: "", category: "" },
        { mods: [], code: "KeyS", action: "Scale", note: "", category: "" },
        { mods: [], code: "KeyE", action: "Extrude", note: "", category: "" },
      ],
    };

    const compactRes = renderKeymapSvg({
      keymap: multiKeymap,
      layers: [[]],
      includeList: true,
      compactList: true,
    });
    const grid3Res = renderKeymapSvg({
      keymap: multiKeymap,
      layers: [[]],
      includeList: true,
      compactList: false,
      listColumns: 3,
    });
    const grid1Res = renderKeymapSvg({
      keymap: multiKeymap,
      layers: [[]],
      includeList: true,
      compactList: false,
      listColumns: 1,
    });

    // 紧凑列表 4 个短项可排在 1 行，3 列对齐需 2 行，1 列对齐需 4 行
    expect(grid3Res.height).toBeGreaterThan(compactRes.height);
    expect(grid1Res.height).toBeGreaterThan(grid3Res.height);
  });

  it("highlights custom modifier keys (e.g. Space) and applies custom categoryColors in SVG", () => {
    const customKeymap: Keymap = {
      version: 1,
      app: "CAD",
      layout: "ansi-87",
      customModifiers: ["Space"],
      categoryColors: { 草图: "#d97706" },
      bindings: [
        {
          mods: ["Space"],
          code: "KeyL",
          action: "直线",
          note: "",
          category: "草图",
        },
      ],
    };

    const res = renderKeymapSvg({
      keymap: customKeymap,
      layers: [["Space"]],
      includeList: true,
    });
    expect(res.svg).toContain("Space · 1 条");
    expect(res.svg).toContain("Space + L");
    expect(res.svg).toContain('fill="#d97706"');
  });
});

it("exports a readable legend with actual colors and visible per-layer counts even without the shortcut list", () => {
  const keymap: Keymap = {
    version: 1 as const, app: "CAD", layout: "ansi-87",
    categoryColors: { 编辑: "#15803d", 视图: "#15803D", 隐藏: "#be123c" },
    bindings: [
      { mods: [], code: "KeyA", action: "撤销", note: "", category: "编辑" },
      { mods: [], code: "KeyS", action: "重做", note: "", category: "编辑" },
      { mods: [], code: "KeyD", action: "旋转", note: "", category: "视图" },
      { mods: [], code: "KeyF", action: "保存", note: "", category: "" },
      { mods: [], code: "Numpad1", action: "隐藏操作", note: "", category: "隐藏" },
      { mods: ["Ctrl"], code: "KeyG", action: "选择", note: "", category: "文件&数据" },
      { mods: ["Ctrl"], code: "ControlLeft", action: "修饰键", note: "", category: "按住的修饰键" },
    ],
  };
  const { svg } = renderKeymapSvg({ keymap, includeCategoryLegend: true, includeList: false, theme: "dark" });
  const legends = Array.from(svg.matchAll(/<g data-category-legend="true">([\s\S]*?)<\/g>/g), (match) => match[1]);
  expect(legends).toHaveLength(2);
  expect(legends[0]).toContain(">编辑（2）</text>");
  expect(legends[0]).toContain(">视图（1）</text>");
  expect(legends[0]).toContain(">未分类（1）</text>");
  expect(legends[0]).toContain('fill="#15803d"');
  expect(legends[0]).toContain('fill="#3b71c4"');
  expect(legends[0]).toContain('font-size="10"');
  expect(legends[0]).toContain('width="8.5" height="8.5"');
  expect(legends[0]).not.toContain("隐藏");
  expect(legends[1]).toContain("文件&amp;数据（1）");
  expect(legends[1]).not.toContain("编辑");
  expect(legends[1]).not.toContain("按住的修饰键");
  expect(renderKeymapSvg({ keymap }).svg).not.toContain("data-category-legend");

  const resized = renderKeymapSvg({ keymap, includeCategoryLegend: true, legendFontSizePx: 20, fonts: { list: { family: "Inter", sizePx: 14 } } });
  const resizedLegends = Array.from(resized.svg.matchAll(/<g data-category-legend="true">([\s\S]*?)<\/g>/g), (match) => match[1]);
  expect(resizedLegends).toHaveLength(2);
  for (const legend of resizedLegends) {
    expect(legend).toContain('font-size="20" font-weight="500"');
    expect(legend).toContain("Inter");
    expect(legend).toContain('width="17" height="17"');
    expect(legend).not.toContain('font-size="14"');
  }
});
