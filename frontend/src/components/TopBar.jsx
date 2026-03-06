import { useNavigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { initials } from '../utils/format'

const PAGE_TITLES = {
  '/': 'Family Dashboard',
  '/portfolio': 'Portfolio',
  '/taxharvest': 'Tax Harvesting',
  '/networth': 'Net Worth',
  '/insurance': 'Insurance',
  '/members': 'Members',
  '/profile': 'Profile',
  '/share': 'Share & Advisors',
  '/digilocker': 'DigiLocker',
}

export default function TopBar() {
  const { user, fy, setFy, masked, toggleMask, selectedMember, theme, toggleTheme } = useApp()
  const navigate = useNavigate()
  const location = useLocation()

  const title = PAGE_TITLES[location.pathname] || 'FamilyFinOS'
  const memberLabel = selectedMember === 'all' ? 'All Members' : selectedMember.charAt(0).toUpperCase() + selectedMember.slice(1)
  const sub = `${title} · ${memberLabel}`
  const avatar = user ? initials(user.full_name) : '?'

  return (
    <div className="topbar">
      <div className="tb-left">
        <div className="tb-title">{title}</div>
        <div className="tb-sub">{sub}</div>
      </div>
      <div className="tb-right">
        <select className="tb-fy" value={fy} onChange={(e) => setFy(e.target.value)}>
          <option value="2024-25">FY 2024-25</option>
          <option value="2025-26">FY 2025-26</option>
          <option value="2026-27">FY 2026-27</option>
        </select>
        <button
          className={`mask-btn${masked ? ' masked' : ''}`}
          onClick={toggleMask}
          title={masked ? 'Show values' : 'Hide values'}
        >
          <span style={{ fontSize: '14px' }}>{masked ? '🙈' : '👁'}</span>
          <span>{masked ? 'Show' : 'Hide'}</span>
        </button>
        <button
          className="mask-btn"
          onClick={toggleTheme}
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          <span style={{ fontSize: '14px' }}>{theme === 'light' ? '🌙' : '☀️'}</span>
        </button>
        <div className="avatar-ring" onClick={() => navigate('/profile')} title="View Profile">
          {avatar}
        </div>
      </div>
    </div>
  )
}
