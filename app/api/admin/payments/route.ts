import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { recordPaymentSchema } from '@/services/order-validation';
import { paiseToNumericString, toPaise } from '@/lib/format';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';
import crypto from 'node:crypto';

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = recordPaymentSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid payment payload.', 400, parsed.error.flatten());

  // Never fabricate online payment success without a real payment gateway confirmation
  if (parsed.data.method === 'online') {
    return fail(
      'VALIDATION_ERROR',
      'Online gateway payments require verified payment-provider webhook confirmation. Use Cash or UPI manual confirmation for counter settlements.',
      422,
    );
  }

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const inv = s.invoices.find((i) => i.id === parsed.data.invoiceId);
    if (!inv) return fail('NOT_FOUND', 'Invoice not found.', 404);
    if (inv.status === 'paid') return fail('CONFLICT_IDEMPOTENCY', 'Invoice is already paid.', 409);
    const amountPaise = parsed.data.amountPaise;
    const paidPaise = toPaise(inv.amount_paid) + amountPaise;
    const grandPaise = toPaise(inv.grand_total);
    if (paidPaise > grandPaise + 1) return fail('CONFLICT_IDEMPOTENCY', 'Payment exceeds remaining balance.', 409);
    inv.amount_paid = paiseToNumericString(paidPaise);
    inv.status = paidPaise >= grandPaise - 1 ? 'paid' : 'partially_paid';
    const payment = {
      id: crypto.randomUUID(),
      invoice_id: inv.id,
      idempotency_key: request.headers.get('Idempotency-Key') || parsed.data.idempotencyKey,
      method: parsed.data.method,
      status: 'captured',
      amount: paiseToNumericString(amountPaise),
      reference_number: parsed.data.referenceNumber ?? null,
      created_at: new Date().toISOString(),
    };
    s.payments.unshift(payment);
    if (inv.order_id) {
      const ord = s.orders.find((o) => o.id === inv.order_id);
      if (ord) {
        ord.payment_status = inv.status === 'paid' ? 'paid' : 'partially_paid';
        if (inv.status === 'paid' && (ord.status === 'served' || ord.status === 'ready')) {
          ord.status = 'completed';
        }
      }
    }
    return ok({ dataSource: 'demo_local', settlement: { payment_id: payment.id, invoice_status: inv.status, amount_paid: inv.amount_paid } }, 201);
  }

  const auth = await requireStaffPermission('payments:record');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc('settle_invoice_payment_atomic', {
    p_restaurant_id: auth.staff.restaurantId,
    p_invoice_id: parsed.data.invoiceId,
    p_idempotency_key: request.headers.get('Idempotency-Key') || parsed.data.idempotencyKey,
    p_method: parsed.data.method,
    p_amount: paiseToNumericString(parsed.data.amountPaise),
    p_reference_number: parsed.data.referenceNumber ?? null,
    p_recorded_by: auth.staff.userId,
    p_close_session: true,
  });

  if (error) {
    const msg = error.message ?? 'Payment recording failed.';
    if (msg.includes('ALREADY_PAID') || msg.includes('EXCEEDS_BALANCE')) {
      return fail('CONFLICT_IDEMPOTENCY', msg, 409);
    }
    return fail('INTERNAL_ERROR', msg, 500);
  }

  return ok({ settlement: data }, 201);
}
