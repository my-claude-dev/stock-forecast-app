import { afterEach, describe, expect, it, vi } from "vitest";

const fetchListedCompaniesMock = vi.fn();

vi.mock("@/lib/stocks/jquantsListedInfo", () => ({
  fetchListedCompanies: (...args: unknown[]) => fetchListedCompaniesMock(...args),
}));

const { GET } = await import("./route");

afterEach(() => {
  vi.resetAllMocks();
});

describe("GET /api/stocks/search", () => {
  it("returns no results for an empty query without calling J-Quants", async () => {
    const response = await GET(new Request("http://localhost/api/stocks/search?q="));
    const body = await response.json();

    expect(body).toEqual({ results: [] });
    expect(fetchListedCompaniesMock).not.toHaveBeenCalled();
  });

  it("matches by company name substring or code prefix", async () => {
    fetchListedCompaniesMock.mockResolvedValue([
      { code: "7203", name: "トヨタ自動車" },
      { code: "7201", name: "日産自動車" },
      { code: "6758", name: "ソニーグループ" },
    ]);

    const response = await GET(
      new Request(`http://localhost/api/stocks/search?q=${encodeURIComponent("自動車")}`),
    );
    const body = await response.json();

    expect(body.results).toEqual([
      { code: "7203", name: "トヨタ自動車" },
      { code: "7201", name: "日産自動車" },
    ]);
  });

  it("matches a code prefix", async () => {
    fetchListedCompaniesMock.mockResolvedValue([
      { code: "7203", name: "トヨタ自動車" },
      { code: "6758", name: "ソニーグループ" },
    ]);

    const response = await GET(new Request("http://localhost/api/stocks/search?q=720"));
    const body = await response.json();

    expect(body.results).toEqual([{ code: "7203", name: "トヨタ自動車" }]);
  });

  it("degrades to an empty result list instead of erroring when the lookup fails", async () => {
    fetchListedCompaniesMock.mockRejectedValue(new Error("boom"));

    const response = await GET(new Request("http://localhost/api/stocks/search?q=foo"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ results: [] });
  });
});
