import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../styles/context-menu.css";

export function ContextMenu({ children, content, className = "" }) {
  const [point, setPoint] = useState(null);
  const panel = useRef(null);
  const origin = useRef(null);
  function open(x, y, node) {
    origin.current = node;
    setPoint({ x, y });
  }
  function close(restore = false) {
    setPoint(null);
    if (restore) origin.current?.focus?.({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!point) return;
    const el = panel.current;
    const viewport = window.visualViewport;
    function place() {
      const margin = 8;
      const left = viewport?.offsetLeft || 0;
      const top = viewport?.offsetTop || 0;
      const width = viewport?.width || innerWidth;
      const height = viewport?.height || innerHeight;
      el.style.maxWidth = Math.max(0, width - margin * 2) + "px";
      el.style.maxHeight = Math.max(0, height - margin * 2) + "px";
      const r = el.getBoundingClientRect();
      el.style.left = Math.max(left + margin, Math.min(point.x, left + width - r.width - margin)) + "px";
      el.style.top = Math.max(top + margin, Math.min(point.y, top + height - r.height - margin)) + "px";
    }
    place();
    // Media permissions and item information can add menu rows after opening.
    const observer = new ResizeObserver(place);
    observer.observe(el);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    el.querySelector("button, a")?.focus({ preventScroll: true });
    function outside(e) {
      if (!el.contains(e.target) && !e.target.closest("dialog[open], [popover]:popover-open")) close();
    }
    function keys(e) {
      if (e.target.closest?.("dialog[open]") && !el.contains(e.target)) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      if (!["ArrowDown", "ArrowUp"].includes(e.key) || !el.contains(document.activeElement)) return;
      const nodes = [...el.querySelectorAll("button:not(:disabled), a[href]")];
      const index = nodes.indexOf(document.activeElement);
      e.preventDefault();
      e.stopPropagation();
      nodes[(index + (e.key === "ArrowDown" ? 1 : -1) + nodes.length) % nodes.length]?.focus();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
      observer.disconnect();
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [point]);
  return (
    <div className={className}
      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); open(e.clientX, e.clientY, e.target.closest("a,button") || e.currentTarget); }}
      onKeyDown={e => {
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
          e.preventDefault(); const r = e.target.getBoundingClientRect(); open(r.left, r.bottom, e.target);
        }
      }}>
      {children((event) => {
        const node = event?.currentTarget || document.activeElement;
        const r = node.getBoundingClientRect();
        open(r.left, r.bottom, node);
      })}
      {point && createPortal(
        <div ref={panel} className="context-menu detail-popup more-popup" aria-label="Item actions"
          onClick={e => {
            if (!e.currentTarget.contains(e.target)) return;
            if (e.target.closest("button,a") && !e.target.closest("[aria-expanded]")) close();
          }}>
          {content}
        </div>, document.body)}
    </div>
  );
}
