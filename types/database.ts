import type {
  DietaryType,
  EmailStatus,
  InventoryUnit,
  InvoiceStatus,
  KotStatus,
  MembershipRole,
  ModelVerificationStatus,
  NotificationSeverity,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PurchaseOrderStatus,
  RecommendationStatus,
  ReservationStatus,
  StockMovementType,
  TableSessionStatus,
  TableStatus,
} from './enums';

export type UUID = string;
export type ISOTimestamp = string;
export type MoneyString = string;

export interface Restaurant {
  id: UUID;
  slug: string;
  name: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string;
  country: string;
  currency: string;
  timezone: string;
  logo_url: string | null;
  cover_image_url: string | null;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface RestaurantSettings {
  id: UUID;
  restaurant_id: UUID;
  gst_rate_percent: string;
  service_charge_percent: string;
  allow_customer_ordering: boolean;
  require_staff_order_confirmation: boolean;
  auto_generate_kot: boolean;
  invoice_prefix: string;
  kot_prefix: string;
  order_prefix: string;
  notification_email: string | null;
  brand_primary_hex: string;
  brand_accent_hex: string;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Profile {
  id: UUID;
  full_name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface RestaurantMembership {
  id: UUID;
  restaurant_id: UUID;
  profile_id: UUID;
  role: MembershipRole;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface AuditLog {
  id: UUID;
  restaurant_id: UUID;
  actor_profile_id: UUID | null;
  action: string;
  entity_type: string;
  entity_id: UUID | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: ISOTimestamp;
}

export interface DiningTable {
  id: UUID;
  restaurant_id: UUID;
  table_code: string;
  label: string;
  zone: string;
  capacity: number;
  status: TableStatus;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface TableSession {
  id: UUID;
  restaurant_id: UUID;
  dining_table_id: UUID;
  session_token_hash: string;
  guest_count: number | null;
  status: TableSessionStatus;
  opened_at: ISOTimestamp;
  closed_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface TableQrToken {
  id: UUID;
  restaurant_id: UUID;
  dining_table_id: UUID;
  token_hash: string;
  token_prefix: string;
  label: string | null;
  is_active: boolean;
  expires_at: ISOTimestamp | null;
  revoked_at: ISOTimestamp | null;
  scan_count: number;
  last_scanned_at: ISOTimestamp | null;
  created_by: UUID | null;
  created_at: ISOTimestamp;
}

export interface MenuCategory {
  id: UUID;
  restaurant_id: UUID;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Allergen {
  id: UUID;
  restaurant_id: UUID;
  code: string;
  name: string;
  description: string | null;
  created_at: ISOTimestamp;
}

export interface MenuItem {
  id: UUID;
  restaurant_id: UUID;
  category_id: UUID;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  price: MoneyString;
  dietary_type: DietaryType;
  spice_level: 0 | 1 | 2 | 3;
  prep_time_minutes: number;
  calories: number | null;
  image_url: string | null;
  is_featured: boolean;
  is_available: boolean;
  display_order: number;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface MenuItemOption {
  id: UUID;
  restaurant_id: UUID;
  menu_item_id: UUID;
  name: string;
  is_required: boolean;
  min_select: number;
  max_select: number;
  display_order: number;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface MenuItemOptionValue {
  id: UUID;
  restaurant_id: UUID;
  option_id: UUID;
  label: string;
  price_delta: MoneyString;
  is_default: boolean;
  is_available: boolean;
  display_order: number;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface MenuItemIngredient {
  id: UUID;
  restaurant_id: UUID;
  menu_item_id: UUID;
  ingredient_id: UUID | null;
  display_name: string;
  is_highlighted: boolean;
  display_order: number;
  created_at: ISOTimestamp;
}

export interface MenuItemModel {
  id: UUID;
  restaurant_id: UUID;
  menu_item_id: UUID;
  glb_url: string | null;
  gltf_url: string | null;
  usdz_url: string | null;
  poster_url: string | null;
  scale_override: string;
  camera_orbit: string | null;
  ar_ready: boolean;
  verification_status: ModelVerificationStatus;
  file_size_bytes: number | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Customer {
  id: UUID;
  restaurant_id: UUID;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Order {
  id: UUID;
  restaurant_id: UUID;
  dining_table_id: UUID | null;
  table_session_id: UUID | null;
  customer_id: UUID | null;
  order_number: string;
  tracking_token_hash: string;
  idempotency_key: string;
  status: OrderStatus;
  subtotal: MoneyString;
  discount_total: MoneyString;
  tax_total: MoneyString;
  service_charge_total: MoneyString;
  grand_total: MoneyString;
  special_instructions: string | null;
  placed_at: ISOTimestamp;
  confirmed_at: ISOTimestamp | null;
  served_at: ISOTimestamp | null;
  completed_at: ISOTimestamp | null;
  cancelled_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface OrderItem {
  id: UUID;
  restaurant_id: UUID;
  order_id: UUID;
  menu_item_id: UUID | null;
  item_name_snapshot: string;
  unit_price_snapshot: MoneyString;
  options_unit_total: MoneyString;
  quantity: number;
  line_total: MoneyString;
  notes: string | null;
  created_at: ISOTimestamp;
}

export interface OrderItemOption {
  id: UUID;
  restaurant_id: UUID;
  order_item_id: UUID;
  option_group_name: string;
  option_value_label: string;
  price_delta_snapshot: MoneyString;
  created_at: ISOTimestamp;
}

export interface OrderEvent {
  id: UUID;
  restaurant_id: UUID;
  order_id: UUID;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  actor_profile_id: UUID | null;
  note: string | null;
  created_at: ISOTimestamp;
}

export interface KotTicket {
  id: UUID;
  restaurant_id: UUID;
  order_id: UUID;
  kot_number: string;
  station: string;
  status: KotStatus;
  priority: number;
  started_at: ISOTimestamp | null;
  ready_at: ISOTimestamp | null;
  served_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface KotTicketItem {
  id: UUID;
  restaurant_id: UUID;
  kot_ticket_id: UUID;
  order_item_id: UUID;
  item_name_snapshot: string;
  quantity: number;
  notes: string | null;
  status: KotStatus;
  updated_at: ISOTimestamp;
}

export interface Invoice {
  id: UUID;
  restaurant_id: UUID;
  order_id: UUID | null;
  table_session_id: UUID | null;
  customer_id: UUID | null;
  invoice_number: string;
  status: InvoiceStatus;
  subtotal: MoneyString;
  discount_total: MoneyString;
  cgst_total: MoneyString;
  sgst_total: MoneyString;
  tax_total: MoneyString;
  service_charge_total: MoneyString;
  grand_total: MoneyString;
  amount_paid: MoneyString;
  issued_at: ISOTimestamp | null;
  paid_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface InvoiceItem {
  id: UUID;
  restaurant_id: UUID;
  invoice_id: UUID;
  order_item_id: UUID | null;
  description: string;
  quantity: number;
  unit_price: MoneyString;
  line_total: MoneyString;
  created_at: ISOTimestamp;
}

export interface Payment {
  id: UUID;
  restaurant_id: UUID;
  invoice_id: UUID;
  idempotency_key: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: MoneyString;
  reference_number: string | null;
  gateway_provider: string | null;
  gateway_payment_id: string | null;
  recorded_by: UUID | null;
  verified_at: ISOTimestamp | null;
  metadata: Record<string, unknown>;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Ingredient {
  id: UUID;
  restaurant_id: UUID;
  sku: string;
  name: string;
  category: string;
  unit: InventoryUnit;
  unit_cost: MoneyString;
  par_level: string;
  reorder_point: string;
  is_perishable: boolean;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Recipe {
  id: UUID;
  restaurant_id: UUID;
  menu_item_id: UUID;
  yield_quantity: string;
  prep_notes: string | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface RecipeIngredient {
  id: UUID;
  restaurant_id: UUID;
  recipe_id: UUID;
  ingredient_id: UUID;
  quantity_required: string;
  unit: InventoryUnit;
}

export interface StockLevel {
  id: UUID;
  restaurant_id: UUID;
  ingredient_id: UUID;
  on_hand_qty: string;
  reserved_qty: string;
  available_qty: string;
  updated_at: ISOTimestamp;
}

export interface StockMovement {
  id: UUID;
  restaurant_id: UUID;
  ingredient_id: UUID;
  movement_type: StockMovementType;
  quantity_delta: string;
  balance_after: string | null;
  unit_cost: MoneyString | null;
  reference_type: string | null;
  reference_id: UUID | null;
  reason: string | null;
  actor_profile_id: UUID | null;
  created_at: ISOTimestamp;
}

export interface StockReservation {
  id: UUID;
  restaurant_id: UUID;
  order_id: UUID;
  ingredient_id: UUID;
  quantity: string;
  status: ReservationStatus;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Supplier {
  id: UUID;
  restaurant_id: UUID;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  lead_time_days: number;
  is_active: boolean;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface PurchaseOrder {
  id: UUID;
  restaurant_id: UUID;
  supplier_id: UUID;
  po_number: string;
  status: PurchaseOrderStatus;
  total_amount: MoneyString;
  expected_delivery_date: string | null;
  notes: string | null;
  created_by: UUID | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface PurchaseOrderItem {
  id: UUID;
  restaurant_id: UUID;
  purchase_order_id: UUID;
  ingredient_id: UUID;
  quantity_ordered: string;
  quantity_received: string;
  unit_cost: MoneyString;
  line_total: MoneyString;
}

export interface EmailOutbox {
  id: UUID;
  restaurant_id: UUID;
  to_email: string;
  subject: string;
  template_name: string;
  payload: Record<string, unknown>;
  status: EmailStatus;
  provider_message_id: string | null;
  attempts: number;
  last_error: string | null;
  sent_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}

export interface Notification {
  id: UUID;
  restaurant_id: UUID;
  recipient_profile_id: UUID | null;
  title: string;
  body: string;
  severity: NotificationSeverity;
  entity_type: string | null;
  entity_id: UUID | null;
  read_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
}

export interface SalesDailySummary {
  id: UUID;
  restaurant_id: UUID;
  business_date: string;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  gross_sales: MoneyString;
  tax_total: MoneyString;
  discount_total: MoneyString;
  net_sales: MoneyString;
  average_order_value: MoneyString;
  computed_at: ISOTimestamp;
}

export interface InventoryForecast {
  id: UUID;
  restaurant_id: UUID;
  ingredient_id: UUID;
  forecast_date: string;
  horizon_days: number;
  predicted_consumption: string;
  confidence_score: string | null;
  model_version: string;
  rationale: Record<string, unknown>;
  created_at: ISOTimestamp;
}

export interface InventoryRecommendation {
  id: UUID;
  restaurant_id: UUID;
  ingredient_id: UUID;
  forecast_id: UUID | null;
  recommended_qty: string;
  urgency: 'low' | 'medium' | 'high' | 'critical';
  reason: string;
  status: RecommendationStatus;
  reviewed_by: UUID | null;
  reviewed_at: ISOTimestamp | null;
  created_at: ISOTimestamp;
  updated_at: ISOTimestamp;
}
