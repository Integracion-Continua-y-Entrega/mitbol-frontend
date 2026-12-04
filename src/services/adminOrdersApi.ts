import { adminFetch } from './adminApi'
import type { OrderModalityData, OrderSummaryResponse } from './cartApi'

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other'
export type PaymentStatus = 'unverified' | 'verified' | 'not_required'

export interface OrderStateRead {
  status_history_id: string
  previous_status: string | null
  status: string
  actor_account_id: number | null
  reason: string | null
  created_at: string
}

export interface StaffOrderListItem {
  order_id: string
  status: string
  created_at: string
  data: OrderModalityData
  subtotal: string
  discount_total: string
  total: string
  pending_wait_seconds: number | null
  needs_attention: boolean
}

export interface StaffOrderListResponse {
  items: StaffOrderListItem[]
  total: number
  limit: number
  offset: number
}

export interface StaffOrderDetail extends OrderSummaryResponse {
  order_id: string
  status: string
  created_at: string
  data: OrderModalityData
  history: OrderStateRead[]
  pending_wait_seconds: number | null
  needs_attention: boolean
}

export interface OrderPaymentRead {
  payment_id: string
  amount: string
  method: PaymentMethod
  verified_at: string
  verified_by_account_id: number
}

export interface OrderPaymentResponse {
  order_id: string
  currency: string
  total: string
  payment_status: PaymentStatus
  payment: OrderPaymentRead | null
}

export interface OrderPaymentInput {
  amount: string
  method: PaymentMethod
}

export type OrderTransitionAction =
  | 'accept'
  | 'prepare'
  | 'ready'
  | 'serve'
  | 'deliver'
  | 'complete'

export async function fetchAdminOrders(params?: {
  status?: string
  limit?: number
  offset?: number
}): Promise<StaffOrderListResponse> {
  const query = new URLSearchParams()
  if (params?.status) query.set('status', params.status)
  if (typeof params?.limit === 'number') query.set('limit', String(params.limit))
  if (typeof params?.offset === 'number') query.set('offset', String(params.offset))
  const qs = query.toString()
  return adminFetch<StaffOrderListResponse>(qs ? `/api/admin/orders?${qs}` : '/api/admin/orders')
}

export async function fetchAdminOrderDetail(orderId: string): Promise<StaffOrderDetail> {
  return adminFetch<StaffOrderDetail>(`/api/admin/orders/${encodeURIComponent(orderId)}`)
}

export async function transitionAdminOrder(
  orderId: string,
  action: OrderTransitionAction
): Promise<StaffOrderDetail> {
  return adminFetch<StaffOrderDetail>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/${action}`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  )
}

export async function rejectAdminOrder(
  orderId: string,
  reason: string
): Promise<StaffOrderDetail> {
  return adminFetch<StaffOrderDetail>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  )
}

export async function fetchAdminOrderPayment(orderId: string): Promise<OrderPaymentResponse> {
  return adminFetch<OrderPaymentResponse>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/payment`
  )
}

export async function verifyAdminOrderPayment(
  orderId: string,
  input: OrderPaymentInput
): Promise<OrderPaymentResponse> {
  return adminFetch<OrderPaymentResponse>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/payment`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  )
}