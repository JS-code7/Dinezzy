import type { InventoryUnit } from '@/types';
import { roundQty } from './recipe-inventory';

export interface DailyConsumptionPoint {
  /** YYYY-MM-DD in Asia/Kolkata */
  date: string;
  /** 0 = Sunday ... 6 = Saturday */
  dayOfWeek: number;
  quantity: number;
}

export interface IngredientForecastInput {
  ingredientId: string;
  ingredientName: string;
  unit: InventoryUnit;
  onHandQty: number;
  reservedQty: number;
  reorderPoint: number;
  parLevel: number;
  leadTimeDays: number;
  /** Chronological historical daily consumption records from actual DB ledger/orders */
  history: DailyConsumptionPoint[];
  /** Target forecast start day of week (0..6) */
  targetStartDayOfWeek: number;
  dataSourceLabel: 'live_ledger' | 'sparse_history' | 'demo_simulation';
}

export interface HorizonRecommendation {
  horizonDays: 1 | 7 | 30;
  horizonLabel: 'Tomorrow' | 'Next 7 Days' | 'Next 30 Days';
  forecastQuantity: number;
  projectedBalance: number;
  stockOutRisk: 'low' | 'medium' | 'high' | 'critical';
  suggestedReplenishmentQty: number;
}

export interface ExplainableIngredientRecommendation {
  ingredientId: string;
  ingredientName: string;
  unit: InventoryUnit;
  currentStock: number;
  reservedAmount: number;
  availableAmount: number;
  reorderPoint: number;
  weightedDailyAvg: number;
  trendFactor: number;
  confidenceScore: number;
  modelVersion: string;
  dataCoverageDays: number;
  dataSourceLabel: IngredientForecastInput['dataSourceLabel'];
  horizons: {
    tomorrow: HorizonRecommendation;
    sevenDays: HorizonRecommendation;
    thirtyDays: HorizonRecommendation;
  };
  explanation: string;
}

/**
 * Explainable Weighted Moving-Average (WMA) forecasting baseline.
 * Works cleanly with sparse data and requires zero paid LLM API calls.
 * Never fabricates historical data; reports actual dataCoverageDays transparently.
 */
export function buildIngredientForecast(
  input: IngredientForecastInput,
): ExplainableIngredientRecommendation {
  const availableAmount = roundQty(Math.max(0, input.onHandQty - input.reservedQty));
  const sorted = [...input.history].sort((a, b) => a.date.localeCompare(b.date));
  const dataCoverageDays = sorted.length;

  // 1. Weighted moving average (linear recency weights: 1..N)
  let weightedDailyAvg = 0;
  if (dataCoverageDays > 0) {
    let weightSum = 0;
    let valueSum = 0;
    for (let i = 0; i < dataCoverageDays; i++) {
      const point = sorted[i];
      if (!point) continue;
      const weight = i + 1;
      weightSum += weight;
      valueSum += point.quantity * weight;
    }
    weightedDailyAvg = weightSum > 0 ? roundQty(valueSum / weightSum) : 0;
  }

  // 2. Simple trend factor comparing latest 7d avg vs prior 7d avg (clamped 0.75..1.35)
  let trendFactor = 1.0;
  if (dataCoverageDays >= 14) {
    const recent = sorted.slice(-7);
    const prior = sorted.slice(-14, -7);
    const recentAvg = recent.reduce((s, p) => s + p.quantity, 0) / recent.length;
    const priorAvg = prior.reduce((s, p) => s + p.quantity, 0) / prior.length;
    if (priorAvg > 0) {
      trendFactor = Math.min(1.35, Math.max(0.75, roundQty(recentAvg / priorAvg)));
    }
  }

  // 3. Day-of-week multipliers (only if we have >= 7 days)
  const dowTotals = new Map<number, { sum: number; count: number }>();
  for (const p of sorted) {
    const entry = dowTotals.get(p.dayOfWeek) ?? { sum: 0, count: 0 };
    entry.sum += p.quantity;
    entry.count += 1;
    dowTotals.set(p.dayOfWeek, entry);
  }
  const overallAvg =
    dataCoverageDays > 0
      ? sorted.reduce((s, p) => s + p.quantity, 0) / dataCoverageDays
      : 0;

  const forecastForHorizon = (
    horizonDays: 1 | 7 | 30,
    horizonLabel: HorizonRecommendation['horizonLabel'],
  ): HorizonRecommendation => {
    let totalForecast = 0;
    for (let d = 0; d < horizonDays; d++) {
      const dow = (input.targetStartDayOfWeek + d) % 7;
      let dowMultiplier = 1.0;
      const dowStats = dowTotals.get(dow);
      if (dataCoverageDays >= 7 && dowStats && dowStats.count > 0 && overallAvg > 0) {
        const dowAvg = dowStats.sum / dowStats.count;
        dowMultiplier = Math.min(1.4, Math.max(0.65, dowAvg / overallAvg));
      }
      totalForecast += weightedDailyAvg * trendFactor * dowMultiplier;
    }

    const forecastQuantity = roundQty(totalForecast);
    const projectedBalance = roundQty(availableAmount - forecastQuantity);

    let stockOutRisk: HorizonRecommendation['stockOutRisk'] = 'low';
    if (availableAmount <= 0 || projectedBalance < 0) {
      stockOutRisk = 'critical';
    } else if (projectedBalance <= input.reorderPoint * 0.5) {
      stockOutRisk = 'high';
    } else if (projectedBalance <= input.reorderPoint) {
      stockOutRisk = 'medium';
    }

    const safetyBuffer = Math.max(input.reorderPoint, weightedDailyAvg * Math.max(1, input.leadTimeDays));
    const targetStock = Math.max(input.parLevel, forecastQuantity + safetyBuffer);
    const suggestedReplenishmentQty =
      stockOutRisk === 'low' ? 0 : roundQty(Math.max(0, targetStock - availableAmount));

    return {
      horizonDays,
      horizonLabel,
      forecastQuantity,
      projectedBalance,
      stockOutRisk,
      suggestedReplenishmentQty,
    };
  };

  const tomorrow = forecastForHorizon(1, 'Tomorrow');
  const sevenDays = forecastForHorizon(7, 'Next 7 Days');
  const thirtyDays = forecastForHorizon(30, 'Next 30 Days');

  const confidenceScore =
    dataCoverageDays >= 28
      ? 0.86
      : dataCoverageDays >= 14
        ? 0.72
        : dataCoverageDays >= 7
          ? 0.58
          : dataCoverageDays > 0
            ? 0.35
            : 0.1;

  const coverageText =
    dataCoverageDays === 0
      ? 'No historical consumption records yet (sparse baseline). Set reorder thresholds manually until orders accrue.'
      : `Based on ${dataCoverageDays} day(s) of recorded consumption (WMA ${weightedDailyAvg} ${input.unit}/day, trend ×${trendFactor.toFixed(2)}).`;

  const riskNote =
    sevenDays.stockOutRisk === 'critical'
      ? `Projected shortfall of ${Math.abs(sevenDays.projectedBalance)} ${input.unit} within 7 days.`
      : sevenDays.stockOutRisk === 'high'
        ? `Available stock will fall near critical threshold within 7 days.`
        : sevenDays.stockOutRisk === 'medium'
          ? `Available stock dips below reorder point (${input.reorderPoint} ${input.unit}) within 7 days.`
          : `Stock covers expected 7-day demand (${sevenDays.forecastQuantity} ${input.unit}).`;

  return {
    ingredientId: input.ingredientId,
    ingredientName: input.ingredientName,
    unit: input.unit,
    currentStock: roundQty(input.onHandQty),
    reservedAmount: roundQty(input.reservedQty),
    availableAmount,
    reorderPoint: roundQty(input.reorderPoint),
    weightedDailyAvg,
    trendFactor,
    confidenceScore,
    modelVersion: 'wma-dow-v1',
    dataCoverageDays,
    dataSourceLabel: input.dataSourceLabel,
    horizons: { tomorrow, sevenDays, thirtyDays },
    explanation: `${coverageText} ${riskNote}${
      input.dataSourceLabel === 'demo_simulation'
        ? ' [Note: Generated from clearly labeled demo data.]'
        : ''
    }`,
  };
}
