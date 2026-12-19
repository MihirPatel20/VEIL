import { useEffect, useRef, useState } from "react";
import { GripVertical, X } from "lucide-react";
import { remoteKey } from "../hooks/useRemoteNavigation.js";
import "../styles/sortable-list.css";

function moveItem(items, from, to) {
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

function scrollParent(node) {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY) &&
        parent.scrollHeight > parent.clientHeight) return parent;
  }
  return document.scrollingElement;
}

// Controlled vertical list. Pointer positions are previewed locally; only a
// completed drop updates the parent's order. The grip also works with a D-pad.
export function SortableList({
  items,
  getLabel = (item) => String(item),
  onChange,
  onRemove,
  label,
  itemContext = "",
  numbered = false,
  renderAction,
  renderLabel,
  disabled = false,
  canMove = () => true,
  canRemove = () => true,
}) {
  const root = useRef(null);
  const active = useRef(null);
  const frame = useRef(0);
  const keyboardMoving = useRef(false);
  const [preview, setPreview] = useState(null);
  const [keyboardItem, setKeyboardItem] = useState(null);
  const [announcement, announce] = useState("");

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function updatePointer(drag) {
    if (!root.current) return;
    const currentTop = root.current.getBoundingClientRect().top;
    const row = drag.rows[drag.from];
    const delta = drag.y - drag.startY + drag.listTop - currentTop;
    if (!drag.moved && Math.abs(delta) < 4) return;
    drag.moved = true;
    const offset = Math.max(
      drag.rows[0].top - row.top,
      Math.min(drag.rows.at(-1).bottom - row.bottom, delta),
    );
    const center = (row.top + row.bottom) / 2 + delta;
    let to = drag.from;
    for (let i = drag.from + 1; i < drag.rows.length; i++) {
      if (center >= (drag.rows[i].top + drag.rows[i].bottom) / 2) to = i;
    }
    for (let i = drag.from - 1; i >= 0; i--) {
      if (center <= (drag.rows[i].top + drag.rows[i].bottom) / 2) to = i;
    }
    drag.to = to;
    setPreview({ item: drag.item, from: drag.from, to, offset, shift: drag.shift });
  }

  function autoScroll() {
    const drag = active.current;
    if (!drag) return;
    if (drag.moved) {
      const scroller = drag.scroller;
      const bounds = scroller === document.scrollingElement
        ? { top: 0, bottom: window.innerHeight }
        : scroller.getBoundingClientRect();
      const top = Math.max(0, bounds.top);
      const bottom = Math.min(window.innerHeight, bounds.bottom);
      const edge = 56;
      const amount = drag.y < top + edge
        ? -Math.min(12, (top + edge - drag.y) / 4)
        : drag.y > bottom - edge
          ? Math.min(12, (drag.y - bottom + edge) / 4)
          : 0;
      if (amount) {
        const before = scroller.scrollTop;
        scroller.scrollTop += amount;
        if (scroller.scrollTop !== before) updatePointer(drag);
      }
    }
    frame.current = requestAnimationFrame(autoScroll);
  }

  function startPointer(event, item, index) {
    if (disabled || !canMove(item) || !event.isPrimary || event.button !== 0 || items.length < 2) return;
    setKeyboardItem(null);
    const listTop = root.current.getBoundingClientRect().top;
    const rows = Array.from(root.current.children, (node) => {
      const { top, bottom, height } = node.getBoundingClientRect();
      return { top: top - listTop, bottom: bottom - listTop, height };
    });
    const gap = parseFloat(getComputedStyle(root.current).rowGap) || 0;
    active.current = {
      pointerId: event.pointerId, item, from: index, to: index,
      startY: event.clientY, y: event.clientY, listTop, rows,
      shift: rows[index].height + gap, order: [...items],
      scroller: scrollParent(root.current), moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    frame.current = requestAnimationFrame(autoScroll);
  }

  function movePointer(event) {
    const drag = active.current;
    if (drag?.pointerId !== event.pointerId) return;
    drag.y = event.clientY;
    updatePointer(drag);
  }

  function finishPointer(event, commit) {
    const drag = active.current;
    if (drag?.pointerId !== event.pointerId) return;
    active.current = null;
    cancelAnimationFrame(frame.current);
    setPreview(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (commit && drag.moved && drag.from !== drag.to) {
      onChange(moveItem(drag.order, drag.from, drag.to), { item: drag.item, from: drag.from, to: drag.to });
      announce(getLabel(drag.item) + " moved to position " + (drag.to + 1));
    }
  }

  function toggleKeyboard(item) {
    if (disabled || !canMove(item) || items.length < 2) return;
    setKeyboardItem(keyboardItem === item ? null : item);
    announce(keyboardItem === item
      ? "Reordering finished"
      : getLabel(item) + " selected. Use up and down to reorder.");
  }

  function keyboard(event, item, index) {
    if (disabled || !canMove(item) || keyboardItem !== item) return;
    const key = remoteKey(event);
    if (key === "Escape" || key === "Tab") {
      setKeyboardItem(null);
      if (key === "Escape") event.preventDefault();
      return;
    }
    if (key !== "ArrowUp" && key !== "ArrowDown") return;
    event.preventDefault();
    const to = index + (key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= items.length) return;
    const handle = event.currentTarget;
    keyboardMoving.current = true;
    onChange(moveItem(items, index, to), { item, from: index, to });
    announce(getLabel(item) + " moved to position " + (to + 1));
    requestAnimationFrame(() => {
      handle.focus({ preventScroll: true });
      keyboardMoving.current = false;
    });
  }

  return (
    <>
      <div className="sortable-list" ref={root} role="list" aria-label={label}>
        {items.map((item, index) => {
          const title = getLabel(item);
          const moving = preview?.item === item;
          let offset = 0;
          if (moving) offset = preview.offset;
          else if (preview && index > preview.from && index <= preview.to)
            offset = -preview.shift;
          else if (preview && index < preview.from && index >= preview.to)
            offset = preview.shift;
          return (
            <div
              key={item}
              role="listitem"
              className={"sortable-row" + (moving ? " is-dragging" : "") + (keyboardItem === item ? " is-keyboard-sorting" : "")}
              style={offset ? { transform: `translateY(${offset}px)` } : undefined}
            >
              <button
                type="button"
                className="sortable-grip"
                aria-label={`Reorder ${title}${itemContext ? " " + itemContext : ""}`}
                aria-pressed={keyboardItem === item}
                title="Drag to reorder. Enter and arrow keys also work."
                disabled={disabled || !canMove(item) || items.length < 2}
                onPointerDown={(event) => startPointer(event, item, index)}
                onPointerMove={movePointer}
                onPointerUp={(event) => finishPointer(event, true)}
                onPointerCancel={(event) => finishPointer(event, false)}
                onLostPointerCapture={(event) => finishPointer(event, false)}
                onClick={(event) => { if (event.detail === 0) toggleKeyboard(item); }}
                onKeyDown={(event) => keyboard(event, item, index)}
                onBlur={() => {
                  if (!keyboardMoving.current) setKeyboardItem(current => current === item ? null : current);
                }}
              >
                <GripVertical size={19} aria-hidden="true" />
              </button>
              {numbered && <span className="sortable-rank" aria-hidden="true">{index + 1}</span>}
              <span className="sortable-label">{renderLabel ? renderLabel(item) : title}</span>
              {renderAction?.(item)}
              {onRemove && canRemove(item) && (
                <button type="button" className="sortable-remove"
                  disabled={disabled}
                  aria-label={`Remove ${title}${itemContext ? " " + itemContext : ""}`}
                  onClick={() => onRemove(item)}>
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <span className="sortable-announcement" role="status" aria-live="polite">{announcement}</span>
    </>
  );
}
