import type { ResolvedLocale } from "./i18n.js";
import { isKeyHeldAsModifier, isValidHexColor, normalizeHexColor } from "./modifiers.js";
import type { Binding, KeyDef, Keymap } from "./types.js";

export const DEFAULT_LEGEND_FONT_SIZE = 10;
export const MIN_LEGEND_FONT_SIZE = 8;
export const MAX_LEGEND_FONT_SIZE = 22;

export function normalizeLegendFontSize(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) &&
    value >= MIN_LEGEND_FONT_SIZE && value <= MAX_LEGEND_FONT_SIZE
    ? Math.round(value)
    : DEFAULT_LEGEND_FONT_SIZE;
}

export interface CategoryLegendEntry {
  readonly category: string;
  readonly color?: string;
  readonly keyCodes: readonly string[];
}

/** 与键帽使用同一份分类色定义；未设置颜色时沿用宿主的绑定强调色。 */
export function getBindingCategoryColor(keymap: Keymap, category: string): string | undefined {
  const color = keymap.categoryColors?.[category.trim()];
  return isValidHexColor(color) ? normalizeHexColor(color) : undefined;
}

/** 按当前层实际绘制的键位生成图例，隐藏的键位、装饰键和按住的修饰键不参与统计。 */
export function collectCategoryLegend(
  keymap: Keymap,
  bindings: readonly Binding[],
  visibleKeys: readonly KeyDef[],
  heldModifiers: ReadonlySet<string>,
): CategoryLegendEntry[] {
  const bindingByCode = new Map(bindings.map((binding) => [binding.code, binding]));
  const groups = new Map<string, { color?: string; keyCodes: string[] }>();
  const seen = new Set<string>();
  for (const key of visibleKeys) {
    if (key.d || seen.has(key.code) || isKeyHeldAsModifier(key, heldModifiers)) continue;
    const binding = bindingByCode.get(key.code);
    if (!binding) continue;
    seen.add(key.code);
    const category = binding.category.trim();
    let group = groups.get(category);
    if (!group) {
      group = { color: getBindingCategoryColor(keymap, category), keyCodes: [] };
      groups.set(category, group);
    }
    group.keyCodes.push(key.code);
  }

  return Array.from(groups, ([category, group]) => ({
    category,
    color: group.color,
    keyCodes: group.keyCodes,
  }));
}

export function formatCategoryLegendEntry(entry: CategoryLegendEntry, locale: ResolvedLocale): string {
  const name = entry.category || (locale === "en" ? "Uncategorized" : "未分类");
  return locale === "en" ? `${name} (${entry.keyCodes.length})` : `${name}（${entry.keyCodes.length}）`;
}
