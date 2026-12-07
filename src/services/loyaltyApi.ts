import { adminFetch } from './adminApi'
import type { OrderModality } from './cartApi'
import { requestApi } from './config'
import { demoProfileEnabled, requestDemoProfile } from './demoProfile'
import { parseMenu } from './menu'

export interface LoyaltyIdentification {
  qr_payload: string
  issued_at: string
  expires_at: string
}

export interface CouponConditions {
  scope: 'order' | 'products'
  minimum_subtotal: string | null
  minimum_quantity: number | null
  modalities: OrderModality[] | null
  product_ids: number[] | null
  include_complements: boolean | null
  compatible_discount_ids: number[] | null
}

interface LoyaltyLevel {
  goal_id: string
  level_name: string
  required_visits: number
}

export interface LoyaltyGoal extends LoyaltyLevel {
  remaining_visits: number
  reward_name: string
  reward_description: string | null
  valid_days: number
  conditions: CouponConditions
}

export interface LoyaltyProgress {
  total_visits: number
  current_level: LoyaltyLevel | null
  next_goal: LoyaltyGoal | null
  pending_goals: LoyaltyGoal[]
}

export interface WalletCoupon {
  customer_coupon_id: number
  name: string
  description: string | null
  starts_at: string
  expires_at: string
  display_status: 'available' | 'reserved' | 'redeemed' | 'expired' | 'scheduled'
  source: 'coupon' | 'loyalty_reward'
  conditions: CouponConditions | null
  conditions_status: 'defined' | 'pending'
  discount_type: string | null
  discount_value: string | null
  loyalty_reward: { required_visits: number; awarded_at: string } | null
}

export interface LoyaltyWallet {
  coupons: WalletCoupon[]
  has_more: boolean
}

export function issueLoyaltyIdentification(signal: AbortSignal) {
  if (demoProfileEnabled) return requestDemoProfile<LoyaltyIdentification>('loyalty/identification', {}, signal)
  return adminFetch<LoyaltyIdentification>('/api/auth/loyalty/identification', {
    method: 'POST',
    body: '{}',
    signal,
  })
}

export function fetchLoyaltyProgress(path: string, signal: AbortSignal) {
  if (demoProfileEnabled) return requestDemoProfile<LoyaltyProgress>('loyalty/progress', undefined, signal)
  return adminFetch<LoyaltyProgress>(path, { signal })
}

export function fetchLoyaltyWallet(path: string, signal: AbortSignal) {
  if (demoProfileEnabled) return requestDemoProfile<LoyaltyWallet>(path.replace('/api/auth/', 'loyalty/'), undefined, signal)
  return adminFetch<LoyaltyWallet>(path, { signal })
}

export async function fetchLoyaltyMenu(path: string, signal: AbortSignal) {
  return path ? parseMenu(await requestApi(path, signal)) : null
}
