import { describe, expect, it } from 'vitest';
import { calculateOrderTotals } from '@/services/pricing';
import { submitOrderSchema } from '@/services/order-validation';
import { formatINR, formatIST, paiseToNumericString, toPaise } from '@/lib/format';

describe('Pricing & Order Calculation', () => {
  it('computes subtotal, service charge, split GST, and grand total in paise', () => {
    const result = calculateOrderTotals(
      [
        { unitPricePaise: toPaise(350), optionDeltasPaise: [toPaise(50)], quantity: 2 },
        { unitPricePaise: toPaise(180), optionDeltasPaise: [], quantity: 1 },
      ],
      {
        gstRatePercent: 5,
        serviceChargePercent: 0,
      },
    );

    expect(result.subtotalPaise).toBe(98000);
    expect(result.cgstPaise).toBe(2450);
    expect(result.sgstPaise).toBe(2450);
    expect(result.taxPaise).toBe(4900);
    expect(result.grandTotalPaise).toBe(102900);
    expect(paiseToNumericString(result.grandTotalPaise)).toBe('1029.00');
  });

  it('rejects non-positive quantities', () => {
    expect(() =>
      calculateOrderTotals(
        [{ unitPricePaise: 10000, optionDeltasPaise: [], quantity: 0 }],
        { gstRatePercent: 5, serviceChargePercent: 0 },
      ),
    ).toThrow();
  });
});

describe('Order Validation & Security Boundaries', () => {
  it('accepts valid server-authoritative order payload without prices', () => {
    const parsed = submitOrderSchema.safeParse({
      idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
      items: [
        {
          menuItemId: '550e8400-e29b-41d4-a716-446655440001',
          quantity: 2,
          selectedOptionValueIds: [],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects missing or non-UUID idempotency key', () => {
    const parsed = submitOrderSchema.safeParse({
      idempotencyKey: 'not-a-uuid',
      items: [
        {
          menuItemId: '550e8400-e29b-41d4-a716-446655440001',
          quantity: 1,
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});

describe('Formatting Helpers', () => {
  it('formats INR and Asia/Kolkata timestamps consistently', () => {
    expect(formatINR(45000, true)).toContain('450.00');
    const ist = formatIST('2026-12-30T04:30:00.000Z');
    expect(ist).toContain('30');
    expect(ist).toContain('10:00');
  });
});
