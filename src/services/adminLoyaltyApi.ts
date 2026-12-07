import { adminFetch } from './adminApi'
import type { CouponConditions } from './loyaltyApi'

export interface LoyaltyGoalInput {
  required_visits: number
  level_name: string
  reward_name: string
  reward_description: string | null
  discount_id: number
  valid_days: number
  conditions: CouponConditions
  is_active: boolean
}

export interface LoyaltyGoalUpdate extends LoyaltyGoalInput {
  version: number
}

export interface LoyaltyGoalRead extends LoyaltyGoalInput {
  goal_id: string
  version: number
  created_at: string
  updated_at: string
  updated_by_account_id: number
}

export interface LoyaltyGoalList {
  items: LoyaltyGoalRead[]
  total: number
  limit: number
  offset: number
}

export interface LoyaltyIdentificationValidation {
  valid: true
  account_id: number
  name: string
  expires_at: string
}

export interface LoyaltyRewardGranted {
  reward_id: string
  goal_id: string
  customer_coupon_id: number
  name: string
  expires_at: string
}

export interface LoyaltyVisitRegistration {
  visit_id: string
  account_id: number
  visited_on: string
  registered_at: string
  restaurant_timezone: string
  registered_by_account_id: number
  total_visits: number
  rewards: LoyaltyRewardGranted[]
}

export async function fetchAdminLoyaltyGoals(params?: {
  limit?: number
  offset?: number
}): Promise<LoyaltyGoalList> {
  const query = new URLSearchParams()
  if (typeof params?.limit === 'number') query.set('limit', String(params.limit))
  if (typeof params?.offset === 'number') query.set('offset', String(params.offset))
  const qs = query.toString()
  return adminFetch<LoyaltyGoalList>(
    qs ? `/api/admin/loyalty/goals?${qs}` : '/api/admin/loyalty/goals'
  )
}

export async function createAdminLoyaltyGoal(
  input: LoyaltyGoalInput
): Promise<LoyaltyGoalRead> {
  return adminFetch<LoyaltyGoalRead>('/api/admin/loyalty/goals', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function updateAdminLoyaltyGoal(
  goalId: string,
  input: LoyaltyGoalUpdate
): Promise<LoyaltyGoalRead> {
  return adminFetch<LoyaltyGoalRead>(
    `/api/admin/loyalty/goals/${encodeURIComponent(goalId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    }
  )
}

export async function deactivateAdminLoyaltyGoal(
  goalId: string,
  version: number
): Promise<LoyaltyGoalRead> {
  return adminFetch<LoyaltyGoalRead>(
    `/api/admin/loyalty/goals/${encodeURIComponent(goalId)}/deactivate`,
    {
      method: 'POST',
      body: JSON.stringify({ version }),
    }
  )
}

export async function validateLoyaltyIdentification(
  qrPayload: string
): Promise<LoyaltyIdentificationValidation> {
  return adminFetch<LoyaltyIdentificationValidation>(
    '/api/admin/loyalty/identifications/validate',
    {
      method: 'POST',
      body: JSON.stringify({ qr_payload: qrPayload }),
    }
  )
}

export async function registerLoyaltyVisit(
  qrPayload: string
): Promise<LoyaltyVisitRegistration> {
  return adminFetch<LoyaltyVisitRegistration>('/api/admin/loyalty/visits', {
    method: 'POST',
    body: JSON.stringify({ qr_payload: qrPayload }),
  })
}