import { createContext, useContext } from 'react'
import type { CartItemInput } from '../services/cartApi'

export interface LocalCartComplement {
  id: number
  name: string
  price: string | null
}

export interface LocalCartItem {
  lineKey: string
  productId: number
  productName: string
  variantId: number
  variantName: string
  unitBasePrice: string
  complements: LocalCartComplement[]
  quantity: number
}

export interface SavedGuestOrder {
  orderId: string
  token: string
  createdAt: string
  status: string
}

export interface CartContextValue {
  items: LocalCartItem[]
  totalCount: number
  guestOrders: SavedGuestOrder[]
  addItem: (item: Omit<LocalCartItem, 'lineKey'>) => void
  updateQuantity: (lineKey: string, quantity: number) => void
  removeItem: (lineKey: string) => void
  clearCart: () => void
  toApiItems: () => CartItemInput[]
  saveGuestOrder: (order: SavedGuestOrder) => void
  updateGuestOrderStatus: (orderId: string, status: string) => void
}

export const CartContext = createContext<CartContextValue | null>(null)

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) {
    throw new Error('useCart debe utilizarse dentro de un CartProvider.')
  }
  return ctx
}