import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { portfolioInsightsApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'

// ── Palette for allocation donut ─────────────────────────────────────────────
const ALLOCATION_COLORS = {
  large_cap:     '#2563eb',
  mid_cap:       '#8b5cf6',
  small_cap:     '#06b6d4',
  debt:          '#d97706',
  hybrid:        '#10b981',
  international: '#f43f5e',
}
const ALLOCATION_LABELS = {
  large_cap:     'Large Cap',
  mid_cap:       'Mid Cap',
  small_cap:     'Small Cap',
  debt:          'Debt',
  hybrid:        'Hybrid',
  international: 'International',
}

// ── Score ring (SVG gauge) ────────────────────────────────────────────────────
function ScoreRing({ score }) {
  const r    = 52
  const circ = 2 * Math.PI * r
  const fill = (score / 100) * circ

  const color =
    score >= 80 ? '#10b981' :
    score >= 60 ? '#2563eb' :
    score >= 40 ? '#f59e0b' :
                  '#ef4444'

  return (
    <svg width="140" height="140" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="14" />
      <circle
        cx="70" cy="70" r={r}
        fill="none"
        stroke={color}
        strokeWidth="14"
        strokeDasharray={`${fill} ${circ}`}
        strokeDashoffset={circ * 0.25}
        strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 0.8s ease' }}
      />
      <text x="70" y="65" textAnchor="middle" fill="var(--text)" fontSize="26" fontWeight="700" fontFamily="Playfair Display, serif">
        {score}
      </text>
      <text x="70" y="84" textAnchor="middle" fill="var(--text2)" fontSize="11" fontFamily="Outfit, sans-serif">
        / 100
      </text>
    </svg>
  )
}

// ── Allocation donut ──────────────────────────────────────────────────────────
function AllocationDonut({ breakdown }) {
  const entries = Object.entries(breakdown).filter(([, v]) => v > 0)
  const total = entries.reduce((s, [, v]) => s + v, 0)
  const r = 46
  const cx = 55, cy = 55
  const circ = 2 * Math.PI * r
  const gap = 1.5
  let offset = 0
  const segments = entries.map(([k, v]) => {
    const pct = v / (total || 1)
    const len = pct * circ - gap
    const seg = { key: k, pct: v, len, offset, color: ALLOCATION_COLORS[k] || '#888' }
    offset += pct * circ
    return seg
  })

  return (
    <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
      <svg viewBox="0 0 110 110" width="110" height="110" style={{ flexShrink: 0 }}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="18" />
        {segments.map((s) => (
          <circle
            key={s.key}
            cx={cx} cy={cy} r={r}
            fill="none"
            stroke={s.color}
            strokeWidth="18"
            strokeDasharray={`${s.len} ${circ}`}
            strokeDashoffset={-s.offset}
          >
            <title>{ALLOCATION_LABELS[s.key]}: {s.pct}%</title>
          </circle>
        ))}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {entries.map(([k, v]) => (
          <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: ALLOCATION_COLORS[k] || '#888', flexShrink: 0 }} />
            <span style={{ color: 'var(--text2)', minWidth: 90 }}>{ALLOCATION_LABELS[k] || k}</span>
            <span style={{ fontWeight: 600 }}>{v}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Horizontal bar for sector concentration ───────────────────────────────────
function SectorBar({ label, pct }) {
  const flag = Number(pct) > 30
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
        <span style={{ color: flag ? 'var(--red-lt)' : 'var(--text2)' }}>{label}</span>
        <span style={{ fontWeight: 600, color: flag ? 'var(--red-lt)' : 'var(--text)' }}>{Number(pct).toFixed(1)}%</span>
      </div>
      <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{
          height: '100%',
          width: `${Math.min(Number(pct), 100)}%`,
          background: flag ? 'var(--red-lt)' : 'var(--accent)',
          borderRadius: 3,
          transition: 'width 0.5s ease',
        }} />
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function PortfolioInsightsPage() {
  const { memberId } = useParams()
  const navigate     = useNavigate()
  const { showToast } = useApp()

  const [member,      setMember]      = useState(null)
  const [insights,    setInsights]    = useState(null)
  const [loading,     setLoading]     = useState(false)
  const [initialLoad, setInitialLoad] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function init() {
      setInitialLoad(true)
      const membersRes = await membersApi.list().catch(() => ({ data: [] }))
      const found = membersRes.data.find(m => String(m.id) === String(memberId))
      if (!cancelled) setMember(found || { id: memberId, name: 'Member' })

      try {
        const { data } = await portfolioInsightsApi.get(memberId)
        if (!cancelled) setInsights(data)
      } catch (err) {
        if (err.response?.status !== 404) {
          showToast('Could not load insights.', 'error')
        }
      } finally {
        if (!cancelled) setInitialLoad(false)
      }
    }
    init()
    return () => { cancelled = true }
  }, [memberId])

  async function handleGenerate() {
    setLoading(true)
    try {
      const { data } = await portfolioInsightsApi.generate(memberId)
      setInsights(data)
      showToast('Portfolio insights generated!', 'success')
    } catch (err) {
      const detail = err.response?.data?.detail
      showToast(detail || 'Failed to generate insights.', 'error', 5000)
    } finally {
      setLoading(false)
    }
  }

  async function handleRefresh() {
    setLoading(true)
    try {
      const { data } = await portfolioInsightsApi.refresh(memberId)
      setInsights(data)
      showToast('Insights refreshed!', 'success')
    } catch (err) {
      const detail = err.response?.data?.detail
      showToast(detail || 'Failed to refresh insights.', 'error', 5000)
    } finally {
      setLoading(false)
    }
  }

  function fmtDate(iso) {
    if (!iso) return '—'
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  }

  function triggeredByLabel(triggered_by) {
    return triggered_by === 'cas_upload' ? 'Auto-generated after CAS upload' : 'Manually refreshed'
  }

  if (initialLoad) {
    return (
      <div className="page">
        <div className="empty-state">
          <div className="spinner" />
          <p style={{ marginTop: 12, color: 'var(--text2)', fontSize: 13 }}>Loading…</p>
        </div>
      </div>
    )
  }

  const ij = insights?.insight_json || null

  return (
    <div className="page">
      {/* ── Page Header ───────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <button
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text2)', fontSize: 13, padding: 0 }}
              onClick={() => navigate(-1)}
            >
              ← Back
            </button>
          </div>
          <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: 22, margin: 0 }}>
            Portfolio Insights
          </h2>
          {member && (
            <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 4 }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 22, height: 22, borderRadius: '50%',
                background: member.color || '#2563eb', color: '#fff',
                fontSize: 10, fontWeight: 700, marginRight: 6,
              }}>
                {member.initials || String(member.name || '').slice(0, 2).toUpperCase()}
              </span>
              {member.name}
              {insights && (
                <span style={{ marginLeft: 10, color: 'var(--text3)', fontSize: 11 }}>
                  · Last updated: {fmtDate(insights.last_updated)} · {triggeredByLabel(insights.triggered_by)}
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {insights && !loading && (
            <button className="btn btn-ghost btn-sm" onClick={handleRefresh} disabled={loading}>
              ↻ Refresh Insights
            </button>
          )}
          {!insights && !loading && (
            <button className="btn btn-blue btn-sm" onClick={handleGenerate} disabled={loading}>
              ✨ Generate Insights
            </button>
          )}
        </div>
      </div>

      {/* ── Loading state ─────────────────────────────────────────────── */}
      {loading && (
        <div className="card" style={{ textAlign: 'center', padding: '48px 24px', marginBottom: 16 }}>
          <div className="spinner" style={{ margin: '0 auto 16px' }} />
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Analyzing your portfolio…</div>
          <div style={{ fontSize: 12, color: 'var(--text2)' }}>
            AI is examining fund overlap, sector exposure, and concentration risks. This may take 15–30 seconds.
          </div>
        </div>
      )}

      {/* ── Empty state ───────────────────────────────────────────────── */}
      {!insights && !loading && (
        <div className="card" style={{ textAlign: 'center', padding: '48px 24px', marginBottom: 16 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📊</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>No insights generated yet</div>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 20, maxWidth: 400, margin: '0 auto 20px' }}>
            Generate a deep AI analysis of {member?.name || 'this member'}'s portfolio — allocation, overlaps, risks, and sector exposure.
          </div>
          <button className="btn btn-blue" onClick={handleGenerate} disabled={loading}>
            ✨ Generate Insights
          </button>
        </div>
      )}

      {/* ── Insights display ─────────────────────────────────────────── */}
      {insights && ij && !loading && (
        <>
          {/* ── 1. Portfolio Score ───────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">🎯 Portfolio Health Score</div>
              <div className="sec-sub">Based on diversification, overlap, performance, and concentration</div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 32, flexWrap: 'wrap' }}>
              <ScoreRing score={insights.portfolio_score ?? 0} />
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'Playfair Display, serif', marginBottom: 10 }}>
                  {insights.portfolio_score >= 80 ? 'Excellent' :
                   insights.portfolio_score >= 60 ? 'Good' :
                   insights.portfolio_score >= 40 ? 'Fair' : 'Needs Attention'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.7 }}>
                  {insights.summary}
                </div>
                <div style={{ display: 'flex', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
                  {[
                    { label: 'Diversification', max: 30 },
                    { label: 'Low Overlap',     max: 25 },
                    { label: 'Performance',     max: 25 },
                    { label: 'Concentration',   max: 20 },
                  ].map(({ label, max }) => (
                    <div key={label} style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 10, color: 'var(--text3)', marginBottom: 2 }}>{label}</div>
                      <div style={{ fontSize: 11, color: 'var(--text2)' }}>/{max} pts</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ── 2. Portfolio Allocation ──────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">📊 Portfolio Allocation</div>
              <div className="sec-sub">Category-wise breakdown of your portfolio</div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            <AllocationDonut breakdown={ij.allocation_analysis?.breakdown || {}} />
            {ij.allocation_analysis?.risk_flags?.length > 0 && (
              <div style={{ marginTop: 16 }}>
                {ij.allocation_analysis.risk_flags.map((flag, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'flex-start', gap: 8,
                    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                    borderRadius: 8, padding: '8px 12px', marginBottom: 6, fontSize: 12,
                  }}>
                    <span style={{ color: '#f87171', flexShrink: 0 }}>⚠</span>
                    <span style={{ color: 'var(--text2)' }}>{flag}</span>
                  </div>
                ))}
              </div>
            )}
            {ij.allocation_analysis?.observations?.length > 0 && (
              <div style={{ marginTop: 12 }}>
                {ij.allocation_analysis.observations.map((obs, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'flex-start', gap: 8,
                    padding: '6px 0', borderTop: i > 0 ? '1px solid var(--border)' : 'none',
                    fontSize: 12, color: 'var(--text2)', lineHeight: 1.6,
                  }}>
                    <span style={{ color: 'var(--accent)', flexShrink: 0 }}>💡</span>
                    {obs}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── 3. Overlapping Funds ─────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">🔁 Overlapping Funds</div>
              <div className="sec-sub">Fund pairs with significant shared holdings or category exposure</div>
            </div>
          </div>
          {!ij.overlapping_funds?.length ? (
            <div className="card" style={{ marginBottom: 16, textAlign: 'center', padding: '24px 16px' }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>✅</div>
              <div style={{ fontSize: 13, color: 'var(--text2)' }}>No significant fund overlap detected — great diversification!</div>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--surface2)' }}>
                      {['Fund A', 'Fund B', 'Overlap %', 'Common Holdings', 'Observation'].map(h => (
                        <th key={h} style={{
                          padding: '10px 12px', textAlign: 'left', fontWeight: 600,
                          fontSize: 11, color: 'var(--text2)', whiteSpace: 'nowrap',
                          borderBottom: '1px solid var(--border)',
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ij.overlapping_funds.map((row, i) => (
                      <tr key={i} style={{ borderBottom: i < ij.overlapping_funds.length - 1 ? '1px solid var(--border)' : 'none' }}>
                        <td style={{ padding: '12px 12px', fontWeight: 600, maxWidth: 180, lineHeight: 1.3 }}>{row.fund_a}</td>
                        <td style={{ padding: '12px 12px', fontWeight: 600, maxWidth: 180, lineHeight: 1.3 }}>{row.fund_b}</td>
                        <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                          <span style={{
                            padding: '2px 8px', borderRadius: 6,
                            background: row.overlap_percentage > 60 ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)',
                            color: row.overlap_percentage > 60 ? '#f87171' : '#fbbf24',
                            fontWeight: 700, fontSize: 12,
                          }}>
                            {row.overlap_percentage}%
                          </span>
                        </td>
                        <td style={{ padding: '12px 12px', fontSize: 11, color: 'var(--text2)' }}>
                          {(row.common_holdings || []).slice(0, 3).join(', ') || '—'}
                        </td>
                        <td style={{ padding: '12px 12px', fontSize: 12, color: 'var(--text2)', maxWidth: 240, lineHeight: 1.5 }}>
                          {row.observation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── 4. Underperforming Funds ─────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">📉 Underperforming Funds</div>
              <div className="sec-sub">Funds lagging their benchmark by more than 2% annually</div>
            </div>
          </div>
          {!ij.underperforming_funds?.length ? (
            <div className="card" style={{ marginBottom: 16, textAlign: 'center', padding: '24px 16px' }}>
              <div style={{ fontSize: 28, marginBottom: 8 }}>✅</div>
              <div style={{ fontSize: 13, color: 'var(--text2)' }}>All funds are tracking their benchmarks well — no underperformers detected.</div>
            </div>
          ) : (
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--surface2)' }}>
                      {['Fund Name', 'Benchmark', '1-Yr Under-perf', '3-Yr Under-perf', 'Observation'].map(h => (
                        <th key={h} style={{
                          padding: '10px 12px', textAlign: 'left', fontWeight: 600,
                          fontSize: 11, color: 'var(--text2)', whiteSpace: 'nowrap',
                          borderBottom: '1px solid var(--border)',
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ij.underperforming_funds.map((row, i) => (
                      <tr key={i} style={{ borderBottom: i < ij.underperforming_funds.length - 1 ? '1px solid var(--border)' : 'none' }}>
                        <td style={{ padding: '12px 12px', fontWeight: 600, maxWidth: 200, lineHeight: 1.3 }}>{row.fund_name}</td>
                        <td style={{ padding: '12px 12px', fontSize: 12, color: 'var(--text2)' }}>{row.benchmark}</td>
                        <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                          <span style={{ color: 'var(--red-lt)', fontWeight: 700 }}>-{row.underperformance_1yr}%</span>
                        </td>
                        <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                          <span style={{ color: 'var(--red-lt)', fontWeight: 700 }}>-{row.underperformance_3yr}%</span>
                        </td>
                        <td style={{ padding: '12px 12px', fontSize: 12, color: 'var(--text2)', maxWidth: 240, lineHeight: 1.5 }}>
                          {row.observation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── 5. Risk Analysis ─────────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">⚠ Risk Analysis</div>
              <div className="sec-sub">Concentration risk by fund, AMC, and category</div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            {(() => {
              const cr = ij.portfolio_risk?.concentration_risk || {}
              const metrics = [
                { label: 'Top 2 Funds',  value: cr.top_2_funds_percentage,  threshold: 45, unit: '%' },
                { label: 'Top AMC',      value: cr.top_amc_percentage,       threshold: 50, unit: '%' },
                { label: 'Top Category', value: cr.top_category_percentage,  threshold: 50, unit: '%' },
              ]
              return (
                <>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                    {metrics.map(m => {
                      const breach = (m.value || 0) > m.threshold
                      return (
                        <div key={m.label} style={{
                          flex: '1 1 140px',
                          background: breach ? 'rgba(239,68,68,0.08)' : 'var(--surface2)',
                          border: `1px solid ${breach ? 'rgba(239,68,68,0.3)' : 'var(--border)'}`,
                          borderRadius: 10, padding: '14px 16px', textAlign: 'center',
                        }}>
                          <div style={{ fontSize: 22, fontWeight: 700, color: breach ? '#f87171' : 'var(--text)' }}>
                            {(m.value ?? 0).toFixed(1)}{m.unit}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 4 }}>{m.label}</div>
                          <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 2 }}>
                            Threshold: {m.threshold}{m.unit}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  {cr.flags?.length > 0 && (
                    <div>
                      {cr.flags.map((flag, i) => (
                        <div key={i} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 8,
                          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                          borderRadius: 8, padding: '8px 12px', marginBottom: 6, fontSize: 12,
                        }}>
                          <span style={{ color: '#f87171', flexShrink: 0 }}>⚠</span>
                          <span style={{ color: 'var(--text2)' }}>{flag}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!cr.flags?.length && (
                    <div style={{ fontSize: 12, color: 'var(--green-lt)' }}>
                      ✅ No concentration risk flags — portfolio is well-distributed.
                    </div>
                  )}
                </>
              )
            })()}
          </div>

          {/* ── 6. Sector Concentration ──────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">🏭 Sector Concentration</div>
              <div className="sec-sub">Estimated sector exposure across all funds</div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            {(() => {
              const sc = ij.sector_concentration || {}
              const entries = Object.entries(sc.breakdown || {}).sort(([, a], [, b]) => b - a)
              if (!entries.length) return <div style={{ fontSize: 13, color: 'var(--text2)' }}>No sector data available.</div>
              return (
                <>
                  <div style={{ marginBottom: 12 }}>
                    {entries.map(([sector, pct]) => (
                      <SectorBar key={sector} label={sector} pct={pct} />
                    ))}
                  </div>
                  {sc.risk_flags?.length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      {sc.risk_flags.map((flag, i) => (
                        <div key={i} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 8,
                          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                          borderRadius: 8, padding: '8px 12px', marginBottom: 6, fontSize: 12,
                        }}>
                          <span style={{ color: '#f87171', flexShrink: 0 }}>⚠</span>
                          <span style={{ color: 'var(--text2)' }}>{flag}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )
            })()}
          </div>

          {/* ── CTA — Part B AI Analysis ─────────────────────────────── */}
          <div className="card" style={{
            marginBottom: 24,
            background: 'linear-gradient(135deg, rgba(37,99,235,0.12) 0%, rgba(139,92,246,0.10) 100%)',
            border: '1px solid rgba(37,99,235,0.3)',
            borderRadius: 14,
            padding: '24px 24px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            flexWrap: 'wrap', gap: 16,
          }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700, letterSpacing: 1, marginBottom: 6, textTransform: 'uppercase' }}>
                AI-Powered Deep Dive
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, fontFamily: 'Playfair Display, serif', marginBottom: 6 }}>
                Get Macro &amp; Geopolitical Analysis
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
                Understand how global and Indian macroeconomic factors — RBI policy, crude oil, FII flows, geopolitical events — impact your portfolio, with actionable recommendations.
              </div>
            </div>
            <button
              className="btn btn-blue"
              onClick={() => navigate(`/members/${memberId}/portfolio-insights/ai-analysis`)}
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              View AI Analysis →
            </button>
          </div>

          {/* ── Disclaimer ───────────────────────────────────────────── */}
          <div style={{
            fontSize: 11, color: 'var(--text3)', textAlign: 'center', padding: '0 0 24px',
            lineHeight: 1.6,
          }}>
            ⚠ AI-generated analysis for informational purposes only.
            Consult a SEBI-registered financial advisor before making investment decisions.
          </div>
        </>
      )}
    </div>
  )
}
