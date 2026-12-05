import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { getAdminDiscounts } from '../services/adminApi'
import type { DiscountRead } from '../services/adminApi'
import {
  createAdminLoyaltyGoal,
  deactivateAdminLoyaltyGoal,
  fetchAdminLoyaltyGoals,
  updateAdminLoyaltyGoal,
} from '../services/adminLoyaltyApi'
import type { LoyaltyGoalInput, LoyaltyGoalRead } from '../services/adminLoyaltyApi'
import type { OrderModality } from '../services/cartApi'
import type { MenuResponse } from '../services/menu'

interface GoalFormState {
  level_name: string
  required_visits: string
  reward_name: string
  reward_description: string
  discount_id: string
  valid_days: string
  is_active: boolean
  scope: 'order' | 'products'
  minimum_subtotal: string
  minimum_quantity: string
  allowDineIn: boolean
  allowPickup: boolean
  product_ids: number[]
  include_complements: boolean
}

const EMPTY_FORM: GoalFormState = {
  level_name: '',
  required_visits: '3',
  reward_name: '',
  reward_description: '',
  discount_id: '',
  valid_days: '30',
  is_active: true,
  scope: 'order',
  minimum_subtotal: '',
  minimum_quantity: '',
  allowDineIn: false,
  allowPickup: false,
  product_ids: [],
  include_complements: false,
}

function goalToForm(goal: LoyaltyGoalRead): GoalFormState {
  const modalities = goal.conditions.modalities ?? []
  return {
    level_name: goal.level_name,
    required_visits: String(goal.required_visits),
    reward_name: goal.reward_name,
    reward_description: goal.reward_description ?? '',
    discount_id: String(goal.discount_id),
    valid_days: String(goal.valid_days),
    is_active: goal.is_active,
    scope: goal.conditions.scope,
    minimum_subtotal: goal.conditions.minimum_subtotal ?? '',
    minimum_quantity:
      goal.conditions.minimum_quantity !== null ? String(goal.conditions.minimum_quantity) : '',
    allowDineIn: modalities.includes('dine_in'),
    allowPickup: modalities.includes('pickup'),
    product_ids: goal.conditions.product_ids ?? [],
    include_complements: Boolean(goal.conditions.include_complements),
  }
}

interface GoalsLoadState {
  items: LoyaltyGoalRead[]
  discounts: DiscountRead[]
  loaded: boolean
  error: string | null
}

export default function AdminLoyaltyGoalsPanel({ menu }: { menu: MenuResponse | null }) {
  const [refreshTick, setRefreshTick] = useState(0)
  const [loadState, setLoadState] = useState<GoalsLoadState>({
    items: [],
    discounts: [],
    loaded: false,
    error: null,
  })

  const [editingGoal, setEditingGoal] = useState<LoyaltyGoalRead | null>(null)
  const [form, setForm] = useState<GoalFormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetchAdminLoyaltyGoals({ limit: 50, offset: 0 }),
      getAdminDiscounts().catch(() => [] as DiscountRead[]),
    ])
      .then(([goalsRes, discounts]) => {
        if (cancelled) return
        setLoadState({
          items: goalsRes.items,
          discounts,
          loaded: true,
          error: null,
        })
      })
      .catch((err) => {
        if (cancelled) return
        setLoadState((prev) => ({
          ...prev,
          loaded: true,
          error: err instanceof Error ? err.message : 'No se pudieron cargar las metas de fidelización.',
        }))
      })
    return () => {
      cancelled = true
    }
  }, [refreshTick])

  const discountNameById = useMemo(() => {
    const map = new Map<number, string>()
    for (const d of loadState.discounts) {
      map.set(d.discount_id, d.name)
    }
    return map
  }, [loadState.discounts])

const availableProducts = useMemo(() => {
    if (!menu) return []
    return menu.products.map((p) => ({
      id: p.product_id,
      name: p.name,
      category: p.category?.name ?? 'Sin categoría',
    }))
  }, [menu])

  const sortedGoals = useMemo(() => {
    return [...loadState.items].sort((a, b) => {
      if (a.is_active !== b.is_active) return a.is_active ? -1 : 1
      return a.required_visits - b.required_visits
    })
  }, [loadState.items])

  const resetForm = () => {
    setEditingGoal(null)
    setForm({
      ...EMPTY_FORM,
      discount_id: loadState.discounts[0] ? String(loadState.discounts[0].discount_id) : '',
    })
  }

  const startEdit = (goal: LoyaltyGoalRead) => {
    setEditingGoal(goal)
    setForm(goalToForm(goal))
    setFeedback(null)
  }

  const toggleProduct = (productId: number) => {
    setForm((prev) => ({
      ...prev,
      product_ids: prev.product_ids.includes(productId)
        ? prev.product_ids.filter((id) => id !== productId)
        : [...prev.product_ids, productId],
    }))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFeedback(null)

    const requiredVisits = Number.parseInt(form.required_visits, 10)
    const discountId = Number.parseInt(form.discount_id, 10)
    const validDays = Number.parseInt(form.valid_days, 10)
    const minQuantity = form.minimum_quantity.trim()
      ? Number.parseInt(form.minimum_quantity, 10)
      : null
    const minSubtotal = form.minimum_subtotal.trim() || null

    if (!Number.isInteger(requiredVisits) || requiredVisits < 1) {
      setFeedback({ type: 'error', text: 'Las visitas requeridas deben ser un entero mayor o igual a 1.' })
      return
    }
    if (!Number.isInteger(discountId) || discountId < 1) {
      setFeedback({ type: 'error', text: 'Selecciona un descuento válido para la recompensa.' })
      return
    }
    if (!Number.isInteger(validDays) || validDays < 1) {
      setFeedback({ type: 'error', text: 'Los días de vigencia deben ser al menos 1.' })
      return
    }
    if (form.scope === 'products' && form.product_ids.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Cuando el alcance es por productos, debes seleccionar al menos un producto.',
      })
      return
    }

    const selectedModalities: OrderModality[] = []
    if (form.allowDineIn) selectedModalities.push('dine_in')
    if (form.allowPickup) selectedModalities.push('pickup')

    const payload: LoyaltyGoalInput = {
      level_name: form.level_name.trim(),
      required_visits: requiredVisits,
      reward_name: form.reward_name.trim(),
      reward_description: form.reward_description.trim() || null,
      discount_id: discountId,
      valid_days: validDays,
      is_active: form.is_active,
      conditions: {
        scope: form.scope,
        minimum_subtotal: minSubtotal,
        minimum_quantity: minQuantity && minQuantity > 0 ? minQuantity : null,
        modalities: selectedModalities.length > 0 ? selectedModalities : null,
        product_ids: form.scope === 'products' ? form.product_ids : null,
        include_complements: form.scope === 'products' ? form.include_complements : null,
        compatible_discount_ids: null,
      },
    }

    setSaving(true)
    try {
      if (editingGoal) {
        await updateAdminLoyaltyGoal(editingGoal.goal_id, {
          ...payload,
          version: editingGoal.version,
        })
        setFeedback({ type: 'ok', text: `Meta «${payload.level_name}» actualizada correctamente.` })
      } else {
        await createAdminLoyaltyGoal(payload)
        setFeedback({ type: 'ok', text: `Meta «${payload.level_name}» creada correctamente.` })
      }
      resetForm()
      setRefreshTick((t) => t + 1)
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar la meta de fidelización.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeactivate = async (goal: LoyaltyGoalRead) => {
    const confirmed = window.confirm(
      `¿Desactivar la meta «${goal.level_name}» (${goal.required_visits} visitas)? Dejará de emitir recompensas nuevas.`
    )
    if (!confirmed) return

    setDeactivatingId(goal.goal_id)
    setFeedback(null)
    try {
      await deactivateAdminLoyaltyGoal(goal.goal_id, goal.version)
      if (editingGoal?.goal_id === goal.goal_id) {
        resetForm()
      }
      setFeedback({ type: 'ok', text: `Meta «${goal.level_name}» desactivada.` })
      setRefreshTick((t) => t + 1)
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo desactivar la meta.',
      })
    } finally {
      setDeactivatingId(null)
    }
  }

  return (
    <section className="admin-loyalty-section" aria-labelledby="admin-goals-heading">
      <div className="admin-orders-header">
        <div>
          <h2 id="admin-goals-heading">Metas de visitas y recompensas</h2>
          <p className="muted">
            Define cuántas visitas necesita un cliente para desbloquear un cupón automático en su billetera.
          </p>
        </div>
        <button
          type="button"
          className="btn-outlined"
          onClick={() => setRefreshTick((t) => t + 1)}
        >
          ↻ Actualizar lista
        </button>
      </div>

      {loadState.error && (
        <div className="notice error" role="alert">
          <p>{loadState.error}</p>
        </div>
      )}

      {feedback && (
        <div
          className={`notice ${feedback.type === 'error' ? 'error' : ''}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          <p>{feedback.text}</p>
        </div>
      )}

      <div className="loyalty-goals-grid">
        {/* Listado de metas existentes */}
        <div className="loyalty-goals-list-col">
          <h3>Metas configuradas ({sortedGoals.length})</h3>
          {!loadState.loaded ? (
            <div className="notice"><p>Cargando metas de fidelización…</p></div>
          ) : sortedGoals.length === 0 ? (
            <div className="notice"><p>Aún no hay metas configuradas. Crea la primera en el formulario.</p></div>
          ) : (
            <ul className="loyalty-goals-list">
              {sortedGoals.map((goal) => (
                <li key={goal.goal_id} className="loyalty-card">
                  <div className="admin-order-card-top">
                    <strong>
                      {goal.level_name} · {goal.required_visits} visita(s)
                    </strong>
                    <span
                      className={`order-status-badge ${
                        goal.is_active ? 'status-done' : 'status-cancelled'
                      }`}
                    >
                      {goal.is_active ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>
                  <p style={{ margin: '0.25rem 0' }}>
                    <strong>Recompensa:</strong> {goal.reward_name}
                  </p>
                  {goal.reward_description && (
                    <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                      {goal.reward_description}
                    </p>
                  )}
                  <small className="muted">
                    Descuento: {discountNameById.get(goal.discount_id) ?? `#${goal.discount_id}`} ·
                    Vigencia: {goal.valid_days} día(s) · Alcance:{' '}
                    {goal.conditions.scope === 'products' ? 'Productos específicos' : 'Todo el pedido'} ·
                    v{goal.version}
                  </small>
                  <div className="admin-order-actions" style={{ marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn-outlined btn-sm"
                      onClick={() => startEdit(goal)}
                    >
                      Editar
                    </button>
                    {goal.is_active && (
                      <button
                        type="button"
                        className="btn-inverted btn-sm"
                        disabled={deactivatingId === goal.goal_id}
                        onClick={() => void handleDeactivate(goal)}
                      >
                        {deactivatingId === goal.goal_id ? 'Desactivando…' : 'Desactivar'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Formulario crear / editar meta */}
        <form className="loyalty-card loyalty-goal-form" onSubmit={handleSubmit}>
          <div className="admin-order-card-top">
            <h3>{editingGoal ? `Editando: ${editingGoal.level_name}` : 'Nueva meta de fidelización'}</h3>
            {editingGoal && (
              <button type="button" className="btn-outlined btn-sm" onClick={resetForm}>
                Cancelar edición
              </button>
            )}
          </div>

          <div className="payment-form-row">
            <label className="form-field">
              <span>Nombre del nivel</span>
              <input
                type="text"
                required
                maxLength={50}
                value={form.level_name}
                onChange={(e) => setForm((p) => ({ ...p, level_name: e.target.value }))}
                placeholder="Ej. Cliente Frecuente"
              />
            </label>
            <label className="form-field">
              <span>Visitas requeridas</span>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={form.required_visits}
                onChange={(e) => setForm((p) => ({ ...p, required_visits: e.target.value }))}
              />
            </label>
          </div>

          <label className="form-field">
            <span>Nombre de la recompensa</span>
            <input
              type="text"
              required
              maxLength={100}
              value={form.reward_name}
              onChange={(e) => setForm((p) => ({ ...p, reward_name: e.target.value }))}
              placeholder="Ej. 15% de descuento en tu siguiente pedido"
            />
          </label>

          <label className="form-field">
            <span>Descripción (opcional)</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={form.reward_description}
              onChange={(e) => setForm((p) => ({ ...p, reward_description: e.target.value }))}
              placeholder="Detalle visible para el cliente en su progreso y billetera."
            />
          </label>

          <div className="payment-form-row">
            <label className="form-field">
              <span>Descuento asociado</span>
              {loadState.discounts.length > 0 ? (
                <select
                  required
                  value={form.discount_id}
                  onChange={(e) => setForm((p) => ({ ...p, discount_id: e.target.value }))}
                >
                  <option value="">Selecciona un descuento…</option>
                  {loadState.discounts.map((d) => (
                    <option key={d.discount_id} value={d.discount_id}>
                      {d.name} (#{d.discount_id})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  required
                  min={1}
                  value={form.discount_id}
                  onChange={(e) => setForm((p) => ({ ...p, discount_id: e.target.value }))}
                  placeholder="ID de descuento"
                />
              )}
            </label>

            <label className="form-field">
              <span>Vigencia del cupón (días)</span>
              <input
                type="number"
                required
                min={1}
                max={32767}
                value={form.valid_days}
                onChange={(e) => setForm((p) => ({ ...p, valid_days: e.target.value }))}
              />
            </label>
          </div>

          <fieldset className="loyalty-fieldset">
            <legend>Condiciones del cupón</legend>

            <div className="payment-form-row">
              <label className="form-field">
                <span>Alcance</span>
                <select
                  value={form.scope}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      scope: e.target.value as 'order' | 'products',
                    }))
                  }
                >
                  <option value="order">Todo el pedido</option>
                  <option value="products">Productos específicos</option>
                </select>
              </label>

              <label className="form-field">
                <span>Subtotal mínimo MXN (opcional)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.minimum_subtotal}
                  onChange={(e) => setForm((p) => ({ ...p, minimum_subtotal: e.target.value }))}
                  placeholder="Ej. 150.00"
                />
              </label>
            </div>

            <div className="payment-form-row">
              <label className="form-field">
                <span>Cantidad mínima de artículos (opcional)</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={form.minimum_quantity}
                  onChange={(e) => setForm((p) => ({ ...p, minimum_quantity: e.target.value }))}
                  placeholder="Sin mínimo"
                />
              </label>

              <div className="form-field">
                <span>Modalidades permitidas (vacío = todas)</span>
                <div className="loyalty-checkbox-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={form.allowDineIn}
                      onChange={(e) => setForm((p) => ({ ...p, allowDineIn: e.target.checked }))}
                    />{' '}
                    Consumo local
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={form.allowPickup}
                      onChange={(e) => setForm((p) => ({ ...p, allowPickup: e.target.checked }))}
                    />{' '}
                    Para recoger
                  </label>
                </div>
              </div>
            </div>

            {form.scope === 'products' && (
              <div className="loyalty-products-picker">
                <label className="loyalty-checkbox-inline">
                  <input
                    type="checkbox"
                    checked={form.include_complements}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, include_complements: e.target.checked }))
                    }
                  />{' '}
                  Incluir complementos/extras en el descuento
                </label>

                <p className="muted" style={{ margin: '0.25rem 0', fontSize: '0.85rem' }}>
                  Selecciona los productos participantes ({form.product_ids.length} seleccionado(s)):
                </p>
                <div className="loyalty-products-list">
                  {availableProducts.map((prod) => (
                    <label key={prod.id} className="loyalty-product-option">
                      <input
                        type="checkbox"
                        checked={form.product_ids.includes(prod.id)}
                        onChange={() => toggleProduct(prod.id)}
                      />{' '}
                      <span>
                        {prod.name} <small className="muted">({prod.category})</small>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          <label className="loyalty-checkbox-inline">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
            />{' '}
            Meta activa (disponible para otorgar recompensas)
          </label>

          <button type="submit" className="btn-primary" disabled={saving}>
            {saving
              ? 'Guardando meta…'
              : editingGoal
                ? 'Guardar cambios de la meta'
                : 'Crear meta de fidelización'}
          </button>
        </form>
      </div>
    </section>
  )
}