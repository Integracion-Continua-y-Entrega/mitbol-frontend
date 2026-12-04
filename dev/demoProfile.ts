import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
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
  password: string
  recovery?: { token: string; expires: number }
}

const cookieName = 'mitbol_demo_session'
const cookieScope = '/__mitbol_demo/account'

function reply(response: ServerResponse, status: number, body?: object) {
  response.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' })
  response.end(body ? JSON.stringify(body) : undefined)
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
  const accounts = new Map<string, DemoAccount>([
    [demoUser.email, { user: demoUser, password: 'Mitbol-Prueba-2026!' }],
  ])
  const sessions = new Map<string, DemoAccount>()

  return {
    name: 'mitbol-demo-profile',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(cookieScope, async (request, response) => {
        const route = request.url?.split('?')[0]
        const session = request.headers.cookie?.match(/(?:^|;\s*)mitbol_demo_session=([\w-]+)/)?.[1]
        if (request.method === 'GET' && route === '/session') {
          return reply(response, 200, { user: (session && sessions.get(session)?.user) || null })
        }

        if (request.method !== 'POST') return reply(response, 404, { detail: 'Ruta de prueba desconocida.' })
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
        const email = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : ''
        const account = accounts.get(email)
        const clearCookie = `${cookieName}=; Path=${cookieScope}; HttpOnly; SameSite=Strict; Max-Age=0`

        switch (route) {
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
            accounts.set(email, { user, password })
            return reply(response, 201, { user })
          }
          case '/login': {
            if (!account || fields.password !== account.password) {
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
            resetAccount.password = nextPassword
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
