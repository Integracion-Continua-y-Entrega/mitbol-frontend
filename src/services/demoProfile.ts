import type { CustomerRegistrationInput, UserResponse } from './adminApi'

export const demoProfileEnabled = import.meta.env.DEV && import.meta.env.VITE_DEMO_PROFILE === 'true'

async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/__mitbol_demo/account/${path}`, body && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (response.status === 204) return undefined as T
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail ?? 'No se pudo completar la prueba local.')
  return data as T
}

export const demoAccount = {
  session: () => request<{ user: UserResponse | null }>('session'),
  login: (email: string, password: string) => request<{ user: UserResponse }>('login', { email, password }),
  register: (input: CustomerRegistrationInput) => request<void>('register', input),
  logout: () => request<void>('logout', {}),
  recover: (email: string) => request<{ token?: string }>('recovery', { email }),
  reset: (token: string, newPassword: string) => request<void>('reset', { token, new_password: newPassword }),
}
