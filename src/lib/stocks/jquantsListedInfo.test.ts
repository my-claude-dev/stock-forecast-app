import { afterEach, describe, expect, it, vi } from "vitest";
import { JQuantsConfigError } from "./jquantsClient";
import { fetchListedCompanies, findCompanyName } from "./jquantsListedInfo";

function jsonResponse(body: unknown, init: Partial<Response> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
    ...init,
  } as Response;
}

function mockFetch(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fetchListedCompanies", () => {
  it("throws JQuantsConfigError when the API key is not configured", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "");
    const fetchMock = mockFetch(jsonResponse({}));

    await expect(fetchListedCompanies()).rejects.toBeInstanceOf(JQuantsConfigError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("parses rows under the info wrapper key and normalizes 5-digit codes", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(
      jsonResponse({
        info: [
          { Code: "72030", CoName: "トヨタ自動車" },
          { Code: "67580", CoName: "ソニーグループ" },
        ],
      }),
    );

    const companies = await fetchListedCompanies();

    expect(companies).toEqual([
      { code: "7203", name: "トヨタ自動車" },
      { code: "6758", name: "ソニーグループ" },
    ]);
  });

  it("leaves a plain 4-digit code untouched", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(jsonResponse({ info: [{ Code: "7203", CoName: "トヨタ自動車" }] }));

    const companies = await fetchListedCompanies();

    expect(companies).toEqual([{ code: "7203", name: "トヨタ自動車" }]);
  });

  it("falls back to alternate field names", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(jsonResponse({ data: [{ code: "7203", CompanyName: "トヨタ自動車" }] }));

    const companies = await fetchListedCompanies();

    expect(companies).toEqual([{ code: "7203", name: "トヨタ自動車" }]);
  });

  it("follows pagination_key across multiple pages", async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        info: [{ Code: "7203", CoName: "トヨタ自動車" }],
        pagination_key: "page2",
      }),
      jsonResponse({ info: [{ Code: "6758", CoName: "ソニーグループ" }] }),
    );
    vi.stubEnv("JQUANTS_API_KEY", "test-key");

    const companies = await fetchListedCompanies();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain("pagination_key=page2");
    expect(companies).toHaveLength(2);
  });

  it("throws when the request fails", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(jsonResponse({}, { ok: false, status: 500 }));

    await expect(fetchListedCompanies()).rejects.toThrow("status 500");
  });

  it("returns an empty list rather than throwing when no rows are found", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(jsonResponse({ info: [] }));

    await expect(fetchListedCompanies()).resolves.toEqual([]);
  });
});

describe("findCompanyName", () => {
  it("returns the matching company's name", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(
      jsonResponse({
        info: [
          { Code: "7203", CoName: "トヨタ自動車" },
          { Code: "6758", CoName: "ソニーグループ" },
        ],
      }),
    );

    await expect(findCompanyName("6758")).resolves.toBe("ソニーグループ");
  });

  it("returns null for a code that isn't in the listing", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "test-key");
    mockFetch(jsonResponse({ info: [{ Code: "7203", CoName: "トヨタ自動車" }] }));

    await expect(findCompanyName("9999")).resolves.toBeNull();
  });

  it("returns null instead of throwing when the lookup fails", async () => {
    vi.stubEnv("JQUANTS_API_KEY", "");

    await expect(findCompanyName("7203")).resolves.toBeNull();
  });
});
