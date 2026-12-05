import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { registerCustomer, requestPasswordRecovery } from '../../services/adminApi'
import { BACKEND_URL } from '../../services/config'
import { demoAccount, demoProfileEnabled } from '../../services/demoProfile'
import './account.css'

const recoveryPath = '/recuperar-contrasena'
const recoveryMessage = 'Si tu cuenta está habilitada y el servicio de correo está disponible, recibirás un enlace con las instrucciones.'
const minimumPasswordLength = demoProfileEnabled ? 8 : 15
const passwordGuidance = `La contraseña debe tener al menos ${minimumPasswordLength} caracteres`

function errorMessage(error: unknown) {
  if (
    error instanceof TypeError &&
    import.meta.env.DEV &&
    !demoProfileEnabled &&
    BACKEND_URL.replace(/\/+$/, '') === 'https://mitbol-backend.onrender.com' &&
    window.location.origin !== 'http://localhost:5173'
  ) {
    return 'No pudimos conectar con el servicio de cuentas desde esta dirección. En la computadora donde ejecutas Vite, abre http://localhost:5173 para iniciar sesión o recuperar tu contraseña.'
  }
  if (error instanceof TypeError || !(error instanceof Error)) {
    return 'No pudimos completar la solicitud. Revisa tu conexión e inténtalo de nuevo.'
  }
  return error.message
}

export function AccountLayout({ title, children, backTo = '/', backLabel = 'Volver al menú' }: {
  title: string
  children: ReactNode
  backTo?: string
  backLabel?: string
}) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [title])

  return (
    <main className="account-page">
      <div className="account-content">
        <Link className="account-back" to={backTo}>‹ {backLabel}</Link>
        <section className="account-card" aria-labelledby="account-heading">
          <h1 id="account-heading" ref={heading} tabIndex={-1}>{title}</h1>
          {demoProfileEnabled && <p className="muted">Modo de prueba local. Usa datos y contraseñas de prueba.</p>}
          {children}
        </section>
      </div>
    </main>
  )
}

function AccountAccess() {
  const { login, logout, user, loading } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const showPasswordReset = state?.passwordReset === true
  const registeredEmail = typeof state?.registeredEmail === 'string' ? state.registeredEmail : ''

  useEffect(() => {
    if (!showPasswordReset) return
    const timeout = window.setTimeout(() => navigate('/perfil', { replace: true }), 6000)
    return () => window.clearTimeout(timeout)
  }, [navigate, showPasswordReset])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await login(String(data.get('email')).trim(), String(data.get('password')))
      const returnTo = state?.returnTo
      if (typeof returnTo === 'string' && (returnTo === '/perfil/lealtad' || /^\/perfil\/pedidos(?:\/[a-z0-9-]+)?(?:\?[^#]*)?$/i.test(returnTo))) {
        navigate(returnTo, { replace: true })
      } else if (showPasswordReset || registeredEmail) {
        navigate('/perfil', { replace: true })
      }
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await logout()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountLayout title={user ? 'Mi perfil' : 'Iniciar sesión'}>
      {error && <p className="account-error" role="alert">{error}</p>}
      {user ? (
        <>
          <p className="account-name">{user.name}</p>
          <p className="muted">{user.email}</p>
          <div className="account-actions">
            <Link className="btn-primary" to="/perfil/pedidos">Mis pedidos</Link>
            <Link className="btn-outlined" to="/perfil/lealtad">Mi lealtad</Link>
            <button className="btn-outlined" type="button" onClick={signOut} disabled={busy}>
              {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </button>
          </div>
        </>
      ) : (
        <>
          {showPasswordReset && <p className="account-status account-toast" role="status">Contraseña actualizada. Ya puedes iniciar sesión.</p>}
          {registeredEmail && <p className="account-status" role="status">Tu cuenta se creó correctamente. Ya puedes iniciar sesión.</p>}
          <form className="account-form" onSubmit={signIn}>
            <label>
              Correo electrónico
              <input type="email" name="email" autoComplete="username" maxLength={254} defaultValue={registeredEmail} required />
            </label>
            <label>
              Contraseña
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
            <button className="btn-primary" type="submit" disabled={loading || busy}>
              {busy ? 'Iniciando sesión…' : loading ? 'Verificando sesión…' : 'Iniciar sesión'}
            </button>
          </form>
          <Link className="account-text-link" to={recoveryPath}>¿Olvidaste tu contraseña?</Link>
          <p className="account-register-prompt">
            ¿Aún no tienes cuenta?{' '}
            <Link className="account-text-link" to="/registro" state={{ returnTo: state?.returnTo }}>Regístrate</Link>
          </p>
        </>
      )}
    </AccountLayout>
  )
}

export function CustomerRegistrationPage() {
  const { user, loading } = useAuth()
  const { state } = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/perfil" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    const phone = String(data.get('phone')).trim().replace(/[ ()-]/g, '')
    const email = String(data.get('email')).trim()
    const password = String(data.get('password'))
    const length = Array.from(password).length

    if (!name) {
      setError('Ingresa tu nombre.')
      return
    }
    if (!/^\+?[0-9]{7,15}$/.test(phone)) {
      setError('Ingresa un teléfono de 7 a 15 dígitos, con código de país si corresponde.')
      return
    }
    if (length < minimumPasswordLength) {
      setError(`${passwordGuidance}.`)
      return
    }
    if (length > 1024) {
      setError('La contraseña ingresada es demasiado larga.')
      return
    }
    if (password !== data.get('confirmation')) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setError('')
    setBusy(true)
    try {
      const input = { name, phone, email, password }
      await (demoProfileEnabled ? demoAccount.register(input) : registerCustomer(input))
      navigate('/perfil', { replace: true, state: { registeredEmail: email, returnTo: state?.returnTo } })
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountLayout title="Crear cuenta" backTo="/perfil" backLabel="Volver al inicio de sesión">
      {demoProfileEnabled && <p className="muted">Para la prueba local, usa un correo que termine en .test.</p>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <form className="account-form" onSubmit={submit}>
        <label>
          Nombre
          <input type="text" name="name" autoComplete="name" maxLength={100} required />
        </label>
        <label>
          Teléfono
          <input type="tel" name="phone" autoComplete="tel" required />
        </label>
        <label>
          Correo electrónico
          <input type="email" name="email" autoComplete="email" maxLength={254} required />
        </label>
        <label>
          Contraseña
          <input type="password" name="password" autoComplete="new-password" aria-describedby="registration-password-guidance" required />
        </label>
        <p className="muted account-password-guidance" id="registration-password-guidance">{passwordGuidance}.</p>
        <label>
          Confirmar contraseña
          <input type="password" name="confirmation" autoComplete="new-password" required />
        </label>
        <button className="btn-primary" type="submit" disabled={busy || loading}>
          {busy ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
      </form>
    </AccountLayout>
  )
}

function RecoveryRequest() {
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [demoToken, setDemoToken] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = String(new FormData(event.currentTarget).get('email')).trim()
    setBusy(true)
    setError('')
    try {
      if (demoProfileEnabled) {
        const result = await demoAccount.recover(email)
        if (!result.token) {
          setError('Escribe el correo de la cuenta de prueba para generar el enlace local.')
          return
        }
        setDemoToken(result.token)
      } else {
        await requestPasswordRecovery(email)
      }
      setSent(true)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountLayout title="Recuperar contraseña">
      {sent ? (
        <>
          <p className="account-status" role="status">{demoToken ? 'Se generó el enlace local de recuperación.' : recoveryMessage}</p>
          {demoToken && <Link className="account-text-link" to={`${recoveryPath}#token=${demoToken}`}>Abrir enlace de prueba</Link>}
        </>
      ) : (
        <>
          <p className="muted">Escribe el correo de tu cuenta para solicitar un enlace de recuperación.</p>
          {error && <p className="account-error" role="alert">{error}</p>}
          <form className="account-form" onSubmit={submit}>
            <label>
              Correo electrónico
              <input type="email" name="email" autoComplete="email" maxLength={254} required />
            </label>
            <button className="btn-primary" type="submit" disabled={busy}>
              {busy ? 'Enviando solicitud…' : 'Solicitar enlace'}
            </button>
          </form>
        </>
      )}
      <Link className="account-text-link" to="/perfil">Volver al inicio de sesión</Link>
    </AccountLayout>
  )
}

function PasswordReset({ token }: { token: string }) {
  const { loading, resetPassword } = useAuth()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [completed, setCompleted] = useState(false)
  const validToken = /^[A-Za-z0-9_-]{43}$/.test(token)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password'))
    const length = Array.from(password).length
    if (length < minimumPasswordLength) {
      setError(`${passwordGuidance}.`)
      return
    }
    if (length > 1024) {
      setError('La contraseña ingresada es demasiado larga.')
      return
    }
    if (password !== data.get('confirmation')) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await resetPassword(token, password)
      setCompleted(true)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (completed) return <Navigate to="/perfil" replace state={{ passwordReset: true }} />

  return (
    <AccountLayout title="Restablecer contraseña">
      {validToken ? (
        <>
          <p className="muted" id="password-guidance">{passwordGuidance}.</p>
          {error && <p className="account-error" role="alert">{error}</p>}
          <form className="account-form" onSubmit={submit}>
            <label>
              Nueva contraseña
              <input type="password" name="password" autoComplete="new-password" aria-describedby="password-guidance" required />
            </label>
            <label>
              Confirmar contraseña
              <input type="password" name="confirmation" autoComplete="new-password" required />
            </label>
            <button className="btn-primary" type="submit" disabled={loading || busy}>
              {busy ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </form>
        </>
      ) : <p className="account-error" role="alert">El enlace de recuperación es inválido o está incompleto.</p>}
      <Link className="account-text-link" to={recoveryPath} replace>Solicitar otro enlace</Link>
    </AccountLayout>
  )
}

export default function CustomerAccountPage({ recovery = false }: { recovery?: boolean }) {
  const { hash } = useLocation()

  if (!recovery) return <AccountAccess />
  if (!hash) return <RecoveryRequest />

  return <PasswordReset token={new URLSearchParams(hash.slice(1)).get('token') ?? ''} />
}
