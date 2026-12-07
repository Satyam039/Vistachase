"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

export function SearchBar({
  defaultValue = "",
  placeholder = "Search destinations, events and experiences",
  id = "editorial-search",
}: {
  defaultValue?: string;
  placeholder?: string;
  id?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(defaultValue);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      className="flex w-full flex-col gap-2 sm:flex-row sm:items-center"
    >
      <label htmlFor={id} className="sr-only">
        Search guides, destinations, and travel tips
      </label>
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          className="min-h-[48px] w-full rounded-lg border border-border bg-surface pl-10 pr-4 text-base text-ink placeholder:text-ink-muted"
        />
      </div>
      <button
        type="submit"
        className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-evergreen px-5 text-sm font-medium text-evergreen-ink transition-opacity hover:opacity-90 sm:w-auto"
      >
        Search guides
      </button>
    </form>
  );
}
