import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { isSupabaseConfigured } from '@/lib/env';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      status: 'ok',
      service: 'smart-restaurant-ecosystem',
      timezone: 'Asia/Kolkata',
      supabaseConfigured: isSupabaseConfigured(),
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      timestampUtc: new Date().toISOString(),
    },
    requestId: crypto.randomUUID(),
  });
}
