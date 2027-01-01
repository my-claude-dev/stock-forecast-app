"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { isValidStockCode } from "@/lib/stocks/validation";

interface SearchResult {
  code: string;
  name: string;
}

const DEBOUNCE_MS = 300;

export default function StockCodeForm() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  function goToStock(code: string) {
    setError(null);
    setResults([]);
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
      goToStock(results[0].code);
      return;
    }

    setError("銘柄コード(4桁)または会社名の一部を入力してください(例: 7203 / トヨタ)");
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-xs flex-col gap-2">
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
          className="w-full rounded border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
        />
        <button
          type="submit"
          className="shrink-0 rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          表示
        </button>
      </div>

      {isSearching && (
        <p className="text-xs text-zinc-400 dark:text-zinc-500">検索中...</p>
      )}

      {!isSearching && results.length > 0 && (
        <ul className="flex flex-col divide-y divide-zinc-100 rounded border border-zinc-200 bg-white text-sm dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
          {results.map((result) => (
            <li key={result.code}>
              <button
                type="button"
                onClick={() => goToStock(result.code)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                <span className="text-zinc-900 dark:text-zinc-50">{result.name}</span>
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
