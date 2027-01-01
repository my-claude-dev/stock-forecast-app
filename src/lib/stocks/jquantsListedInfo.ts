import { JQuantsConfigError } from "./jquantsClient";

const JQUANTS_API_BASE_URL = "https://api.jquants.com/v2";
const MAX_PAGES = 20;

export interface ListedCompany {
  /** Normalized to the 4-digit TSE code this app uses everywhere else. */
  code: string;
  name: string;
}

function pickString(row: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

// V2's codes are 5 digits with a trailing 0 for common stock (e.g. "72030"
// for Toyota); this app's own 4-digit convention (matches jquantsClient's
// /equities/bars/daily, which accepts either) drops that trailing digit.
function normalizeCode(raw: string): string {
  if (/^\d{4}0$/.test(raw)) {
    return raw.slice(0, 4);
  }
  return raw;
}

// Same rationale as jquantsClient.ts's extractBars: the exact V2 response
// shape for this endpoint isn't confirmed against live docs from this
// environment, so this reads defensively across plausible wrapper keys
// and field names rather than assuming one.
function extractRows(body: unknown): Record<string, unknown>[] {
  if (Array.isArray(body)) return body as Record<string, unknown>[];
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of ["info", "equities", "master", "data"]) {
      const value = record[key];
      if (Array.isArray(value)) return value as Record<string, unknown>[];
    }
  }
  return [];
}

function extractPaginationKey(body: unknown): string | undefined {
  if (body && typeof body === "object") {
    const value = (body as Record<string, unknown>).pagination_key;
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

/**
 * Fetches the full TSE-listed issue master (code + company name) from
 * J-Quants (`/v2/equities/master`), available on every plan including
 * Free. Used only to power name-based search (src/app/api/stocks/search);
 * callers should cache this aggressively (it changes rarely) and treat
 * failures as "search unavailable", not fatal to the app.
 */
export async function fetchListedCompanies(): Promise<ListedCompany[]> {
  const apiKey = process.env.JQUANTS_API_KEY;
  if (!apiKey) {
    throw new JQuantsConfigError("JQUANTS_API_KEY is not configured.");
  }

  const companies: ListedCompany[] = [];
  let paginationKey: string | undefined;
  let page = 0;

  do {
    const params = new URLSearchParams();
    if (paginationKey) {
      params.set("pagination_key", paginationKey);
    }
    const query = params.toString();

    const response = await fetch(
      `${JQUANTS_API_BASE_URL}/equities/master${query ? `?${query}` : ""}`,
      {
        headers: { "x-api-key": apiKey },
        // Listed-company master data changes rarely — cache for a day
        // instead of refetching thousands of rows on every keystroke.
        next: { revalidate: 60 * 60 * 24 },
      },
    );

    if (!response.ok) {
      const bodyText = await response.text();
      console.error(
        `J-Quants listed-info request failed (${response.status}):`,
        bodyText.slice(0, 500),
      );
      throw new Error(`J-Quants listed-info request failed with status ${response.status}`);
    }

    const body: unknown = await response.json();
    const rows = extractRows(body);

    if (rows.length === 0 && page === 0) {
      console.error(
        "J-Quants listed-info response had no recognizable data array:",
        JSON.stringify(body).slice(0, 500),
      );
    }

    for (const row of rows) {
      const rawCode = pickString(row, ["Code", "code"]);
      const name = pickString(row, ["CoName", "CompanyName", "company_name", "Name", "name"]);
      if (rawCode && name) {
        companies.push({ code: normalizeCode(rawCode), name });
      }
    }

    paginationKey = extractPaginationKey(body);
    page += 1;
  } while (paginationKey && page < MAX_PAGES);

  return companies;
}

/**
 * Looks up a single company's name by its 4-digit code, for display
 * alongside the code on the stock detail page. Never throws — a missing
 * or unavailable name just means the page falls back to showing the code
 * alone, which isn't worth failing the whole page over.
 */
export async function findCompanyName(code: string): Promise<string | null> {
  try {
    const companies = await fetchListedCompanies();
    return companies.find((company) => company.code === code)?.name ?? null;
  } catch (error) {
    console.error("Company name lookup failed:", error);
    return null;
  }
}
