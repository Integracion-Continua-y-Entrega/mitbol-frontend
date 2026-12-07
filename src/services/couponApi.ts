import { adminFetch } from './adminApi'
import type { CartItemInput, CouponApplication, OrderModality, OrderSummaryResponse } from './cartApi'
import type { WalletCoupon } from './loyaltyApi'

export type PersonalCoupon = Pick<WalletCoupon, 'customer_coupon_id' | 'name' | 'description' | 'conditions' | 'conditions_status' | 'starts_at' | 'expires_at'> & {
  available: boolean
  status: Exclude<WalletCoupon['display_status'], 'scheduled'>
}

export function fetchPersonalCoupons(path: string, signal: AbortSignal) {
  return adminFetch<{ coupons: PersonalCoupon[] }>(path, { signal })
}

export async function quotePersonalCoupon(couponId: number, items: CartItemInput[], modality: OrderModality, signal: AbortSignal) {
  const quote = await adminFetch<CouponApplication & { summary: OrderSummaryResponse }>('/api/auth/coupons/select', {
    method: 'POST',
    body: JSON.stringify({ customer_coupon_id: couponId, cart: { items }, modality }),
    signal,
  })
  return quote.summary
}

const couponErrors: Record<string, string> = {
  not_available: 'Este cupón ya no está disponible.',
  outside_validity: 'Este cupón está fuera de su periodo de vigencia.',
  empty_cart: 'Agrega productos al carrito para usar este cupón.',
  conditions_pending: 'Las condiciones de este cupón aún están por confirmar.',
  modality_not_allowed: 'Este cupón no aplica a la modalidad elegida.',
  minimum_subtotal_not_met: 'El pedido no alcanza el subtotal mínimo del cupón.',
  minimum_quantity_not_met: 'El pedido no alcanza la cantidad mínima del cupón.',
  products_not_eligible: 'Ningún producto del carrito cumple las condiciones del cupón.',
  benefit_pending: 'El beneficio de este cupón aún está por confirmar.',
  discount_unavailable: 'El descuento asociado a este cupón ya no está disponible.',
  benefit_already_applied: 'El descuento de este cupón ya está aplicado al pedido.',
  commercial_compatibility_pending: 'El cupón no se puede combinar con los descuentos del pedido.',
  no_remaining_eligible_amount: 'El pedido no tiene un importe elegible para aplicar este cupón.',
}

export function couponErrorMessage(reason: string | null | undefined) {
  return (reason && couponErrors[reason]) || 'El cupón no se puede aplicar a este pedido. Puedes quitarlo o elegir otro.'
}
