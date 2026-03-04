import { fmtLakh, fmtCr } from '../utils/format'

export default function DonutChart({ data = [], centerLabel = 'Net Worth' }) {
  const total  = data.reduce((s, d) => s + d.value, 0)
  const r      = 50
  const cx     = 60
  const cy     = 60
  const circ   = 2 * Math.PI * r
  const gap    = 1.5

  let offset = 0
  const segments = data.map((d) => {
    const len = (d.value / (total || 1)) * circ - gap
    const seg = { ...d, len, offset }
    offset += (d.value / (total || 1)) * circ
    return seg
  })

  return (
    <div className="donut-section">
      <div className="donut-wrap">
        <svg viewBox="0 0 120 120">
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#162032" strokeWidth="20" />
          {segments.map((seg, i) => (
            <circle
              key={i}
              cx={cx} cy={cy} r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth="20"
              strokeDasharray={`${seg.len} ${circ}`}
              strokeDashoffset={-seg.offset}
            >
              <title>{seg.label}: {seg.pct}%</title>
            </circle>
          ))}
        </svg>
        <div className="donut-center">
          <div className="d-val">{fmtCr(total)}</div>
          <div className="d-lbl">{centerLabel}</div>
        </div>
      </div>
      <div className="legend">
        {data.map((d, i) => (
          <div className="legend-item" key={i}>
            <div className="legend-dot" style={{ background: d.color }} />
            <div className="legend-name">{d.label}</div>
            <div className="legend-pct">{d.pct}%</div>
            <div className="legend-amt" style={{ marginLeft: 6 }}>{fmtLakh(d.amt ?? d.value)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
