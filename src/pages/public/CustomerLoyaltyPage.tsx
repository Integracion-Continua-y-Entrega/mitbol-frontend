import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { demoProfileEnabled } from '../../services/demoProfile'
import { fetchLoyaltyMenu, fetchLoyaltyProgress, fetchLoyaltyWallet, issueLoyaltyIdentification } from '../../services/loyaltyApi'
import type { CouponConditions, LoyaltyGoal, LoyaltyProgress, LoyaltyWallet, WalletCoupon } from '../../services/loyaltyApi'
import { formatPrice } from '../../services/menu'
import { useRequest } from '../../services/useApi'
import { generateQrMatrix } from '../../utils/qr'
import { PublicMenuHeader, PublicMenuNav } from './PublicMenuNavigation'
import './loyalty.css'

const walletPageSize = 10
const dateFormat = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeZone: 'America/Mexico_City',
})
const walletStatus: Record<WalletCoupon['display_status'], string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  redeemed: 'Canjeado',
  expired: 'Expirado',
  scheduled: 'Programado',
}

type BenefitCatalog = { names: ReadonlyMap<number, string>; currency: string }

function visitCount(count: number) {
  return `${count} ${count === 1 ? 'visita' : 'visitas'}`
}

function Conditions({ conditions, catalog }: { conditions: CouponConditions | null; catalog: BenefitCatalog }) {
  if (!conditions) return <p className="muted">Condiciones de uso por confirmar.</p>
  const productIds = conditions.product_ids ?? []
  const names = productIds.map(id => catalog.names.get(id)).filter(name => name !== undefined)
  return (
    <details className="loyalty-details">
      <summary>Condiciones de uso</summary>
      <ul className="loyalty-conditions">
        {conditions.scope === 'order' && <li>Aplica al subtotal del pedido.</li>}
        {conditions.scope === 'products' && names.length > 0 && <li>Productos elegibles: {names.join(', ')}.</li>}
        {conditions.scope === 'products' && (names.length === 0 || names.length < productIds.length) && (
          <li>{names.length > 0 ? 'Consulta al personal por los demás productos elegibles.' : 'Consulta al personal por los productos elegibles.'}</li>
        )}
        {conditions.minimum_subtotal !== null && <li>Subtotal mínimo de {formatPrice(conditions.minimum_subtotal, catalog.currency)}.</li>}
        {conditions.minimum_quantity !== null && <li>Compra mínima de {conditions.minimum_quantity} {conditions.minimum_quantity === 1 ? 'unidad' : 'unidades'}.</li>}
        {conditions.modalities && (
          <li>Modalidades: {conditions.modalities.map(modality => modality === 'pickup' ? 'Para recoger' : 'Consumo local').join(', ')}.</li>
        )}
        {conditions.include_complements !== null && <li>{conditions.include_complements ? 'Incluye complementos.' : 'Excluye complementos.'}</li>}
        {Boolean(conditions.compatible_discount_ids?.length) && <li>Compatible con descuentos seleccionados.</li>}
      </ul>
    </details>
  )
}

function GoalBenefit({ goal, catalog }: { goal: LoyaltyGoal; catalog: BenefitCatalog }) {
  return (
    <>
      <p><strong>{goal.reward_name}</strong></p>
      {goal.reward_description && <p>{goal.reward_description}</p>}
      <p className="muted">Vigencia de la recompensa: {goal.valid_days} {goal.valid_days === 1 ? 'día' : 'días'}.</p>
      <Conditions conditions={goal.conditions} catalog={catalog} />
    </>
  )
}

function Progress({ progress, catalog }: { progress: LoyaltyProgress; catalog: BenefitCatalog }) {
  const goal = progress.next_goal
  const current = progress.current_level
  const pending = progress.pending_goals ?? []
  return (
    <>
      <dl className="loyalty-stats">
        <div><dt>Rango actual</dt><dd>{current?.level_name ?? 'Sin rango todavía'}</dd>
          {current && <dd className="loyalty-rank-threshold">Desde {visitCount(current.required_visits)}</dd>}
        </div>
        <div><dt>Visitas acumuladas</dt><dd>{progress.total_visits}</dd></div>
      </dl>
      {goal ? (
        <div className="loyalty-goal">
          <h3>Siguiente meta · {goal.level_name}</h3>
          <progress max={goal.required_visits} value={Math.min(progress.total_visits, goal.required_visits)} aria-label="Avance hacia la siguiente meta" />
          <p>{progress.total_visits} de {visitCount(goal.required_visits)}. Te {goal.remaining_visits === 1 ? 'falta' : 'faltan'} {visitCount(goal.remaining_visits)}.</p>
          <GoalBenefit goal={goal} catalog={catalog} />
        </div>
      ) : <p className="muted">No hay una siguiente meta disponible en este momento.</p>}
      {pending.length > 0 && (
        <div className="loyalty-pending">
          <h3>Recompensas pendientes de emisión</h3>
          <p className="muted">Aparecerán en tu billetera cuando se emitan.</p>
          <ul className="loyalty-wallet">
            {pending.map(item => (
              <li className="loyalty-goal" key={item.goal_id}>
                <p>{item.level_name} · Meta de {visitCount(item.required_visits)} alcanzada</p>
                <GoalBenefit goal={item} catalog={catalog} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function WalletCard({ coupon, catalog }: { coupon: WalletCoupon; catalog: BenefitCatalog }) {
  const amount = coupon.discount_value
  const type = coupon.discount_type
  const discount = amount && Number(amount) > 0 && (
    (type === 'FIXED_PERCENT' || type === 'VARIABLE_PERCENT') && Number(amount) <= 100 ? `${amount}% de descuento`
      : type === 'FIXED_AMOUNT' || type === 'VARIABLE_AMOUNT' ? `${formatPrice(amount, catalog.currency)} de descuento` : null
  )
  const reward = coupon.loyalty_reward
  return (
    <article className="loyalty-coupon">
      <div className="loyalty-coupon-header">
        <div>
          <p className="loyalty-benefit-type">{coupon.source === 'loyalty_reward' ? 'Recompensa por visitas' : 'Cupón personal'}</p>
          <h3>{coupon.name}</h3>
        </div>
        <span className={`loyalty-status loyalty-status-${coupon.display_status}`}>{walletStatus[coupon.display_status]}</span>
      </div>
      {discount && <p className="loyalty-discount">{discount}</p>}
      {coupon.description && <p>{coupon.description}</p>}
      {reward && <p className="muted">Obtenida el <time dateTime={reward.awarded_at}>{dateFormat.format(new Date(reward.awarded_at))}</time> por la meta de {visitCount(reward.required_visits)}.</p>}
      <p className="muted">
        Vigencia: <time dateTime={coupon.starts_at}>{dateFormat.format(new Date(coupon.starts_at))}</time>
        {' al '}<time dateTime={coupon.expires_at}>{dateFormat.format(new Date(coupon.expires_at))}</time>
      </p>
      <Conditions conditions={coupon.conditions_status === 'defined' ? coupon.conditions : null} catalog={catalog} />
    </article>
  )
}

function PersonalQr({ visits, refresh, refreshing, loadingVisits }: {
  visits: number | null
  refresh: () => void
  refreshing: boolean
  loadingVisits: boolean
}) {
  const [issued, setIssued] = useState<{ matrix: boolean[][]; expiresAt: number; previousVisits: number | null }>()
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const visitRecorded = issued?.previousVisits != null && visits !== null && visits > issued.previousVisits
  const active = issued !== undefined && issued.expiresAt > now && !visitRecorded

  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    if (!active) return
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(clock)
  }, [active])

  useEffect(() => {
    if (!active || refreshing) return
    const update = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const polling = window.setInterval(update, 10_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(polling)
      document.removeEventListener('visibilitychange', update)
    }
  }, [active, refresh, refreshing])

  async function issue() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const code = await issueLoyaltyIdentification(controller.signal)
      if (controller.signal.aborted) return
      setIssued(undefined)
      const expiresAt = Date.parse(code.expires_at)
      const issuedAt = Date.parse(code.issued_at)
      if (!Number.isFinite(expiresAt) || !Number.isFinite(issuedAt) || expiresAt <= issuedAt) {
        throw new Error('No se pudo determinar la vigencia del código. Inténtalo de nuevo.')
      }
      setNow(Date.now())
      setIssued({ matrix: generateQrMatrix(code.qr_payload), expiresAt, previousVisits: visits })
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'No se pudo generar tu código QR.')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <section className="loyalty-section loyalty-identification" aria-labelledby="loyalty-qr-heading">
      <h2 id="loyalty-qr-heading">Identificación para registrar tu visita</h2>
      <p className="muted">{demoProfileEnabled ? 'Usa este QR para probar la pantalla en local.' : 'Muestra el QR al personal cuando visites el restaurante.'}</p>
      {issued && active && (
        <div className="loyalty-qr">
          <svg viewBox={`0 0 ${issued.matrix.length + 8} ${issued.matrix.length + 8}`} role="img" aria-label="Tu código QR personal de fidelización">
            <rect width="100%" height="100%" fill="#fff" />
            <path fill="#202119" d={issued.matrix.map((row, y) =>
              row.map((cell, x) => cell ? `M${x + 4} ${y + 4}h1v1h-1z` : '').join('')
            ).join('')} />
          </svg>
          <p className="muted">Vence en {Math.ceil((issued.expiresAt - now) / 1000)} segundos.</p>
        </div>
      )}
      {visitRecorded && <p className="account-status" role="status">Visita registrada. Tu progreso se actualizó.</p>}
      {issued && !active && !visitRecorded && <p className="muted" role="status">El código venció. Puedes generar otro.</p>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <button className="btn-outlined" type="button" onClick={() => void issue()} disabled={busy || loadingVisits}>
        {busy ? 'Generando código…' : active ? 'Renovar QR' : 'Generar mi QR'}
      </button>
    </section>
  )
}

function LoyaltyDashboard() {
  const [offset, setOffset] = useState(0)
  const [lastProgress, setLastProgress] = useState<LoyaltyProgress>()
  const [walletCache, setWalletCache] = useState<{ offset: number; data: LoyaltyWallet }>()
  const { result: progress, retry: retryProgress } = useRequest('/api/auth/loyalty/progress', fetchLoyaltyProgress)
  const { result: wallet, retry: retryWallet } = useRequest(`/api/auth/wallet?limit=${walletPageSize}&offset=${offset}`, fetchLoyaltyWallet)
  const refresh = useCallback(() => {
    retryProgress()
    retryWallet()
  }, [retryProgress, retryWallet])

  if (progress.status === 'success' && progress.data !== lastProgress) {
    if (offset > 0 && lastProgress && progress.data.total_visits > lastProgress.total_visits) setOffset(0)
    setLastProgress(progress.data)
  }
  if (wallet.status === 'success' && (wallet.data !== walletCache?.data || offset !== walletCache?.offset)) {
    setWalletCache({ offset, data: wallet.data })
  }

  const currentProgress = progress.status === 'success' ? progress.data : lastProgress
  const currentWallet = wallet.status === 'success' ? wallet.data : walletCache?.offset === offset ? walletCache.data : undefined
  const visits = currentProgress?.total_visits ?? null
  const refreshing = progress.status === 'loading' || wallet.status === 'loading'
  const lastVisitCount = useRef<number | null>(null)

  useEffect(() => {
    if (visits === null) return
    if (lastVisitCount.current !== null && visits > lastVisitCount.current) retryWallet()
    lastVisitCount.current = visits
  }, [visits, retryWallet])

  const hasProductConditions = Boolean(
    currentProgress?.next_goal?.conditions.product_ids?.length ||
    currentProgress?.pending_goals?.some(goal => goal.conditions.product_ids?.length) ||
    currentWallet?.coupons.some(coupon => coupon.conditions?.product_ids?.length),
  )
  const { result: menu } = useRequest(hasProductConditions ? '/api/menu' : '', fetchLoyaltyMenu)
  const catalog: BenefitCatalog = menu.status === 'success' && menu.data
    ? { currency: menu.data.currency, names: new Map(menu.data.products.map(product => [product.product_id, product.name])) }
    : { currency: 'MXN', names: new Map() }

  return (
    <div className="loyalty-dashboard">
      <section className="loyalty-section loyalty-progress" aria-labelledby="loyalty-progress-heading">
        <div className="loyalty-section-heading">
          <h2 id="loyalty-progress-heading">Mi progreso</h2>
          <button className="btn-outlined" type="button" onClick={refresh} disabled={refreshing}>Actualizar lealtad</button>
        </div>
        {currentProgress && <Progress progress={currentProgress} catalog={catalog} />}
        {progress.status === 'loading' && !currentProgress && <p role="status">Consultando tu progreso…</p>}
        {progress.status === 'error' && <p className="account-error" role="alert">{progress.message}</p>}
      </section>
      <PersonalQr visits={visits} refresh={refresh} refreshing={refreshing} loadingVisits={visits === null && progress.status === 'loading'} />
      <section className="loyalty-section loyalty-benefits" aria-labelledby="loyalty-wallet-heading">
        <h2 id="loyalty-wallet-heading">Cupones y promociones</h2>
        <p>Consulta los cupones y recompensas de tu cuenta. Los descuentos automáticos aplicables se reflejan en el resumen del carrito.</p>
        {wallet.status === 'loading' && !currentWallet && <p role="status">Consultando tus beneficios…</p>}
        {wallet.status === 'error' && <p className="account-error" role="alert">{wallet.message}</p>}
        {currentWallet && (
          <>
            {currentWallet.coupons.length === 0 && <p className="muted">{offset > 0 ? 'No hay beneficios en esta página.' : 'Todavía no tienes beneficios en tu billetera.'}</p>}
            <ul className="loyalty-wallet">
              {currentWallet.coupons.map(coupon => <li key={coupon.customer_coupon_id}><WalletCard coupon={coupon} catalog={catalog} /></li>)}
            </ul>
          </>
        )}
        {(offset > 0 || currentWallet?.has_more) && (
          <div className="loyalty-pagination" role="group" aria-label="Páginas de beneficios">
            {offset > 0 && <button className="btn-outlined" type="button" onClick={() => setOffset(offset - walletPageSize)}>Anterior</button>}
            <p>Página {offset / walletPageSize + 1}</p>
            {currentWallet?.has_more && <button className="btn-outlined" type="button" onClick={() => setOffset(offset + walletPageSize)}>Siguiente</button>}
          </div>
        )}
      </section>
    </div>
  )
}

export default function CustomerLoyaltyPage() {
  const { user, loading } = useAuth()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <div className="connection-page loyalty-page">
      <a className="skip-link" href="#loyalty-heading">Ir al contenido</a>
      <PublicMenuHeader active="loyalty" showProfile={!loading && Boolean(user)} />
      <main className="main-content loyalty-content">
        <div className="section-heading">
          <h1 id="loyalty-heading" ref={heading} tabIndex={-1}>Mi lealtad</h1>
          {!loading && user && demoProfileEnabled && <span className="loyalty-demo-label">Datos de prueba locales</span>}
        </div>
        {loading ? <p role="status">Verificando sesión…</p> : !user ? (
          <div className="loyalty-guest">
            <p>Inicia sesión para ver tus visitas, tu código QR y tus recompensas.</p>
            <Link className="btn-primary" to="/perfil" state={{ returnTo: '/perfil/lealtad' }}>Iniciar sesión</Link>
          </div>
        ) : <LoyaltyDashboard key={user.account_id} />}
      </main>
      <PublicMenuNav active="loyalty" mobile />
    </div>
  )
}
