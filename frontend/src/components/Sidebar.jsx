import { NavLink, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'

const NAV = [
  { group: 'Main', items: [
    { to: '/',           icon: '🏠', label: 'Dashboard' },
    { to: '/portfolio',  icon: '📈', label: 'Portfolio' },
    { to: '/taxharvest', icon: '✂️', label: 'Tax Harvesting' },
  ]},
  { group: 'Assets', items: [
    { to: '/networth',   icon: '💰', label: 'Net Worth' },
    { to: '/insurance',  icon: '🛡️', label: 'Insurance', badge: '2' },
  ]},
  { group: 'Account', items: [
    { to: '/members',    icon: '👥', label: 'Members' },
    { to: '/profile',    icon: '👤', label: 'Profile' },
    { to: '/share',      icon: '🔗', label: 'Share & Advisors' },
    { to: '/digilocker', icon: '🔒', label: 'DigiLocker' },
  ]},
]

export default function Sidebar() {
  const { user, logout, showToast } = useApp()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    showToast('Signed out successfully.', 'success')
    navigate('/login')
  }

  return (
    <nav className="sidebar">
      <div className="sb-logo">
        <div className="sb-logo-gem">💎</div>
        <div className="sb-logo-text">FamilyFinOS</div>
      </div>

      {NAV.map((grp) => (
        <div className="nav-grp" key={grp.group}>
          <div className="nav-grp-label">{grp.group}</div>
          {grp.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              <span className="ni">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </NavLink>
          ))}
        </div>
      ))}

      <div className="sb-footer">
        <button className="nav-item" style={{ color: 'var(--red-lt)', width: '100%' }} onClick={handleLogout}>
          <span className="ni">🚪</span> <span>Sign Out</span>
        </button>
      </div>
    </nav>
  )
}
