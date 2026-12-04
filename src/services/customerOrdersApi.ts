import { adminFetch } from './adminApi'
import type { OrderTrackingResponse } from './cartApi'

type CustomerOrder = OrderTrackingResponse & { can_cancel: boolean }
type CustomerOrderSummary = Omit<CustomerOrder, 'items' | 'applied_discounts' | 'pending_discounts' | 'coupon' | 'discounts_status'>

interface CustomerOrderList {
  items: CustomerOrderSummary[]
  total: number
  limit: number
  offset: number
}

export function fetchCustomerOrders(path: string, signal: AbortSignal) {
  return adminFetch<CustomerOrderList>(path, { signal })
}

export function fetchCustomerOrder(path: string, signal: AbortSignal) {
  return adminFetch<CustomerOrder>(path, { signal })
}
