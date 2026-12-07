import { Link } from 'react-router-dom'
import { useCart } from '../../context/CartContext'
import './connection.css'

type MenuTab = 'menu' | 'cart' | 'loyalty'

const cartHref = '/?vista=carrito'

export function MenuIcon({ name }: { name: MenuTab | 'back' | 'leaf' | 'profile' }) {
  const paths = {
    menu: 'M5 3v7m3-7v7m3-7v7M5 7h6m-3 3v11M19 3c-3 3-4 7-4 10h4m0-10v18',
    cart: 'M3 4h2l2.4 10.5a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    loyalty: 'M12 20.5 4.5 13a4.8 4.8 0 0 1 6.8-6.8l.7.7.7-.7a4.8 4.8 0 0 1 6.8 6.8L12 20.5Z',
    back: 'm14 5-7 7 7 7M7 12h14',
    profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
    leaf: 'M12 21c-8-2-10-8-9-13 5 0 8 2 9 6m0 7c8-2 10-8 9-13-5 0-8 2-9 6m0 7V3m0 0c-3 3-4 7 0 11 4-4 3-8 0-11Z',
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

interface NavigationProps {
  active: MenuTab
  onTabChange?: (tab: 'menu' | 'cart') => void
}

export function PublicMenuNav({ active, onTabChange, mobile = false }: NavigationProps & { mobile?: boolean }) {
  const { totalCount } = useCart()
  const tabs = [
    { id: 'menu', label: 'Menú', href: '/' },
    { id: 'cart', label: totalCount > 0 ? `Carrito (${totalCount})` : 'Carrito', href: cartHref },
    { id: 'loyalty', label: 'Mi lealtad', href: '/perfil/lealtad' },
  ] as const
  return (
    <nav className={mobile ? 'mobile-nav' : 'desktop-nav'} aria-label={mobile ? 'Navegación móvil' : 'Navegación principal'}>
      {tabs.map(({ id, label, href }) => {
        const current = active === id ? 'page' : undefined
        const className = current ? 'nav-item active' : 'nav-item'
        const content = <><MenuIcon name={id} /><span>{label}</span></>
        return id !== 'loyalty' && onTabChange ? (
          <button key={id} type="button" className={className} aria-current={current} onClick={() => onTabChange(id)}>{content}</button>
        ) : (
          <Link key={id} className={className} aria-current={current} to={href}>{content}</Link>
        )
      })}
    </nav>
  )
}

export function PublicMenuHeader({ active, onTabChange, onBack, showProfile = true }: NavigationProps & {
  onBack?: () => void
  showProfile?: boolean
}) {
  return (
    <header className="site-header">
      <div className="header-inner">
        {onBack && <button className="back-button" aria-label="Cerrar detalle y volver al menú" onClick={onBack}><MenuIcon name="back" /></button>}
        <Link className="brand" to="/" aria-label="mitbol · Cocina Saludable">
          <span className="brand-logo">
            <img src="/mitbol-logo.png" alt="" width="48" height="48" />
            <span className="brand-text"><span className="brand-title">mitbol</span><span className="brand-subtitle">COCINA SALUDABLE</span></span>
          </span>
        </Link>
        <PublicMenuNav active={active} onTabChange={onTabChange} />
        {showProfile && <Link className="profile-link" to="/perfil" aria-label="Mi perfil"><MenuIcon name="profile" /></Link>}
      </div>
    </header>
  )
}
