export interface PricePoint {
  /** ISO date, yyyy-mm-dd */
  date: string;
  close: number;
}

export interface ForecastPoint {
  /** ISO date, yyyy-mm-dd */
  date: string;
  predictedClose: number;
  /** Lower/upper bound of the ~68% confidence band (±1 residual std dev, widening with time). */
  low: number;
  high: number;
}
