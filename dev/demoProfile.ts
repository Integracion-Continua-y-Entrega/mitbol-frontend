import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const demoUser = {
  account_id: 0,
  person_id: 0,
  name: 'Cliente de prueba',
  email: 'cliente@mitbol.example.test',
  roles: [],
  permissions: [],
}

interface DemoAccount {
  user: typeof demoUser
  passwordHash: string
  phone?: string
  recovery?: { token: string; expires: number }
}

const cookieName = 'mitbol_demo_session'
const cookieScope = '/__mitbol_demo/account'
const clearCookie = `${cookieName}=; Path=${cookieScope}; HttpOnly; SameSite=Strict; Max-Age=0`
const oneDay = 86_400_000
const conditions = {
  scope: 'order', minimum_subtotal: '120.00', minimum_quantity: null,
  modalities: ['dine_in', 'pickup'], product_ids: null, include_complements: null, compatible_discount_ids: null,
}
const nextGoal = {
  goal_id: 'demo-verde', level_name: 'Verde', required_visits: 5,
  reward_name: '15% en tu siguiente pedido', reward_description: null, valid_days: 14, conditions,
}

function loyaltyProgress(accountId: number) {
  const seeded = accountId === demoUser.account_id
  return {
    total_visits: seeded ? 3 : 0,
    current_level: seeded ? { goal_id: 'demo-semilla', level_name: 'Semilla', required_visits: 3 } : null,
    next_goal: seeded ? { ...nextGoal, remaining_visits: 2 } : {
      ...nextGoal, goal_id: 'demo-semilla', level_name: 'Semilla', required_visits: 3, remaining_visits: 3,
      reward_name: 'Cupón de bienvenida',
    },
    pending_goals: [],
  }
}

function loyaltyCoupons(now: number) {
  const date = (days: number) => new Date(now + days * oneDay).toISOString()
  const welcome = {
    customer_coupon_id: 1, name: 'Cupón de bienvenida', description: 'Beneficio por alcanzar el rango Semilla.',
    display_status: 'available', source: 'loyalty_reward', conditions, conditions_status: 'defined',
    discount_type: 'FIXED_PERCENT', discount_value: '10', starts_at: date(-3), expires_at: date(11),
    loyalty_reward: { required_visits: 3, awarded_at: date(-3) },
  }
  return [welcome, {
    ...welcome, customer_coupon_id: 2, name: 'Promoción de temporada', description: 'Descuento para tu siguiente pedido.',
    source: 'coupon', loyalty_reward: null, display_status: 'scheduled',
    discount_type: 'FIXED_AMOUNT', discount_value: '30.00', starts_at: date(2), expires_at: date(9),
  }]
}

function reply(response: ServerResponse, status: number, body?: object) {
  response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' })
  response.end(body ? JSON.stringify(body) : undefined)
}

function profile({ user, phone }: DemoAccount) {
  return { account_id: user.account_id, person_id: user.person_id, email: user.email, name: user.name, phone: phone ?? '' }
}

function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}

function matchesPassword(password: unknown, passwordHash: string) {
  if (typeof password !== 'string' || password.length > 2048) return false
  const candidate = hashPassword(password, passwordHash.split(':')[0])
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(passwordHash))
}

function loadAccounts(file: string): Map<string, DemoAccount> {
  let saved: string
  try {
    saved = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return new Map([[demoUser.email, { user: demoUser, passwordHash: hashPassword('Mitbol-Prueba-2026!') }]])
  }
  const accounts: DemoAccount[] = JSON.parse(saved)
  if (!Array.isArray(accounts) || !accounts.some(account => account?.user?.email === demoUser.email)
    || !accounts.every(account => typeof account?.user?.email === 'string'
      && /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(account.passwordHash))) {
    throw new Error('El archivo local de cuentas de prueba no tiene el formato esperado.')
  }
  return new Map(accounts.map(({ user, passwordHash, phone }) => [user.email, { user, passwordHash, phone }]))
}

function saveAccounts(directory: string, file: string, accounts: DemoAccount[]) {
  mkdirSync(directory, { recursive: true })
  const pending = join(directory, `.env.accounts-${randomBytes(8).toString('hex')}.tmp`)
  try {
    writeFileSync(pending, JSON.stringify(accounts.map(({ user, passwordHash, phone }) => ({ user, passwordHash, phone }))), { mode: 0o600, flag: 'wx' })
    renameSync(pending, file)
  } finally {
    rmSync(pending, { force: true })
  }
}

async function readFields(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    size += buffer.length
    if (size > 16_384) throw new Error('Solicitud demasiado grande.')
    chunks.push(buffer)
  }
  const fields: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('Solicitud inválida.')
  return fields as Record<string, unknown>
}

export function demoProfile(): Plugin {
  const coupons = loyaltyCoupons(Date.now())

  return {
    name: 'mitbol-demo-profile',
    apply: 'serve',
    configureServer(server) {
      const directory = join(server.config.root, '.mitbol-demo.local')
      // La regla predeterminada de Vite para .env.* impide servir estos archivos por HTTP.
      const file = join(directory, '.env.accounts')
      const accounts = loadAccounts(file)
      const sessions = new Map<string, DemoAccount>()
      const persist = (next: DemoAccount[], response: ServerResponse) => {
        try {
          saveAccounts(directory, file, next)
          return true
        } catch (error) {
          server.config.logger.error(`No se pudieron guardar las cuentas de prueba: ${String(error)}`)
          reply(response, 503, { detail: 'No se pudo guardar el cambio en la cuenta local. Inténtalo de nuevo.' })
          return false
        }
      }

      server.middlewares.use(cookieScope, async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        const route = url.pathname
        const session = request.headers.cookie?.match(/(?:^|;\s*)mitbol_demo_session=([\w-]+)/)?.[1]
        const signedIn = session ? sessions.get(session) : undefined
        if (request.method === 'GET' && route === '/session') {
          if (session && !signedIn) response.setHeader('Set-Cookie', clearCookie)
          return reply(response, 200, { user: signedIn?.user ?? null })
        }
        if (request.method === 'GET' && route === '/profile') {
          return signedIn ? reply(response, 200, profile(signedIn)) : reply(response, 401, { detail: 'Inicia sesión para consultar tu perfil.' })
        }
        if (request.method === 'GET' && (route === '/loyalty/progress' || route === '/loyalty/wallet')) {
          if (!signedIn) return reply(response, 401, { detail: 'Inicia sesión para consultar tu lealtad.' })
          if (route === '/loyalty/progress') return reply(response, 200, loyaltyProgress(signedIn.user.account_id))
          const limit = Number(url.searchParams.get('limit') ?? '10')
          const offset = Number(url.searchParams.get('offset') ?? '0')
          if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
            return reply(response, 422, { detail: 'Página de beneficios inválida.' })
          }
          const wallet = signedIn.user.account_id === demoUser.account_id ? coupons : []
          return reply(response, 200, { coupons: wallet.slice(offset, offset + limit), has_more: offset + limit < wallet.length })
        }

        const updatingProfile = request.method === 'PATCH' && route === '/profile'
        if (request.method !== 'POST' && !updatingProfile) return reply(response, 404, { detail: 'Ruta de prueba desconocida.' })
        if (request.headers.origin !== `http://${request.headers.host}`) {
          return reply(response, 403, { detail: 'Abre el perfil desde el origen del servidor de desarrollo.' })
        }
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
          return reply(response, 415, { detail: 'Se requiere una solicitud JSON.' })
        }

        let fields
        try {
          fields = await readFields(request)
        } catch {
          return reply(response, 400, { detail: 'Solicitud de prueba inválida.' })
        }
        if (updatingProfile) {
          if (!signedIn) return reply(response, 401, { detail: 'Inicia sesión para editar tu perfil.' })
          const keys = Object.keys(fields)
          if (!keys.length || keys.some(key => key !== 'name' && key !== 'phone')) {
            return reply(response, 422, { detail: 'Solo puedes actualizar tu nombre y teléfono.' })
          }
          const name = typeof fields.name === 'string' ? fields.name.trim() : ''
          const phone = typeof fields.phone === 'string' ? fields.phone.trim().replace(/[ ()-]/g, '') : ''
          if (keys.includes('name') && (!name || Array.from(name).length > 100 || /[\p{C}\p{Z}]/u.test(name.replaceAll(' ', '')))) {
            return reply(response, 422, { detail: 'Ingresa un nombre válido.' })
          }
          if (keys.includes('phone') && !/^\+?[0-9]{7,15}$/.test(phone)) {
            return reply(response, 422, { detail: 'Ingresa un teléfono de 7 a 15 dígitos.' })
          }
          const updated = { ...signedIn, user: { ...signedIn.user, name: name || signedIn.user.name }, phone: phone || signedIn.phone }
          if (!persist(Array.from(accounts.values(), current => current === signedIn ? updated : current), response)) return
          Object.assign(signedIn, updated)
          return reply(response, 200, profile(signedIn))
        }
        const email = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : ''
        const account = accounts.get(email)

        switch (route) {
          case '/loyalty/identification': {
            if (!signedIn) return reply(response, 401, { detail: 'Inicia sesión para generar tu QR.' })
            const now = Date.now()
            return reply(response, 201, {
              qr_payload: `mitbol:demo:loyalty:${randomBytes(32).toString('base64url')}`,
              issued_at: new Date(now).toISOString(),
              expires_at: new Date(now + 300_000).toISOString(),
            })
          }
          case '/register': {
            const name = typeof fields.name === 'string' ? fields.name.trim() : ''
            const phone = typeof fields.phone === 'string' ? fields.phone : ''
            const password = fields.password
            if (!/^[^\s@]+@[^\s@]+\.test$/.test(email) || email.length > 254) {
              return reply(response, 422, { detail: 'Usa un correo de prueba que termine en .test.' })
            }
            if (account) return reply(response, 409, { detail: 'Ya existe una cuenta con ese correo.' })
            if (!name || name.length > 100 || !/^\+?[0-9]{7,15}$/.test(phone)) {
              return reply(response, 422, { detail: 'Ingresa un nombre y un teléfono válidos.' })
            }
            const length = typeof password === 'string' ? Array.from(password).length : 0
            if (typeof password !== 'string' || length < 8 || length > 1024) {
              return reply(response, 422, { detail: 'Revisa la longitud de tu contraseña de prueba.' })
            }
            const id = accounts.size
            const user = { account_id: id, person_id: id, name, email, roles: [], permissions: [] }
            const newAccount = { user, passwordHash: hashPassword(password), phone }
            if (!persist([...accounts.values(), newAccount], response)) return
            accounts.set(email, newAccount)
            return reply(response, 201, { user })
          }
          case '/login': {
            if (!account || !matchesPassword(fields.password, account.passwordHash)) {
              return reply(response, 401, { detail: 'Correo o contraseña de prueba incorrectos.' })
            }
            if (session) sessions.delete(session)
            const token = randomBytes(32).toString('base64url')
            sessions.set(token, account)
            response.setHeader('Set-Cookie', `${cookieName}=${token}; Path=${cookieScope}; HttpOnly; SameSite=Strict`)
            return reply(response, 200, { user: account.user })
          }
          case '/logout':
            if (session) sessions.delete(session)
            response.setHeader('Set-Cookie', clearCookie)
            return reply(response, 204)
          case '/recovery':
            if (!account) return reply(response, 200, {})
            account.recovery = { token: randomBytes(32).toString('base64url'), expires: Date.now() + 30 * 60_000 }
            return reply(response, 200, { token: account.recovery.token })
          case '/reset': {
            const resetAccount = Array.from(accounts.values()).find(candidate =>
              candidate.recovery && fields.token === candidate.recovery.token && Date.now() < candidate.recovery.expires
            )
            if (!resetAccount) {
              return reply(response, 400, { detail: 'El enlace de prueba ya se usó o expiró. Solicita otro.' })
            }
            const nextPassword = fields.new_password
            const length = typeof nextPassword === 'string' ? Array.from(nextPassword).length : 0
            if (typeof nextPassword !== 'string' || length < 8) {
              return reply(response, 422, { detail: 'La contraseña debe tener al menos 8 caracteres.' })
            }
            if (length > 1024) {
              return reply(response, 422, { detail: 'La contraseña ingresada es demasiado larga.' })
            }
            const passwordHash = hashPassword(nextPassword)
            if (!persist(Array.from(accounts.values(), current => current === resetAccount ? { ...current, passwordHash } : current), response)) return
            resetAccount.passwordHash = passwordHash
            resetAccount.recovery = undefined
            for (const [token, signedInAccount] of sessions) {
              if (signedInAccount === resetAccount || token === session) sessions.delete(token)
            }
            response.setHeader('Set-Cookie', clearCookie)
            return reply(response, 204)
          }
          default:
            return reply(response, 404, { detail: 'Ruta de prueba desconocida.' })
        }
      })
    },
  }
}
