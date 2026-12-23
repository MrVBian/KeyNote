import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { RotateCcw, Trash2, X } from "lucide-react";
import {
  formatShortcut,
  type Binding,
  type KeyDef,
  type Modifier,
} from "@keynote/core";
import { CATEGORY_COLOR_SWATCHES } from "../utils/categoryColor.js";

export interface PopoverSavePayload {
  readonly action: string;
  readonly category: string;
  readonly marker?: string;
  readonly note: string;
}

export type PopoverSaveResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly kind: "conflict";
      readonly message: string;
      readonly remoteBinding?: Binding;
    }
  | {
      readonly ok: false;
      readonly kind: "error";
      readonly message: string;
    };

export interface KeyBindingPopoverProps {
  readonly anchorEl: HTMLElement | null;
  readonly layer: readonly Modifier[];
  readonly keyDef: KeyDef;
  readonly initialBinding: Binding | undefined;
  readonly categoryColors?: Readonly<Record<string, string>>;
  readonly isMobile?: boolean;
  readonly onChangeCategoryColor?: (
    category: string,
    hexColor: string | null,
  ) => void;
  readonly onSave: (
    payload: PopoverSavePayload,
    options: { force?: boolean },
  ) => Promise<PopoverSaveResult>;
  readonly onDelete: (options: { force?: boolean }) => Promise<PopoverSaveResult>;
  readonly onClose: () => void;
  readonly onDiscardAndRefresh: () => void;
}

const VIEWPORT_MARGIN = 10;

export function KeyBindingPopover({
  anchorEl,
  layer,
  keyDef,
  initialBinding,
  categoryColors,
  isMobile,
  onChangeCategoryColor,
  onSave,
  onDelete,
  onClose,
  onDiscardAndRefresh,
}: KeyBindingPopoverProps) {
  const [action, setAction] = useState(initialBinding?.action ?? "");
  const [category, setCategory] = useState(initialBinding?.category ?? "");
  const [marker, setMarker] = useState(initialBinding?.marker ?? "");
  const [note, setNote] = useState(initialBinding?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{
    message: string;
    remoteBinding?: Binding;
    pendingOp: "save" | "delete";
  } | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: 12,
    top: 12,
  });

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const actionInputRef = useRef<HTMLInputElement | null>(null);

  const isSheet =
    isMobile === true ||
    (typeof window !== "undefined" && window.innerWidth < 640);

  const isDirty =
    action !== (initialBinding?.action ?? "") ||
    category !== (initialBinding?.category ?? "") ||
    marker !== (initialBinding?.marker ?? "") ||
    note !== (initialBinding?.note ?? "");

  const latestRef = useRef({
    action,
    category,
    marker,
    note,
    isDirty,
    saving,
    conflict,
  });
  latestRef.current = { action, category, marker, note, isDirty, saving, conflict };

  useEffect(() => {
    actionInputRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (isSheet || !anchorEl || !popoverRef.current) return;
    const rect = anchorEl.getBoundingClientRect();
    const popRect = popoverRef.current.getBoundingClientRect();

    let top = rect.top - popRect.height - 8;
    if (top < VIEWPORT_MARGIN) {
      top = Math.min(
        window.innerHeight - popRect.height - VIEWPORT_MARGIN,
        rect.bottom + 8,
      );
    }
    const centeredLeft = rect.left + rect.width / 2 - popRect.width / 2;
    const maxLeft = Math.max(
      VIEWPORT_MARGIN,
      window.innerWidth - popRect.width - VIEWPORT_MARGIN,
    );
    const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, centeredLeft));

    setCoords({ left: Math.round(left), top: Math.round(Math.max(VIEWPORT_MARGIN, top)) });
  }, [anchorEl, isSheet, errorMsg, conflict]);

  const performSave = useCallback(
    async (force = false) => {
      setSaving(true);
      setErrorMsg(null);
      try {
        const res = await onSave(
          {
            action: latestRef.current.action,
            category: latestRef.current.category,
            ...(latestRef.current.marker.trim() ? { marker: latestRef.current.marker } : {}),
            note: latestRef.current.note,
          },
          { force },
        );
        if (res.ok) {
          onClose();
          return;
        }
        if (res.kind === "conflict") {
          setConflict({
            message: res.message,
            remoteBinding: res.remoteBinding,
            pendingOp: "save",
          });
        } else {
          setErrorMsg(res.message);
        }
      } finally {
        setSaving(false);
      }
    },
    [onClose, onSave],
  );

  const performDelete = useCallback(
    async (force = false) => {
      setSaving(true);
      setErrorMsg(null);
      try {
        const res = await onDelete({ force });
        if (res.ok) {
          onClose();
          return;
        }
        if (res.kind === "conflict") {
          setConflict({
            message: res.message,
            remoteBinding: res.remoteBinding,
            pendingOp: "delete",
          });
        } else {
          setErrorMsg(res.message);
        }
      } finally {
        setSaving(false);
      }
    },
    [onClose, onDelete],
  );

  // Esc cancels; clicking outside saves if dirty, otherwise closes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      if (anchorEl && target && anchorEl.contains(target)) {
        return;
      }
      if (latestRef.current.saving || latestRef.current.conflict) {
        return;
      }
      if (latestRef.current.isDirty) {
        void performSave(false);
      } else {
        onClose();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onPointerDown, true);
    };
  }, [anchorEl, onClose, performSave]);

  const handleFieldKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!saving) {
        void performSave(false);
      }
    }
  };

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`编辑快捷键：${formatShortcut(layer, keyDef.label)}`}
      className={`keynote-popover ${isSheet ? "keynote-popover-sheet" : ""}`.trim()}
      style={isSheet ? undefined : { left: coords.left, top: coords.top }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="keynote-popover-header">
        <span className="keynote-popover-title">
          {formatShortcut(layer, keyDef.label)}
        </span>
        <button
          type="button"
          aria-label="关闭编辑弹窗"
          className="keynote-embed-icon-btn"
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>

      {conflict ? (
        <div role="alert" className="keynote-popover-alert">
          <div>{conflict.message}</div>
          {conflict.remoteBinding ? (
            <div>
              磁盘当前值：{conflict.remoteBinding.action || "（空）"}
              {conflict.remoteBinding.category
                ? ` [${conflict.remoteBinding.category}]`
                : ""}
              {conflict.remoteBinding.marker ? ` · 标记：${conflict.remoteBinding.marker}` : ""}
            </div>
          ) : (
            <div>磁盘当前状态：该绑定已被外部删除</div>
          )}
          <div className="keynote-popover-actions">
            <button
              type="button"
              className="keynote-embed-btn"
              disabled={saving}
              onClick={() => {
                onDiscardAndRefresh();
                onClose();
              }}
            >
              放弃并刷新
            </button>
            <button
              type="button"
              className="keynote-embed-btn keynote-embed-btn-primary"
              disabled={saving}
              onClick={() => {
                if (conflict.pendingOp === "delete") {
                  void performDelete(true);
                } else {
                  void performSave(true);
                }
              }}
            >
              覆盖写入
            </button>
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div role="alert" className="keynote-popover-alert keynote-popover-alert-danger">
          {errorMsg}
        </div>
      ) : null}

      <label className="keynote-popover-field">
        <span className="keynote-popover-label">操作名</span>
        <input
          ref={actionInputRef}
          type="text"
          value={action}
          disabled={saving}
          placeholder="例如：保存、重建模型"
          onChange={(e) => setAction(e.target.value)}
          onKeyDown={handleFieldKeyDown}
          className="keynote-popover-input"
        />
      </label>

      <label className="keynote-popover-field">
        <span className="keynote-popover-label">分类</span>
        <input
          type="text"
          value={category}
          disabled={saving}
          placeholder="例如：文件、编辑、视图"
          onChange={(e) => setCategory(e.target.value)}
          onKeyDown={handleFieldKeyDown}
          className="keynote-popover-input"
        />
      </label>

      {onChangeCategoryColor && category.trim().length > 0 ? (() => {
        const trimmedCat = category.trim();
        const activeHex = categoryColors?.[trimmedCat];
        return (
          <div className="keynote-popover-field">
            <div className="keynote-popover-color-head">
              <span className="keynote-popover-label">分类颜色</span>
              {activeHex ? (
                <button
                  type="button"
                  disabled={saving}
                  className="keynote-embed-btn"
                  onClick={() => onChangeCategoryColor(trimmedCat, null)}
                >
                  <RotateCcw size={10} aria-hidden="true" />
                  <span>自动</span>
                </button>
              ) : null}
            </div>
            <div className="keynote-popover-swatches">
              {CATEGORY_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  disabled={saving}
                  aria-label={`${trimmedCat} ${swatch}`}
                  aria-pressed={activeHex === swatch}
                  onClick={() => onChangeCategoryColor(trimmedCat, swatch)}
                  className={`keynote-popover-swatch ${
                    activeHex === swatch ? "keynote-popover-swatch-active" : ""
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
              <input
                type="color"
                disabled={saving}
                aria-label="自定义分类颜色"
                value={activeHex ?? "#2f5fa7"}
                onChange={(e) =>
                  onChangeCategoryColor(trimmedCat, e.target.value)
                }
                className="keynote-popover-color-input"
              />
            </div>
          </div>
        );
      })() : null}

      <label className="keynote-popover-field">
        <span className="keynote-popover-label">标记</span>
        <input
          type="text"
          value={marker}
          title={marker || undefined}
          disabled={saving}
          placeholder="例如：常用、★、2D（建议 1～4 字）"
          onChange={(e) => setMarker(e.target.value)}
          onKeyDown={handleFieldKeyDown}
          className="keynote-popover-input"
        />
      </label>

      <label className="keynote-popover-field">
        <span className="keynote-popover-label">备注</span>
        <textarea
          rows={3}
          value={note}
          disabled={saving}
          placeholder="触发条件、使用技巧（Enter 换行）"
          onChange={(e) => setNote(e.target.value)}
          className="keynote-popover-textarea"
        />
      </label>

      <div className="keynote-popover-footer">
        {initialBinding ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void performDelete(false)}
            className="keynote-embed-btn keynote-embed-btn-danger"
          >
            <Trash2 size={12} aria-hidden="true" />
            删除
          </button>
        ) : (
          <span />
        )}

        <div className="keynote-popover-actions">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="keynote-embed-btn"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void performSave(false)}
            className="keynote-embed-btn keynote-embed-btn-primary"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
