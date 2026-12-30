import crypto from 'node:crypto';
import { ok, fail } from '@/lib/api-response';
import { isSupabaseConfigured } from '@/lib/env';
import { readTableSessionCookie } from '@/lib/session';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { submitOrderSchema } from '@/services/order-validation';
import { hashToken } from '@/services/qr-token';
import { sendOrderConfirmationEmail } from '@/services/email';
import { formatINR } from '@/lib/format';
import { demoPlaceOrder } from '@/lib/demo-store';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('VALIDATION_ERROR', 'Invalid JSON body.', 400);
  }

  const parsed = submitOrderSchema.safeParse(body);
  if (!parsed.success) {
    return fail(
      'VALIDATION_ERROR',
      'Order payload validation failed.',
      400,
      parsed.error.flatten(),
    );
  }

  const tableSession = await readTableSessionCookie();

  if (!isSupabaseConfigured()) {
    try {
      const headerIdem = request.headers.get('Idempotency-Key');
      const created = demoPlaceOrder({
        idempotencyKey: headerIdem || parsed.data.idempotencyKey,
        tableId: tableSession?.diningTableId,
        tableCode: tableSession?.tableCode,
        specialInstructions: parsed.data.specialInstructions,
        customerName: parsed.data.customer?.fullName,
        customerEmail: parsed.data.customer?.email,
        items: parsed.data.items,
      });
      return ok(created, created.idempotentReplay ? 200 : 201);
    } catch (err) {
      return fail(
        'VALIDATION_ERROR',
        err instanceof Error ? err.message : 'Unable to place demo order.',
        422,
      );
    }
  }

  if (!tableSession) {
    return fail(
      'UNAUTHORIZED',
      'No active QR table session found. Please scan your table QR code first.',
      401,
    );
  }

  const supabase = createSupabaseAdminClient();
  const headerIdempotency = request.headers.get('Idempotency-Key');
  const idempotencyKey = headerIdempotency || parsed.data.idempotencyKey;

  // Verify table session is still active in DB
  const { data: dbSession, error: sessErr } = await supabase
    .from('table_sessions')
    .select('id, restaurant_id, dining_table_id, status')
    .eq('id', tableSession.sessionId)
    .eq('restaurant_id', tableSession.restaurantId)
    .maybeSingle();

  if (sessErr || !dbSession || dbSession.status !== 'active') {
    return fail(
      'UNAUTHORIZED',
      'Your table session has closed or expired. Please scan the table QR code again.',
      401,
    );
  }

  const rawTrackingToken = crypto.randomBytes(24).toString('base64url');
  const trackingTokenHash = hashToken(rawTrackingToken);

  const { data: rpcResult, error: rpcErr } = await supabase.rpc('place_order_atomic', {
    p_restaurant_id: dbSession.restaurant_id,
    p_dining_table_id: dbSession.dining_table_id,
    p_table_session_id: dbSession.id,
    p_idempotency_key: idempotencyKey,
    p_tracking_token_hash: trackingTokenHash,
    p_items: parsed.data.items,
    p_special_instructions: parsed.data.specialInstructions ?? null,
    p_customer_name: parsed.data.customer?.fullName ?? null,
    p_customer_email: parsed.data.customer?.email ?? null,
    p_reserve_stock: true,
  });

  if (rpcErr) {
    const message = rpcErr.message ?? 'Order placement failed.';
    if (message.includes('INSUFFICIENT_STOCK')) {
      return fail('INSUFFICIENT_STOCK', message, 409);
    }
    if (message.includes('ITEM_UNAVAILABLE') || message.includes('OPTION_')) {
      return fail('VALIDATION_ERROR', message, 422);
    }
    return fail('INTERNAL_ERROR', message, 500);
  }

  const result = rpcResult as {
    order_id: string;
    order_number: string;
    kot_number?: string;
    status: string;
    subtotal?: number;
    tax_total?: number;
    grand_total: number;
    idempotent_replay: boolean;
  };

  let emailWarning: string | undefined;
  if (!result.idempotent_replay && parsed.data.customer?.email) {
    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('name')
      .eq('id', dbSession.restaurant_id)
      .single();

    const emailOutcome = await sendOrderConfirmationEmail({
      to: parsed.data.customer.email,
      subject: `Order Confirmed: ${result.order_number}`,
      orderNumber: result.order_number,
      customerName: parsed.data.customer.fullName,
      grandTotalFormatted: formatINR(result.grand_total),
      restaurantName: (restaurant?.name as string) ?? 'Smart Restaurant',
    });

    if (emailOutcome.sent) {
      await supabase
        .from('email_outbox')
        .update({
          status: 'sent',
          provider_message_id: emailOutcome.providerMessageId ?? null,
          sent_at: new Date().toISOString(),
        })
        .eq('restaurant_id', dbSession.restaurant_id)
        .eq('to_email', parsed.data.customer.email)
        .eq('status', 'pending');
    } else {
      emailWarning = emailOutcome.warning;
      await supabase
        .from('email_outbox')
        .update({ last_error: emailOutcome.warning ?? 'Email skipped' })
        .eq('restaurant_id', dbSession.restaurant_id)
        .eq('to_email', parsed.data.customer.email)
        .eq('status', 'pending');
    }
  }

  return ok(
    {
      orderId: result.order_id,
      orderNumber: result.order_number,
      kotNumber: result.kot_number,
      status: result.status,
      subtotal: result.subtotal,
      taxTotal: result.tax_total,
      grandTotal: result.grand_total,
      paymentStatus: 'unpaid',
      tableCode: tableSession.tableCode,
      trackingToken: rawTrackingToken,
      idempotentReplay: result.idempotent_replay,
      ...(emailWarning ? { emailWarning } : {}),
    },
    result.idempotent_replay ? 200 : 201,
  );
}
