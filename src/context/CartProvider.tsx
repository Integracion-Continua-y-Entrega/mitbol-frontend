import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { CartItemInput } from '../services/cartAPI'
import { CartContext } from './CartContext'
import type { CartContextValue, LocalCartItem, SavedGuestOrder } from './CartContext'

const CART_STORAGE_KEY = 'mitbol_cart_items_v1'
const GUEST_ORDERS_STORAGE_KEY = 'mitbol_guest_orders_v1'

function buildLineKey(productId: number, variantId: number, complementIds: number[]): string {
  const sorted = [...complementIds].sort((a, b) => a - b)
  return `${productId}:${variantId}:${sorted.join(',')}`
}

function readStorage<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<LocalCartItem[]>(() =>
    readStorage<LocalCartItem[]>(CART_STORAGE_KEY, [])
  )
  const [guestOrders, setGuestOrders] = useState<SavedGuestOrder[]>(() =>
    readStorage<SavedGuestOrder[]>(GUEST_ORDERS_STORAGE_KEY, [])
  )

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
    } catch {
      void 0
    }
  }, [items])

  useEffect(() => {
    try {
      localStorage.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(guestOrders))
    } catch {
      void 0
    }
  }, [guestOrders])

  const updateGuestOrderStatus = useCallback((orderId: string, status: string) => {
    setGuestOrders((prev) => {
      if (!prev.some(order => order.orderId === orderId && order.status !== status)) return prev
      return prev.map(order => order.orderId === orderId ? { ...order, status } : order)
    })
  }, [])

  const value = useMemo<CartContextValue>(() => {
    const addItem: CartContextValue['addItem'] = (incoming) => {
      const compIds = incoming.complements.map((c) => c.id)
      const lineKey = buildLineKey(incoming.productId, incoming.variantId, compIds)
      setItems((prev) => {
        const existing = prev.find((item) => item.lineKey === lineKey)
        if (existing) {
          return prev.map((item) =>
            item.lineKey === lineKey
              ? { ...item, quantity: item.quantity + incoming.quantity }
              : item
          )
        }
        return [...prev, { ...incoming, lineKey }]
      })
    }

    const updateQuantity = (lineKey: string, quantity: number) => {
      if (quantity <= 0) {
        setItems((prev) => prev.filter((item) => item.lineKey !== lineKey))
        return
      }
      setItems((prev) =>
        prev.map((item) => (item.lineKey === lineKey ? { ...item, quantity } : item))
      )
    }

    const removeItem = (lineKey: string) => {
      setItems((prev) => prev.filter((item) => item.lineKey !== lineKey))
    }

    const clearCart = () => setItems([])

    const toApiItems = (): CartItemInput[] =>
      items.map((item) => ({
        product_id: item.productId,
        product_variant_id: item.variantId,
        complement_ids: item.complements.map((c) => c.id),
        quantity: item.quantity,
      }))

    const saveGuestOrder = (order: SavedGuestOrder) => {
      setGuestOrders((prev) => [
        order,
        ...prev.filter((existing) => existing.orderId !== order.orderId),
      ])
    }

    return {
      items,
      totalCount: items.reduce((sum, item) => sum + item.quantity, 0),
      guestOrders,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      toApiItems,
      saveGuestOrder,
      updateGuestOrderStatus,
    }
  }, [items, guestOrders, updateGuestOrderStatus])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
