import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useCart } from '../context/CartContext'
import {
  cancelGuestOrder,
  fetchCartSummary,
  fetchGuestOrderTracking,
  submitOrder,
  validateOrderModality,
} from '../services/cartAPI'
import type {
  OrderModality,
  OrderModalityData,
  OrderSummaryResponse,
  OrderTrackingResponse,
} from '../services/cartAPI'
import { formatPrice } from '../services/menu'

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

export default function CartAndTrackingView({ onBackToMenu }: { onBackToMenu: () => void }) {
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

  // Resumen calculado en backend (HU-019) sin setState síncrono en useEffect
  const apiItems = useMemo(() => toApiItems(), [toApiItems])
  const summaryKey = useMemo(
    () => (apiItems.length === 0 ? '' : JSON.stringify({ items: apiItems, modality })),
    [apiItems, modality]
  )
  const [summaryState, setSummaryState] = useState<SummaryState>({
    key: '',
    data: null,
    error: null,
  })

  // Envío (HU-021)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const idempotencyKeyRef = useRef<string | null>(null)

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
    idempotencyKeyRef.current = null
    if (!summaryKey) return
    let cancelled = false
    fetchCartSummary({ items: apiItems, modality })
      .then((res) => {
        if (!cancelled) {
          setSummaryState({ key: summaryKey, data: res, error: null })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSummaryState({
            key: summaryKey,
            data: null,
            error: err instanceof Error ? err.message : 'No se pudo calcular el resumen del pedido.',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [summaryKey, apiItems, modality])

  const loadingSummary = Boolean(summaryKey) && summaryState.key !== summaryKey
  const summary = summaryKey && summaryState.key === summaryKey ? summaryState.data : null
  const summaryError = summaryKey && summaryState.key === summaryKey ? summaryState.error : null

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

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault()
    if (items.length === 0) return

    setSubmitting(true)
    setSubmitError(null)

    const cleanName = customerName.trim()
    const cleanPhone = customerPhone.trim()
    const modalityData: OrderModalityData =
      modality === 'pickup'
        ? { modality: 'pickup', name: cleanName, phone: cleanPhone }
        : { modality: 'dine_in', name: cleanName }

    try {
      await validateOrderModality(modalityData)

      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `mitbol-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }

      const created = await submitOrder(
        {
          cart: { items: apiItems },
          data: modalityData,
        },
        idempotencyKeyRef.current
      )

      idempotencyKeyRef.current = null
      clearCart()
      setCustomerName('')
      setCustomerPhone('')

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
      setSubmitError(err instanceof Error ? err.message : 'No se pudo enviar tu solicitud de pedido.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCancelOrder = async () => {
    if (!trackingData) return
    const confirmed = window.confirm(
      '¿Seguro que deseas cancelar esta solicitud pendiente? Esta acción no se puede deshacer.'
    )
    if (!confirmed) return

    setCancelling(true)
    setCancelFeedback(null)
    try {
      const res = await cancelGuestOrder(trackingData.order_id, activeSavedOrder?.token)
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

  const canCancel = trackingData?.status === 'Solicitud recibida'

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
                  <li key={item.lineKey} className="cart-item-row">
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
                        onClick={() => updateQuantity(item.lineKey, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span className="cart-qty-value">{item.quantity}</span>
                      <button
                        type="button"
                        className="btn-outlined btn-sm"
                        aria-label={`Aumentar cantidad de ${item.productName}`}
                        onClick={() => updateQuantity(item.lineKey, item.quantity + 1)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="btn-inverted btn-sm"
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
                  onClick={() => setModality('dine_in')}
                >
                  <span className="variant-option-name">Consumo local</span>
                  <small className="muted">En el restaurante</small>
                </button>
                <button
                  type="button"
                  className={`variant-option ${modality === 'pickup' ? 'selected' : ''}`}
                  aria-pressed={modality === 'pickup'}
                  onClick={() => setModality('pickup')}
                >
                  <span className="variant-option-name">Para recoger</span>
                  <small className="muted">Pasa por tu pedido</small>
                </button>
              </div>

              <div className="cart-form-fields">
                <label className="form-field">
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
                  <label className="form-field">
                    <span>Teléfono de contacto (7 a 15 dígitos)</span>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Ej. 9211234567"
                    />
                  </label>
                )}
              </div>

              <div className="cart-summary-box">
                <h3>Resumen calculado</h3>
                {loadingSummary ? (
                  <p className="muted">Validando precios y disponibilidad…</p>
                ) : summaryError ? (
                  <div className="notice error" role="alert">
                    <p>{summaryError}</p>
                  </div>
                ) : summary ? (
                  <div className="summary-totals">
                    <div className="summary-line">
                      <span>Subtotal</span>
                      <strong>{formatPrice(summary.subtotal, summary.currency)}</strong>
                    </div>
                    {Number(summary.discount_total) > 0 && (
                      <div className="summary-line">
                        <span>Descuentos</span>
                        <strong>− {formatPrice(summary.discount_total, summary.currency)}</strong>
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
                disabled={submitting || loadingSummary || Boolean(summaryError) || !summary}
              >
                {submitting ? 'Enviando solicitud…' : 'Enviar solicitud de pedido'}
              </button>
            </form>
          </div>
        )
      ) : (
        <div className="tracking-layout">
          {guestOrders.length === 0 ? (
            <div className="notice">
              <p>Aún no has enviado solicitudes de pedido desde este navegador.</p>
              <button type="button" className="btn-primary" onClick={onBackToMenu}>
                Ir al menú
              </button>
            </div>
          ) : (
            <>
              <div className="catalog-toolbar" role="group" aria-label="Solicitudes recientes">
                {guestOrders.map((order) => (
                  <button
                    key={order.orderId}
                    type="button"
                    className={`catalog-chip ${activeOrderId === order.orderId ? 'active' : ''}`}
                    onClick={() => {
                      setCancelFeedback(null)
                      setActiveOrderId(order.orderId)
                    }}
                  >
                    Folio #{order.orderId.slice(0, 8)} · {order.status}
                  </button>
                ))}
              </div>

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
                        Modalidad: <strong>{trackingData.modality === 'pickup' ? 'Para recoger' : 'Consumo local'}</strong>
                      </p>
                    </div>
                    <p className="price detail-price">
                      {formatPrice(trackingData.total, trackingData.currency)}
                    </p>
                  </div>

                  <ul className="cart-items-list" style={{ marginTop: '1rem' }}>
                    {trackingData.items.map((line, idx) => (
                      <li key={`${line.selection.product_variant_id}-${idx}`} className="cart-item-row">
                        <div className="cart-item-info">
                          <strong>
                            {line.quantity} × {line.selection.product_name} ({line.selection.variant_name})
                          </strong>
                          {line.selection.complements.length > 0 && (
                            <small className="cart-item-complements">
                              Extras: {line.selection.complements.map((c) => c.name).join(', ')}
                            </small>
                          )}
                        </div>
                        <strong>{formatPrice(line.subtotal, trackingData.currency)}</strong>
                      </li>
                    ))}
                  </ul>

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
            </>
          )}
        </div>
      )}
    </section>
  )
}