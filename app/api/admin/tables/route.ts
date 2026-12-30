import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';
import crypto from 'node:crypto';

const createTableSchema = z.object({
  tableCode: z.string().min(1).max(20),
  label: z.string().min(1).max(60),
  zone: z.string().min(1).max(60).default('Main Dining'),
  capacity: z.number().int().min(1).max(30),
});

const patchTableSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['available', 'occupied', 'reserved', 'cleaning', 'inactive']).optional(),
  label: z.string().min(1).max(60).optional(),
  zone: z.string().min(1).max(60).optional(),
  capacity: z.number().int().min(1).max(30).optional(),
  mergedIntoTableId: z.string().uuid().nullable().optional(),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({ dataSource: 'demo_local', tables: s.tables, qrTokens: s.qrTokens });
  }
  const auth = await requireStaffPermission('tables:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const [tablesRes, qrRes] = await Promise.all([
    supabase
      .from('dining_tables')
      .select('id, table_code, label, zone, capacity, status, is_active, pos_x, pos_y, merged_into_table_id')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('table_code', { ascending: true }),
    supabase
      .from('table_qr_tokens')
      .select('id, dining_table_id, token_prefix, label, is_active, expires_at, revoked_at, scan_count, last_scanned_at, created_at')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('created_at', { ascending: false }),
  ]);

  if (tablesRes.error) return fail('INTERNAL_ERROR', tablesRes.error.message, 500);
  return ok({ tables: tablesRes.data ?? [], qrTokens: qrRes.data ?? [] });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createTableSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid table payload.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    // QA BUG-020: Auto-allocate first free grid cell so tables never overlap
    const occupiedCells = new Set(s.tables.map((t) => `${t.pos_x},${t.pos_y}`));
    let posX = 0;
    let posY = 0;
    while (occupiedCells.has(`${posX},${posY}`)) {
      posX += 1;
      if (posX >= 4) {
        posX = 0;
        posY += 1;
      }
    }
    const row = {
      id: crypto.randomUUID(),
      table_code: parsed.data.tableCode,
      label: parsed.data.label,
      zone: parsed.data.zone,
      capacity: parsed.data.capacity,
      status: 'available',
      is_active: true,
      pos_x: posX,
      pos_y: posY,
      merged_into_table_id: null,
    };
    s.tables.push(row);
    return ok({ dataSource: 'demo_local', table: row }, 201);
  }

  const auth = await requireStaffPermission('tables:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('dining_tables')
    .insert({
      restaurant_id: auth.staff.restaurantId,
      table_code: parsed.data.tableCode,
      label: parsed.data.label,
      zone: parsed.data.zone,
      capacity: parsed.data.capacity,
      status: 'available',
    })
    .select('*')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);
  return ok({ table: data }, 201);
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = patchTableSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid table update.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const tbl = s.tables.find((t) => t.id === parsed.data.id);
    if (!tbl) return fail('NOT_FOUND', 'Table not found.', 404);
    if (parsed.data.status !== undefined) tbl.status = parsed.data.status;
    if (parsed.data.label !== undefined) tbl.label = parsed.data.label;
    if (parsed.data.zone !== undefined) tbl.zone = parsed.data.zone;
    if (parsed.data.capacity !== undefined) tbl.capacity = parsed.data.capacity;
    return ok({ dataSource: 'demo_local', table: tbl });
  }

  const auth = await requireStaffPermission('tables:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const update: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) update.status = parsed.data.status;
  if (parsed.data.label !== undefined) update.label = parsed.data.label;
  if (parsed.data.zone !== undefined) update.zone = parsed.data.zone;
  if (parsed.data.capacity !== undefined) update.capacity = parsed.data.capacity;
  if (parsed.data.mergedIntoTableId !== undefined) update.merged_into_table_id = parsed.data.mergedIntoTableId;

  const { data, error } = await supabase
    .from('dining_tables')
    .update(update)
    .eq('id', parsed.data.id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .select('*')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);
  return ok({ table: data });
}
