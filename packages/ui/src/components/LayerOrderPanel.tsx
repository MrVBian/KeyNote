import { useRef, useState, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import {
  formatLayerLabel,
  getLayerKey,
  layerOrdersEqual,
  sortLayers,
  type Keymap,
  type Modifier,
  type ResolvedLocale,
} from "@keynote/core";
import { pickText } from "../i18n/index.js";

interface LayerOrderPanelProps {
  readonly id: string;
  readonly layers: Modifier[][];
  readonly savedOrder: Keymap["layerOrder"];
  readonly locale: ResolvedLocale;
  readonly onSave: (order: Keymap["layerOrder"], baseOrder: Keymap["layerOrder"]) => Promise<void>;
  readonly onClose: () => void;
}

export function LayerOrderPanel({ id, layers, savedOrder, locale, onSave, onClose }: LayerOrderPanelProps) {
  const t = (zh: string, en: string) => pickText(locale, zh, en);
  const [initial] = useState(() => ({ layers, order: savedOrder }));
  const [draft, setDraft] = useState(initial.layers);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{ pointerId: number; key: string } | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);

  const move = (from: string, to: string) => {
    if (from === to) return;
    setDraft((current) => {
      const source = current.findIndex((layer) => getLayerKey(layer) === from);
      const target = current.findIndex((layer) => getLayerKey(layer) === to);
      if (source === -1 || target === -1) return current;
      const next = [...current];
      next.splice(source, 1);
      next.splice(target, 0, current[source]!);
      return next;
    });
    setReset(false);
  };

  const movePointer = (event: PointerEvent<HTMLOListElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const row = event.currentTarget.ownerDocument
      .elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-layer-order-row]");
    const target = row?.dataset["layerOrderRow"];
    if (row && list.current?.contains(row) && target !== undefined) move(active.key, target);
  };

  const endPointer = (event: PointerEvent<HTMLOListElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDraggedKey(null);
  };

  const save = async () => {
    if (busy) return;
    const next = reset ? undefined : draft;
    if (reset ? !initial.order : layerOrdersEqual(initial.layers, draft)) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(next, initial.order);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("保存顺序失败", "Could not save layer order"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id={id} className="keynote-layer-order" aria-labelledby={`${id}-title`} aria-busy={busy}>
      <div className="keynote-layer-order-bar">
        <strong id={`${id}-title`}>{t("调整顺序", "Reorder layers")}</strong>
        <button type="button" className="keynote-embed-btn" disabled={busy} onClick={() => {
          setDraft(sortLayers(layers));
          setReset(true);
        }}>
          {t("恢复默认", "Restore default")}
        </button>
      </div>
      <ol ref={list} className="keynote-layer-order-list" onPointerMove={movePointer}
        onPointerUp={endPointer} onPointerCancel={endPointer} onLostPointerCapture={endPointer}>
        {draft.map((layer, index) => {
          const key = getLayerKey(layer);
          const label = formatLayerLabel(layer, locale);
          const dragLabel = t(`拖动 ${label}`, `Drag ${label}`);
          const upLabel = t(`上移 ${label}`, `Move ${label} up`);
          const downLabel = t(`下移 ${label}`, `Move ${label} down`);
          return (
            <li key={key} data-layer-order-row={key} data-dragging={draggedKey === key} className="keynote-layer-order-row">
              <button
                type="button"
                tabIndex={-1}
                aria-label={dragLabel}
                title={dragLabel}
                className="keynote-embed-icon-btn keynote-layer-order-grip"
                disabled={busy}
                onPointerDown={(event) => {
                  if (event.button !== 0 || drag.current) return;
                  event.preventDefault();
                  list.current?.setPointerCapture(event.pointerId);
                  drag.current = { key, pointerId: event.pointerId };
                  setDraggedKey(key);
                }}
              >
                <GripVertical size={14} aria-hidden="true" />
              </button>
              <span className="keynote-layer-order-name" title={label}>{label}</span>
              <button type="button" className="keynote-embed-icon-btn" aria-label={upLabel} title={upLabel}
                disabled={busy || index === 0} onClick={() => move(key, getLayerKey(draft[index - 1]!))}>
                <ArrowUp size={14} aria-hidden="true" />
              </button>
              <button type="button" className="keynote-embed-icon-btn" aria-label={downLabel} title={downLabel}
                disabled={busy || index === draft.length - 1} onClick={() => move(key, getLayerKey(draft[index + 1]!))}>
                <ArrowDown size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      {error ? <div className="keynote-embed-error" role="alert">{error}</div> : null}
      <div className="keynote-layer-order-actions">
        <button type="button" className="keynote-embed-btn" disabled={busy} onClick={onClose}>{t("取消", "Cancel")}</button>
        <button type="button" className="keynote-embed-btn keynote-embed-btn-primary" disabled={busy || draggedKey !== null}
          onClick={() => void save()}>{t("完成", "Done")}</button>
      </div>
    </section>
  );
}
