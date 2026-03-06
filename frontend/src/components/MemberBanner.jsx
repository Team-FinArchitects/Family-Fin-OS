import { useApp } from '../context/AppContext'
import MV from './MV'

function hexToRgb(hex) {
  if (!hex || !hex.startsWith('#')) return '37,99,235'
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `${r},${g},${b}`
}

export default function MemberBanner({ members = [] }) {
  const { selectedMember, setSelectedMember } = useApp()

  // Only show when a specific member (not 'all') is selected
  if (!selectedMember || selectedMember === 'all') return null

  // Look up by numeric ID — selectedMember is stored as integer or stringified int
  const m = members.find(m => String(m.id) === String(selectedMember))
  if (!m) return null

  const color = m.color || '#2563eb'
  const rgb   = hexToRgb(color)

  return (
    <div
      className="member-banner"
      style={{
        background: `linear-gradient(135deg, rgba(${rgb},0.1), transparent)`,
        borderColor: `${color}40`,
        marginBottom: 20,
      }}
    >
      {/* Avatar */}
      <div
        className="member-banner-av"
        style={{ background: `linear-gradient(135deg,${color},${color}bb)` }}
      >
        {(m.initials?.[0] || m.name?.[0] || '?').toUpperCase()}
      </div>

      {/* Name + meta */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="member-banner-name">{m.name}</div>
        <div className="member-banner-sub">
          {m.mobile ? `+91 ${m.mobile}` : '—'}
          &nbsp;·&nbsp;
          <span
            className="tag"
            style={{ background: `${color}22`, color, fontSize: 10, marginLeft: 4 }}
          >
            {m.relation || 'Member'}
          </span>
          {m.mf_count > 0 && (
            <span
              className="tag"
              style={{ background: `${color}22`, color, fontSize: 10, marginLeft: 4 }}
            >
              {m.mf_count} folios
            </span>
          )}
          {m.policy_count > 0 && (
            <span className="tag tag-green" style={{ fontSize: 10, marginLeft: 4 }}>
              {m.policy_count} policies
            </span>
          )}
        </div>
      </div>

      {/* Net Worth (placeholder — real value shown on NetWorth page) */}
      <div className="member-banner-nw">
        <div className="member-banner-nw-val" style={{ color: 'var(--green-lt)' }}>
          <MV>₹ —</MV>
        </div>
        <div className="member-banner-nw-label">Net Worth</div>
      </div>

      <button
        className="btn btn-ghost btn-sm"
        onClick={() => setSelectedMember('all')}
      >
        ← All Members
      </button>
    </div>
  )
}
