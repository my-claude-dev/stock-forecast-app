import type { PricePoint } from "@/lib/stocks/types";

export interface MovingAveragePoint {
  date: string;
  value: number;
}

/**
 * Simple moving average over `close`, aligned to the same dates as
 * `history`. Points before `period` closes are available are omitted
 * (there's nothing honest to show there).
 */
export function computeSimpleMovingAverage(
  history: PricePoint[],
  period: number,
): MovingAveragePoint[] {
  if (period < 1) {
    return [];
  }

  const result: MovingAveragePoint[] = [];
  let windowSum = 0;

  for (let i = 0; i < history.length; i++) {
    windowSum += history[i].close;
    if (i >= period) {
      windowSum -= history[i - period].close;
    }
    if (i >= period - 1) {
      result.push({ date: history[i].date, value: Number((windowSum / period).toFixed(2)) });
    }
  }

  return result;
}
