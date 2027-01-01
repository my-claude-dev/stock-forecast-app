"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MovingAveragePoint } from "@/lib/forecast/movingAverage";
import type { ForecastPoint, PricePoint } from "@/lib/stocks/types";

interface StockChartProps {
  history: PricePoint[];
  forecast: ForecastPoint[];
  sma5?: MovingAveragePoint[];
  sma25?: MovingAveragePoint[];
}

interface ChartRow {
  date: string;
  actual?: number;
  predicted?: number;
  sma5?: number;
  sma25?: number;
  /** Lower/upper bound of the forecast's confidence band. Rendered as two
   * stacked Areas (an invisible one up to `bandLow`, a filled one spanning
   * `bandLow` to `bandHigh`) rather than a single range-valued dataKey,
   * which this Recharts version doesn't render (verified empirically). */
  bandLow?: number;
  bandHigh?: number;
}

const SERIES_LABELS: Record<keyof Omit<ChartRow, "date" | "bandLow" | "bandHigh">, string> = {
  actual: "実績",
  predicted: "予測",
  sma5: "5日移動平均",
  sma25: "25日移動平均",
};

const PALETTE = {
  light: {
    actual: "#2a78d6",
    forecast: "#eb6834",
    sma5: "#1baf7a",
    sma25: "#eda100",
    grid: "#e1e0d9",
    axis: "#c3c2b7",
    mutedText: "#898781",
    secondaryText: "#52514e",
  },
  dark: {
    actual: "#3987e5",
    forecast: "#d95926",
    sma5: "#199e70",
    sma25: "#c98500",
    grid: "#2c2c2a",
    axis: "#383835",
    mutedText: "#898781",
    secondaryText: "#c3c2b7",
  },
};

function subscribeToColorScheme(callback: () => void): () => void {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getIsDarkSnapshot(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getIsDarkServerSnapshot(): boolean {
  return false;
}

function useIsDarkMode(): boolean {
  return useSyncExternalStore(subscribeToColorScheme, getIsDarkSnapshot, getIsDarkServerSnapshot);
}

function buildChartRows(
  history: PricePoint[],
  forecast: ForecastPoint[],
  sma5: MovingAveragePoint[],
  sma25: MovingAveragePoint[],
): ChartRow[] {
  // Forecast dates start from "today", which can be weeks/months after the
  // last available history date (see jquantsClient.ts's data embargo). The
  // actual/predicted series are intentionally left disconnected rather than
  // bridged, so the chart doesn't imply data exists across a gap it doesn't
  // have. The moving averages only ever cover history dates, so they merge
  // into the same rows without needing any gap handling of their own.
  const rowsByDate = new Map<string, ChartRow>();

  for (const point of history) {
    rowsByDate.set(point.date, { date: point.date, actual: point.close });
  }
  for (const point of sma5) {
    const row = rowsByDate.get(point.date);
    if (row) row.sma5 = point.value;
  }
  for (const point of sma25) {
    const row = rowsByDate.get(point.date);
    if (row) row.sma25 = point.value;
  }
  for (const point of forecast) {
    rowsByDate.set(point.date, {
      date: point.date,
      predicted: point.predictedClose,
      bandLow: point.low,
      bandHigh: point.high,
    });
  }

  return [...rowsByDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Recharts' "auto" YAxis domain includes 0 once a stacked Area is present
// (the confidence band's invisible base stacks from 0), which would zoom
// the chart out to 0 and flatten the actual/forecast lines. Computing the
// domain ourselves from the values actually drawn keeps the usual
// zoomed-to-data behavior regardless of the band's stacking baseline.
function computeYAxisDomain(rows: ChartRow[]): [number, number] {
  const values: number[] = [];
  for (const row of rows) {
    for (const value of [row.actual, row.predicted, row.sma5, row.sma25, row.bandLow, row.bandHigh]) {
      if (value !== undefined) values.push(value);
    }
  }
  if (values.length === 0) {
    return [0, 1];
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = (max - min) * 0.05 || max * 0.05 || 1;
  // Round outward to a step derived from the padded range so axis labels
  // land on clean numbers instead of showing raw decimals.
  const roughStep = (max - min + padding * 2) / 8;
  const step = Math.pow(10, Math.max(0, Math.floor(Math.log10(roughStep || 1))));
  const lower = Math.max(0, Math.floor((min - padding) / step) * step);
  const upper = Math.ceil((max + padding) / step) * step;
  return [lower, upper];
}

function formatDateLabel(date: string): string {
  const [, month, day] = date.split("-");
  return `${month}/${day}`;
}

function formatYen(value: number): string {
  return `¥${Math.round(value).toLocaleString("ja-JP")}`;
}

function ChartTooltip({
  active,
  label,
  payload,
  rows,
  colors,
}: {
  active?: boolean;
  label?: string;
  payload?: { dataKey: string; value: number }[];
  rows: ChartRow[];
  colors: typeof PALETTE.light;
}) {
  if (!active || !payload || payload.length === 0 || !label) {
    return null;
  }

  const seriesEntries = payload.filter(
    (entry) => entry.dataKey !== "bandLow" && entry.dataKey !== "bandWidth",
  );
  const bandRow = rows.find((row) => row.date === label);

  return (
    <div className="rounded-md border border-black/10 bg-white px-3 py-2 text-sm shadow-md dark:border-white/10 dark:bg-zinc-900">
      <div className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">{label}</div>
      {seriesEntries.map((entry) => {
        const key = entry.dataKey as keyof Omit<ChartRow, "date" | "bandLow" | "bandHigh">;
        return (
          <div key={entry.dataKey} className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-block h-0.5 w-3"
              style={{ backgroundColor: colors[key === "predicted" ? "forecast" : key] }}
            />
            <span className="font-semibold text-zinc-900 dark:text-zinc-50">
              {formatYen(entry.value)}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {SERIES_LABELS[key]}
            </span>
          </div>
        );
      })}
      {bandRow?.bandLow !== undefined && bandRow.bandHigh !== undefined && (
        <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          予測レンジ: {formatYen(bandRow.bandLow)} 〜 {formatYen(bandRow.bandHigh)}
        </div>
      )}
    </div>
  );
}

export default function StockChart({
  history,
  forecast,
  sma5 = [],
  sma25 = [],
}: StockChartProps) {
  const isDark = useIsDarkMode();
  const colors = isDark ? PALETTE.dark : PALETTE.light;
  const rows = buildChartRows(history, forecast, sma5, sma25);
  const forecastStartDate = forecast.at(0)?.date;
  const yAxisDomain = computeYAxisDomain(rows);

  return (
    <div className="w-full">
      <div className="h-72 w-full sm:h-96">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatDateLabel}
              stroke={colors.axis}
              tick={{ fill: colors.mutedText, fontSize: 12 }}
              minTickGap={24}
            />
            <YAxis
              stroke={colors.axis}
              tick={{ fill: colors.mutedText, fontSize: 12 }}
              tickFormatter={(value: number) => value.toLocaleString("ja-JP")}
              width={56}
              domain={yAxisDomain}
              allowDataOverflow
            />
            {forecastStartDate && (
              <ReferenceLine
                x={forecastStartDate}
                stroke={colors.axis}
                strokeDasharray="2 2"
                label={{
                  value: "予測開始",
                  position: "insideTopLeft",
                  fill: colors.secondaryText,
                  fontSize: 11,
                }}
              />
            )}
            <Tooltip
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  label={props.label as string | undefined}
                  payload={
                    props.payload
                      ?.filter((entry) => typeof entry.value === "number")
                      .map((entry) => ({
                        dataKey: String(entry.dataKey),
                        value: Number(entry.value),
                      })) ?? []
                  }
                  rows={rows}
                  colors={colors}
                />
              )}
              cursor={{ stroke: colors.axis, strokeWidth: 1 }}
            />
            <Legend
              formatter={(value) => (
                <span className="text-sm text-zinc-700 dark:text-zinc-300">
                  {SERIES_LABELS[value as keyof Omit<ChartRow, "date" | "bandLow" | "bandHigh">]}
                </span>
              )}
            />
            {/* Confidence band: an invisible Area up to bandLow, stacked with
                a filled Area spanning bandLow→bandHigh. Two stacked Areas
                render reliably as a shaded band; a single Area with a
                [low, high]-tuple dataKey did not (verified empirically). */}
            <Area
              dataKey="bandLow"
              name="bandLow"
              stackId="band"
              legendType="none"
              stroke="none"
              fill="transparent"
              isAnimationActive={false}
            />
            <Area
              dataKey={(row: ChartRow) =>
                row.bandHigh !== undefined && row.bandLow !== undefined
                  ? row.bandHigh - row.bandLow
                  : undefined
              }
              name="bandWidth"
              stackId="band"
              legendType="none"
              stroke="none"
              fill={colors.forecast}
              fillOpacity={0.12}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="actual"
              name="actual"
              stroke={colors.actual}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="sma5"
              name="sma5"
              stroke={colors.sma5}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="sma25"
              name="sma25"
              stroke={colors.sma25}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="predicted"
              name="predicted"
              stroke={colors.forecast}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">
          データを表で見る
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900">
              <tr>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">日付</th>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">終値</th>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">5日MA</th>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">25日MA</th>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">
                  予測レンジ
                </th>
                <th className="px-2 py-1 font-medium text-zinc-500 dark:text-zinc-400">区分</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.date} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="px-2 py-1 tabular-nums">{row.date}</td>
                  <td className="px-2 py-1 tabular-nums">
                    {formatYen((row.actual ?? row.predicted) as number)}
                  </td>
                  <td className="px-2 py-1 tabular-nums">
                    {row.sma5 !== undefined ? formatYen(row.sma5) : ""}
                  </td>
                  <td className="px-2 py-1 tabular-nums">
                    {row.sma25 !== undefined ? formatYen(row.sma25) : ""}
                  </td>
                  <td className="px-2 py-1 tabular-nums">
                    {row.bandLow !== undefined && row.bandHigh !== undefined
                      ? `${formatYen(row.bandLow)} 〜 ${formatYen(row.bandHigh)}`
                      : ""}
                  </td>
                  <td className="px-2 py-1">{row.actual !== undefined ? "実績" : "予測"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
