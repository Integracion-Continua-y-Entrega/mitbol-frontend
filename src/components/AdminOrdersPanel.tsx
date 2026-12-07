import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  fetchAdminOrderDetail,
  fetchAdminOrderPayment,
  fetchAdminOrders,
  rejectAdminOrder,
  transitionAdminOrder,
  verifyAdminOrderPayment,
} from '../services/adminOrdersApi'
import type {
  OrderPaymentResponse,
  OrderTransitionAction,
  PaymentMethod,
  StaffOrderDetail,
  StaffOrderListItem,
} from '../services/adminOrdersApi'
import { formatPrice } from '../services/menu'

const POLLING_INTERVAL_MS = 15_000

const STATUS_FILTERS = [
  { id: 'ALL', label: 'Todos' },
  { id: 'Solicitud recibida', label: 'Pendientes' },
  { id: 'Confirmado', label: 'Confirmados' },
  { id: 'En preparación', label: 'En preparación' },
  { id: 'Listo para recoger', label: 'Listos' },
  { id: 'Servido', label: 'Servidos' },
  { id: 'Entregado', label: 'Entregados' },
  { id: 'Completado', label: 'Completados' },
  { id: 'Rechazado', label: 'Rechazados' },
  { id: 'Cancelado', label: 'Cancelados' },
] as const

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  other: 'Otro',
}

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Solicitud recibida':
      return 'order-status-badge status-pending'
    case 'Confirmado':
    case 'En preparación':
    case 'Listo para recoger':
      return 'order-status-badge status-active'
    case 'Servido':
    case 'Entregado':
    case 'Completado':
      return 'order-status-badge status-done'
    case 'Rechazado':
      return 'order-status-badge status-rejected'
    case 'Cancelado':
      return 'order-status-badge status-cancelled'
    default:
      return 'order-status-badge'
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return iso
  }
}

function formatWaitTime(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins} min ${secs} s` : `${secs} s`
}

interface ListState {
  filter: string
  items: StaffOrderListItem[]
  total: number
  error: string | null
  loaded: boolean
}

interface DetailBundle {
  orderId: string | null
  detail: StaffOrderDetail | null
  payment: OrderPaymentResponse | null
  error: string | null
}

export default function AdminOrdersPanel({ currency = 'MXN' }: { currency?: string }) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [refreshTick, setRefreshTick] = useState(0)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)

  const [listState, setListState] = useState<ListState>({
    filter: 'ALL',
    items: [],
    total: 0,
    error: null,
    loaded: false,
  })

  const [detailBundle, setDetailBundle] = useState<DetailBundle>({
    orderId: null,
    detail: null,
    payment: null,
    error: null,
  })

  // Estados de acciones operativas
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  // Rechazo
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  // Pago verificado 
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [paymentAmountOverride, setPaymentAmountOverride] = useState<string | null>(null)

  // Polling periódico cada 15s 
  useEffect(() => {
    const id = window.setInterval(() => {
      setRefreshTick((t) => t + 1)
    }, POLLING_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [])

  // Cargar listado de pedidos
  useEffect(() => {
    let cancelled = false
    fetchAdminOrders({
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      limit: 50,
      offset: 0,
    })
      .then((res) => {
        if (cancelled) return
        setListState({
          filter: statusFilter,
          items: res.items,
          total: res.total,
          error: null,
          loaded: true,
        })
      })
      .catch((err) => {
        if (cancelled) return
        setListState((prev) => ({
          ...prev,
          filter: statusFilter,
          error: err instanceof Error ? err.message : 'No se pudieron consultar los pedidos.',
          loaded: true,
        }))
      })
    return () => {
      cancelled = true
    }
  }, [statusFilter, refreshTick])

  // Priorizar visualmente "Solicitud recibida" arriba
  const sortedOrders = useMemo(() => {
    return [...listState.items].sort((a, b) => {
      const aPending = a.status === 'Solicitud recibida' ? 0 : 1
      const bPending = b.status === 'Solicitud recibida' ? 0 : 1
      if (aPending !== bPending) return aPending - bPending
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
  }, [listState.items])

  const effectiveSelectedId =
    selectedOrderId && sortedOrders.some((o) => o.order_id === selectedOrderId)
      ? selectedOrderId
      : sortedOrders[0]?.order_id ?? null

  // Cargar detalle + estado de pago del pedido seleccionado
  useEffect(() => {
    if (!effectiveSelectedId) return
    let cancelled = false
    Promise.all([
      fetchAdminOrderDetail(effectiveSelectedId),
      fetchAdminOrderPayment(effectiveSelectedId).catch(() => null),
    ])
      .then(([detail, payment]) => {
        if (cancelled) return
        setDetailBundle({
          orderId: effectiveSelectedId,
          detail,
          payment,
          error: null,
        })
      })
      .catch((err) => {
        if (cancelled) return
        setDetailBundle({
          orderId: effectiveSelectedId,
          detail: null,
          payment: null,
          error: err instanceof Error ? err.message : 'No se pudo cargar el detalle del pedido.',
        })
      })
    return () => {
      cancelled = true
    }
  }, [effectiveSelectedId, refreshTick])

  const loadingList = !listState.loaded || listState.filter !== statusFilter
  const detail = detailBundle.orderId === effectiveSelectedId ? detailBundle.detail : null
  const payment = detailBundle.orderId === effectiveSelectedId ? detailBundle.payment : null
  const detailError = detailBundle.orderId === effectiveSelectedId ? detailBundle.error : null
  const loadingDetail = Boolean(effectiveSelectedId) && detailBundle.orderId !== effectiveSelectedId

  const paymentAmountValue = paymentAmountOverride ?? payment?.total ?? detail?.total ?? ''

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId)
    setShowRejectForm(false)
    setRejectReason('')
    setPaymentAmountOverride(null)
    setActionMessage(null)
  }

  const refreshNow = () => {
    setRefreshTick((t) => t + 1)
  }

  const handleTransition = async (
    action: OrderTransitionAction,
    confirmText: string,
    successLabel: string
  ) => {
    if (!detail) return
    if (!window.confirm(confirmText)) return

    setBusyAction(action)
    setActionMessage(null)
    try {
      const updated = await transitionAdminOrder(detail.order_id, action)
      const refreshedPayment = await fetchAdminOrderPayment(detail.order_id).catch(() => payment)
      setDetailBundle({
        orderId: updated.order_id,
        detail: updated,
        payment: refreshedPayment,
        error: null,
      })
      setShowRejectForm(false)
      setActionMessage({ type: 'ok', text: successLabel })
      refreshNow()
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el estado del pedido.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  const handleRejectSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!detail) return
    const cleanReason = rejectReason.trim()
    if (!cleanReason) {
      setActionMessage({ type: 'error', text: 'Ingresa un motivo para rechazar la solicitud.' })
      return
    }
    if (!window.confirm('¿Confirmas el rechazo de esta solicitud? El cliente podrá ver el estado Rechazado.')) {
      return
    }

    setBusyAction('reject')
    setActionMessage(null)
    try {
      const updated = await rejectAdminOrder(detail.order_id, cleanReason)
      setDetailBundle((prev) => ({
        ...prev,
        orderId: updated.order_id,
        detail: updated,
        error: null,
      }))
      setShowRejectForm(false)
      setRejectReason('')
      setActionMessage({ type: 'ok', text: 'Solicitud rechazada correctamente.' })
      refreshNow()
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo rechazar la solicitud.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  const handleVerifyPayment = async (e: FormEvent) => {
    e.preventDefault()
    if (!detail) return
    const cleanAmount = paymentAmountValue.trim()
    if (!cleanAmount) return

    const confirmed = window.confirm(
      `¿Confirmas haber recibido ${cleanAmount} ${detail.currency} mediante ${PAYMENT_METHOD_LABELS[paymentMethod]}?`
    )
    if (!confirmed) return

    setBusyAction('payment')
    setActionMessage(null)
    try {
      const updatedPayment = await verifyAdminOrderPayment(detail.order_id, {
        amount: cleanAmount,
        method: paymentMethod,
      })
      setDetailBundle((prev) => ({
        ...prev,
        payment: updatedPayment,
      }))
      setPaymentAmountOverride(null)
      setActionMessage({ type: 'ok', text: 'Pago verificado y registrado correctamente.' })
      refreshNow()
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo registrar el pago verificado.',
      })
    } finally {
      setBusyAction(null)
    }
  }

  const pendingCount = listState.items.filter((o) => o.status === 'Solicitud recibida').length

  return (
    <section className="admin-orders-panel" aria-labelledby="admin-orders-heading">
      <div className="admin-orders-header">
        <div>
          <h2 id="admin-orders-heading">Panel operativo de pedidos</h2>
          <p className="muted">
            Actualización automática cada 15 s · {listState.total} registro(s)
            {pendingCount > 0 ? ` · ${pendingCount} pendiente(s) de atención` : ''}
          </p>
        </div>
        <button type="button" className="btn-outlined" onClick={refreshNow}>
          ↻ Actualizar ahora
        </button>
      </div>

      {/* Filtros por estado */}
      <div className="admin-orders-filters" role="group" aria-label="Filtrar pedidos por estado">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`catalog-chip ${statusFilter === f.id ? 'active' : ''}`}
            onClick={() => setStatusFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {listState.error && (
        <div className="notice error" role="alert">
          <p>{listState.error}</p>
        </div>
      )}

      <div className="admin-orders-grid">
        {/* Columna izquierda: listado de solicitudes */}
        <div className="admin-orders-list-col">
          {loadingList && sortedOrders.length === 0 ? (
            <div className="notice"><p>Cargando solicitudes de pedido…</p></div>
          ) : sortedOrders.length === 0 ? (
            <div className="notice"><p>No hay pedidos en esta vista.</p></div>
          ) : (
            <ul className="admin-orders-list">
              {sortedOrders.map((order) => {
                const isSelected = order.order_id === effectiveSelectedId
                const waitLabel = formatWaitTime(order.pending_wait_seconds)
                return (
                  <li key={order.order_id}>
                    <button
                      type="button"
                      className={`admin-order-card ${isSelected ? 'selected' : ''} ${
                        order.needs_attention ? 'needs-attention' : ''
                      }`}
                      onClick={() => handleSelectOrder(order.order_id)}
                    >
                      <div className="admin-order-card-top">
                        <strong>#{order.order_id.slice(0, 8)}</strong>
                        <span className={getStatusBadgeClass(order.status)}>{order.status}</span>
                      </div>
                      <div className="admin-order-card-meta">
                        <span>{order.data.name}</span>
                        <span>{order.data.modality === 'pickup' ? 'Para recoger' : 'Consumo local'}</span>
                      </div>
                      <div className="admin-order-card-bottom">
                        <small className="muted">{formatDateTime(order.created_at)}</small>
                        <strong>{formatPrice(order.total, currency)}</strong>
                      </div>
                      {order.needs_attention && (
                        <small className="attention-tag">
                          ⚠ Espera prolongada{waitLabel ? ` (${waitLabel})` : ''}
                        </small>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Columna derecha: detalle, transiciones y pago */}
        <div className="admin-orders-detail-col">
          {!effectiveSelectedId ? (
            <div className="notice"><p>Selecciona un pedido para ver su detalle y acciones.</p></div>
          ) : loadingDetail && !detail ? (
            <div className="notice"><p>Cargando detalle del pedido…</p></div>
          ) : detailError && !detail ? (
            <div className="notice error" role="alert"><p>{detailError}</p></div>
          ) : detail ? (
            <div className="admin-order-detail-card">
              <div className="admin-order-detail-header">
                <div>
                  <p className="eyebrow">Folio: {detail.order_id}</p>
                  <h3>{detail.data.name}</h3>
                  <p className="muted">
                    Modalidad:{' '}
                    <strong>
                      {detail.data.modality === 'pickup' ? 'Para recoger' : 'Consumo local'}
                    </strong>
                    {detail.data.modality === 'pickup' && ` · Tel: ${detail.data.phone}`}
                  </p>
                  <small className="muted">Recibido: {formatDateTime(detail.created_at)}</small>
                </div>
                <div className="admin-order-badges-stack">
                  <span className={getStatusBadgeClass(detail.status)}>{detail.status}</span>
                  <span
                    className={`payment-status-badge ${
                      payment?.payment_status === 'verified'
                        ? 'paid'
                        : payment?.payment_status === 'not_required'
                          ? 'not-required'
                          : 'unpaid'
                    }`}
                  >
                    {payment?.payment_status === 'verified'
                      ? 'Pago verificado'
                      : payment?.payment_status === 'not_required'
                        ? 'Sin cobro requerido'
                        : 'Pago pendiente'}
                  </span>
                </div>
              </div>

              {actionMessage && (
                <div
                  className={`notice ${actionMessage.type === 'error' ? 'error' : ''}`}
                  role={actionMessage.type === 'error' ? 'alert' : 'status'}
                >
                  <p>{actionMessage.text}</p>
                </div>
              )}

              {/* Productos del pedido */}
              <div className="admin-order-section">
                <h4>Detalle para preparación</h4>
                <ul className="admin-order-items">
                  {detail.items.map((line, idx) => (
                    <li key={`${line.selection.product_variant_id}-${idx}`} className="admin-order-item-row">
                      <div>
                        <strong>
                          {line.quantity} × {line.selection.product_name} ({line.selection.variant_name})
                        </strong>
                        {line.selection.complements.length > 0 && (
                          <div className="muted" style={{ fontSize: '0.85rem' }}>
                            Complementos: {line.selection.complements.map((c) => c.name).join(', ')}
                          </div>
                        )}
                      </div>
                      <strong>{formatPrice(line.subtotal, detail.currency)}</strong>
                    </li>
                  ))}
                </ul>
                <div className="admin-order-totals">
                  <div>
                    <span>Subtotal</span>
                    <span>{formatPrice(detail.subtotal, detail.currency)}</span>
                  </div>
                  {Number(detail.discount_total) > 0 && (
                    <div>
                      <span>Descuentos</span>
                      <span>− {formatPrice(detail.discount_total, detail.currency)}</span>
                    </div>
                  )}
                  <div className="total-row">
                    <strong>Total histórico</strong>
                    <strong>{formatPrice(detail.total, detail.currency)}</strong>
                  </div>
                </div>
              </div>

              {/* Acciones operativas según estado y modalidad */}
              <div className="admin-order-section">
                <h4>Acciones operativas</h4>
                <div className="admin-order-actions">
                  {detail.status === 'Solicitud recibida' && (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleTransition(
                            'accept',
                            `¿Aceptar el pedido #${detail.order_id.slice(0, 8)} de ${detail.data.name}?`,
                            'Pedido aceptado y pasado a Confirmado.'
                          )
                        }
                      >
                        {busyAction === 'accept' ? 'Aceptando…' : 'Aceptar solicitud'}
                      </button>
                      <button
                        type="button"
                        className="btn-inverted"
                        disabled={busyAction !== null}
                        onClick={() => setShowRejectForm((prev) => !prev)}
                      >
                        {showRejectForm ? 'Cerrar rechazo' : 'Rechazar solicitud'}
                      </button>
                    </>
                  )}

                  {detail.status === 'Confirmado' && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleTransition(
                          'prepare',
                          '¿Marcar este pedido como En preparación?',
                          'Pedido actualizado a En preparación.'
                        )
                      }
                    >
                      {busyAction === 'prepare' ? 'Actualizando…' : 'Iniciar preparación'}
                    </button>
                  )}

                  {detail.status === 'En preparación' && detail.data.modality === 'pickup' && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleTransition(
                          'ready',
                          '¿Marcar este pedido como Listo para recoger?',
                          'Pedido marcado como Listo para recoger.'
                        )
                      }
                    >
                      {busyAction === 'ready' ? 'Actualizando…' : 'Marcar Listo para recoger'}
                    </button>
                  )}

                  {detail.status === 'En preparación' && detail.data.modality === 'dine_in' && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleTransition(
                          'serve',
                          '¿Confirmar que el pedido fue Servido al comensal? (Esto no registra el pago).',
                          'Pedido marcado como Servido.'
                        )
                      }
                    >
                      {busyAction === 'serve' ? 'Confirmando…' : 'Marcar como Servido'}
                    </button>
                  )}

                  {detail.status === 'Listo para recoger' && detail.data.modality === 'pickup' && (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleTransition(
                          'deliver',
                          '¿Confirmar que el pedido fue Entregado al cliente? (Esto no registra el pago).',
                          'Pedido marcado como Entregado.'
                        )
                      }
                    >
                      {busyAction === 'deliver' ? 'Confirmando…' : 'Marcar como Entregado'}
                    </button>
                  )}

                  {(detail.status === 'Servido' || detail.status === 'Entregado') && (
                    <button
                      type="button"
                      className="btn-outlined"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleTransition(
                          'complete',
                          '¿Cerrar el ciclo operativo marcando el pedido como Completado? (No marca el pago automáticamente).',
                          'Pedido marcado como Completado.'
                        )
                      }
                    >
                      {busyAction === 'complete' ? 'Cerrando…' : 'Marcar como Completado'}
                    </button>
                  )}

                  {['Completado', 'Rechazado', 'Cancelado'].includes(detail.status) && (
                    <p className="muted">Este pedido ya se encuentra en un estado operativo final.</p>
                  )}
                </div>

                {/* Formulario de rechazo con motivo */}
                {showRejectForm && detail.status === 'Solicitud recibida' && (
                  <form className="reject-order-form" onSubmit={handleRejectSubmit}>
                    <label className="form-field">
                      <span>Motivo del rechazo (obligatorio)</span>
                      <textarea
                        rows={2}
                        required
                        minLength={1}
                        maxLength={500}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Ej. Se agotó un ingrediente principal de la presentación solicitada."
                      />
                    </label>
                    <button
                      type="submit"
                      className="btn-inverted"
                      disabled={busyAction !== null}
                    >
                      {busyAction === 'reject' ? 'Rechazando…' : 'Confirmar rechazo'}
                    </button>
                  </form>
                )}
              </div>

              {/* Registro independiente de pago verificado */}
              <div className="admin-order-section payment-section">
                <h4>Estado de cobro (independiente de la entrega)</h4>
                {payment?.payment_status === 'verified' && payment.payment ? (
                  <div className="payment-verified-box">
                    <p>
                      <strong>Pago verificado:</strong>{' '}
                      {formatPrice(payment.payment.amount, payment.currency)} (
                      {PAYMENT_METHOD_LABELS[payment.payment.method]})
                    </p>
                    <small className="muted">
                      Registrado el {formatDateTime(payment.payment.verified_at)} · Cuenta responsable #
                      {payment.payment.verified_by_account_id}
                    </small>
                  </div>
                ) : payment?.payment_status === 'not_required' ||
                  detail.status === 'Rechazado' ||
                  detail.status === 'Cancelado' ? (
                  <p className="muted">Este pedido no requiere registro de cobro.</p>
                ) : (
                  <form className="payment-verify-form" onSubmit={handleVerifyPayment}>
                    <p className="muted" style={{ fontSize: '0.85rem' }}>
                      Entregar o servir un pedido no lo marca como cobrado. Registra el pago únicamente cuando compruebes que fue recibido.
                    </p>
                    <div className="payment-form-row">
                      <label className="form-field">
                        <span>Método de pago</span>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        >
                          <option value="cash">Efectivo</option>
                          <option value="card">Tarjeta</option>
                          <option value="transfer">Transferencia</option>
                          <option value="other">Otro</option>
                        </select>
                      </label>
                      <label className="form-field">
                        <span>Importe verificado ({detail.currency})</span>
                        <input
                          type="text"
                          required
                          value={paymentAmountValue}
                          onChange={(e) => setPaymentAmountOverride(e.target.value)}
                          placeholder={detail.total}
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={busyAction !== null}
                    >
                      {busyAction === 'payment' ? 'Registrando pago…' : 'Confirmar pago verificado'}
                    </button>
                  </form>
                )}
              </div>

              {/* Historial de estados */}
              {detail.history.length > 0 && (
                <div className="admin-order-section">
                  <h4>Historial de estados</h4>
                  <ul className="order-history-list">
                    {detail.history.map((h) => (
                      <li key={h.status_history_id}>
                        <strong>{h.status}</strong> ·{' '}
                        <span className="muted">{formatDateTime(h.created_at)}</span>
                        {h.reason && <div className="muted">Motivo: {h.reason}</div>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}