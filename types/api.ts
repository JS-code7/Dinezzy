export interface ApiError {
  code:
    | 'VALIDATION_ERROR'
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'CONFLICT_IDEMPOTENCY'
    | 'INVALID_STATE_TRANSITION'
    | 'INSUFFICIENT_STOCK'
    | 'INTERNAL_ERROR';
  message: string;
  details?: unknown;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
  requestId: string;
}

export interface CartOptionSelection {
  optionId: string;
  optionValueId: string;
  label: string;
  priceDeltaPaise: number;
}

export interface CartItem {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
  options: CartOptionSelection[];
  notes?: string;
}

export interface ServerOrderCalculation {
  subtotalPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  taxPaise: number;
  grandTotalPaise: number;
}
