import { APP_CURRENCY, APP_TIMEZONE } from './brand';

/**
 * Converts a numeric or decimal string monetary value to integer minor units (paise).
 * Always use minor units for arithmetic to avoid floating-point drift.
 */
export function toPaise(amount: string | number): number {
  const num = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${String(amount)}`);
  }
  return Math.round(num * 100);
}

export function paiseToNumericString(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function formatINR(amountOrPaise: string | number, isPaise = false): string {
  const rupees = isPaise
    ? Number(amountOrPaise) / 100
    : typeof amountOrPaise === 'string'
      ? Number.parseFloat(amountOrPaise)
      : amountOrPaise;

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: APP_CURRENCY,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(rupees) ? rupees : 0);
}

/**
 * Formats a UTC ISO timestamp for display in Asia/Kolkata (IST).
 */
export function formatIST(isoTimestamp: string | Date): string {
  const date = typeof isoTimestamp === 'string' ? new Date(isoTimestamp) : isoTimestamp;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * QA BUG-022: Unit-aware quantity formatting so small non-zero stock values
 * never display misleadingly as "0".
 */
export function formatQty(value: string | number, unit?: string): string {
  const num = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (!Number.isFinite(num)) return unit ? `0 ${unit}` : '0';
  if (num > 0 && num < 0.01) {
    return unit ? `<0.01 ${unit}` : '<0.01';
  }
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, '');
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * QA BUG-034: Compare expiry calendar date in Asia/Kolkata (IST) rather than
 * raw UTC midnight so items never flip "expired" early.
 */
export function isExpiredIST(expiryDateYYYYMMDD: string | null | undefined, now: Date = new Date()): boolean {
  if (!expiryDateYYYYMMDD || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDateYYYYMMDD)) return false;
  const todayIST = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return expiryDateYYYYMMDD < todayIST;
}
