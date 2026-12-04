import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AuthContext } from './AuthContext'
import {
  fetchCsrfToken,
  fetchCurrentSession,
  loginAccount,
  logoutAdmin,
  resetAccountPassword,
  setCsrfToken,
} from '../services/adminApi'
import type { UserResponse } from '../services/adminApi'
import { demoAccount } from '../services/demoProfile'

export default function AuthProvider({ children, demo = false }: { children: ReactNode; demo?: boolean }) {
  const [user, setUser] = useState<UserResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const refreshSession = useCallback(async () => {
    try {
      const session = await (demo ? demoAccount.session() : fetchCurrentSession())
      setUser(session.user)
      if (!demo) await fetchCsrfToken().catch(() => undefined)
    } catch {
      setUser(null)
      if (!demo) setCsrfToken(null)
    } finally {
      setLoading(false)
    }
  }, [demo])

  useEffect(() => {
    let active = true
    const session = demo ? demoAccount.session() : fetchCurrentSession()
    session
      .then(async (session) => {
        if (!active) return
        setUser(session.user)
        if (!demo) await fetchCsrfToken().catch(() => undefined)
      })
      .catch(() => {
        if (!active) return
        setUser(null)
        if (!demo) setCsrfToken(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [demo])

  const login = async (email: string, password: string) => {
    const res = await (demo ? demoAccount.login(email, password) : loginAccount(email, password))
    setUser(res.user)
  }

  const logout = async () => {
    await (demo ? demoAccount.logout() : logoutAdmin())
    setUser(null)
  }

  const resetPassword = async (token: string, newPassword: string) => {
    await (demo ? demoAccount.reset(token, newPassword) : resetAccountPassword(token, newPassword))
    setUser(null)
  }

  const isAdmin = Boolean(
    user?.roles.some((r) => r.toLowerCase().includes('admin')) ||
    user?.permissions.some((p) => p.toLowerCase().includes('admin'))
  )

  return (
    <AuthContext.Provider value={{
      user, loading, login, logout, resetPassword, refreshSession, isAdmin,
      canAccessAdmin: user?.permissions.includes('catalog:read') ?? false,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
