import { formatPrice } from '../services/menu'
import type { CouponConditions } from '../services/loyaltyApi'
import '../pages/public/loyalty.css'

export type BenefitCatalog = { names: ReadonlyMap<number, string>; currency: string }

export default function BenefitConditions({ conditions, catalog }: { conditions: CouponConditions | null; catalog: BenefitCatalog }) {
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
