import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import {
  cancelGuestOrder,
  createOrderIdempotencyKey,
  fetchCartSummary,
  fetchGuestOrderTracking,
  submitOrder,
  validateOrderModality,
} from '../services/cartApi'
import type {
  OrderModality,
  OrderModalityData,
  OrderSummaryResponse,
  OrderTrackingResponse,
} from '../services/cartApi'
import { formatPrice } from '../services/menu'
import { demoProfileEnabled } from '../services/demoProfile'
import { couponErrorMessage, quotePersonalCoupon } from '../services/couponApi'
import type { PersonalCoupon } from '../services/couponApi'
import CartCouponPicker from './CartCouponPicker'
import OrderItems from './OrderItems'

type SubTab = 'cart' | 'tracking'

interface SummaryState {
  key: string
  data: OrderSummaryResponse | null
  error: string | null
}

interface TrackingState {
  orderId: string | null
  data: OrderTrackingResponse | null
  error: string | null
}

function getRejectionReason(tracking: OrderTrackingResponse | null): string | null {
  if (!tracking) return null
  if (tracking.rejection_reason?.trim()) return tracking.rejection_reason.trim()
  if (tracking.reason?.trim()) return tracking.reason.trim()
  const rejectedEntry = [...(tracking.history ?? [])]
    .reverse()
    .find((entry) => entry.status === 'Rechazado' && entry.reason?.trim())
  return rejectedEntry?.reason?.trim() ?? null
}

function getStatusPillClass(status: string): string {
  switch (status) {
    case 'Solicitud recibida':
      return 'guest-status-badge status-pending'
    case 'Confirmado':
    case 'En preparación':
    case 'Listo para recoger':
      return 'guest-status-badge status-active'
    case 'Servido':
    case 'Entregado':
    case 'Completado':
      return 'guest-status-badge status-done'
    case 'Rechazado':
      return 'guest-status-badge status-rejected'
    case 'Cancelado':
      return 'guest-status-badge status-cancelled'
    default:
      return 'guest-status-badge'
  }
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return iso
  }
}

function formatSubmitErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'No se pudo enviar tu solicitud de pedido.'
  if (/match pattern|phone/i.test(raw)) {
    return 'Solo ingresa números en el campo de teléfono (de 7 a 15 dígitos).'
  }
  return raw
}

export default function CartAndTrackingView({ onBackToMenu }: { onBackToMenu: () => void }) {
  const navigate = useNavigate()
  const { user, loading: loadingAccount } = useAuth()
  const accountId = demoProfileEnabled ? undefined : user?.account_id
  const {
    items,
    guestOrders,
    updateQuantity,
    removeItem,
    clearCart,
    toApiItems,
    saveGuestOrder,
    updateGuestOrderStatus,
  } = useCart()

  const [subTab, setSubTab] = useState<SubTab>(
    items.length > 0 ? 'cart' : guestOrders.length > 0 ? 'tracking' : 'cart'
  )

  // Modalidad y datos (HU-018)
  const [modality, setModality] = useState<OrderModality>('dine_in')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [phoneError, setPhoneError] = useState<string | null>(null)

  // Resumen calculado en backend (HU-019)
  const apiItems = useMemo(() => toApiItems(), [toApiItems])
  const [couponSelection, setCouponSelection] = useState<{ accountId: number; coupon: PersonalCoupon } | null>(null)
  if (couponSelection && couponSelection.accountId !== accountId) setCouponSelection(null)
  const selectedCoupon = couponSelection?.accountId === accountId ? couponSelection?.coupon : undefined
  const couponId = selectedCoupon?.customer_coupon_id
  const [summaryAttempt, setSummaryAttempt] = useState(0)
  const summaryKey = useMemo(
    () => (apiItems.length === 0 ? '' : JSON.stringify([apiItems, modality, accountId, couponId, summaryAttempt])),
    [apiItems, modality, accountId, couponId, summaryAttempt]
  )
  const [summaryState, setSummaryState] = useState<SummaryState>({
    key: '',
    data: null,
    error: null,
  })

  // Envío (HU-021)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const orderAttempt = useRef<{ payload: string; key: string } | null>(null)

  // Seguimiento y cancelación (HU-022 y HU-023)
  const [activeOrderId, setActiveOrderId] = useState<string | null>(guestOrders[0]?.orderId ?? null)
  const [trackingState, setTrackingState] = useState<TrackingState>({
    orderId: null,
    data: null,
    error: null,
  })
  const [manualRefreshing, setManualRefreshing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null)

  useEffect(() => {
    if (!summaryKey) return
    const controller = new AbortController()
    const quote = couponId === undefined
      ? fetchCartSummary({ items: apiItems, modality }, controller.signal)
      : quotePersonalCoupon(couponId, apiItems, modality, controller.signal)
    quote
      .then((res) => {
        if (!controller.signal.aborted) {
          setSummaryState({ key: summaryKey, data: res, error: null })
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setSummaryState({
            key: summaryKey,
            data: null,
            error: err instanceof Error && !(err instanceof TypeError)
              ? err.message
              : 'Se perdió la conexión al calcular el resumen. Inténtalo de nuevo.',
          })
        }
      })
    return () => {
      controller.abort()
    }
  }, [summaryKey, apiItems, modality, couponId])

  const loadingSummary = Boolean(summaryKey) && summaryState.key !== summaryKey
  const summary = summaryKey && summaryState.key === summaryKey ? summaryState.data : null
  const summaryError = summaryKey && summaryState.key === summaryKey ? summaryState.error : null
  const appliedCoupon = summary?.coupon?.eligible && summary.coupon.selected_coupon_id === couponId ? summary.coupon : null
  const invalidCoupon = couponId !== undefined && Boolean(summary) && !appliedCoupon

  function chooseCoupon(coupon: PersonalCoupon | null) {
    setCouponSelection(coupon && accountId !== undefined ? { accountId, coupon } : null)
    setSubmitError(null)
  }

  const activeSavedOrder = guestOrders.find((o) => o.orderId === activeOrderId) ?? null
  const activeOrderToken = activeSavedOrder?.token ?? null

  useEffect(() => {
    if (subTab !== 'tracking' || !activeOrderId || !activeOrderToken) return
    let cancelled = false
    fetchGuestOrderTracking(activeOrderId, activeOrderToken)
      .then((res) => {
        if (cancelled) return
        setTrackingState({ orderId: activeOrderId, data: res, error: null })
        updateGuestOrderStatus(activeOrderId, res.status)
      })
      .catch((err) => {
        if (cancelled) return
        setTrackingState({
          orderId: activeOrderId,
          data: null,
          error: err instanceof Error ? err.message : 'No se pudo consultar el seguimiento del pedido.',
        })
      })
    return () => {
      cancelled = true
    }
  }, [subTab, activeOrderId, activeOrderToken, updateGuestOrderStatus])

  const loadingTracking =
    manualRefreshing ||
    (subTab === 'tracking' &&
      Boolean(activeOrderId && activeOrderToken) &&
      trackingState.orderId !== activeOrderId)
  const trackingData = trackingState.orderId === activeOrderId ? trackingState.data : null
  const trackingError = trackingState.orderId === activeOrderId ? trackingState.error : null
  const rejectionReason = getRejectionReason(trackingData)

  const handleManualRefreshTracking = async () => {
    if (!activeSavedOrder) return
    setManualRefreshing(true)
    setCancelFeedback(null)
    try {
      const res = await fetchGuestOrderTracking(activeSavedOrder.orderId, activeSavedOrder.token)
      setTrackingState({ orderId: activeSavedOrder.orderId, data: res, error: null })
      updateGuestOrderStatus(activeSavedOrder.orderId, res.status)
    } catch (err) {
      setTrackingState((prev) => ({
        orderId: activeSavedOrder.orderId,
        data: prev.orderId === activeSavedOrder.orderId ? prev.data : null,
        error: err instanceof Error ? err.message : 'No se pudo consultar el seguimiento del pedido.',
      }))
    } finally {
      setManualRefreshing(false)
    }
  }

  const handlePhoneChange = (value: string) => {
    setCustomerPhone(value)
    if (value && !/^\d+$/.test(value)) {
      setPhoneError('Solo ingresa números en este campo (sin letras, espacios ni guiones).')
    } else {
      setPhoneError(null)
    }
  }

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault()
    if (items.length === 0 || loadingAccount || submitting || !summary || invalidCoupon) return

    const cleanName = customerName.trim()
    const cleanPhone = customerPhone.trim()

    if (modality === 'pickup') {
      if (!/^\d+$/.test(cleanPhone)) {
        const msg = 'Solo ingresa números en el campo de teléfono (sin letras, espacios ni guiones).'
        setPhoneError(msg)
        setSubmitError(msg)
        return
      }
      if (cleanPhone.length < 7 || cleanPhone.length > 15) {
        const msg = 'Ingresa un número de teléfono válido de entre 7 y 15 dígitos.'
        setPhoneError(msg)
        setSubmitError(msg)
        return
      }
    }

    setSubmitting(true)
    setSubmitError(null)
    setPhoneError(null)

    const modalityData: OrderModalityData =
      modality === 'pickup'
        ? { modality: 'pickup', name: cleanName, phone: cleanPhone }
        : { modality: 'dine_in', name: cleanName }

    try {
      await validateOrderModality(modalityData)

      const input = { cart: { items: apiItems }, data: modalityData, ...(appliedCoupon && { customer_coupon_id: couponId }) }
      const payload = JSON.stringify([accountId ?? null, input])
      if (orderAttempt.current?.payload !== payload) {
        orderAttempt.current = { payload, key: createOrderIdempotencyKey() }
      }

      const created = await submitOrder(input, orderAttempt.current.key, accountId)

      orderAttempt.current = null
      setCouponSelection(null)
      clearCart()
      setCustomerName('')
      setCustomerPhone('')

      if (accountId !== undefined && !created.tracking) {
        navigate(`/perfil/pedidos/${encodeURIComponent(created.order_id)}`, { state: { orderSubmitted: true } })
        return
      }

      if (created.tracking?.token) {
        saveGuestOrder({
          orderId: created.order_id,
          token: created.tracking.token,
          createdAt: created.created_at,
          status: created.status,
        })
      }

      setActiveOrderId(created.order_id)
      setTrackingState({
        orderId: created.order_id,
        data: { ...created, modality: created.data.modality },
        error: null,
      })
      setCancelFeedback(null)
      setSubTab('tracking')
    } catch (err) {
      setSubmitError(formatSubmitErrorMessage(err))
      if (couponId !== undefined) setSummaryAttempt(attempt => attempt + 1)
    } finally {
      setSubmitting(false)
    }
  }

  const handleCancelOrder = async () => {
    if (!trackingData || !activeSavedOrder?.token) return
    const confirmed = window.confirm(
      '¿Seguro que deseas cancelar esta solicitud pendiente? Esta acción no se puede deshacer.'
    )
    if (!confirmed) return

    setCancelling(true)
    setCancelFeedback(null)
    try {
      const res = await cancelGuestOrder(trackingData.order_id, activeSavedOrder.token)
      setTrackingState((prev) =>
        prev.data ? { ...prev, data: { ...prev.data, status: res.status }, error: null } : prev
      )
      updateGuestOrderStatus(trackingData.order_id, res.status)
      setCancelFeedback('Tu solicitud fue cancelada correctamente.')
    } catch (err) {
      setTrackingState((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'No se pudo cancelar el pedido.',
      }))
    } finally {
      setCancelling(false)
    }
  }

  const canCancel = Boolean(activeOrderToken) && trackingData?.status === 'Solicitud recibida'

  return (
    <section className="cart-view" aria-labelledby="cart-view-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Pedidos en línea</p>
          <h1 id="cart-view-heading" tabIndex={-1}>
            {subTab === 'cart' ? 'Tu carrito' : 'Seguimiento de pedido'}
          </h1>
        </div>
        <div className="cart-subtabs" role="tablist" aria-label="Secciones de pedido">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'cart'}
            className={`catalog-chip ${subTab === 'cart' ? 'active' : ''}`}
            onClick={() => setSubTab('cart')}
          >
            Carrito ({items.reduce((sum, i) => sum + i.quantity, 0)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'tracking'}
            className={`catalog-chip ${subTab === 'tracking' ? 'active' : ''}`}
            onClick={() => setSubTab('tracking')}
          >
            Mis solicitudes ({guestOrders.length})
          </button>
        </div>
      </div>

      {subTab === 'cart' ? (
        items.length === 0 ? (
          <div className="notice">
            <p>Tu carrito está vacío. Agrega platillos desde el menú para preparar tu solicitud.</p>
            <button type="button" className="btn-primary" onClick={onBackToMenu}>
              Explorar menú
            </button>
          </div>
        ) : (
          <div className="cart-layout">
            <div className="cart-panel">
              <h2>Productos seleccionados</h2>
              <ul className="cart-items-list">
                {items.map((item) => (
                  <li key={item.lineKey} className="cart-item-row cart-item-editable">
                    <div className="cart-item-info">
                      <strong>{item.productName}</strong>
                      <span className="muted">{item.variantName}</span>
                      {item.complements.length > 0 && (
                        <small className="cart-item-complements">
                          Extras: {item.complements.map((c) => c.name).join(', ')}
                        </small>
                      )}
                    </div>
                    <div className="cart-qty-controls">
                      <button
                        type="button"
                        className="btn-outlined btn-sm"
                        aria-label={`Disminuir cantidad de ${item.productName}`}
                        disabled={submitting}
                        onClick={() => updateQuantity(item.lineKey, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span className="cart-qty-value">{item.quantity}</span>
                      <button
                        type="button"
                        className="btn-outlined btn-sm"
                        aria-label={`Aumentar cantidad de ${item.productName}`}
                        disabled={submitting}
                        onClick={() => updateQuantity(item.lineKey, item.quantity + 1)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="btn-inverted btn-sm cart-remove-button"
                        aria-label={`Quitar ${item.productName} del carrito`}
                        disabled={submitting}
                        onClick={() => removeItem(item.lineKey)}
                      >
                        Quitar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <form className="cart-panel" onSubmit={handleSubmitOrder}>
              <h2>Modalidad y datos</h2>
              <div className="modality-selector" role="radiogroup" aria-label="Modalidad de consumo">
                <button
                  type="button"
                  className={`variant-option ${modality === 'dine_in' ? 'selected' : ''}`}
                  aria-pressed={modality === 'dine_in'}
                  disabled={submitting}
                  onClick={() => {
                    setModality('dine_in')
                    setPhoneError(null)
                    setSubmitError(null)
                  }}
                >
                  <span className="variant-option-name">Consumo local</span>
                  <small className="muted">En el restaurante</small>
                </button>
                <button
                  type="button"
                  className={`variant-option ${modality === 'pickup' ? 'selected' : ''}`}
                  aria-pressed={modality === 'pickup'}
                  disabled={submitting}
                  onClick={() => {
                    setModality('pickup')
                    setSubmitError(null)
                  }}
                >
                  <span className="variant-option-name">Para recoger</span>
                  <small className="muted">Pasa por tu pedido</small>
                </button>
              </div>

              <div className="cart-form-fields">
                <label className="cart-form-field">
                  <span>{modality === 'dine_in' ? 'Nombre o alias' : 'Nombre completo'}</span>
                  <input
                    type="text"
                    required
                    minLength={1}
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={modality === 'dine_in' ? 'Ej. René' : 'Ej. René Sánchez'}
                  />
                </label>

                {modality === 'pickup' && (
                  <label className="cart-form-field">
                    <span>Teléfono de contacto (7 a 15 dígitos)</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={15}
                      value={customerPhone}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      placeholder="Ej. 9211234567"
                      aria-invalid={Boolean(phoneError)}
                    />
                    {phoneError && (
                      <small className="field-error-text" role="alert">
                        {phoneError}
                      </small>
                    )}
                  </label>
                )}
              </div>

              {accountId !== undefined ? (
                <CartCouponPicker key={accountId} selected={selectedCoupon ?? null} choose={chooseCoupon} disabled={submitting}
                  catalog={{ currency: summary?.currency ?? 'MXN', names: new Map(items.map(item => [item.productId, item.productName])) }} />
              ) : !loadingAccount && !user ? (
                <div className="cart-coupons">
                  <p className="muted">Inicia sesión para consultar tus cupones personales.</p>
                  <Link className="btn-outlined" to="/perfil" state={{ returnTo: '/?vista=carrito' }}>Iniciar sesión</Link>
                </div>
              ) : demoProfileEnabled && user ? (
                <p className="muted">Para aplicar cupones en el carrito, usa una cuenta del restaurante.</p>
              ) : null}

              <div className="cart-summary-box" aria-busy={loadingSummary}>
                <h3>Resumen calculado</h3>
                {loadingSummary ? (
                  <p className="muted" role="status">{selectedCoupon ? 'Verificando el cupón y actualizando el total…' : 'Validando precios y disponibilidad…'}</p>
                ) : summaryError ? (
                  <div className="notice error" role="alert">
                    <p>{summaryError}</p>
                    <button type="button" className="btn-outlined" onClick={() => setSummaryAttempt(attempt => attempt + 1)}>
                      Reintentar resumen
                    </button>
                  </div>
                ) : summary ? (
                  <div className="summary-totals">
                    {invalidCoupon && <p className="field-error-text" role="alert">{couponErrorMessage(summary.coupon?.reason)}</p>}
                    <div className="summary-line">
                      <span>Subtotal</span>
                      <strong>{formatPrice(summary.subtotal, summary.currency)}</strong>
                    </div>
                    {Number(summary.discount_total) > 0 && (
                      <div className="summary-line">
                        <span>Descuentos{appliedCoupon ? ' totales' : ''}</span>
                        <strong>− {formatPrice(summary.discount_total, summary.currency)}</strong>
                      </div>
                    )}
                    {appliedCoupon?.benefit_amount && (
                      <div className="summary-line cart-coupon-benefit">
                        <span>Incluye el cupón {selectedCoupon?.name}</span>
                        <strong>− {formatPrice(appliedCoupon.benefit_amount, summary.currency)}</strong>
                      </div>
                    )}
                    <div className="summary-line total-line">
                      <span>Total estimado</span>
                      <strong>{formatPrice(summary.total, summary.currency)}</strong>
                    </div>
                  </div>
                ) : null}
              </div>

              {submitError && (
                <div className="notice error" role="alert">
                  <p>{submitError}</p>
                </div>
              )}

              <p className="muted" style={{ fontSize: '0.85rem' }}>
                Al enviar tu solicitud, quedará en estado <strong>Solicitud recibida</strong> hasta que el restaurante la confirme.
              </p>

              <button
                type="submit"
                className="btn-primary cart-submit-btn"
                disabled={loadingAccount || submitting || loadingSummary || Boolean(summaryError) || !summary || invalidCoupon}
              >
                {submitting ? 'Enviando solicitud…' : 'Enviar solicitud de pedido'}
              </button>
            </form>
          </div>
        )
      ) : (
        <div className="tracking-layout">
          {accountId !== undefined && <Link className="btn-outlined" to="/perfil/pedidos">Ver pedidos de mi cuenta</Link>}
          {guestOrders.length === 0 ? (
            <div className="notice">
              <p>Aún no has enviado solicitudes de pedido desde este navegador.</p>
              <button type="button" className="btn-primary" onClick={onBackToMenu}>
                Ir al menú
              </button>
            </div>
          ) : (
            <div className="tracking-master-detail">
              <aside className="guest-orders-sidebar" aria-label="Solicitudes recientes">
                <h2 className="guest-orders-title">Historial ({guestOrders.length})</h2>
                <ul className="guest-orders-list">
                  {guestOrders.map((order) => {
                    const isSelected = activeOrderId === order.orderId
                    return (
                      <li key={order.orderId}>
                        <button
                          type="button"
                          className={`guest-order-list-item ${isSelected ? 'selected' : ''}`}
                          aria-current={isSelected ? 'true' : undefined}
                          onClick={() => {
                            setCancelFeedback(null)
                            setActiveOrderId(order.orderId)
                          }}
                        >
                          <div className="guest-order-list-top">
                            <strong>Folio #{order.orderId.slice(0, 8)}</strong>
                            <span className={getStatusPillClass(order.status)}>{order.status}</span>
                          </div>
                          <small className="muted">{formatShortDate(order.createdAt)}</small>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </aside>

              <div className="tracking-detail-col">
                {loadingTracking && !trackingData && (
                  <div className="notice"><p>Consultando estado actual del pedido…</p></div>
                )}

                {trackingError && (
                  <div className="notice error" role="alert"><p>{trackingError}</p></div>
                )}

                {cancelFeedback && (
                  <div className="notice" role="status"><p>{cancelFeedback}</p></div>
                )}

                {trackingData && (
                  <div className="cart-panel">
                    <div className="detail-title-row">
                      <div>
                        <p className="eyebrow">Folio: {trackingData.order_id}</p>
                        <h2>Estado: {trackingData.status}</h2>
                        <p className="muted">
                          Modalidad:{' '}
                          <strong>
                            {trackingData.modality === 'pickup' ? 'Para recoger' : 'Consumo local'}
                          </strong>
                        </p>
                      </div>
                      <p className="price detail-price">
                        {formatPrice(trackingData.total, trackingData.currency)}
                      </p>
                    </div>

                    {trackingData.status === 'Rechazado' && (
                      <div className="notice error rejection-reason-box" role="status">
                        <p>
                          <strong>Motivo del rechazo:</strong>{' '}
                          {rejectionReason ??
                            'El restaurante no pudo aceptar esta solicitud en este momento.'}
                        </p>
                      </div>
                    )}

                    <OrderItems items={trackingData.items} currency={trackingData.currency} />

                    <div className="tracking-actions">
                      {activeSavedOrder && (
                        <button
                          type="button"
                          className="btn-outlined"
                          disabled={loadingTracking}
                          onClick={() => void handleManualRefreshTracking()}
                        >
                          {loadingTracking ? 'Actualizando…' : '↻ Actualizar estado'}
                        </button>
                      )}

                      {canCancel && (
                        <button
                          type="button"
                          className="btn-inverted"
                          disabled={cancelling}
                          onClick={() => void handleCancelOrder()}
                        >
                          {cancelling ? 'Cancelando…' : 'Cancelar solicitud'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
