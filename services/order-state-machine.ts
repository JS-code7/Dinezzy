import type { KotStatus, OrderStatus } from '@/types';

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'completed'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

const ALLOWED_KOT_TRANSITIONS: Record<KotStatus, readonly KotStatus[]> = {
  queued: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  cancelled: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionKotStatus(from: KotStatus, to: KotStatus): boolean {
  return ALLOWED_KOT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canReleaseReservationOnCancel(currentStatus: OrderStatus): boolean {
  return currentStatus === 'pending' || currentStatus === 'confirmed';
}

export function nextStatusesForOrder(status: OrderStatus): readonly OrderStatus[] {
  return ALLOWED_ORDER_TRANSITIONS[status] ?? [];
}

export function nextStatusesForKot(status: KotStatus): readonly KotStatus[] {
  return ALLOWED_KOT_TRANSITIONS[status] ?? [];
}
