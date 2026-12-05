import { adminFetch } from './adminApi'
import { demoProfileEnabled, requestDemoProfile } from './demoProfile'

export interface CustomerProfile {
  account_id: number
  person_id: number
  email: string
  name: string
  phone: string
}

type ProfileChanges = Partial<Pick<CustomerProfile, 'name' | 'phone'>>

export function fetchCustomerProfile(path: string, signal: AbortSignal) {
  if (demoProfileEnabled) return requestDemoProfile<CustomerProfile>('profile', undefined, signal)
  return adminFetch<CustomerProfile>(path, { signal })
}

export function updateCustomerProfile(changes: ProfileChanges) {
  if (demoProfileEnabled) return requestDemoProfile<CustomerProfile>('profile', changes, undefined, 'PATCH')
  return adminFetch<CustomerProfile>('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(changes) })
}
