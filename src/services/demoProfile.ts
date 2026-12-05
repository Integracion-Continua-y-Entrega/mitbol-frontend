import type { CustomerRegistrationInput, UserResponse } from './adminApi'

export const demoProfileEnabled = import.meta.env.DEV && import.meta.env.VITE_DEMO_PROFILE === 'true'

export async function requestDemoProfile<T>(path: string, body?: object, signal?: AbortSignal, method = 'POST'): Promise<T> {
  const response = await fetch(`/__mitbol_demo/account/${path}`, body ? {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  } : { signal })
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('El servicio de cuentas de prueba no está disponible en esta dirección. Abre el Vite del proyecto con el modo de prueba activo.')
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.detail ?? 'No se pudo completar la prueba local.')
  return data as T
}

export const demoAccount = {
  session: () => requestDemoProfile<{ user: UserResponse | null }>('session'),
  login: (email: string, password: string) => requestDemoProfile<{ user: UserResponse }>('login', { email, password }),
  register: (input: CustomerRegistrationInput) => requestDemoProfile<void>('register', input),
  logout: () => requestDemoProfile<void>('logout', {}),
  recover: (email: string) => requestDemoProfile<{ token?: string }>('recovery', { email }),
  reset: (token: string, newPassword: string) => requestDemoProfile<void>('reset', { token, new_password: newPassword }),
}
