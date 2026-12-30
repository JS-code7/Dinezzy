import 'server-only';

import { createSupabaseServerClient } from './supabase/server';
import { isSupabaseConfigured } from './env';
import type { MembershipRole } from '@/types';
import { roleHasPermission, type Permission } from '@/services/rbac';

export interface StaffContext {
  userId: string;
  email: string | null;
  restaurantId: string;
  role: MembershipRole;
}

export type AuthCheckResult =
  | { ok: true; staff: StaffContext }
  | { ok: false; status: 401 | 403 | 503; code: string; message: string };

/**
 * Verifies authenticated Supabase Auth user AND active restaurant_memberships role
 * on the server. NEVER trusts roles sent by the browser.
 */
export async function requireStaffPermission(
  permission: Permission,
  targetRestaurantId?: string,
): Promise<AuthCheckResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      code: 'SUPABASE_NOT_CONFIGURED',
      message:
        'Supabase environment variables are not configured. Copy .env.example to .env.local and connect your Supabase project.',
    };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in at /admin/login.',
    };
  }

  let query = supabase
    .from('restaurant_memberships')
    .select('restaurant_id, role, is_active')
    .eq('profile_id', user.id)
    .eq('is_active', true);

  if (targetRestaurantId) {
    query = query.eq('restaurant_id', targetRestaurantId);
  }

  const { data: memberships, error: membershipError } = await query.limit(1);

  if (membershipError || !memberships || memberships.length === 0) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No active restaurant membership found for this account.',
    };
  }

  const membership = memberships[0];
  if (!membership) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No active restaurant membership found.',
    };
  }

  const role = membership.role as MembershipRole;
  if (!roleHasPermission(role, permission)) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      message: `Role "${role}" does not have permission "${permission}".`,
    };
  }

  return {
    ok: true,
    staff: {
      userId: user.id,
      email: user.email ?? null,
      restaurantId: membership.restaurant_id as string,
      role,
    },
  };
}
