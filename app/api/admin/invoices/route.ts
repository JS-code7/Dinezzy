import crypto from 'node:crypto';
import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { calculateOrderTotals } from '@/services/pricing';
import { paiseToNumericString, toPaise } from '@/lib/format';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

const createInvoiceSchema = z.object({
  orderId: z.string().uuid(),
  discountPaise: z.number().int().min(0).default(0),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({ dataSource: 'demo_local', invoices: s.invoices, payments: s.payments });
  }
  const auth = await requireStaffPermission('billing:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseAdminClient();
  const [invRes, payRes] = await Promise.all([
    supabase
      .from('invoices')
      .select('*')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('payments')
      .select('*')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (invRes.error) return fail('INTERNAL_ERROR', invRes.error.message, 500);
  return ok({ invoices: invRes.data ?? [], payments: payRes.data ?? [] });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createInvoiceSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid invoice request.', 400);

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const existing = s.invoices.find((i) => i.order_id === parsed.data.orderId);
    if (existing) return ok({ dataSource: 'demo_local', invoice: existing, alreadyExists: true });
    const ord = s.orders.find((o) => o.id === parsed.data.orderId);
    if (!ord) return fail('NOT_FOUND', 'Order not found.', 404);
    const totals = calculateOrderTotals(
      ord.items.map((it) => ({
        unitPricePaise: toPaise(it.unit_price_snapshot),
        optionDeltasPaise: [toPaise(it.options_unit_total)],
        quantity: it.quantity,
      })),
      { gstRatePercent: Number(s.settings.gst_rate_percent), serviceChargePercent: Number(s.settings.service_charge_percent), discountPaise: parsed.data.discountPaise },
    );
    const invoice = {
      id: crypto.randomUUID(),
      order_id: ord.id,
      invoice_number: `${s.settings.invoice_prefix}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      status: 'issued',
      subtotal: paiseToNumericString(totals.subtotalPaise),
      cgst_total: paiseToNumericString(totals.cgstPaise),
      sgst_total: paiseToNumericString(totals.sgstPaise),
      grand_total: paiseToNumericString(totals.grandTotalPaise),
      amount_paid: '0.00',
      issued_at: new Date().toISOString(),
    };
    s.invoices.unshift(invoice);
    return ok({ dataSource: 'demo_local', invoice }, 201);
  }

  const auth = await requireStaffPermission('billing:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseAdminClient();

  const { data: existing } = await supabase
    .from('invoices')
    .select('*')
    .eq('restaurant_id', auth.staff.restaurantId)
    .eq('order_id', parsed.data.orderId)
    .maybeSingle();

  if (existing) return ok({ invoice: existing, alreadyExists: true });

  const [{ data: order }, { data: items }, { data: settings }] = await Promise.all([
    supabase
      .from('orders')
      .select('*')
      .eq('id', parsed.data.orderId)
      .eq('restaurant_id', auth.staff.restaurantId)
      .single(),
    supabase
      .from('order_items')
      .select('*')
      .eq('order_id', parsed.data.orderId)
      .eq('restaurant_id', auth.staff.restaurantId),
    supabase
      .from('restaurant_settings')
      .select('gst_rate_percent, service_charge_percent, invoice_prefix')
      .eq('restaurant_id', auth.staff.restaurantId)
      .single(),
  ]);

  if (!order || !items || items.length === 0 || !settings) {
    return fail('NOT_FOUND', 'Order or restaurant settings not found.', 404);
  }

  const totals = calculateOrderTotals(
    items.map((it) => ({
      unitPricePaise: toPaise(it.unit_price_snapshot as string),
      optionDeltasPaise: [toPaise(it.options_unit_total as string)],
      quantity: it.quantity as number,
    })),
    {
      gstRatePercent: Number(settings.gst_rate_percent),
      serviceChargePercent: Number(settings.service_charge_percent),
      discountPaise: parsed.data.discountPaise,
    },
  );

  const invoiceNumber = `${settings.invoice_prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const { data: invoice, error } = await supabase
    .from('invoices')
    .insert({
      restaurant_id: auth.staff.restaurantId,
      order_id: order.id,
      table_session_id: order.table_session_id,
      customer_id: order.customer_id,
      invoice_number: invoiceNumber,
      status: 'issued',
      subtotal: paiseToNumericString(totals.subtotalPaise),
      discount_total: paiseToNumericString(totals.discountPaise),
      cgst_total: paiseToNumericString(totals.cgstPaise),
      sgst_total: paiseToNumericString(totals.sgstPaise),
      tax_total: paiseToNumericString(totals.taxPaise),
      service_charge_total: paiseToNumericString(totals.serviceChargePaise),
      grand_total: paiseToNumericString(totals.grandTotalPaise),
      issued_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error || !invoice) return fail('INTERNAL_ERROR', error?.message ?? 'Failed to create invoice.', 500);

  await supabase.from('invoice_items').insert(
    items.map((it) => ({
      restaurant_id: auth.staff.restaurantId,
      invoice_id: invoice.id,
      order_item_id: it.id,
      description: it.item_name_snapshot,
      quantity: it.quantity,
      unit_price: it.unit_price_snapshot,
      line_total: it.line_total,
    })),
  );

  return ok({ invoice, items }, 201);
}
