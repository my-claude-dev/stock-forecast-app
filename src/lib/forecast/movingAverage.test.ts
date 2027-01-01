import { describe, expect, it } from "vitest";
import type { PricePoint } from "@/lib/stocks/types";
import { computeSimpleMovingAverage } from "./movingAverage";

const HISTORY: PricePoint[] = [
  { date: "2024-01-01", close: 10 },
  { date: "2024-01-02", close: 20 },
  { date: "2024-01-03", close: 30 },
  { date: "2024-01-04", close: 40 },
  { date: "2024-01-05", close: 50 },
];

describe("computeSimpleMovingAverage", () => {
  it("omits points before a full window is available", () => {
    const result = computeSimpleMovingAverage(HISTORY, 3);
    expect(result).toHaveLength(3);
    expect(result[0].date).toBe("2024-01-03");
  });

  it("averages exactly the trailing window", () => {
    const result = computeSimpleMovingAverage(HISTORY, 3);
    // (10+20+30)/3, (20+30+40)/3, (30+40+50)/3
    expect(result.map((p) => p.value)).toEqual([20, 30, 40]);
  });

  it("returns one point per history entry when period is 1", () => {
    const result = computeSimpleMovingAverage(HISTORY, 1);
    expect(result).toEqual(HISTORY.map((p) => ({ date: p.date, value: p.close })));
  });

  it("returns nothing when the period is longer than the available history", () => {
    expect(computeSimpleMovingAverage(HISTORY, 10)).toEqual([]);
  });
});
