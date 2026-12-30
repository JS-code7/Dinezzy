import "server-only";

import crypto from "node:crypto";
import type { Dish, Menu, Order, OrderStatus, Restaurant, TableSession } from "../types";
import { demoMenu, demoRestaurant, sampleOrder } from "./demo-data";
import { tableStore } from "./table-store";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashToken } from "@/services/qr-token";
import { toPaise } from "@/lib/format";

/**
 * Single seam between the customer UI and the restaurant backend.
 *
 * Uses Supabase PostgreSQL when MENU_DATA_SOURCE="backend" AND Supabase env vars are set.
 * Preserves dinezzy's existing demoRepository when MENU_DATA_SOURCE is unset or "demo".
 */
export interface CustomerRepository {
  getTableSession(token: string): Promise<TableSession | null>;
  getRestaurant(slug: string): Promise<Restaurant | null>;
  getMenu(slug: string): Promise<Menu | null>;
  getOrder(slug: string, orderId: string): Promise<Order | null>;
  /** Persists a fully validated, server-priced order. Returns the new order id. */
  createOrder(
    order: Omit<Order, "id" | "orderNumber" | "history" | "createdAt">,
    tableToken: string,
  ): Promise<string>;
}

export class OrderingUnavailableError extends Error {
  constructor() {
    super("Ordering is not connected to a kitchen backend yet.");
    this.name = "OrderingUnavailableError";
  }
}

const globalOrders = globalThis as unknown as { __mynuDemoOrders?: Map<string, Order> };
const demoOrders = (globalOrders.__mynuDemoOrders ??= new Map<string, Order>());

const demoRepository: CustomerRepository = {
  async getTableSession(token) {
    return tableStore.resolve(token)?.session ?? null;
  },
  async getRestaurant(slug) {
    return slug === demoRestaurant.slug ? demoRestaurant : null;
  },
  async getMenu(slug) {
    return slug === demoRestaurant.slug ? demoMenu : null;
  },
  async getOrder(slug, orderId) {
    const stored = demoOrders.get(orderId);
    if (stored && stored.restaurantSlug === slug) return stored;
    return slug === sampleOrder.restaurantSlug && orderId === sampleOrder.id ? sampleOrder : null;
  },
  async createOrder(order, tableToken) {
    const session = tableStore.resolve(tableToken)?.session;
    if (!session) {
      throw new Error("Invalid table session.");
    }
    const id = `ord_${crypto.randomBytes(6).toString("hex")}`;
    const num = `DNZ-${String(1001 + demoOrders.size)}`;
    const now = new Date().toISOString();
    const record: Order = {
      ...order,
      id,
      orderNumber: num,
      tableLabel: session.tableLabel,
      createdAt: now,
      history: [{ status: "received", at: now }],
      estimatedPrepMinutes: 18,
      isSample: true,
    };
    demoOrders.set(id, record);
    return id;
  },
};

function mapOrderStatus(dbStatus: string): OrderStatus {
  switch (dbStatus) {
    case "confirmed":
      return "accepted";
    case "preparing":
      return "preparing";
    case "ready":
      return "ready";
    case "served":
    case "completed":
      return "served";
    default:
      return "received";
  }
}

const backendRepository: CustomerRepository = {
  async getTableSession(token) {
    if (!isSupabaseConfigured()) return null;
    const supabase = createSupabaseAdminClient();
    const tokenHash = hashToken(token);
    const { data: qrRow } = await supabase
      .from("table_qr_tokens")
      .select("restaurant_id, dining_table_id, is_active, revoked_at, expires_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (!qrRow || !qrRow.is_active || qrRow.revoked_at) return null;
    if (qrRow.expires_at && new Date(qrRow.expires_at).getTime() < Date.now()) return null;

    const [{ data: rest }, { data: tbl }] = await Promise.all([
      supabase.from("restaurants").select("slug").eq("id", qrRow.restaurant_id).single(),
      supabase.from("dining_tables").select("id, label").eq("id", qrRow.dining_table_id).single(),
    ]);
    if (!rest || !tbl) return null;

    return {
      token,
      restaurantSlug: rest.slug as string,
      tableId: tbl.id as string,
      tableLabel: tbl.label as string,
      status: "active",
      guestCount: 1,
    } as TableSession;
  },

  async getRestaurant(slug) {
    if (!isSupabaseConfigured()) return null;
    const supabase = await createSupabaseServerClient();
    const { data: r } = await supabase
      .from("restaurants")
      .select("id, slug, name, description, logo_url, cover_image_url, currency")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();
    if (!r) return null;

    const { data: settings } = await supabase
      .from("restaurant_settings")
      .select("gst_rate_percent")
      .eq("restaurant_id", r.id)
      .maybeSingle();

    const gst = Number(settings?.gst_rate_percent ?? 5);
    return {
      id: r.id as string,
      slug: r.slug as string,
      name: r.name as string,
      tagline: (r.description as string) ?? "",
      welcomeMessage: (r.description as string) ?? `Welcome to ${r.name as string}`,
      logoUrl: (r.logo_url as string) ?? "/images/restaurant-logo.png",
      coverImageUrl: (r.cover_image_url as string) ?? "/images/restaurant-cover.png",
      currency: (r.currency as string) ?? "INR",
      locale: "en-IN",
      taxes: [
        { id: "cgst", label: `CGST (${gst / 2}%)`, ratePercent: gst / 2 },
        { id: "sgst", label: `SGST (${gst / 2}%)`, ratePercent: gst / 2 },
      ],
      acceptedPaymentMethods: ["pay-at-counter", "cash", "upi"],
    };
  },

  async getMenu(slug) {
    if (!isSupabaseConfigured()) return null;
    const supabase = await createSupabaseServerClient();
    const { data: r } = await supabase
      .from("restaurants")
      .select("id")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();
    if (!r) return null;

    const [catsRes, itemsRes, modelsRes, allergensRes, itemAllergensRes, ingredientsRes] =
      await Promise.all([
        supabase
          .from("menu_categories")
          .select("id, name")
          .eq("restaurant_id", r.id)
          .eq("is_active", true)
          .order("display_order"),
        supabase
          .from("menu_items")
          .select(
            "id, category_id, name, short_description, description, price, dietary_type, prep_time_minutes, image_url, is_available",
          )
          .eq("restaurant_id", r.id)
          .order("display_order"),
        supabase
          .from("menu_item_models")
          .select("menu_item_id, glb_url, usdz_url, poster_url, physical_scale, ar_ready, is_3d_enabled, verification_status")
          .eq("restaurant_id", r.id)
          .eq("verification_status", "verified"),
        supabase.from("allergens").select("id, name").eq("restaurant_id", r.id),
        supabase.from("menu_item_allergens").select("menu_item_id, allergen_id").eq("restaurant_id", r.id),
        supabase
          .from("menu_item_ingredients")
          .select("menu_item_id, display_name")
          .eq("restaurant_id", r.id)
          .order("display_order"),
      ]);

    const allergenNameById = new Map((allergensRes.data ?? []).map((a) => [a.id as string, a.name as string]));
    const modelByItem = new Map((modelsRes.data ?? []).map((m) => [m.menu_item_id as string, m]));

    const dishes: Dish[] = (itemsRes.data ?? []).map((it) => {
      const m = modelByItem.get(it.id as string);
      const declaredAllergens = (itemAllergensRes.data ?? [])
        .filter((ia) => ia.menu_item_id === it.id)
        .map((ia) => allergenNameById.get(ia.allergen_id as string))
        .filter((n): n is string => Boolean(n));
      const ingredients = (ingredientsRes.data ?? [])
        .filter((ig) => ig.menu_item_id === it.id)
        .map((ig) => ({ name: ig.display_name as string, kind: "other" as const }));

      return {
        id: it.id as string,
        name: it.name as string,
        shortDescription: (it.short_description as string) ?? "",
        description: (it.description as string) ?? "",
        price: toPaise(it.price as string),
        imageUrl: (it.image_url as string) ?? "/images/dishes/paneer-tikka.png",
        categoryIds: [it.category_id as string],
        dietary: it.dietary_type === "non_veg" ? "non-veg" : it.dietary_type === "vegan" ? "vegan" : it.dietary_type === "egg" ? "egg" : "veg",
        prepTimeMinutes: Number(it.prep_time_minutes ?? 15),
        ingredients,
        allergens: declaredAllergens.length > 0 ? declaredAllergens : null,
        customizations: [],
        allowsSpecialInstructions: true,
        isAvailable: Boolean(it.is_available),
        tags: [],
        ...(m && m.is_3d_enabled && m.glb_url
          ? {
              model: {
                modelUrl: m.glb_url as string,
                iosModelUrl: (m.usdz_url as string) ?? undefined,
                posterUrl: (m.poster_url as string) ?? undefined,
                arEnabled: Boolean(m.ar_ready),
                physicalScale: (m.physical_scale as string) ?? "1 1 1",
              },
            }
          : {}),
      };
    });

    return {
      categories: (catsRes.data ?? []).map((c) => ({ id: c.id as string, label: c.name as string })),
      dishes,
    };
  },

  async getOrder(slug, orderId) {
    if (!isSupabaseConfigured()) return null;
    const supabase = createSupabaseAdminClient();
    const { data: o } = await supabase
      .from("orders")
      .select(
        "id, order_number, status, payment_status, subtotal, tax_total, grand_total, customer_name, placed_at, dining_table_id",
      )
      .eq("id", orderId)
      .maybeSingle();
    if (!o) return null;

    const [{ data: items }, { data: events }, { data: tbl }] = await Promise.all([
      supabase.from("order_items").select("menu_item_id, item_name_snapshot, quantity, unit_price_snapshot, notes").eq("order_id", o.id),
      supabase.from("order_events").select("to_status, created_at").eq("order_id", o.id).order("created_at"),
      o.dining_table_id ? supabase.from("dining_tables").select("label").eq("id", o.dining_table_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);

    const taxPaise = toPaise(o.tax_total as string);
    return {
      id: o.id as string,
      orderNumber: o.order_number as string,
      restaurantSlug: slug,
      tableLabel: (tbl?.label as string) ?? "Table",
      customerName: (o.customer_name as string) ?? "Guest",
      lines: (items ?? []).map((it) => ({
        dishId: (it.menu_item_id as string) ?? "",
        name: it.item_name_snapshot as string,
        quantity: Number(it.quantity),
        unitPrice: toPaise(it.unit_price_snapshot as string),
        selectionLabels: [],
        instructions: (it.notes as string) ?? undefined,
      })),
      subtotal: toPaise(o.subtotal as string),
      taxes: [{ id: "gst", label: "GST", amount: taxPaise }],
      total: toPaise(o.grand_total as string),
      paymentMethod: "pay-at-counter",
      paymentStatus: o.payment_status === "paid" ? "paid" : "unpaid",
      status: mapOrderStatus(o.status as string),
      history: (events ?? []).map((e) => ({ status: mapOrderStatus(e.to_status as string), at: e.created_at as string })),
      createdAt: o.placed_at as string,
    };
  },

  async createOrder(order, tableToken) {
    if (!isSupabaseConfigured()) throw new OrderingUnavailableError();
    const supabase = createSupabaseAdminClient();
    const tokenHash = hashToken(tableToken);

    const { data: qrRow } = await supabase
      .from("table_qr_tokens")
      .select("restaurant_id, dining_table_id, is_active, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (!qrRow || !qrRow.is_active || qrRow.revoked_at) {
      throw new Error("Invalid or revoked table QR token.");
    }

    const trackingHash = hashToken(crypto.randomBytes(24).toString("base64url"));
    const idempotencyKey = crypto.randomUUID();
    const { data: result, error } = await supabase.rpc("place_order_atomic", {
      p_restaurant_id: qrRow.restaurant_id,
      p_dining_table_id: qrRow.dining_table_id,
      p_table_session_id: null,
      p_idempotency_key: idempotencyKey,
      p_tracking_token_hash: trackingHash,
      p_items: order.lines.map((l) => ({
        menuItemId: l.dishId,
        quantity: l.quantity,
        selectedOptionValueIds: [],
        notes: l.instructions,
      })),
      p_special_instructions: null,
      p_customer_name: order.customerName,
      p_customer_email: null,
      p_reserve_stock: true,
    });
    if (error || !result) {
      throw new Error(error?.message ?? "Failed to create order.");
    }
    return (result as { order_id: string }).order_id;
  },
};

export const repository: CustomerRepository =
  process.env.MENU_DATA_SOURCE === "backend" && isSupabaseConfigured()
    ? backendRepository
    : demoRepository;

export const isDemoData =
  !(process.env.MENU_DATA_SOURCE === "backend" && isSupabaseConfigured());

export async function getDish(
  slug: string,
  dishId: string,
): Promise<{ restaurant: Restaurant; dish: Dish } | null> {
  const [restaurant, menu] = await Promise.all([
    repository.getRestaurant(slug),
    repository.getMenu(slug),
  ]);
  const dish = menu?.dishes.find((d) => d.id === dishId);
  return restaurant && dish ? { restaurant, dish } : null;
}
