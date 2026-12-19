import {
  Children,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { remoteKey } from "../hooks/useRemoteNavigation.js";
import "../styles/controls.css";

// Compatible with the value/onChange and option children of a single native select.
export function Dropdown({
  children,
  value,
  defaultValue,
  onChange,
  notifyOnReselect = false,
  disabled,
  name,
  "aria-label": accessibleLabel,
  label,
  icon: Icon,
  variant = "default",
  className = "",
  triggerClassName = "",
  menuClassName = "",
  ...props
}) {
  const options = Children.toArray(children)
    .filter(isValidElement)
    .map(({ props: p }) => ({
      value: String(p.value ?? p.children),
      label: p.children,
      disabled: p.disabled,
      icon: p.icon,
    }));
  const [local, setLocal] = useState(() =>
    String(defaultValue ?? options[0]?.value ?? ""),
  );
  const selected = String(value ?? local);
  const active = options.find((option) => option.value === selected);
  const [open, setOpen] = useState(false);
  const id = useId(),
    root = useRef(null),
    trigger = useRef(null),
    menu = useRef(null);
  const search = useRef({ text: "", at: 0 });
  const labelText = accessibleLabel || label || name || "Choose an option";
  const selectedText = active?.label ?? "Choose an option";

  function close(restore = false) {
    if (restore) trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  }
  function pick(option) {
    if (option.disabled) return;
    if (value === undefined) setLocal(option.value);
    if (option.value !== selected || notifyOnReselect) {
      const target = { value: option.value, name };
      onChange?.({ target, currentTarget: target });
    }
    close(true);
  }
  useLayoutEffect(() => {
    if (!open) return;
    const panel = menu.current;
    panel.showPopover();
    function place() {
      const r = trigger.current.getBoundingClientRect();
      const edge = 10,
        gap = 8;
      if (variant === "row") {
        const container =
          trigger.current.closest(".detail-popup")?.getBoundingClientRect() ||
          r;
        const rightSpace = innerWidth - container.right - edge - gap;
        const leftSpace = container.left - edge - gap;
        const sideSpace = Math.max(rightSpace, leftSpace);
        if (sideSpace >= 220) {
          const openRight = rightSpace >= 220 || rightSpace >= leftSpace;
          const width = Math.min(
            Math.max(r.width, 265),
            openRight ? rightSpace : leftSpace,
            420,
          );
          const height = Math.max(
            70,
            Math.min(innerHeight - edge * 2, innerHeight * 0.65, 440),
          );
          panel.style.width = width + "px";
          panel.style.maxHeight = height + "px";
          panel.style.left =
            (openRight ? container.right + gap : container.left - gap - width) +
            "px";
          const top = Math.max(
            edge,
            Math.min(r.top - 6, innerHeight - edge - panel.offsetHeight),
          );
          panel.style.top = top + "px";
          return;
        }
      }
      const width = Math.min(
        Math.max(r.width, 265),
        innerWidth - edge * 2,
        520,
      );
      const below = innerHeight - r.bottom - edge - 6;
      const above = r.top - edge - 6;
      const down = below >= Math.min(panel.scrollHeight, 260) || below >= above;
      const height = Math.max(
        70,
        Math.min(down ? below : above, innerHeight * 0.65, 440),
      );
      panel.style.width = width + "px";
      panel.style.maxHeight = height + "px";
      panel.style.left =
        Math.max(edge, Math.min(r.left, innerWidth - width - edge)) + "px";
      panel.style.top =
        (down ? r.bottom + 6 : Math.max(edge, r.top - 6 - panel.offsetHeight)) +
        "px";
    }
    place();
    const rows = [
      ...panel.querySelectorAll('[role="option"]:not([aria-disabled="true"])'),
    ];
    const row =
      rows.find((e) => e.getAttribute("aria-selected") === "true") || rows[0];
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
    const dismiss = (e) => {
      if (!root.current?.contains(e.target)) close();
    };
    const resize = () => place();
    document.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("resize", resize);
    return () => {
      panel.hidePopover();
      document.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!name || value !== undefined) return;
    const form = root.current.closest("form");
    const reset = () =>
      setLocal(String(defaultValue ?? options[0]?.value ?? ""));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [name, value, defaultValue]);

  function keys(e) {
    const key = remoteKey(e);
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true);
      }
      return;
    }
    if (key === "Tab") {
      close(true);
      return;
    }
    const rows = [
      ...menu.current.querySelectorAll(
        '[role="option"]:not([aria-disabled="true"])',
      ),
    ];
    const index = rows.indexOf(document.activeElement);
    if (key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      const next =
        key === "Home"
          ? 0
          : key === "End"
            ? rows.length - 1
            : (index + (key === "ArrowDown" ? 1 : -1) + rows.length) %
              rows.length;
      rows[next]?.focus();
      return;
    }
    if (key === "Enter" || key === " ") {
      e.preventDefault();
      e.stopPropagation();
      document.activeElement?.click();
      return;
    }
    if (key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      search.current.text =
        (now - search.current.at > 600 ? "" : search.current.text) +
        key.toLowerCase();
      search.current.at = now;
      rows
        .find((row) =>
          row.textContent.trim().toLowerCase().startsWith(search.current.text),
        )
        ?.focus();
    }
  }

  const Chevron = variant === "row" ? ChevronRight : ChevronDown;
  return (
    <span
      className={"veil-dropdown " + variant + " " + className}
      ref={root}
      onKeyDown={keys}
      onBlur={(e) => {
        if (open && e.relatedTarget && !root.current.contains(e.relatedTarget))
          close();
      }}
    >
      {name && (
        <input type="hidden" name={name} value={selected} disabled={disabled} />
      )}
      <button
        {...props}
        type="button"
        className={"veil-dropdown-trigger " + triggerClassName}
        ref={trigger}
        role="combobox"
        aria-label={labelText}
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="listbox"
        disabled={disabled || !options.length}
        onClick={() => setOpen(!open)}
        data-tooltip={
          typeof selectedText === "string" ? selectedText : undefined
        }
      >
        {Icon && <Icon aria-hidden="true" />}
        {label && <span className="veil-dropdown-label">{label}</span>}
        <span className="veil-dropdown-value">{selectedText}</span>
        <Chevron className="veil-dropdown-chevron" aria-hidden="true" />
      </button>
      {open && (
        <span
          ref={menu}
          id={id}
          popover="manual"
          role="listbox"
          aria-label={labelText}
          className={"veil-dropdown-menu " + menuClassName}
        >
          {options.map((option, index) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              className="veil-dropdown-option"
              aria-selected={option.value === selected}
              aria-disabled={!!option.disabled}
              disabled={option.disabled}
              key={option.value + "-" + index}
              onClick={(e) => {
                e.stopPropagation();
                pick(option);
              }}
            >
              {option.icon && <option.icon aria-hidden="true" />}
              <span>{option.label}</span>
              {option.value === selected && <Check aria-hidden="true" />}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
