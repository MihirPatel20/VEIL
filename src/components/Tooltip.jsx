import { useEffect, useRef } from "react";
import "../styles/controls.css";

// No wrapper element, so tooltips work in toolbars, grids and player controls.
export function Tooltip({ as: Tag = "button", title, children, ...props }) {
  return (
    <Tag
      {...props}
      aria-label={props["aria-label"] || title}
      data-tooltip={title}
    >
      {children}
    </Tag>
  );
}

// A single tooltip surface for every Tooltip or data-tooltip trigger in the app.
export function TooltipLayer() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    let timer,
      anchor,
      visible = false;
    function hide() {
      clearTimeout(timer);
      if (visible) {
        el.hidePopover();
        if (anchor?.getAttribute("aria-describedby") === el.id)
          anchor.removeAttribute("aria-describedby");
      }
      visible = false;
      anchor = null;
    }
    function show(target) {
      if (
        !target?.isConnected ||
        target.matches(":disabled") ||
        target.getAttribute("aria-expanded") === "true"
      )
        return;
      const text = target.dataset.tooltip;
      if (!text) return;
      el.textContent = text;
      el.showPopover();
      visible = true;
      const r = target.getBoundingClientRect(),
        w = el.offsetWidth,
        h = el.offsetHeight;
      el.style.left =
        Math.max(
          8,
          Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8),
        ) + "px";
      el.style.top =
        (r.top > h + 12
          ? r.top - h - 8
          : Math.min(r.bottom + 8, innerHeight - h - 8)) + "px";
      if (!target.hasAttribute("aria-describedby"))
        target.setAttribute("aria-describedby", el.id);
    }
    function start(e) {
      if (e.type === "pointerover" && e.pointerType === "touch") return;
      const target = e.target.closest?.("[data-tooltip]");
      if (target === anchor) return;
      hide();
      if (
        !target ||
        (e.type === "focusin" && !target.matches(":focus-visible"))
      )
        return;
      anchor = target;
      timer = setTimeout(() => show(target), e.type === "focusin" ? 250 : 450);
    }
    function leave(e) {
      if (anchor && !anchor.contains(e.relatedTarget)) hide();
    }
    function key(e) {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") hide();
    }
    const handlers = [
      ["pointerover", start],
      ["pointerout", leave],
      ["focusin", start],
      ["focusout", leave],
      ["pointerdown", hide],
      ["keydown", key],
      ["scroll", hide],
    ];
    handlers.forEach(([event, fn]) =>
      document.addEventListener(event, fn, true),
    );
    window.addEventListener("resize", hide);
    return () => {
      hide();
      handlers.forEach(([event, fn]) =>
        document.removeEventListener(event, fn, true),
      );
      window.removeEventListener("resize", hide);
    };
  }, []);
  return (
    <span
      id="veil-tooltip"
      className="veil-tooltip"
      ref={ref}
      role="tooltip"
      popover="manual"
    />
  );
}
