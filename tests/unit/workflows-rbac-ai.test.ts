import { describe, expect, it } from 'vitest';
import {
  calculateRecipeRequirements,
  checkStockAvailability,
  type RecipeDefinition,
} from '@/services/recipe-inventory';
import { buildIngredientForecast } from '@/services/inventory-forecasting';
import {
  canReleaseReservationOnCancel,
  canTransitionKotStatus,
  canTransitionOrderStatus,
} from '@/services/order-state-machine';
import { roleHasPermission } from '@/services/rbac';
import { recordPaymentSchema } from '@/services/order-validation';

describe('Recipe-Based Inventory & Reservations', () => {
  it('scales Paneer Tikka recipe accurately for 2 portions', () => {
    const paneerTikkaId = '11111111-1111-4111-8111-111111111111';
    const recipes = new Map<string, RecipeDefinition>([
      [
        paneerTikkaId,
        {
          menuItemId: paneerTikkaId,
          yieldQuantity: 1,
          components: [
            { ingredientId: 'ing-paneer', ingredientName: 'Paneer', quantityRequired: 200, unit: 'g' },
            { ingredientId: 'ing-capsicum', ingredientName: 'Capsicum', quantityRequired: 50, unit: 'g' },
            { ingredientId: 'ing-onion', ingredientName: 'Onion', quantityRequired: 40, unit: 'g' },
            { ingredientId: 'ing-yogurt', ingredientName: 'Yogurt', quantityRequired: 30, unit: 'g' },
          ],
        },
      ],
    ]);

    const reqs = calculateRecipeRequirements(
      [{ menuItemId: paneerTikkaId, quantity: 2 }],
      recipes,
    );

    const byId = new Map(reqs.map((r) => [r.ingredientId, r.requiredQty]));
    expect(byId.get('ing-paneer')).toBe(400);
    expect(byId.get('ing-capsicum')).toBe(100);
    expect(byId.get('ing-onion')).toBe(80);
    expect(byId.get('ing-yogurt')).toBe(60);

    const insufficientCheck = checkStockAvailability(
      reqs,
      new Map([
        ['ing-paneer', { ingredientId: 'ing-paneer', onHandQty: 300, reservedQty: 50 }],
        ['ing-capsicum', { ingredientId: 'ing-capsicum', onHandQty: 500, reservedQty: 0 }],
        ['ing-onion', { ingredientId: 'ing-onion', onHandQty: 500, reservedQty: 0 }],
        ['ing-yogurt', { ingredientId: 'ing-yogurt', onHandQty: 500, reservedQty: 0 }],
      ]),
    );

    expect(insufficientCheck.sufficient).toBe(false);
    expect(insufficientCheck.shortages[0]?.ingredientId).toBe('ing-paneer');
    expect(insufficientCheck.shortages[0]?.deficitQty).toBe(150);
  });
});

describe('Order & KOT State Machine', () => {
  it('enforces valid lifecycle transitions and cancellation reservation release', () => {
    expect(canTransitionOrderStatus('pending', 'confirmed')).toBe(true);
    expect(canTransitionOrderStatus('confirmed', 'preparing')).toBe(true);
    expect(canTransitionOrderStatus('preparing', 'ready')).toBe(true);
    expect(canTransitionOrderStatus('completed', 'cancelled')).toBe(false);
    expect(canTransitionKotStatus('queued', 'preparing')).toBe(true);
    expect(canTransitionKotStatus('served', 'preparing')).toBe(false);
    expect(canReleaseReservationOnCancel('confirmed')).toBe(true);
    expect(canReleaseReservationOnCancel('preparing')).toBe(false);
  });
});

describe('RBAC Permission Matrix', () => {
  it('restricts billing, settings, and kitchen mutations properly by role', () => {
    expect(roleHasPermission('owner', 'settings:write')).toBe(true);
    expect(roleHasPermission('admin', 'qr:manage')).toBe(true);
    expect(roleHasPermission('manager', 'settings:write')).toBe(false);
    expect(roleHasPermission('kitchen', 'kitchen:write')).toBe(true);
    expect(roleHasPermission('kitchen', 'payments:record')).toBe(false);
    expect(roleHasPermission('cashier', 'payments:record')).toBe(true);
    expect(roleHasPermission('cashier', 'kitchen:write')).toBe(false);
    expect(roleHasPermission('waiter', 'orders:write')).toBe(true);
    expect(roleHasPermission('waiter', 'payments:record')).toBe(false);
  });
});

describe('Explainable AI Inventory Forecasting', () => {
  it('produces Tomorrow, 7-day, and 30-day forecasts with data coverage transparency', () => {
    const history = Array.from({ length: 14 }, (_, idx) => ({
      date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
      dayOfWeek: (idx + 2) % 7,
      quantity: idx >= 7 ? 600 : 400,
    }));

    const rec = buildIngredientForecast({
      ingredientId: 'ing-paneer',
      ingredientName: 'Fresh Malai Paneer',
      unit: 'g',
      onHandQty: 1800,
      reservedQty: 400,
      reorderPoint: 1500,
      parLevel: 5000,
      leadTimeDays: 1,
      history,
      targetStartDayOfWeek: 3,
      dataSourceLabel: 'live_ledger',
    });

    expect(rec.availableAmount).toBe(1400);
    expect(rec.dataCoverageDays).toBe(14);
    expect(rec.trendFactor).toBeGreaterThan(1);
    expect(rec.horizons.tomorrow.forecastQuantity).toBeGreaterThan(0);
    expect(rec.horizons.sevenDays.stockOutRisk).toBe('critical');
    expect(rec.horizons.sevenDays.suggestedReplenishmentQty).toBeGreaterThan(0);
    expect(rec.horizons.thirtyDays.forecastQuantity).toBeGreaterThan(
      rec.horizons.sevenDays.forecastQuantity,
    );
    expect(rec.explanation).toContain('14 day(s)');
  });

  it('handles sparse/empty history safely without fabricating figures', () => {
    const rec = buildIngredientForecast({
      ingredientId: 'ing-kokum',
      ingredientName: 'Kokum Syrup',
      unit: 'ml',
      onHandQty: 1000,
      reservedQty: 0,
      reorderPoint: 500,
      parLevel: 3000,
      leadTimeDays: 2,
      history: [],
      targetStartDayOfWeek: 3,
      dataSourceLabel: 'sparse_history',
    });

    expect(rec.dataCoverageDays).toBe(0);
    expect(rec.weightedDailyAvg).toBe(0);
    expect(rec.confidenceScore).toBe(0.1);
    expect(rec.explanation).toContain('No historical consumption records yet');
  });
});

describe('Payment Validation', () => {
  it('validates cash/upi payment payloads with positive paise and idempotency key', () => {
    const parsed = recordPaymentSchema.safeParse({
      invoiceId: '550e8400-e29b-41d4-a716-446655440000',
      idempotencyKey: '550e8400-e29b-41d4-a716-446655440001',
      method: 'upi',
      amountPaise: 52500,
      referenceNumber: 'UPI-REF-1234',
    });
    expect(parsed.success).toBe(true);
  });
});
