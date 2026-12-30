export type MembershipRole =
  | 'owner'
  | 'admin'
  | 'manager'
  | 'kitchen'
  | 'cashier'
  | 'waiter';

export type TableStatus =
  | 'available'
  | 'occupied'
  | 'reserved'
  | 'cleaning'
  | 'inactive';

export type TableSessionStatus = 'active' | 'billing' | 'closed' | 'expired';

export type DietaryType = 'veg' | 'vegan' | 'non_veg' | 'egg' | 'jain';

export type ModelVerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'missing';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type KotStatus = 'queued' | 'preparing' | 'ready' | 'served' | 'cancelled';

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'void';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'online';

export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded';

export type InventoryUnit = 'g' | 'kg' | 'ml' | 'l' | 'pcs';

export type StockMovementType =
  | 'opening_balance'
  | 'purchase'
  | 'sale_deduction'
  | 'waste'
  | 'adjustment'
  | 'return'
  | 'transfer';

export type ReservationStatus = 'active' | 'consumed' | 'released';

export type PurchaseOrderStatus =
  | 'draft'
  | 'ordered'
  | 'partially_received'
  | 'received'
  | 'cancelled';

export type EmailStatus = 'pending' | 'sending' | 'sent' | 'failed';

export type RecommendationStatus =
  | 'open'
  | 'accepted'
  | 'dismissed'
  | 'expired';

export type NotificationSeverity = 'info' | 'warning' | 'critical' | 'success';
