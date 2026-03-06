import { NavLink, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { HomeIcon, TrendingUpIcon, ScissorsIcon, WalletIcon, ShieldIcon, UsersIcon, UserIcon, LinkIcon, LockIcon, LogOutIcon, DiamondIcon } from './Icons'

const NAV = [
  {
    group: 'Main', items: [
      { to: '/', icon: <HomeIcon />, label: 'Dashboard' },
      { to: '/portfolio', icon: <TrendingUpIcon />, label: 'Portfolio' },
      { to: '/taxharvest', icon: <ScissorsIcon />, label: 'Tax Harvesting' },
    ]
  },
  {
    group: 'Assets', items: [
      { to: '/networth', icon: <WalletIcon />, label: 'Net Worth' },
      { to: '/insurance', icon: <ShieldIcon />, label: 'Insurance', badge: '2' },
    ]
  },
  {
    group: 'Account', items: [
      { to: '/members', icon: <UsersIcon />, label: 'Members' },
      { to: '/profile', icon: <UserIcon />, label: 'Profile' },
      { to: '/share', icon: <LinkIcon />, label: 'Share & Advisors' },
      { to: '/digilocker', icon: <LockIcon />, label: 'DigiLocker' },
    ]
  },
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
        <div className="sb-logo-gem" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><DiamondIcon /></div>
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
        <button className="nav-item" style={{ color: 'var(--red-lt)', width: '100%', alignItems: 'center' }} onClick={handleLogout}>
          <span className="ni" style={{ display: 'flex' }}><LogOutIcon /></span> <span>Sign Out</span>
        </button>
      </div>
    </nav>
  )
}
