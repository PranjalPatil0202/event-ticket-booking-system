import { RotateCcw, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorMessage, Input } from "../components/ui";
import { minorUnits } from "./event-format";

const textFields = [
  { name: "name", label: "Event name", placeholder: "Search by name" },
  { name: "venue", label: "Venue", placeholder: "Any venue" },
  { name: "category", label: "Category", placeholder: "Any category" },
] as const;
const pricePattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function filtersFrom(form: HTMLFormElement) {
  const data = new FormData(form);
  const read = (name: string) => String(data.get(name) ?? "").trim();
  const dateFrom = read("dateFrom");
  const dateTo = read("dateTo");
  const minPrice = read("minPrice");
  const maxPrice = read("maxPrice");

  if ([dateFrom, dateTo].some((value) => value && !datePattern.test(value))) {
    throw new Error("Enter a valid start and end date.");
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new Error("The end date must be on or after the start date.");
  }
  if ([minPrice, maxPrice].some((value) => value && !pricePattern.test(value))) {
    throw new Error("Use nonnegative prices with up to two decimal places.");
  }
  if (minPrice && maxPrice && minorUnits(minPrice) > minorUnits(maxPrice)) {
    throw new Error("The maximum price must be at least the minimum price.");
  }

  const query = new URLSearchParams();
  for (const { name } of textFields) {
    const value = read(name);
    if (value) query.set(name, value);
  }
  if (dateFrom) query.set("dateFrom", dateFrom + "T00:00:00.000Z");
  if (dateTo) query.set("dateTo", dateTo + "T23:59:59.999Z");
  if (minPrice) query.set("minPrice", minPrice);
  if (maxPrice) query.set("maxPrice", maxPrice);
  return query.toString();
}

export function EventFilters({ onApply, onReset, initialCategory, initialName }: {
  onApply: (query: string) => void;
  onReset: () => void;
  initialCategory?: string;
  initialName?: string;
}) {
  const [error, setError] = useState("");

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const query = filtersFrom(event.currentTarget);
      setError("");
      onApply(query);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Check your filters and try again.");
    }
  }

  return (
    <Card className="event-filters" aria-label="Find an event">
      <form onSubmit={apply} onReset={onReset}>
        <div className="event-filter-grid">
          {textFields.map((field) => <Input key={field.name} {...field} type="search"
            defaultValue={field.name === "category" ? initialCategory : field.name === "name" ? initialName : undefined} />)}
        </div>
        <div className="event-filter-bounds">
          <fieldset aria-describedby="filter-timezone">
            <legend>Date range</legend>
            <div className="event-filter-pair">
              <Input name="dateFrom" label="From date" type="date" />
              <Input name="dateTo" label="To date" type="date" />
            </div>
            <p id="filter-timezone" className="field-hint">Dates use UTC. Event times display in your local timezone.</p>
          </fieldset>
          <fieldset>
            <legend>Price range</legend>
            <div className="event-filter-pair">
              <Input name="minPrice" label="Minimum price" inputMode="decimal" placeholder="0.00" />
              <Input name="maxPrice" label="Maximum price" inputMode="decimal" placeholder="Any price" />
            </div>
          </fieldset>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit"><Search size={17} aria-hidden="true" />Apply filters</Button>
          <Button type="reset" variant="quiet"><RotateCcw size={16} aria-hidden="true" />Reset filters</Button>
        </div>
      </form>
    </Card>
  );
}
