import { useEffect, useRef, useState } from "react";
import {
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  CalendarDays,
  Clock3,
  Star,
  ArrowDownAZ,
} from "lucide-react";
import { remoteKey } from "../hooks/useRemoteNavigation.js";

const options = [
  ["SortName", "Title A–Z", ArrowDownAZ],
  ["DateCreated", "Recently added", Clock3],
  ["PremiereDate", "Release date", CalendarDays],
  ["CommunityRating", "Top rated", Star],
];

export default function SortPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const container = useRef(null);
  const active = options.find(([id]) => id === value);
  useEffect(() => {
    if (!open) return;
    container.current
      .querySelector('[aria-checked="true"]')
      .focus({ preventScroll: true });
    function dismiss(e) {
      if (!container.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  function close() {
    trigger.current.focus({ preventScroll: true });
    setOpen(false);
  }
  function navigate(e) {
    const key = remoteKey(e);
    if (
      !open ||
      !["Escape", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (key === "Escape") return close();
    const rows = [
      ...container.current.querySelectorAll('[role="menuitemradio"]'),
    ];
    const i = rows.indexOf(e.target);
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? rows.length - 1
          : (i + (key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
    rows[next].focus();
  }
  return (
    <div
      className="sort-picker"
      ref={container}
      onKeyDown={navigate}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="sort-trigger"
        aria-label={"Sort by " + active[1]}
        title={"Sort by " + active[1]}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
      >
        <ArrowDownWideNarrow />
        <span>{active[1]}</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="sort-options" role="menu" aria-label="Sort by">
          <strong>Sort by</strong>
          {options.map(([id, label, Icon]) => (
            <button
              key={id}
              role="menuitemradio"
              aria-checked={value === id}
              onClick={() => {
                onChange(id);
                close();
              }}
            >
              <Icon />
              {label}
              {value === id && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
