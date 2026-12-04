import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import OrderItems from '../../components/OrderItems'
import { useAuth } from '../../context/AuthContext'
import { fetchCustomerOrder, fetchCustomerOrders } from '../../services/customerOrdersApi'
import { demoProfileEnabled } from '../../services/demoProfile'
import { formatPrice } from '../../services/menu'
import { useRequest } from '../../services/useApi'
import { AccountLayout } from './CustomerAccountPage'
import type { OrderModality } from '../../services/cartApi'

const ordersPath = '/perfil/pedidos'
const pageSize = 25
const dateFormat = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Mexico_City',
})

function OrderMeta({ modality, createdAt }: { modality: OrderModality; createdAt: string }) {
  return (
    <p className="muted">
      {modality === 'pickup' ? 'Para recoger' : 'Consumo local'} · <time dateTime={createdAt}>{dateFormat.format(new Date(createdAt))}</time>
    </p>
  )
}

function OrderLoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div>
      <p className="account-error" role="alert">{message}</p>
      <button className="btn-outlined" type="button" onClick={retry}>Reintentar</button>
    </div>
  )
}

function OrderList() {
  const [params, setParams] = useSearchParams()
  const requestedPage = Number(params.get('pagina'))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && Number.isSafeInteger(requestedPage * pageSize)
    ? requestedPage
    : 1
  const offset = (page - 1) * pageSize
  const { result, retry } = useRequest(`/api/auth/orders?limit=${pageSize}&offset=${offset}`, fetchCustomerOrders)

  function changePage(next: number) {
    setParams(next === 1 ? {} : { pagina: String(next) })
  }

  if (result.status === 'loading') return <p role="status">Consultando tus pedidos…</p>
  if (result.status === 'error') return <OrderLoadError message={result.message} retry={retry} />

  const { items, total } = result.data
  return (
    <>
      {items.length === 0 ? (
        <>
          <p>{offset > 0 ? 'No hay pedidos en esta página.' : 'Todavía no tienes pedidos en esta cuenta.'}</p>
          {offset === 0 && <Link to="/" className="btn-primary">Ver menú</Link>}
        </>
      ) : (
        <ul className="customer-orders-list">
          {items.map(order => (
            <li key={order.order_id}>
              <Link to={{ pathname: `${ordersPath}/${encodeURIComponent(order.order_id)}`, search: page > 1 ? `?pagina=${page}` : '' }}>
                <strong>Folio {order.order_id.slice(0, 8)}</strong>
                <span>{order.status}</span>
                <OrderMeta modality={order.modality} createdAt={order.created_at} />
                <span>{formatPrice(order.total, order.currency)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="account-actions" aria-label="Acciones de Mis pedidos">
        <button className="btn-outlined" type="button" onClick={retry}>Actualizar pedidos</button>
        {page > 1 && <button className="btn-outlined" type="button" onClick={() => changePage(page - 1)}>Anterior</button>}
        {offset + items.length < total && items.length > 0 && (
          <button className="btn-outlined" type="button" onClick={() => changePage(page + 1)}>Siguiente</button>
        )}
      </div>
    </>
  )
}

function OrderDetail({ orderId }: { orderId: string }) {
  const { state } = useLocation()
  const { result, retry } = useRequest(`/api/auth/orders/${encodeURIComponent(orderId)}`, fetchCustomerOrder)

  if (result.status === 'loading') return <p role="status">Consultando el pedido…</p>
  if (result.status === 'error') return <OrderLoadError message={result.message} retry={retry} />

  const order = result.data
  return (
    <div className="customer-order-detail">
      {state?.orderSubmitted && <p className="account-status" role="status">Tu solicitud quedó registrada.</p>}
      <p className="muted">Folio {order.order_id}</p>
      <h2>{order.status}</h2>
      <OrderMeta modality={order.modality} createdAt={order.created_at} />
      <OrderItems items={order.items} currency={order.currency} />
      <dl className="customer-order-totals">
        <div><dt>Subtotal</dt><dd>{formatPrice(order.subtotal, order.currency)}</dd></div>
        {Number(order.discount_total) > 0 && (
          <div><dt>Descuentos</dt><dd>− {formatPrice(order.discount_total, order.currency)}</dd></div>
        )}
        <div><dt>Total</dt><dd><strong>{formatPrice(order.total, order.currency)}</strong></dd></div>
      </dl>
      <div className="account-actions">
        <button className="btn-outlined" type="button" onClick={retry}>Actualizar estado</button>
      </div>
    </div>
  )
}

export default function CustomerOrdersPage() {
  const { user, loading } = useAuth()
  const { orderId } = useParams()
  const { pathname, search } = useLocation()

  if (!loading && !user) return <Navigate to="/perfil" replace state={{ returnTo: pathname + search }} />

  return (
    <AccountLayout title={orderId ? 'Detalle del pedido' : 'Mis pedidos'}
      backTo={orderId ? ordersPath + search : '/perfil'}
      backLabel={orderId ? 'Volver a mis pedidos' : 'Volver a mi perfil'}>
      {loading ? <p role="status">Verificando sesión…</p> : demoProfileEnabled ? (
        <p>La cuenta de prueba local permite revisar tu perfil. Para consultar pedidos, inicia sesión con una cuenta del backend.</p>
      ) : orderId ? (
        <OrderDetail key={`${user?.account_id}:${orderId}`} orderId={orderId} />
      ) : (
        <OrderList key={user?.account_id} />
      )}
    </AccountLayout>
  )
}
