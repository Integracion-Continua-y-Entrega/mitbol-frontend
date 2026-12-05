import { useState } from 'react'
import BenefitConditions from './BenefitConditions'
import type { BenefitCatalog } from './BenefitConditions'
import { fetchPersonalCoupons } from '../services/couponApi'
import type { PersonalCoupon } from '../services/couponApi'
import { fetchLoyaltyMenu } from '../services/loyaltyApi'
import { useRequest } from '../services/useApi'

const pageSize = 8
const dateFormat = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mexico_City' })
const statusLabels = { available: 'Fuera de vigencia', reserved: 'Reservado', redeemed: 'Canjeado', expired: 'Expirado' }

export default function CartCouponPicker({ selected, choose, catalog, disabled }: {
  selected: PersonalCoupon | null
  choose: (coupon: PersonalCoupon | null) => void
  catalog: BenefitCatalog
  disabled: boolean
}) {
  const [offset, setOffset] = useState(0)
  const { result, retry } = useRequest(`/api/auth/coupons?limit=${pageSize + 1}&offset=${offset}`, fetchPersonalCoupons)
  const coupons = result.status === 'success' ? result.data.coupons : []
  const needsCatalog = coupons.some(coupon => coupon.conditions?.product_ids?.length)
  const { result: menu } = useRequest(needsCatalog ? '/api/menu' : '', fetchLoyaltyMenu)
  const benefitCatalog = menu.status === 'success' && menu.data
    ? { currency: menu.data.currency, names: new Map(menu.data.products.map(product => [product.product_id, product.name])) }
    : catalog

  return (
    <section className="cart-coupons" aria-labelledby="cart-coupons-heading">
      <h3 id="cart-coupons-heading">Cupón personal</h3>
      {selected && (
        <div className="cart-coupon-selection">
          <p><strong>Seleccionado:</strong> {selected.name}</p>
          <button className="btn-outlined" type="button" disabled={disabled} onClick={() => choose(null)}>Quitar cupón</button>
        </div>
      )}
      <details className="cart-coupon-list">
        <summary>{selected ? 'Ver otros cupones' : 'Ver mis cupones'}</summary>
        {result.status === 'loading' && <p role="status">Consultando tus cupones…</p>}
        {result.status === 'error' && <div className="notice error" role="alert"><p>{result.message}</p><button className="btn-outlined" type="button" onClick={retry}>Reintentar</button></div>}
        {result.status === 'success' && coupons.length === 0 && <p className="muted">{offset ? 'No hay más cupones.' : 'Todavía no tienes cupones personales.'}</p>}
        {coupons.length > 0 && (
          <ul>
            {coupons.slice(0, pageSize).map(coupon => (
              <li className="cart-coupon-card" key={coupon.customer_coupon_id}>
                <p><strong>{coupon.name}</strong></p>
                {coupon.description && <p>{coupon.description}</p>}
                <p className="muted">
                  Vigencia: <time dateTime={coupon.starts_at}>{dateFormat.format(new Date(coupon.starts_at))}</time>
                  {' al '}<time dateTime={coupon.expires_at}>{dateFormat.format(new Date(coupon.expires_at))}</time>
                </p>
                <BenefitConditions conditions={coupon.conditions_status === 'defined' ? coupon.conditions : null} catalog={benefitCatalog} />
                {coupon.available ? (
                  <button className="btn-outlined" type="button" disabled={disabled || selected?.customer_coupon_id === coupon.customer_coupon_id}
                    onClick={() => choose(coupon)}>{selected?.customer_coupon_id === coupon.customer_coupon_id ? 'Seleccionado' : 'Seleccionar cupón'}</button>
                ) : <p className="muted">{statusLabels[coupon.status]}</p>}
              </li>
            ))}
          </ul>
        )}
        {(offset > 0 || coupons.length > pageSize) && (
          <div className="account-actions" role="group" aria-label="Páginas de cupones">
            {offset > 0 && <button className="btn-outlined" type="button" onClick={() => setOffset(offset - pageSize)}>Anterior</button>}
            {coupons.length > pageSize && <button className="btn-outlined" type="button" onClick={() => setOffset(offset + pageSize)}>Siguiente</button>}
          </div>
        )}
      </details>
    </section>
  )
}
