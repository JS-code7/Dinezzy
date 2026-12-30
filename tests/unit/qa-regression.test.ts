import { describe, expect, it } from 'vitest';
import { formatQty, isExpiredIST } from '@/lib/format';
import { calculateOrderTotals } from '@/services/pricing';

describe('QA Regression Suite (MYNU-QA.zip)', () => {
  it('BUG-022: formats very small non-zero stock quantities without displaying zero', () => {
    expect(formatQty(0.004, 'kg')).toBe('<0.01 kg');
    expect(formatQty(0.25, 'kg')).toBe('0.25 kg');
    expect(formatQty(1500, 'g')).toBe('1500 g');
    expect(formatQty(0, 'g')).toBe('0 g');
  });

  it('BUG-034: compares expiry calendar date in Asia/Kolkata (IST) timezone', () => {
    // 2026-12-30T19:00:00Z is already 2026-12-31 00:30 IST
    const justAfterMidnightIST = new Date('2026-12-30T19:00:00.000Z');
    expect(isExpiredIST('2026-12-30', justAfterMidnightIST)).toBe(true);
    expect(isExpiredIST('2026-12-31', justAfterMidnightIST)).toBe(false);
    expect(isExpiredIST(null, justAfterMidnightIST)).toBe(false);
  });

  it('BUG-023: clamps negative service charge inputs to zero (reductions belong in discount)', () => {
    const res = calculateOrderTotals(
      [{ unitPricePaise: 10000, optionDeltasPaise: [], quantity: 1 }],
      { gstRatePercent: 5, serviceChargePercent: -10 },
    );
    expect(res.serviceChargePaise).toBe(0);
    expect(res.taxPaise).toBe(500);
    expect(res.grandTotalPaise).toBe(10500);
  });

  it('BUG-018: rejects invalid/zero or negative order quantities', () => {
    expect(() =>
      calculateOrderTotals(
        [{ unitPricePaise: 24000, optionDeltasPaise: [], quantity: -1 }],
        { gstRatePercent: 5, serviceChargePercent: 0 },
      ),
    ).toThrow();
  });
});
