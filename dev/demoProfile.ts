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
  let password = 'Mitbol-Prueba-2026!'
  let recovery: { token: string; expires: number } | undefined
  const sessions = new Set<string>()

  return {
    name: 'mitbol-demo-profile',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(cookieScope, async (request, response) => {
        const route = request.url?.split('?')[0]
        const session = request.headers.cookie?.match(/(?:^|;\s*)mitbol_demo_session=([\w-]+)/)?.[1]
        if (request.method === 'GET' && route === '/session') {
          return reply(response, 200, { user: session && sessions.has(session) ? demoUser : null })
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
        const clearCookie = `${cookieName}=; Path=${cookieScope}; HttpOnly; SameSite=Strict; Max-Age=0`

        switch (route) {
          case '/login': {
            if (email !== demoUser.email || fields.password !== password) {
              return reply(response, 401, { detail: 'Correo o contraseña de prueba incorrectos.' })
            }
            if (session) sessions.delete(session)
            const token = randomBytes(32).toString('base64url')
            sessions.add(token)
            response.setHeader('Set-Cookie', `${cookieName}=${token}; Path=${cookieScope}; HttpOnly; SameSite=Strict`)
            return reply(response, 200, { user: demoUser })
          }
          case '/logout':
            if (session) sessions.delete(session)
            response.setHeader('Set-Cookie', clearCookie)
            return reply(response, 204)
          case '/recovery':
            if (email !== demoUser.email) return reply(response, 200, {})
            recovery = { token: randomBytes(32).toString('base64url'), expires: Date.now() + 30 * 60_000 }
            return reply(response, 200, { token: recovery.token })
          case '/reset': {
            if (!recovery || fields.token !== recovery.token || Date.now() >= recovery.expires) {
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
            password = nextPassword
            recovery = undefined
            sessions.clear()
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
