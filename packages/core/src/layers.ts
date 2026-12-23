import { getLayerKey, normalizeModifiers } from "./modifiers.js";
import { MODIFIER_ORDER, type Keymap, type Modifier } from "./types.js";

const MOD_INDEX = new Map<Modifier, number>(
  MODIFIER_ORDER.map((mod, idx) => [mod, idx]),
);

/**
 * 比较两个修饰键层的排序顺序：
 * 1. 层级长度优先：默认层(0) -> 单修饰键(1) -> 多修饰键(2+)
 * 2. 同级按 Ctrl / Shift / Alt / Meta 字典序
 */
export function compareLayers(
  a: readonly Modifier[],
  b: readonly Modifier[],
): number {
  const na = normalizeModifiers(a);
  const nb = normalizeModifiers(b);
  if (na.length !== nb.length) {
    return na.length - nb.length;
  }
  for (let i = 0; i < na.length; i += 1) {
    const ma = na[i]!;
    const mb = nb[i]!;
    const ia = MOD_INDEX.get(ma);
    const ib = MOD_INDEX.get(mb);
    if (ia !== undefined && ib !== undefined) {
      if (ia !== ib) return ia - ib;
    } else if (ia !== undefined) {
      return -1;
    } else if (ib !== undefined) {
      return 1;
    } else {
      const cmp = ma.localeCompare(mb);
      if (cmp !== 0) return cmp;
    }
  }
  return 0;
}

export function sortLayers(layers: readonly (readonly Modifier[])[]): Modifier[][] {
  return uniqueLayers(layers).sort(compareLayers);
}

export function uniqueLayers(layers: readonly (readonly Modifier[])[]): Modifier[][] {
  const unique = new Map<string, Modifier[]>();
  for (const layer of layers) {
    const normalized = normalizeModifiers(layer);
    const key = getLayerKey(normalized);
    if (!unique.has(key)) {
      unique.set(key, normalized);
    }
  }
  return Array.from(unique.values());
}

/**
 * 收集显示层；未被自定义顺序列出的层追加在末尾。
 * 没有自定义顺序时保留旧规则：无绑定时显示默认层。
 */
export function collectSortedLayers(
  keymap: Keymap,
  extraLayers: readonly (readonly Modifier[])[] = [],
): Modifier[][] {
  const boundLayers = keymap.bindings.map((binding) => binding.mods);
  if (!keymap.layerOrder?.length) {
    return sortLayers([...(boundLayers.length ? boundLayers : [[]]), ...extraLayers]);
  }
  return uniqueLayers([...keymap.layerOrder, ...sortLayers(boundLayers), ...extraLayers]);
}

export function layerOrdersEqual(
  a: Keymap["layerOrder"],
  b: Keymap["layerOrder"],
): boolean {
  return (a?.length ?? 0) === (b?.length ?? 0) &&
    (a ?? []).every((layer, index) => getLayerKey(layer) === getLayerKey(b![index]!));
}
