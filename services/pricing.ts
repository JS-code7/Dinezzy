import type { ServerOrderCalculation } from '@/types';

export interface PricedLineInput {
  unitPricePaise: number;
  optionDeltasPaise: number[];
  quantity: number;
}

export interface PricingSettings {
  gstRatePercent: number;
  serviceChargePercent: number;
  discountPaise?: number;
}

/**
 * Pure server-side pricing calculator operating strictly on integer minor units (paise).
 * All unit prices, option deltas, and tax rates must be read from PostgreSQL on the server.
 */
export function calculateOrderTotals(
  lines: PricedLineInput[],
  settings: PricingSettings,
): ServerOrderCalculation {
  const subtotalPaise = lines.reduce((sum, line) => {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error('Order line quantity must be a positive integer.');
    }
    if (!Number.isInteger(line.unitPricePaise) || line.unitPricePaise < 0) {
      throw new Error('Unit price must be a non-negative integer in paise.');
    }
    const optionsPerUnit = line.optionDeltasPaise.reduce((optSum, delta) => {
      if (!Number.isInteger(delta)) {
        throw new Error('Option price delta must be an integer in paise.');
      }
      return optSum + delta;
    }, 0);

    const effectiveUnit = Math.max(0, line.unitPricePaise + optionsPerUnit);
    return sum + effectiveUnit * line.quantity;
  }, 0);

  const discountPaise = Math.min(
    subtotalPaise,
    Math.max(0, Math.round(settings.discountPaise ?? 0)),
  );
  const taxableBasePaise = subtotalPaise - discountPaise;

  const serviceChargePaise = Math.round(
    (taxableBasePaise * Math.max(0, settings.serviceChargePercent)) / 100,
  );
  const taxBaseWithServicePaise = taxableBasePaise + serviceChargePaise;

  const halfGstPercent = Math.max(0, settings.gstRatePercent) / 2;
  const cgstPaise = Math.round((taxBaseWithServicePaise * halfGstPercent) / 100);
  const sgstPaise = Math.round((taxBaseWithServicePaise * halfGstPercent) / 100);
  const taxPaise = cgstPaise + sgstPaise;

  const grandTotalPaise = taxBaseWithServicePaise + taxPaise;

  return {
    subtotalPaise,
    discountPaise,
    serviceChargePaise,
    cgstPaise,
    sgstPaise,
    taxPaise,
    grandTotalPaise,
  };
}
