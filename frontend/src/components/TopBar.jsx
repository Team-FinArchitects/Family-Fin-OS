import { useNavigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { initials } from '../utils/format'

const TITLES = {
  '/':              'Dashboard',
  '/networth':      'Net Worth',
  '/portfolio':     'Portfolio',
  '/taxharvest':    'Tax Harvesting',
  '/insurance':     'Insurance',
  '/members':       'Onboard Member',
  '/integrations':  'Integrations',
  '/profile':       'Profile & Share',
}

export default function TopBar() {
  const { user, fy, setFy } = useApp()
  const navigate             = useNavigate()
  const location             = useLocation()

  const title  = TITLES[location.pathname] || 'FamilyFinOs'
  const sub    = `${user?.family_name || ''} · FY ${fy}`
  const avatar = user ? initials(user.full_name) : '?'

  return (
    <div className="topbar">
      <div className="tb-left">
        <div className="tb-title">{title}</div>
        <div className="tb-sub">{sub}</div>
      </div>
      <div className="tb-right">
        <select
          className="tb-fy"
          value={fy}
          onChange={(e) => setFy(e.target.value)}
        >
          <option value="2023-24">FY 2023-24</option>
          <option value="2024-25">FY 2024-25</option>
          <option value="2025-26">FY 2025-26</option>
        </select>
        <div className="tb-notif" onClick={() => navigate('/')}>
          🔔<div className="notif-dot" />
        </div>
        <div className="avatar-ring" onClick={() => navigate('/profile')}>
          {avatar}
        </div>
      </div>
    </div>
  )
}
