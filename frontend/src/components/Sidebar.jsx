import { NavLink, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { HomeIcon, TrendingUpIcon, ScissorsIcon, WalletIcon, ShieldIcon, UsersIcon, UserIcon, LinkIcon, LockIcon, LogOutIcon, DiamondIcon, BarChartIcon } from './Icons'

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
  const { user, logout, showToast, selectedMember } = useApp()
  const navigate = useNavigate()

  const insightsTo = selectedMember && selectedMember !== 'all'
    ? `/members/${selectedMember}/portfolio-insights`
    : null

  function handleLogout() {
    logout()
    showToast('Signed out successfully.', 'success')
    navigate('/login')
  }

  function handleInsightsClick() {
    if (!insightsTo) {
      showToast('Select a specific member to view Portfolio Insights.', 'error', 3000)
      return
    }
    navigate(insightsTo)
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
              end={item.to === '/' || item.to === '/members'}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            >
              <span className="ni">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </NavLink>
          ))}
          {/* Inject Portfolio Insights after Portfolio in Main group */}
          {grp.group === 'Main' && (
            <div
              className={`nav-item${insightsTo && window.location.pathname.includes('/portfolio-insights') ? ' active' : ''}`}
              onClick={handleInsightsClick}
              style={{ cursor: 'pointer' }}
              title={insightsTo ? 'Portfolio Insights' : 'Select a member first'}
            >
              <span className="ni"><BarChartIcon /></span>
              <span>Portfolio Insights</span>
              {!insightsTo && <span style={{ fontSize: 9, color: 'var(--text3)', marginLeft: 'auto' }}>select member</span>}
            </div>
          )}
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
