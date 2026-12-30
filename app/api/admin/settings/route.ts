import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

const settingsPatchSchema = z.object({
  gstRatePercent: z.number().min(0).max(28).optional(),
  serviceChargePercent: z.number().min(0).max(20).optional(),
  allowCustomerOrdering: z.boolean().optional(),
  requireStaffOrderConfirmation: z.boolean().optional(),
  autoGenerateKot: z.boolean().optional(),
  notificationEmail: z.string().email().nullable().optional(),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({
      dataSource: 'demo_local',
      restaurant: s.restaurant,
      settings: s.settings,
      emailOutbox: s.emailOutbox,
      resendConfigured: false,
    });
  }
  const auth = await requireStaffPermission('settings:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const [restRes, setRes, emailRes] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', auth.staff.restaurantId).single(),
    supabase.from('restaurant_settings').select('*').eq('restaurant_id', auth.staff.restaurantId).single(),
    supabase
      .from('email_outbox')
      .select('id, to_email, subject, status, last_error, created_at')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  return ok({
    restaurant: restRes.data,
    settings: setRes.data,
    emailOutbox: emailRes.data ?? [],
    resendConfigured: Boolean(process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.startsWith('re_your_')),
  });
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid settings payload.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    if (parsed.data.gstRatePercent !== undefined) s.settings.gst_rate_percent = parsed.data.gstRatePercent.toFixed(3);
    if (parsed.data.serviceChargePercent !== undefined) s.settings.service_charge_percent = parsed.data.serviceChargePercent.toFixed(3);
    return ok({ dataSource: 'demo_local', settings: s.settings });
  }

  const auth = await requireStaffPermission('settings:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const update: Record<string, unknown> = {};
  if (parsed.data.gstRatePercent !== undefined) update.gst_rate_percent = parsed.data.gstRatePercent.toFixed(3);
  if (parsed.data.serviceChargePercent !== undefined) update.service_charge_percent = parsed.data.serviceChargePercent.toFixed(3);
  if (parsed.data.allowCustomerOrdering !== undefined) update.allow_customer_ordering = parsed.data.allowCustomerOrdering;
  if (parsed.data.requireStaffOrderConfirmation !== undefined) update.require_staff_order_confirmation = parsed.data.requireStaffOrderConfirmation;
  if (parsed.data.autoGenerateKot !== undefined) update.auto_generate_kot = parsed.data.autoGenerateKot;
  if (parsed.data.notificationEmail !== undefined) update.notification_email = parsed.data.notificationEmail;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('restaurant_settings')
    .update(update)
    .eq('restaurant_id', auth.staff.restaurantId)
    .select('*')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);
  return ok({ settings: data });
}
