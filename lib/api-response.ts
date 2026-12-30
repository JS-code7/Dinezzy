import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import type { ApiError, ApiResponse } from '@/types';

export function ok<T>(data: T, status = 200) {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    requestId: crypto.randomUUID(),
  };
  return NextResponse.json(payload, { status });
}

export function fail(
  code: ApiError['code'],
  message: string,
  status = 400,
  details?: unknown,
) {
  const payload: ApiResponse<never> = {
    success: false,
    error: { code, message, ...(details !== undefined ? { details } : {}) },
    requestId: crypto.randomUUID(),
  };
  return NextResponse.json(payload, { status });
}
