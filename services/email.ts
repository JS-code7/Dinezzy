import 'server-only';

import { Resend } from 'resend';

export interface OutboxEmailRequest {
  to: string;
  subject: string;
  orderNumber: string;
  customerName?: string | null;
  grandTotalFormatted: string;
  restaurantName: string;
}

export interface EmailSendOutcome {
  sent: boolean;
  providerMessageId?: string;
  warning?: string;
}

/**
 * Attempts to dispatch an order confirmation email via Resend.
 * If RESEND_API_KEY is missing, does NOT fabricate success — returns
 * `sent: false` with an honest warning so the email_outbox row remains `pending`.
 */
export async function sendOrderConfirmationEmail(
  req: OutboxEmailRequest,
): Promise<EmailSendOutcome> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || apiKey.startsWith('re_your_')) {
    return {
      sent: false,
      warning:
        'RESEND_API_KEY is not configured. Email record preserved in email_outbox with status "pending".',
    };
  }

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from: `${req.restaurantName} <orders@resend.dev>`,
      to: [req.to],
      subject: req.subject,
      html: `
        <div style="font-family: 'DM Sans', Arial, sans-serif; background:#F6F0E8; padding:24px; color:#27231F;">
          <div style="max-width:520px; margin:0 auto; background:#FFFCF7; border-radius:16px; padding:24px; border:1px solid #E6C9B8;">
            <h1 style="font-family:Georgia,serif; color:#6B432E; margin:0 0 8px;">${req.restaurantName}</h1>
            <p style="margin:0 0 16px;">Hi ${req.customerName ?? 'Guest'}, your order <strong>${req.orderNumber}</strong> has been received.</p>
            <p style="font-size:18px; font-weight:700; margin:0 0 12px;">Total: ${req.grandTotalFormatted}</p>
            <p style="font-size:12px; color:#6B432E; margin:0;">Payment status: Pay at counter unless settled via staff POS. Thank you for dining with us!</p>
          </div>
        </div>
      `,
    });

    if (error) {
      return { sent: false, warning: error.message };
    }
    return { sent: true, providerMessageId: data?.id };
  } catch (err) {
    return {
      sent: false,
      warning: err instanceof Error ? err.message : 'Unknown Resend error',
    };
  }
}
