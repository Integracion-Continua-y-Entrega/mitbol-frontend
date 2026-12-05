import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { demoProfileEnabled } from '../../services/demoProfile'
import { fetchLoyaltyProgress, fetchLoyaltyWallet, issueLoyaltyIdentification } from '../../services/loyaltyApi'
import type { CouponConditions, LoyaltyProgress, LoyaltyWallet, WalletCoupon } from '../../services/loyaltyApi'
import { formatPrice } from '../../services/menu'
import { useRequest } from '../../services/useApi'
import { generateQrMatrix } from '../../utils/qr'
import { AccountLayout } from './CustomerAccountPage'
import './loyalty.css'

const walletPageSize = 25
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

function Conditions({ conditions }: { conditions: CouponConditions | null }) {
  if (!conditions) return <p className="muted">Condiciones por confirmar.</p>
  return (
    <ul className="loyalty-conditions">
      <li>{conditions.scope === 'products' ? 'Aplica a productos seleccionados.' : 'Aplica al subtotal del pedido.'}</li>
      {conditions.minimum_subtotal !== null && <li>Subtotal mínimo de {formatPrice(conditions.minimum_subtotal, 'MXN')}.</li>}
      {conditions.minimum_quantity !== null && <li>Compra mínima de {conditions.minimum_quantity} unidades.</li>}
      {conditions.modalities && (
        <li>Modalidades: {conditions.modalities.map(modality => modality === 'pickup' ? 'Para recoger' : 'Consumo local').join(', ')}.</li>
      )}
      {conditions.include_complements !== null && <li>{conditions.include_complements ? 'Incluye complementos.' : 'Excluye complementos.'}</li>}
      {Boolean(conditions.compatible_discount_ids?.length) && <li>Compatible con descuentos seleccionados.</li>}
    </ul>
  )
}

function Progress({ progress }: { progress: LoyaltyProgress }) {
  const goal = progress.next_goal
  return (
    <>
      <dl className="loyalty-stats">
        <div><dt>Visitas acumuladas</dt><dd>{progress.total_visits}</dd></div>
        <div><dt>Nivel actual</dt><dd>{progress.current_level?.level_name ?? 'Sin nivel todavía'}</dd></div>
      </dl>
      {goal ? (
        <div className="loyalty-goal">
          <h3>Siguiente meta · {goal.level_name}</h3>
          <progress max={goal.required_visits} value={Math.min(progress.total_visits, goal.required_visits)} aria-label="Avance hacia la siguiente meta" />
          <p>Te {goal.remaining_visits === 1 ? 'falta 1 visita' : `faltan ${goal.remaining_visits} visitas`} para esta meta.</p>
          <p><strong>{goal.reward_name}</strong></p>
          {goal.reward_description && <p>{goal.reward_description}</p>}
          <p className="muted">Vigencia de la recompensa: {goal.valid_days} {goal.valid_days === 1 ? 'día' : 'días'}.</p>
          <Conditions conditions={goal.conditions} />
        </div>
      ) : <p className="muted">No hay una siguiente meta disponible en este momento.</p>}
    </>
  )
}

function WalletCard({ coupon }: { coupon: WalletCoupon }) {
  const amount = coupon.discount_value
  const discount = amount && (coupon.discount_type === 'FIXED_PERCENT' ? `${amount}% de descuento`
    : coupon.discount_type === 'FIXED_AMOUNT' ? `${formatPrice(amount, 'MXN')} de descuento` : null)
  return (
    <article className="loyalty-coupon">
      <div className="loyalty-coupon-header">
        <h3>{coupon.name}</h3>
        <span className={`loyalty-status loyalty-status-${coupon.display_status}`}>{walletStatus[coupon.display_status]}</span>
      </div>
      {coupon.source === 'loyalty_reward' && <p className="eyebrow">Recompensa por visitas</p>}
      {discount && <p><strong>{discount}</strong></p>}
      {coupon.description && <p>{coupon.description}</p>}
      <p className="muted">
        Vigencia: <time dateTime={coupon.starts_at}>{dateFormat.format(new Date(coupon.starts_at))}</time>
        {' al '}<time dateTime={coupon.expires_at}>{dateFormat.format(new Date(coupon.expires_at))}</time>
      </p>
      <Conditions conditions={coupon.conditions_status === 'defined' ? coupon.conditions : null} />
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
    <section className="loyalty-section" aria-labelledby="loyalty-qr-heading">
      <h2 id="loyalty-qr-heading">Identificación para registrar tu visita</h2>
      <p className="muted">Muestra el QR al personal cuando visites el restaurante.</p>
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

  return (
    <div className="loyalty-dashboard">
      <PersonalQr visits={visits} refresh={refresh} refreshing={refreshing} loadingVisits={visits === null && progress.status === 'loading'} />
      <section className="loyalty-section" aria-labelledby="loyalty-progress-heading">
        <h2 id="loyalty-progress-heading">Mi progreso</h2>
        {currentProgress && <Progress progress={currentProgress} />}
        {progress.status === 'loading' && !currentProgress && <p role="status">Consultando tu progreso…</p>}
        {progress.status === 'error' && <p className="account-error" role="alert">{progress.message}</p>}
      </section>
      <section className="loyalty-section" aria-labelledby="loyalty-wallet-heading">
        <h2 id="loyalty-wallet-heading">Billetera digital</h2>
        {wallet.status === 'loading' && !currentWallet && <p role="status">Consultando tus beneficios…</p>}
        {wallet.status === 'error' && <p className="account-error" role="alert">{wallet.message}</p>}
        {currentWallet && (
          <>
            {currentWallet.coupons.length === 0 && <p className="muted">{offset > 0 ? 'No hay beneficios en esta página.' : 'Todavía no tienes beneficios en tu billetera.'}</p>}
            <ul className="loyalty-wallet">
              {currentWallet.coupons.map(coupon => <li key={coupon.customer_coupon_id}><WalletCard coupon={coupon} /></li>)}
            </ul>
          </>
        )}
        {(offset > 0 || currentWallet?.has_more) && (
          <div className="account-actions">
            {offset > 0 && <button className="btn-outlined" type="button" onClick={() => setOffset(offset - walletPageSize)}>Anterior</button>}
            {currentWallet?.has_more && <button className="btn-outlined" type="button" onClick={() => setOffset(offset + walletPageSize)}>Siguiente</button>}
          </div>
        )}
      </section>
      <div className="account-actions">
        <button className="btn-primary" type="button" onClick={refresh} disabled={refreshing}>Actualizar lealtad</button>
      </div>
    </div>
  )
}

export default function CustomerLoyaltyPage() {
  const { user, loading } = useAuth()
  return (
    <AccountLayout title="Mi lealtad">
      {loading ? <p role="status">Verificando sesión…</p> : !user ? (
        <>
          <p>Inicia sesión para ver tus visitas, tu código QR y tus recompensas.</p>
          <Link className="btn-primary" to="/perfil" state={{ returnTo: '/perfil/lealtad' }}>Iniciar sesión</Link>
        </>
      ) : demoProfileEnabled ? (
        <p>Inicia sesión con una cuenta del backend para consultar tus visitas y recompensas.</p>
      ) : <LoyaltyDashboard key={user.account_id} />}
    </AccountLayout>
  )
}
