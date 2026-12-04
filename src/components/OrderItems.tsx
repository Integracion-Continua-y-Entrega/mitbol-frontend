import type { OrderSummaryResponse } from '../services/cartAPI'
import { formatPrice } from '../services/menu'

export default function OrderItems({ items, currency }: Pick<OrderSummaryResponse, 'items' | 'currency'>) {
  return (
    <ul className="cart-items-list">
      {items.map((line, index) => (
        <li key={`${line.selection.product_variant_id}-${index}`} className="cart-item-row">
          <div className="cart-item-info">
            <strong>{line.quantity} × {line.selection.product_name} ({line.selection.variant_name})</strong>
            {line.selection.complements.length > 0 && (
              <small className="cart-item-complements">
                Extras: {line.selection.complements.map(complement => complement.name).join(', ')}
              </small>
            )}
          </div>
          <strong>{formatPrice(line.subtotal, currency)}</strong>
        </li>
      ))}
    </ul>
  )
}
