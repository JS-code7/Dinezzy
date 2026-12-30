import type { MembershipRole } from '@/types';

export type Permission =
  | 'dashboard:read'
  | 'tables:read'
  | 'tables:write'
  | 'qr:manage'
  | 'menu:read'
  | 'menu:write'
  | 'orders:read'
  | 'orders:write'
  | 'orders:cancel'
  | 'kitchen:read'
  | 'kitchen:write'
  | 'billing:read'
  | 'billing:write'
  | 'payments:record'
  | 'inventory:read'
  | 'inventory:write'
  | 'ai_insights:read'
  | 'ai_insights:write'
  | 'reports:read'
  | 'settings:read'
  | 'settings:write';

const ROLE_PERMISSIONS: Record<MembershipRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    'dashboard:read', 'tables:read', 'tables:write', 'qr:manage',
    'menu:read', 'menu:write', 'orders:read', 'orders:write', 'orders:cancel',
    'kitchen:read', 'kitchen:write', 'billing:read', 'billing:write',
    'payments:record', 'inventory:read', 'inventory:write',
    'ai_insights:read', 'ai_insights:write', 'reports:read',
    'settings:read', 'settings:write',
  ]),
  admin: new Set<Permission>([
    'dashboard:read', 'tables:read', 'tables:write', 'qr:manage',
    'menu:read', 'menu:write', 'orders:read', 'orders:write', 'orders:cancel',
    'kitchen:read', 'kitchen:write', 'billing:read', 'billing:write',
    'payments:record', 'inventory:read', 'inventory:write',
    'ai_insights:read', 'ai_insights:write', 'reports:read',
    'settings:read', 'settings:write',
  ]),
  manager: new Set<Permission>([
    'dashboard:read', 'tables:read', 'tables:write', 'qr:manage',
    'menu:read', 'menu:write', 'orders:read', 'orders:write', 'orders:cancel',
    'kitchen:read', 'kitchen:write', 'billing:read', 'billing:write',
    'payments:record', 'inventory:read', 'inventory:write',
    'ai_insights:read', 'ai_insights:write', 'reports:read',
    'settings:read',
  ]),
  waiter: new Set<Permission>([
    'dashboard:read', 'tables:read', 'tables:write',
    'menu:read', 'orders:read', 'orders:write',
    'kitchen:read',
  ]),
  kitchen: new Set<Permission>([
    'dashboard:read', 'menu:read', 'orders:read',
    'kitchen:read', 'kitchen:write', 'inventory:read',
  ]),
  cashier: new Set<Permission>([
    'dashboard:read', 'tables:read', 'menu:read',
    'orders:read', 'billing:read', 'billing:write',
    'payments:record', 'reports:read',
  ]),
};

export function roleHasPermission(role: MembershipRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getAllowedPermissions(role: MembershipRole): Permission[] {
  return Array.from(ROLE_PERMISSIONS[role] ?? []);
}
