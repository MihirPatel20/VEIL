import {
  ArrowDownWideNarrow,
  Clock3,
  CalendarDays,
  Star,
  ArrowDownAZ,
} from "lucide-react";
import { Dropdown } from "./Dropdown.jsx";

const options = [
  ["SortName", "Title A–Z", ArrowDownAZ],
  ["DateCreated", "Recently added", Clock3],
  ["PremiereDate", "Release date", CalendarDays],
  ["CommunityRating", "Top rated", Star],
];

export default function SortPicker({ value, onChange }) {
  const active = options.find(([id]) => id === value) || options[0];
  return (
    <Dropdown
      className="sort-picker"
      triggerClassName="sort-trigger"
      menuClassName="sort-options"
      icon={ArrowDownWideNarrow}
      aria-label={"Sort by " + active[1]}
      value={active[0]}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map(([id, label, Icon]) => (
        <option key={id} value={id} icon={Icon}>
          {label}
        </option>
      ))}
    </Dropdown>
  );
}
