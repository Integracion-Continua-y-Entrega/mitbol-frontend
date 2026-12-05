import { API_URL } from './config'
import { adminFetch, fetchCurrentSession } from './adminApi'

export type OrderModality = 'dine_in' | 'pickup'

export interface CartItemInput {
  product_id: number
  product_variant_id: number
  complement_ids: number[]
  quantity: number
}

export interface CartValidationInput {
  items: CartItemInput[]
}

export interface CartSummaryInput {
  items: CartItemInput[]
  customer_coupon_id?: number | null
  modality?: OrderModality | null
}

export interface DineInData {
  modality: 'dine_in'
  name: string
}

export interface PickupData {
  modality: 'pickup'
  name: string
  phone: string
}

export type OrderModalityData = DineInData | PickupData

export interface SelectedComplement {
  product_modifier_id: number
  product_complement_id: number
  name: string
  price: string
}

export interface ProductSelectionResponse {
  currency: string
  product_id: number
  product_name: string
  product_variant_id: number
  variant_name: string
  base_price: string
  complements: SelectedComplement[]
  complements_total: string
  unit_total: string
}

export interface ValidatedCartItem {
  quantity: number
  selection: ProductSelectionResponse
}

export interface CartValidationResponse {
  valid: boolean
  items: ValidatedCartItem[]
}

export interface OrderSummaryItem {
  quantity: number
  selection: ProductSelectionResponse
  subtotal: string
}

export interface CouponApplication {
  selected_coupon_id: number | null
  eligible: boolean
  reason: string | null
  benefit_amount: string | null
}

export interface OrderSummaryResponse {
  currency: string
  items: OrderSummaryItem[]
  subtotal: string
  discount_total: string
  total: string
  applied_discounts: unknown[]
  pending_discounts: unknown[]
  coupon: CouponApplication | null
  discounts_status: 'not_integrated' | 'not_applicable' | 'applied' | 'rules_pending'
}

export interface OrderModalityValidationResponse {
  valid: boolean
  data: OrderModalityData
}

export interface GuestTrackingAccess {
  path: string
  token: string
  token_type: 'Bearer'
}

export interface OrderSubmissionInput {
  cart: CartValidationInput
  data: OrderModalityData
  customer_coupon_id?: number | null
}

export interface OrderSubmissionResponse extends OrderSummaryResponse {
  order_id: string
  status: string
  created_at: string
  data: OrderModalityData
  tracking: GuestTrackingAccess | null
}

export interface OrderTrackingResponse extends OrderSummaryResponse {
  order_id: string
  status: string
  created_at: string
  modality: OrderModality
  rejection_reason?: string | null
  reason?: string | null
  history?: OrderTrackingHistoryItem[]
}

export interface OrderTrackingHistoryItem {
  status: string
  reason?: string | null
  created_at?: string
}

export interface OrderCancellationResponse {
  order_id: string
  status: string
}

function buildUrl(path: string): string {
  const base = API_URL.replace(/\/+$/, '')
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${base}${cleanPath}`
}

async function extractApiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown }
    if (typeof data.detail === 'string') return data.detail
    if (Array.isArray(data.detail)) {
      return data.detail
        .map((err) => {
          if (typeof err === 'object' && err !== null && 'msg' in err) {
            return String(err.msg)
          }
          return JSON.stringify(err)
        })
        .join(' · ')
    }
  } catch {
    void 0
  }
  return `No se pudo completar la operación (HTTP ${response.status}).`
}

async function cartFetch<T>(
  path: string,
  options: RequestInit & { bearerToken?: string } = {}
): Promise<T> {
  const { bearerToken, headers, ...rest } = options
  const reqHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...(headers as Record<string, string>),
  }

  if (rest.body && !reqHeaders['Content-Type']) {
    reqHeaders['Content-Type'] = 'application/json'
  }

  if (bearerToken) {
    reqHeaders.Authorization = `Bearer ${bearerToken}`
  }

  const response = await fetch(buildUrl(path), {
    ...rest,
    credentials: 'omit',
    headers: reqHeaders,
  })

  if (!response.ok) {
    throw new Error(await extractApiError(response))
  }

  if (response.status === 204) {
    return null as unknown as T
  }

  const text = await response.text()
  return (text ? JSON.parse(text) : null) as T
}

export async function validateCart(input: CartValidationInput): Promise<CartValidationResponse> {
  return cartFetch<CartValidationResponse>('/api/cart/validate', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function fetchCartSummary(input: CartSummaryInput, signal?: AbortSignal): Promise<OrderSummaryResponse> {
  return cartFetch<OrderSummaryResponse>('/api/cart/summary', {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  })
}

export async function validateOrderModality(
  data: OrderModalityData
): Promise<OrderModalityValidationResponse> {
  return cartFetch<OrderModalityValidationResponse>('/api/order-modality/validate', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function createOrderIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export async function submitOrder(
  input: OrderSubmissionInput,
  idempotencyKey: string,
  accountId?: number,
): Promise<OrderSubmissionResponse> {
  const request = {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(input),
  }
  if (accountId === undefined) return cartFetch<OrderSubmissionResponse>('/api/orders', request)

  const session = await fetchCurrentSession()
  if (session.user.account_id !== accountId) {
    throw new Error('La cuenta cambió. Vuelve a iniciar sesión y revisa tu carrito.')
  }
  return adminFetch<OrderSubmissionResponse>('/api/orders', request)
}

export async function fetchGuestOrderTracking(
  orderId: string,
  bearerToken: string
): Promise<OrderTrackingResponse> {
  return cartFetch<OrderTrackingResponse>(
    `/api/orders/${encodeURIComponent(orderId)}/tracking`,
    {
      method: 'GET',
      bearerToken,
    }
  )
}

export async function cancelGuestOrder(
  orderId: string,
  bearerToken: string
): Promise<OrderCancellationResponse> {
  return cartFetch<OrderCancellationResponse>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'POST',
      bearerToken,
      body: JSON.stringify({}),
    }
  )
}
