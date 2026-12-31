import { useEffect, useMemo, useRef, useState } from "react";
import Popover from "./Popover";

interface ComboSelectProps {
  value: string;
  options: string[];
  placeholder?: string;
  id?: string;
  label?: string;
  onCommit: (value: string) => void;
  onAddOption?: (value: string) => void;
  // When true, committing an empty draft clears the value (onCommit("")) instead of being a
  // no-op — for optional fields like payment method, where "unset" is a valid choice. Payee
  // stays required, so it leaves this off.
  allowClear?: boolean;
}

export default function ComboSelect({
  value,
  options,
  placeholder,
  id,
  label,
  onCommit,
  onAddOption,
  allowClear = false,
}: ComboSelectProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  // null until the arrow keys are used. Until then, Enter does whatever `defaultIndex` says.
  const [highlight, setHighlight] = useState<number | null>(null);
  const openRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Popover needs the anchor as state, not just a ref — see the comment in Popover.tsx.
  const [anchorEl, setAnchorEl] = useState<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    openRef.current = editing;
    if (editing) inputRef.current?.focus();
    setHighlight(null);
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      commit(draft);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, draft]);

  const filtered = useMemo(() => {
    const query = draft.trim().toLowerCase();
    if (!query) return options;
    return options.filter((o) => o.toLowerCase().includes(query));
  }, [options, draft]);

  const exactMatch = options.some((o) => o.toLowerCase() === draft.trim().toLowerCase());
  const showAddOption = draft.trim() && !exactMatch;
  const listItems = showAddOption ? [...filtered, "__add__"] : filtered;

  // An exact match, then a name that starts with what was typed, then adding it as new. Matches in
  // the middle ("Car Rent" for "Rent") are listed but have to be picked.
  function defaultIndex(): number {
    const query = draft.trim().toLowerCase();
    if (!query) return -1;
    const exact = listItems.findIndex((item) => item.toLowerCase() === query);
    if (exact !== -1) return exact;
    const prefix = filtered.findIndex((item) => item.toLowerCase().startsWith(query));
    return prefix !== -1 ? prefix : listItems.length - 1;
  }
  const activeIndex = highlight ?? defaultIndex();

  function commit(next: string) {
    // Clicking away can report both the click and the lost focus.
    if (!openRef.current) return;
    openRef.current = false;
    setEditing(false);
    const trimmed = next.trim();
    if (!trimmed) {
      if (allowClear && value) onCommit("");
      return;
    }
    if (trimmed !== value) {
      const isNew = !options.some((o) => o.toLowerCase() === trimmed.toLowerCase());
      onCommit(trimmed);
      if (isNew) onAddOption?.(trimmed);
    }
  }

  function selectItem(item: string) {
    if (item === "__add__") {
      commit(draft.trim());
    } else {
      commit(item);
    }
  }

  if (!editing) {
    return (
      <div
        id={id}
        className={`cell-display${value ? "" : " cell-empty"}`}
        onClick={() => setEditing(true)}
        tabIndex={0}
        title={label}
        aria-label={label}
        onFocus={() => setEditing(true)}
      >
        {value || placeholder || ""}
      </div>
    );
  }

  return (
    <div
      className="combo-select"
      ref={(el) => {
        containerRef.current = el;
        setAnchorEl(el);
      }}
    >
      <input
        ref={inputRef}
        id={id}
        className="cell-input"
        value={draft}
        placeholder={placeholder}
        title={label}
        aria-label={label}
        maxLength={200}
        onChange={(e) => {
          setDraft(e.target.value);
          setHighlight(null);
        }}
        onBlur={(e) => {
          // Tabbing to the next field. Clicks elsewhere are handled above.
          if (e.relatedTarget && !popoverRef.current?.contains(e.relatedTarget)) commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight(Math.min(activeIndex + 1, listItems.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight(Math.max(activeIndex - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            // Opening the list and pressing Enter changes nothing.
            if (highlight === null && draft === value) commit(value);
            else selectItem(listItems[activeIndex] ?? draft);
          } else if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
      <Popover anchorEl={anchorEl} popoverRef={popoverRef} open={listItems.length > 0} className="combo-listbox">
        {listItems.map((item, i) => (
          <button
            key={item}
            type="button"
            className={`combo-option${i === activeIndex ? " combo-option-active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => selectItem(item)}
          >
            {item === "__add__" ? `+ Add "${draft.trim()}"` : item}
          </button>
        ))}
      </Popover>
    </div>
  );
}
