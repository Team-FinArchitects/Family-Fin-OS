export default function StatCard({ label, value, change, changeClass = 'neutral', icon, color, fullWidth = false }) {
  return (
    <div className="stat-card" style={fullWidth ? { gridColumn: '1/-1' } : {}}>
      <div className="stat-accent-bar" style={{ background: `linear-gradient(90deg, ${color}, ${color}99)` }} />
      {icon && <div className="sc-icon">{icon}</div>}
      <div className="sc-label">{label}</div>
      <div className="sc-value">{value}</div>
      {change && <div className={`sc-change ${changeClass}`}>{change}</div>}
    </div>
  )
}
