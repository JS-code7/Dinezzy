import { z } from 'zod';

/**
 * Notice: client payloads never include authoritative prices, restaurant_id,
 * or dining_table_id. Those are derived server-side from session & DB.
 */
export const submitOrderSchema = z.object({
  idempotencyKey: z.string().uuid('Idempotency key must be a valid UUID.'),
  specialInstructions: z.string().max(400).optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
        selectedOptionValueIds: z.array(z.string().uuid()).max(20).default([]),
        notes: z.string().max(240).optional(),
      }),
    )
    .min(1, 'At least one item is required.')
    .max(50),
  customer: z
    .object({
      fullName: z.string().min(1).max(120).optional(),
      phone: z.string().min(7).max(20).optional(),
      email: z.string().email().optional(),
    })
    .optional(),
});

export type SubmitOrderInput = z.infer<typeof submitOrderSchema>;

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
  method: z.enum(['cash', 'upi', 'card', 'online']),
  amountPaise: z.number().int().positive(),
  referenceNumber: z.string().max(120).optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
