import type { ForecastPoint, PricePoint } from "@/lib/stocks/types";

const DEFAULT_LOOKBACK_DAYS = 30;
// How far out a single linear trend from 30 days of data can plausibly mean
// anything — this is already a stretch for a naive model; further than this
// the projection is extrapolation in name only. See ForecastSummary.basis
// for the figures behind a given forecast.
const DEFAULT_FORECAST_DAYS = 90;

interface ForecastOptions {
  /** How many of the most recent history points to fit the trend line on. */
  lookbackDays?: number;
  /** How many future trading days to project. */
  forecastDays?: number;
  /**
   * Optional daily USD/JPY rates. When every lookback-window date can be
   * matched to a rate, the trend is fit as a multiple regression
   * (trading-day index + FX rate) instead of a simple one, so the time
   * trend is estimated net of FX's historical pull on the price. Future FX
   * is assumed flat at its last known value — forecasting FX itself is a
   * separate, harder problem this app doesn't attempt — so FX only
   * affects *how the historical trend is estimated*, not an independent
   * swing in the projection.
   */
  fxHistory?: PricePoint[];
}

export interface ForecastSummary {
  points: ForecastPoint[];
  /** Human-readable basis for the projection, for display alongside the chart. */
  basis: {
    lookbackTradingDays: number;
    slopePerTradingDay: number;
    anchorDate: string;
    anchorClose: number;
    method: "fx_adjusted_regression" | "exponential_smoothing";
    /** Residual std dev of the fitted trend over the lookback window — the
     * basis for the widening confidence band on each forecast point. */
    residualStd: number;
    /** Present only when method is "exponential_smoothing". */
    smoothing: { alpha: number; beta: number } | null;
    /** Present only when method is "fx_adjusted_regression" (see fxHistory). */
    fx: {
      coefficientPerYen: number;
      anchorRate: number;
    } | null;
  } | null;
}

/**
 * Forecasts by extending a trend estimated from the most recent closing
 * prices — optionally controlling for USD/JPY as a second variable via
 * multiple regression — projected forward from the latest actual close
 * (not the fitted model's own value there), so the forecast joins the
 * actual-price line seamlessly instead of jumping to wherever the model
 * happens to sit. When FX data isn't usable, the trend comes from Holt's
 * linear exponential smoothing instead of a single fixed-window OLS
 * slope, which weighs recent closes more heavily and adapts faster to a
 * changing trend. This is still a deliberately simple baseline, not a
 * true statistical (ARIMA) or ML model.
 */
export function forecastLinearTrend(
  history: PricePoint[],
  options: ForecastOptions = {},
): ForecastSummary {
  const lookbackDays = options.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
  const forecastDays = options.forecastDays ?? DEFAULT_FORECAST_DAYS;

  const recent = history.slice(-lookbackDays);
  const n = recent.length;
  if (n < 2) {
    return { points: [], basis: null };
  }

  const fxAligned = options.fxHistory ? alignFxToDates(recent, options.fxHistory) : null;

  const fit = fxAligned ? fitFxAdjustedTrend(recent, fxAligned) : fitExponentialSmoothingTrend(recent);

  const slope = fit.slope;

  // Anchor point: the actual last known close, not the regression line's
  // fitted value at that index (which will differ slightly from the real
  // price due to day-to-day noise). Projecting from the real last price
  // keeps the forecast visually and numerically continuous with it.
  const anchorClose = recent[n - 1].close;

  // Anchor the forecast dates at "now" rather than at the last available
  // history date: free data sources can lag (see jquantsClient.ts), so the
  // most recent close on hand may be a few days old. The slope still comes
  // entirely from real historical closes; only the projection's target
  // dates shift to cover the actual future from today.
  const lastDate = new Date(`${recent[n - 1].date}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const gapTradingDays = countTradingDaysBetween(lastDate, today);

  const points: ForecastPoint[] = [];

  for (let step = 1; step <= forecastDays; step++) {
    const tradingDaysFromAnchor = gapTradingDays + step;
    // FX's own future value is held flat at its last known rate (see
    // ForecastOptions.fxHistory doc comment), so it contributes nothing to
    // the projected *change* from here — only `slope` (already estimated
    // net of FX's historical pull, when FX data was usable) does.
    const predictedClose = anchorClose + slope * tradingDaysFromAnchor;
    // The central estimate is a straight line by construction (that's what
    // "the trend continues" means) — the growing band around it is what
    // actually communicates the forecast's uncertainty, rather than faking
    // day-to-day wiggle the model has no real basis for. Variance grows
    // roughly linearly with the number of steps out (a standard random-walk
    // assumption), so the std dev — and the band — grows with its square root.
    const halfWidth = fit.residualStd * Math.sqrt(step);
    const clampedClose = Math.max(0, Number(predictedClose.toFixed(2)));
    points.push({
      date: toIsoDate(addTradingDays(today, step)),
      predictedClose: clampedClose,
      // Based on the already-clamped center, not the raw value: once the
      // center itself has been floored at 0, a band built from the raw
      // (possibly very negative) value could still come out negative.
      low: Math.max(0, Number((clampedClose - halfWidth).toFixed(2))),
      high: Number((clampedClose + halfWidth).toFixed(2)),
    });
  }

  return {
    points,
    basis: {
      lookbackTradingDays: n,
      slopePerTradingDay: Number(slope.toFixed(2)),
      anchorDate: recent[n - 1].date,
      anchorClose,
      method: fit.fx ? "fx_adjusted_regression" : "exponential_smoothing",
      residualStd: Number(fit.residualStd.toFixed(2)),
      smoothing: fit.smoothing,
      fx: fit.fx,
    },
  };
}

interface TrendFit {
  slope: number;
  /** Residual std dev of the fit over the lookback window (0 if not estimable). */
  residualStd: number;
  smoothing: { alpha: number; beta: number } | null;
  fx: { coefficientPerYen: number; anchorRate: number } | null;
}

/**
 * Fits Holt's linear (double) exponential smoothing to the closing
 * prices and returns its final trend estimate as the slope. Unlike a
 * single OLS line over the whole window, this re-weights every step
 * toward more recent closes, so it adapts faster when the trend itself
 * has been changing within the window. (alpha, beta) — the level and
 * trend smoothing factors — are chosen by a small grid search minimizing
 * in-sample one-step-ahead error.
 */
function fitExponentialSmoothingTrend(recent: PricePoint[]): TrendFit {
  const closes = recent.map((p) => p.close);

  if (closes.length < 3) {
    // Not enough points to separate "level" from "trend" meaningfully;
    // a straight line through the two points is as good as anything, and
    // there isn't enough data left over to estimate a residual spread.
    const slope = closes.length === 2 ? closes[1] - closes[0] : 0;
    return { slope, residualStd: 0, smoothing: null, fx: null };
  }

  let best: { sse: number; trend: number; alpha: number; beta: number } | null = null;

  for (let a = 1; a <= 9; a++) {
    for (let b = 1; b <= 9; b++) {
      const alpha = a / 10;
      const beta = b / 10;
      const result = runHoltSmoothing(closes, alpha, beta);
      if (!best || result.sse < best.sse) {
        best = { sse: result.sse, trend: result.trend, alpha, beta };
      }
    }
  }

  // One-step-ahead forecast errors over the fitted window, standardized by
  // degrees of freedom (2 smoothing parameters).
  const residualStd = Math.sqrt(best!.sse / Math.max(1, closes.length - 2));

  return {
    slope: best!.trend,
    residualStd,
    smoothing: { alpha: best!.alpha, beta: best!.beta },
    fx: null,
  };
}

function runHoltSmoothing(
  closes: number[],
  alpha: number,
  beta: number,
): { sse: number; trend: number } {
  let level = closes[0];
  let trend = closes[1] - closes[0];
  let sse = 0;

  for (let t = 1; t < closes.length; t++) {
    const forecast = level + trend;
    const error = closes[t] - forecast;
    sse += error * error;

    const newLevel = alpha * closes[t] + (1 - alpha) * (level + trend);
    const newTrend = beta * (newLevel - level) + (1 - beta) * trend;
    level = newLevel;
    trend = newTrend;
  }

  return { sse, trend };
}

/**
 * Fits close ~ b0 + b1*tradingDayIndex + b2*fxRate by ordinary least
 * squares, and returns b1 (the time-trend slope, net of FX) plus the FX
 * coefficient for display. Falls back to exponential smoothing if the
 * system is singular — e.g. FX barely moved during the window, which
 * makes b2 statistically indeterminate.
 */
function fitFxAdjustedTrend(recent: PricePoint[], fxRates: number[]): TrendFit {
  const rows = recent.map((point, i) => ({ x1: i, x2: fxRates[i], y: point.close }));
  const solved = solveMultipleRegression(rows);

  if (!solved) {
    return fitExponentialSmoothingTrend(recent);
  }

  let sumSquaredResiduals = 0;
  for (const { x1, x2, y } of rows) {
    const fitted = solved.b0 + solved.b1 * x1 + solved.b2 * x2;
    sumSquaredResiduals += (y - fitted) ** 2;
  }
  // 3 fitted parameters (intercept, time slope, FX coefficient).
  const residualStd = Math.sqrt(sumSquaredResiduals / Math.max(1, rows.length - 3));

  return {
    slope: solved.b1,
    residualStd,
    smoothing: null,
    fx: {
      coefficientPerYen: Number(solved.b2.toFixed(2)),
      anchorRate: fxRates[fxRates.length - 1],
    },
  };
}

/** Solves y = b0 + b1*x1 + b2*x2 via the normal equations (Cramer's rule). */
function solveMultipleRegression(
  rows: { x1: number; x2: number; y: number }[],
): { b0: number; b1: number; b2: number } | null {
  const n = rows.length;
  let sX1 = 0;
  let sX2 = 0;
  let sY = 0;
  let sX1X1 = 0;
  let sX2X2 = 0;
  let sX1X2 = 0;
  let sX1Y = 0;
  let sX2Y = 0;

  for (const { x1, x2, y } of rows) {
    sX1 += x1;
    sX2 += x2;
    sY += y;
    sX1X1 += x1 * x1;
    sX2X2 += x2 * x2;
    sX1X2 += x1 * x2;
    sX1Y += x1 * y;
    sX2Y += x2 * y;
  }

  const a = [
    [n, sX1, sX2],
    [sX1, sX1X1, sX1X2],
    [sX2, sX1X2, sX2X2],
  ];
  const b = [sY, sX1Y, sX2Y];

  const solution = solve3x3(a, b);
  if (!solution) {
    return null;
  }

  return { b0: solution[0], b1: solution[1], b2: solution[2] };
}

function determinant3x3(m: number[][]): number {
  return (
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  );
}

function solve3x3(a: number[][], b: number[]): number[] | null {
  const det = determinant3x3(a);
  if (Math.abs(det) < 1e-9) {
    return null;
  }

  const solution: number[] = [];
  for (let col = 0; col < 3; col++) {
    const replaced = a.map((row, i) => row.map((value, j) => (j === col ? b[i] : value)));
    solution.push(determinant3x3(replaced) / det);
  }
  return solution;
}

/**
 * Looks up the FX rate on (or, if the market was closed, immediately
 * before) each history date. Returns null if any date can't be matched —
 * the caller then skips the FX-adjusted model rather than fit one on
 * incomplete data.
 */
function alignFxToDates(history: PricePoint[], fxHistory: PricePoint[]): number[] | null {
  if (fxHistory.length === 0) {
    return null;
  }

  const sortedFx = [...fxHistory].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const aligned: number[] = [];

  for (const point of history) {
    let rate: number | undefined;
    for (const fxPoint of sortedFx) {
      if (fxPoint.date > point.date) break;
      rate = fxPoint.close;
    }
    if (rate === undefined) {
      return null;
    }
    aligned.push(rate);
  }

  return aligned;
}

function addTradingDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setUTCDate(result.getUTCDate() + 1);
    const dayOfWeek = result.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      added++;
    }
  }
  return result;
}

// Counts weekdays strictly between `from` (exclusive) and `to` (inclusive).
// Returns 0 (or negative, clamped to 0) if `to` is not after `from`.
function countTradingDaysBetween(from: Date, to: Date): number {
  let count = 0;
  const cursor = new Date(from);
  while (cursor.getTime() < to.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dayOfWeek = cursor.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count++;
    }
  }
  return Math.max(0, count);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
