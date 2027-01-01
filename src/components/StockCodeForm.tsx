"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { isValidStockCode } from "@/lib/stocks/validation";

interface SearchResult {
  code: string;
  name: string;
}

const DEBOUNCE_MS = 300;

function highlightMatch(text: string, query: string): ReactNode {
  if (!query) return text;

  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return text;

  return (
    <>
      {text.slice(0, index)}
      <strong className="font-semibold text-zinc-900 dark:text-zinc-50">
        {text.slice(index, index + query.length)}
      </strong>
      {text.slice(index + query.length)}
    </>
  );
}

export default function StockCodeForm() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const trimmed = query.trim();

    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    // All state updates happen inside this callback (even the "clear
    // results" case for an empty query), not synchronously in the effect
    // body, to avoid the cascading-render setState-in-effect pattern.
    debounceRef.current = setTimeout(async () => {
      if (trimmed.length === 0) {
        setResults([]);
        setIsOpen(false);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const response = await fetch(`/api/stocks/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const body = (await response.json()) as { results: SearchResult[] };
        setResults(body.results);
        setIsOpen(body.results.length > 0);
        setHighlightedIndex(-1);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setResults([]);
          setIsOpen(false);
        }
      } finally {
        setIsSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  // Dismiss the suggestion list on an outside click, like any other
  // combobox/autocomplete.
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  function goToStock(code: string) {
    setError(null);
    setIsOpen(false);
    router.push(`/stocks/${code}`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();

    if (isValidStockCode(trimmed)) {
      goToStock(trimmed);
      return;
    }

    if (results.length > 0) {
      goToStock(results[highlightedIndex >= 0 ? highlightedIndex : 0].code);
      return;
    }

    setError("銘柄コード(4桁)または会社名の一部を入力してください(例: 7203 / トヨタ)");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen && results.length > 0) {
        setIsOpen(true);
        setHighlightedIndex(0);
        return;
      }
      setHighlightedIndex((current) => Math.min(current + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
      }
    } else if (event.key === "Enter" && isOpen && highlightedIndex >= 0) {
      event.preventDefault();
      goToStock(results[highlightedIndex].code);
    }
  }

  const trimmedQuery = query.trim();

  return (
    <form
      ref={containerRef}
      onSubmit={handleSubmit}
      className="relative flex w-full max-w-xs flex-col gap-2"
    >
      <label htmlFor="stock-query" className="text-sm text-zinc-600 dark:text-zinc-400">
        銘柄コードまたは会社名
      </label>
      <div className="flex gap-2">
        <input
          id="stock-query"
          name="query"
          autoComplete="off"
          placeholder="7203 または トヨタ"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setIsOpen(true)}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls="stock-search-listbox"
          aria-activedescendant={
            isOpen && highlightedIndex >= 0 ? `stock-search-option-${highlightedIndex}` : undefined
          }
          className="w-full rounded border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
        />
        <button
          type="submit"
          className="shrink-0 rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          表示
        </button>
      </div>

      {isSearching && <p className="text-xs text-zinc-400 dark:text-zinc-500">検索中...</p>}

      {!isSearching && isOpen && results.length > 0 && (
        <ul
          id="stock-search-listbox"
          role="listbox"
          className="absolute top-full z-10 mt-1 max-h-64 w-full overflow-y-auto rounded border border-zinc-200 bg-white text-sm shadow-md dark:border-zinc-700 dark:bg-zinc-900"
        >
          {results.map((result, index) => (
            <li key={result.code} role="presentation">
              <button
                id={`stock-search-option-${index}`}
                role="option"
                aria-selected={index === highlightedIndex}
                type="button"
                onClick={() => goToStock(result.code)}
                onMouseEnter={() => setHighlightedIndex(index)}
                className={`flex w-full items-center justify-between gap-2 border-t border-zinc-100 px-3 py-2 text-left first:border-t-0 dark:border-zinc-800 ${
                  index === highlightedIndex
                    ? "bg-zinc-100 dark:bg-zinc-800"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800"
                }`}
              >
                <span className="text-zinc-900 dark:text-zinc-50">
                  {highlightMatch(result.name, trimmedQuery)}
                </span>
                <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                  {result.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}
