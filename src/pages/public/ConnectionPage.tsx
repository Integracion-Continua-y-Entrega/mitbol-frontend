import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import CartAndTrackingView from '../../components/CartAndTrackingView'
import ProductCard from '../../components/ProductCard'
import ProductImage from '../../components/ProductImage'
import { useCart } from '../../context/CartContext'
import {
  buildMenuQueryPath,
  canOrderMenuVariant,
  formatPrice,
  formatRepresentativePrice,
  getProductImageUrls,
  getVariantTagNames,
  parseCategories,
  parseMenu,
  parseMenuTags,
  parseProduct,
  resolveProductConfiguration,
  sumMenuPrices,
} from '../../services/menu'
import type { MenuProduct, MenuResponse, ProductResponse } from '../../services/menu'
import { useApi } from '../../services/useApi'
import { useMenuSync } from '../../services/useMenuSync'
import './connection.css'

type PublicView = 'menu' | 'cart' | 'loyalty'

function Icon({ name }: { name: PublicView | 'back' | 'leaf' | 'profile' }) {
  const paths = {
    menu: 'M5 3v7m3-7v7m3-7v7M5 7h6m-3 3v11M19 3c-3 3-4 7-4 10h4m0-10v18',
    cart: 'M3 4h2l2.4 10.5a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    loyalty: 'M12 20.5 4.5 13a4.8 4.8 0 0 1 6.8-6.8l.7.7.7-.7a4.8 4.8 0 0 1 6.8 6.8L12 20.5Z',
    back: 'm14 5-7 7 7 7M7 12h14',
    profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
    leaf: 'M12 21c-8-2-10-8-9-13 5 0 8 2 9 6m0 7c8-2 10-8 9-13-5 0-8 2-9 6m0 7V3m0 0c-3 3-4 7 0 11 4-4 3-8 0-11Z',
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

function MitbolLogo() {
  return <span className="brand-logo"><img src="/mitbol-logo.png" alt="" width="48" height="48" /><span className="brand-text"><span className="brand-title">mitbol</span><span className="brand-subtitle">COCINA SALUDABLE</span></span></span>
}

function Loading() {
  return <div className="notice loading-notice" role="status"><span className="loading-dot" aria-hidden="true" /><p>Consultando el menú… El primer inicio de Render puede tardar hasta 90 segundos.</p></div>
}

function Failure({ message, retry }: { message: string; retry: () => void }) {
  return <div className="notice error" role="alert"><p>{message}</p><button className="btn-primary" onClick={retry}>Reintentar</button></div>
}

function ProductDetailContent({ product, currency }: { product: MenuProduct; currency: string }) {
  const { addItem } = useCart()
  const [quantity, setQuantity] = useState(1)
  const [addedFeedback, setAddedFeedback] = useState(false)
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null)
  const [selectedOptions, setSelectedOptions] = useState<string[]>([])
  const selectedVariant = product.variants.find(variant => variant.product_variant_id === selectedVariantId)
    ?? product.variants.find(variant => canOrderMenuVariant(product, variant))
    ?? product.variants[0]
    ?? null
  const imageUrls = getProductImageUrls(product, selectedVariant)
  const variantTags = getVariantTagNames(selectedVariant)
  const isProductAvailable = product.is_active && product.is_available
  const { groups: modifierGroups, selectedKeys, configuration } = resolveProductConfiguration(product, selectedVariant?.product_variant_id ?? null, selectedOptions)
  if (selectedKeys.length !== selectedOptions.length) setSelectedOptions(selectedKeys)
  const price = configuration?.estimatedPrice ?? sumMenuPrices([selectedVariant?.price ?? null])

  useEffect(() => {
    if (!addedFeedback) return
    const timeout = window.setTimeout(() => setAddedFeedback(false), 2000)
    return () => window.clearTimeout(timeout)
  }, [addedFeedback])

  return (
    <div className="product-detail-card">
      <div className="detail-media">
        <ProductImage
          key={selectedVariant?.product_variant_id ?? product.product_id}
          urls={imageUrls}
          alt={selectedVariant ? `${product.name} · ${selectedVariant.name}` : product.name}
          className="detail-image"
          fallback={<div className="product-placeholder detail-placeholder"><img src="/mitbol-logo.png" alt="" /><span>Sin fotografía disponible para esta presentación</span></div>}
        />
      </div>
      <div className="detail-sheet">
        <div className="detail-title-row">
          <div>
            <p className="eyebrow">
              {product.category ? product.category.name : 'De nuestra cocina'}
            </p>
            <h2>{product.name}</h2>
            {selectedVariant && <p className="muted selected-variant-name">{selectedVariant.name}</p>}
          </div>
          <p className="price detail-price">
            {configuration && configuration.complementIds.length > 0 && <span>Importe estimado</span>}
            {selectedVariant ? formatPrice(price, currency) : formatRepresentativePrice(product, currency)}
          </p>
        </div>
        <div className="product-meta-pills">
          <span className={`availability ${isProductAvailable ? 'available' : 'sold-out'}`}>{!product.is_active ? 'Producto inactivo' : product.is_available ? 'Disponible' : 'Agotado'}</span>
          {product.is_featured && <span className="highlight-badge featured">★ Destacado</span>}
          {product.is_new && <span className="highlight-badge new-item">✦ Nuevo</span>}
          {product.category && <span className="category-pill">{product.category.name}</span>}
        </div>
        {variantTags.length > 0 && <div className="public-tags-row" aria-label="Etiquetas de la presentación">{variantTags.map(tag => <span className="public-tag-pill" key={tag}>{tag}</span>)}</div>}
        {product.description?.trim() && <p className="detail-description">{product.description}</p>}
        {!isProductAvailable && <p className="notice sold-out-banner" role="status">Este producto no está disponible actualmente. Puedes consultar sus presentaciones y complementos.</p>}
        <section className="detail-section" aria-labelledby="variants-heading">
          <h3 id="variants-heading">Presentaciones <span className="count-badge">{product.variants.length}</span></h3>
          {product.variants.length > 0 ? (
            <div className="variant-selector" role="group" aria-label="Seleccionar presentación">
              {product.variants.map(variant => {
                const isSelected = selectedVariant?.product_variant_id === variant.product_variant_id
                const canOrder = canOrderMenuVariant(product, variant)
                const status = canOrder ? 'Disponible' : !variant.is_available ? 'Agotada' : 'No disponible para pedir'
                return (
                  <button
                    key={variant.product_variant_id}
                    type="button"
                    className={`variant-option ${isSelected ? 'selected' : ''}`}
                    aria-pressed={isSelected}
                    disabled={!canOrder}
                    onClick={() => setSelectedVariantId(variant.product_variant_id)}
                  >
                    <span className="variant-option-name">{variant.name}</span>
                    <span className="variant-option-price">{formatPrice(variant.price, currency)}</span>
                    <span className="variant-mini-tags">{getVariantTagNames(variant).map(tag => <span className="variant-mini-tag" key={tag}>{tag}</span>)}</span>
                    <small className={canOrder ? 'variant-option-status' : 'variant-option-status unavailable'}>{status}</small>
                  </button>
                )
              })}
            </div>
          ) : <p className="muted">Este producto no tiene variantes registradas.</p>}
        </section>
        <section className="detail-section" aria-labelledby="modifiers-heading">
          <div className="options-heading"><h3 id="modifiers-heading">Opciones adicionales</h3></div>
          {modifierGroups.length > 0 ? (
            <div className="modifiers-list">
              {modifierGroups.map(group => (
                <div key={group.id}>
                  <div className="modifier-group-header">
                    <h4>{group.name}</h4>
                    {!group.isAvailable && <span className="availability sold-out">No disponible</span>}
                  </div>
                  {group.complements.length > 0 ? (
                    <ul className="complements">
                      {group.complements.map(option => (
                        <li key={option.key}>
                          <label className="complement-option">
                            <input
                              type="checkbox"
                              checked={selectedKeys.includes(option.key)}
                              disabled={!option.isAvailable}
                              onChange={(event) => {
                                const checked = event.currentTarget.checked
                                setSelectedOptions(current => checked
                                  ? [...current, option.key]
                                  : current.filter(key => key !== option.key))
                              }}
                            />
                            <span className="complement-name">
                              <strong>{option.name}</strong>
                              {!option.isAvailable && <small className="unavailable">No disponible</small>}
                            </span>
                            <span className="complement-price">
                              {option.price === null ? 'Precio no informado' : Number(option.price) === 0 ? 'Sin costo extra' : `+ ${formatPrice(option.price, currency)}`}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="muted">Sin opciones registradas en este grupo.</p>}
                </div>
              ))}
            </div>
          ) : <p className="muted">Esta presentación no cuenta con complementos o modificadores adicionales.</p>}
        </section>

        <div className="add-to-cart-bar">
          <div className="cart-qty-controls">
            <button
              type="button"
              className="btn-outlined btn-sm"
              aria-label="Reducir cantidad"
              disabled={!configuration || quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              −
            </button>
            <span className="cart-qty-value">{quantity}</span>
            <button
              type="button"
              className="btn-outlined btn-sm"
              aria-label="Aumentar cantidad"
              disabled={!configuration}
              onClick={() => setQuantity((q) => q + 1)}
            >
              +
            </button>
          </div>
          <button
            type="button"
            className="btn-primary add-to-cart-btn"
            disabled={!configuration}
            onClick={() => {
              if (!configuration || !selectedVariant) return
              const complements = modifierGroups.flatMap(group => group.complements.flatMap(option =>
                option.catalogId !== null && selectedKeys.includes(option.key)
                  ? [{ id: option.catalogId, name: option.name, price: option.price }]
                  : []
              ))
              addItem({
                productId: configuration.productId,
                productName: product.name,
                variantId: configuration.variantId,
                variantName: selectedVariant.name,
                unitBasePrice: selectedVariant.price,
                complements,
                quantity,
              })
              setAddedFeedback(true)
            }}
          >
            {addedFeedback ? '✓ Agregado al carrito' : 'Agregar al carrito'}
          </button>
        </div>

        <p className="detail-service-note">Para consultar alérgenos, comunícate con nuestro personal de sala.</p>
      </div>
    </div>
  )
}

function ProductDetail({ id, close }: { id: number; close: () => void }) {
  const { result, retry } = useApi(`/api/menu/${encodeURIComponent(id)}`, parseProduct)
  const [cachedDetail, setCachedDetail] = useState<ProductResponse | null>(null)
  if (result.status === 'success' && result.data !== cachedDetail) setCachedDetail(result.data)
  const displayData = result.status === 'success' ? result.data : cachedDetail
  useMenuSync(retry, result.status !== 'loading')
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])
  return (
    <section id="product-detail" className="detail" aria-labelledby="detail-heading" aria-live="polite">
      <h1 id="detail-heading" ref={headingRef} tabIndex={-1} className="sr-only">Detalle del producto</h1>
      {result.status === 'loading' && !displayData && <Loading />}
      {result.status === 'error' && <Failure message={result.message} retry={retry} />}
      {(result.status === 'success' || displayData) && (displayData?.product ? <ProductDetailContent key={displayData.product.product_id} product={displayData.product} currency={displayData.currency} /> : <div className="notice"><p>No se encontró información de este producto.</p><button className="btn-primary" onClick={retry}>Reintentar</button></div>)}
      <div className="detail-footer-actions"><button className="btn-outlined" onClick={close}><Icon name="back" />Volver al menú</button></div>
    </section>
  )
}

export default function ConnectionPage() {
  const { totalCount } = useCart()
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [uncategorizedOnly, setUncategorizedOnly] = useState(false)
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([])

  const menuPath = useMemo(
    () =>
      buildMenuQueryPath({
        q: searchQuery,
        categoryId: selectedCategoryId,
        uncategorized: uncategorizedOnly,
        tagIds: selectedTagIds,
      }),
    [searchQuery, selectedCategoryId, uncategorizedOnly, selectedTagIds]
  )

  const { result, retry } = useApi(menuPath, parseMenu)
  const { result: categoriesResult, retry: retryCategories } = useApi('/api/categories', parseCategories)
  const { result: tagsResult, retry: retryTags } = useApi('/api/menu/tags', parseMenuTags)

  const [cachedMenu, setCachedMenu] = useState<MenuResponse | null>(null)
  if (result.status === 'success' && result.data !== cachedMenu) setCachedMenu(result.data)
  const activeMenu = result.status === 'success' ? result.data : cachedMenu

  const categories = categoriesResult.status === 'success' && categoriesResult.data ? categoriesResult.data.categories : []
  const menuTags = tagsResult.status === 'success' && tagsResult.data ? tagsResult.data : []

  const refreshAll = useCallback(() => {
    retry()
    retryCategories()
    retryTags()
  }, [retry, retryCategories, retryTags])

  useMenuSync(refreshAll, result.status !== 'loading')

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [view, setView] = useState<PublicView>('menu')
  const selectedButtonRef = useRef<HTMLButtonElement | null>(null)

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategoryId !== null || uncategorizedOnly || selectedTagIds.length > 0
  )

  const clearFilters = () => {
    setSearchQuery('')
    setSelectedCategoryId(null)
    setUncategorizedOnly(false)
    setSelectedTagIds([])
  }

  const toggleTagFilter = (tagId: number) => {
    setSelectedTagIds(current =>
      current.includes(tagId) ? current.filter(id => id !== tagId) : [...current, tagId]
    )
  }

  const spotlightProducts = useMemo(() => {
    if (!activeMenu) return []
    const featured = activeMenu.products.filter(p => p.is_featured || p.is_new)
    return featured.length > 0 ? featured : activeMenu.products
  }, [activeMenu])

  const closeDetail = () => {
    setSelectedId(null)
    if (result.status !== 'loading') retry()
    requestAnimationFrame(() => selectedButtonRef.current?.focus())
  }
  const selectProduct = (id: number, button: HTMLButtonElement) => {
    selectedButtonRef.current = button
    setSelectedId(id)
  }
  const changeView = (next: PublicView) => {
    if (next === 'menu' && (view !== 'menu' || selectedId !== null) && result.status !== 'loading') retry()
    setView(next)
    setSelectedId(null)
    requestAnimationFrame(() => {
      const targetId = next === 'menu' ? 'catalog-heading' : next === 'cart' ? 'cart-view-heading' : 'loyalty-heading'
      document.getElementById(targetId)?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
  }

  const navLabels: Record<PublicView, string> = {
    menu: 'Menú',
    cart: totalCount > 0 ? `Carrito (${totalCount})` : 'Carrito',
    loyalty: 'Mi lealtad',
  }

  const navigation = (
    <>
      {(['menu', 'cart', 'loyalty'] as const).map(item => (
        <button
          key={item}
          type="button"
          className={`nav-item ${view === item ? 'active' : ''}`}
          aria-current={view === item ? 'page' : undefined}
          onClick={() => changeView(item)}
        >
          <Icon name={item} />
          <span>{navLabels[item]}</span>
        </button>
      ))}
    </>
  )

  const skipTarget =
    view === 'loyalty'
      ? '#loyalty-heading'
      : view === 'cart'
        ? '#cart-view-heading'
        : selectedId !== null
          ? '#detail-heading'
          : '#catalog-heading'

  return (
    <div className={view === 'loyalty' ? 'connection-page loyalty-open' : 'connection-page'}>
      <a className="skip-link" href={skipTarget}>Ir al contenido</a>
      <header className="site-header">
        <div className="header-inner">
          {selectedId !== null && <button className="back-button" aria-label="Cerrar detalle y volver al menú" onClick={closeDetail}><Icon name="back" /></button>}
          <a className="brand" href="/" aria-label="mitbol · Cocina Saludable"><MitbolLogo /></a>
          <nav className="desktop-nav" aria-label="Navegación principal">{navigation}</nav>
          <Link className="profile-link" to="/perfil" aria-label="Mi perfil"><Icon name="profile" /></Link>
        </div>
      </header>
      <main className={selectedId !== null ? 'main-content showing-detail' : 'main-content'}>
        <div hidden={view !== 'menu' || selectedId !== null}>
          <section className="catalog" aria-labelledby="catalog-heading" aria-live="polite">
            <div className="section-heading showcase-heading"><h1 id="catalog-heading" tabIndex={-1}>Nuestra carta <span aria-hidden="true" className="orange-star">✦</span></h1><a href="#menu-list">Ver todos <span aria-hidden="true">›</span></a></div>
            {result.status === 'loading' && !activeMenu && <Loading />}
            {result.status === 'error' && <Failure message={result.message} retry={retry} />}
            {(result.status === 'success' || activeMenu) && activeMenu && (
              <>
                {spotlightProducts.length > 0 && !hasActiveFilters && (
                  <div className="spotlight-track" role="group" aria-label="Productos destacados y novedades">
                    {spotlightProducts.map(product => (
                      <ProductCard
                        key={product.product_id}
                        product={product}
                        currency={activeMenu.currency}
                        spotlight
                        onSelect={button => selectProduct(product.product_id, button)}
                      />
                    ))}
                  </div>
                )}

                <div className="menu-filters-bar" role="search" aria-label="Filtrar platillos del menú">
                  <div className="menu-search-row">
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Buscar platillo por nombre…"
                      aria-label="Buscar platillo por nombre"
                      className="menu-search-input"
                    />
                    {hasActiveFilters && (
                      <button type="button" className="btn-outlined btn-sm" onClick={clearFilters}>
                        Limpiar filtros
                      </button>
                    )}
                  </div>

                  <div className="catalog-toolbar" role="group" aria-label="Categorías del menú">
                    <button
                      type="button"
                      className={`catalog-chip ${selectedCategoryId === null && !uncategorizedOnly ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedCategoryId(null)
                        setUncategorizedOnly(false)
                      }}
                    >
                      Todos los productos
                    </button>
                    {categories.map(cat => (
                      <button
                        key={cat.category_id}
                        type="button"
                        className={`catalog-chip ${selectedCategoryId === cat.category_id && !uncategorizedOnly ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedCategoryId(cat.category_id)
                          setUncategorizedOnly(false)
                        }}
                      >
                        {cat.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`catalog-chip ${uncategorizedOnly ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedCategoryId(null)
                        setUncategorizedOnly(prev => !prev)
                      }}
                    >
                      Sin categoría
                    </button>
                  </div>

                  {menuTags.length > 0 && (
                    <div className="catalog-toolbar tags-filter-toolbar" role="group" aria-label="Filtrar por etiquetas">
                      {menuTags.map(tag => {
                        const isTagSelected = selectedTagIds.includes(tag.tag_id)
                        return (
                          <button
                            key={tag.tag_id}
                            type="button"
                            aria-pressed={isTagSelected}
                            className={`public-tag-pill filter-tag-btn ${isTagSelected ? 'selected' : ''}`}
                            onClick={() => toggleTagFilter(tag.tag_id)}
                          >
                            {isTagSelected ? '✓ ' : '# '}
                            {tag.name}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div id="menu-list" className="section-heading menu-list-heading">
                  <h2>Nuestro menú</h2>
                  <span className="count-badge">
                    {activeMenu.products.length} {activeMenu.products.length === 1 ? 'opción' : 'opciones'}
                  </span>
                </div>

                {activeMenu.products.length > 0 ? (
                  <>
                    <div className="product-grid">
                      {activeMenu.products.map(product => (
                        <ProductCard
                          key={product.product_id}
                          product={product}
                          currency={activeMenu.currency}
                          onSelect={button => selectProduct(product.product_id, button)}
                        />
                      ))}
                    </div>
                    <p className="catalog-meta">Precios en {activeMenu.currency} · Consulta cada presentación en el detalle.</p>
                  </>
                ) : (
                  <div className="notice">
                    <p>
                      {hasActiveFilters
                        ? 'No se encontraron platillos que coincidan con los filtros seleccionados.'
                        : 'Aún no existen productos publicados en el menú.'}
                    </p>
                    <button className="btn-primary" onClick={hasActiveFilters ? clearFilters : retry}>
                      {hasActiveFilters ? 'Ver todo el menú' : 'Reintentar'}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
          <aside className="menu-note"><Icon name="leaf" /><p>Si tienes alguna intolerancia o alergia alimentaria, consulta con el personal de sala.</p></aside>
        </div>
        {view === 'menu' && selectedId !== null && <ProductDetail key={selectedId} id={selectedId} close={closeDetail} />}
        {view === 'cart' && <CartAndTrackingView onBackToMenu={() => changeView('menu')} />}
        {view === 'loyalty' && <section className="loyalty-view" aria-label="Mi lealtad"><h1 id="loyalty-heading" tabIndex={-1}>Próximamente…</h1></section>}
      </main>
      {view === 'menu' && <footer className="site-footer"><strong>mitbol · Cocina Saludable</strong><span>Menú digital · Consulta a nuestro personal para ordenar.</span></footer>}
      <nav className="mobile-nav" aria-label="Navegación móvil">{navigation}</nav>
    </div>
  )
}
