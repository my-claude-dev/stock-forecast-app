import { NextResponse } from "next/server";
import { fetchListedCompanies } from "@/lib/stocks/jquantsListedInfo";

const MAX_RESULTS = 20;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();

  if (query.length === 0) {
    return NextResponse.json({ results: [] });
  }

  try {
    const companies = await fetchListedCompanies();
    const lowerQuery = query.toLowerCase();

    const results = companies
      .filter((company) => company.code.startsWith(query) || company.name.includes(query))
      .sort((a, b) => {
        // Exact code matches and names starting with the query surface first.
        const aStartsName = a.name.toLowerCase().startsWith(lowerQuery) ? 0 : 1;
        const bStartsName = b.name.toLowerCase().startsWith(lowerQuery) ? 0 : 1;
        return aStartsName - bStartsName;
      })
      .slice(0, MAX_RESULTS);

    return NextResponse.json({ results });
  } catch (error) {
    // Search is a convenience on top of direct code entry, which keeps
    // working even if this fails — so this degrades instead of erroring.
    console.error("Listed company search failed:", error);
    return NextResponse.json({ results: [] });
  }
}
