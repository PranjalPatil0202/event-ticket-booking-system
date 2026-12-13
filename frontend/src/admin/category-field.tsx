import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button, Input } from "../components/ui";

const categories = [
  "Music & Concerts",
  "Comedy",
  "Sports",
  "Technology",
  "Education",
  "Workshops",
  "Business & Networking",
  "Arts & Culture",
  "Food & Festivals",
  "Health & Wellness",
  "Exhibitions",
  "College Events",
  "Gaming & Esports",
  "Community & Social",
  "Other",
];

export function CategoryField({ initialValue = "", error, onSelect }: {
  initialValue?: string;
  error?: string;
  onSelect?: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-options`;
  const [value, setValue] = useState(initialValue);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = categories.filter((category) => category.toLowerCase().includes(query.trim().toLowerCase()));
  const expanded = open && matches.length > 0;
  const activeId = expanded && active >= 0 ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  function showOptions() {
    if (open) return;
    setQuery("");
    setActive(-1);
    setOpen(true);
  }

  function select(category: string) {
    if (input.current?.matches(":disabled")) return;
    setValue(category);
    onSelect?.(category);
    setOpen(false);
    input.current?.focus();
  }

  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!open || matches.length) {
        event.preventDefault();
        const count = open ? matches.length : categories.length;
        const current = open ? active : -1;
        showOptions();
        setActive(event.key === "ArrowDown" ? (current + 1) % count : current < 1 ? count - 1 : current - 1);
      }
    } else if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (open && event.key === "Enter") {
      event.preventDefault();
      if (activeId) select(matches[active]);
      else setOpen(false);
    }
  }

  return (
    <div className="category-combobox" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <Input ref={input} name="category" label="Category" required showRequired error={error}
        value={value} placeholder="Search or enter a category" autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={activeId} aria-describedby={`${id}-hint`}
        onClick={showOptions} onKeyDown={handleKeys} onChange={(event) => {
          setValue(event.target.value);
          setQuery(event.target.value);
          setActive(-1);
          setOpen(true);
        }} />
      <Button className="category-toggle" variant="quiet" tabIndex={-1}
        aria-label={open ? "Close category suggestions" : "Show category suggestions"}
        onMouseDown={(event) => event.preventDefault()} onClick={() => {
          input.current?.focus();
          if (open) setOpen(false);
          else showOptions();
        }}><ChevronDown size={18} aria-hidden="true" /></Button>
      {expanded && <ul id={listId} role="listbox" aria-label="Category suggestions" className="category-options">
        {matches.map((category, index) => <li id={`${listId}-${index}`} key={category} role="option"
          aria-selected={index === active} onMouseDown={(event) => event.preventDefault()}
          onClick={() => select(category)}>{category}</li>)}
      </ul>}
      <p id={`${id}-hint`} className="event-field-hint">Choose a suggestion or enter your own category.</p>
    </div>
  );
}
