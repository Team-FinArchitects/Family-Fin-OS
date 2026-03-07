import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { portfolioInsightsApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'

// ── Palette for allocation donut ─────────────────────────────────────────────
const ALLOCATION_COLORS = {
  large_cap: '#2563eb',
  mid_cap: '#8b5cf6',
  small_cap: '#06b6d4',
  debt: '#d97706',
  hybrid: '#10b981',
  international: '#f43f5e',
}
const ALLOCATION_LABELS = {
  large_cap: 'Large Cap',
  mid_cap: 'Mid Cap',
  small_cap: 'Small Cap',
  debt: 'Debt',
  hybrid: 'Hybrid',
  international: 'International',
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

// ── Overlap Cluster Card (Minimalist) ───────────────────────────────────────────
function OverlapClusterCard({ cluster, idx, total }) {
  const [expanded, setExpanded] = useState(false)
  const maxPct = cluster.overlap_range?.max || 0
  const isHigh = maxPct >= 60
  const isCritical = maxPct >= 70

  let badgeColor = '#fbbf24'
  let badgeBg = 'rgba(245,158,11,0.12)'
  let badgeLabel = 'Medium'
  if (isCritical) {
    badgeColor = '#e11d48'
    badgeBg = 'rgba(225,29,72,0.12)'
    badgeLabel = 'Critical'
  } else if (isHigh) {
    badgeColor = '#f87171'
    badgeBg = 'rgba(248,113,113,0.12)'
    badgeLabel = 'High'
  }

  const pairs = (cluster.pairs || []).filter(p => p.overlap_percentage < 100)
  const funds = cluster.funds || []

  // Calculate SVG heights based on number of funds
  // Assuming each fund row is roughly 34px tall + padding.
  const svgHeight = Math.max(80, (funds.length - 1) * 34 + 20)
  const middleY = svgHeight / 2
  const topY = 15
  const bottomY = svgHeight - 15

  return (
    <div style={{
      display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16, padding: '24px 0',
      borderBottom: idx < total - 1 ? '1px solid var(--border)' : 'none', alignItems: 'center'
    }}>
      {/* Container for Desktop Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', alignItems: 'center', gap: 16 }} className="min-overlap-grid">

        {/* LEFT: Fund List */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {funds.map((fund, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
              padding: '8px 0', borderBottom: i < funds.length - 1 ? '1px solid var(--border)' : 'none',
              borderTop: i === 0 ? '1px solid var(--border)' : 'none'
            }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)', lineHeight: 1.3, flex: 1, paddingRight: 8 }}>
                {fund}
              </span>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingTop: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', color: 'var(--text3)', textTransform: 'uppercase' }}>
              {funds.length} funds
            </span>
          </div>
        </div>

        {/* MIDDLE: S-Curve Connector */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: svgHeight + 'px' }} className="hide-mobile">
          <svg width="90" height={svgHeight} viewBox={`0 0 90 ${svgHeight}`} fill="none" style={{ overflow: 'visible' }}>
            <path d={`M 10 ${middleY} C 10 ${topY}, 80 ${topY}, 80 ${topY}`} stroke="var(--border2)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <path d={`M 10 ${middleY} C 10 ${bottomY}, 80 ${bottomY}, 80 ${bottomY}`} stroke="var(--border2)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
            <circle cx="10" cy={middleY} r="3" fill="var(--text3)" />
            <circle cx="80" cy={topY} r="3" fill="var(--text3)" />
            <circle cx="80" cy={bottomY} r="3" fill="var(--text3)" />
            <text x="45" y={middleY - 3} textAnchor="middle" fontSize="10" fill="var(--text2)" fontFamily="Outfit, sans-serif" fontWeight="600">{maxPct}%</text>
            <text x="45" y={middleY + 8} textAnchor="middle" fontSize="9" fill="var(--text3)" fontFamily="Outfit, sans-serif">overlap</text>
          </svg>
        </div>

        {/* RIGHT: Recommendation Card */}
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '18px 20px', marginLeft: 4, position: 'relative' }}>
          <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            Recommended
            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 100, letterSpacing: '0.02em', background: badgeBg, color: badgeColor, border: `1px solid ${badgeColor}33` }}>
              {badgeLabel} · {maxPct}%
            </span>
          </div>
          {cluster.suggested_fund && (
            <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--border)', fontSize: 12, color: 'var(--text2)', display: 'flex', alignItems: 'flex-start', gap: 8, lineHeight: 1.6 }}>
              <span style={{ color: 'var(--text3)', flexShrink: 0, marginTop: 2 }}>→</span>
              <span>
                Retain{' '}
                <span style={{
                  display: 'inline-block',
                  background: 'rgba(37,99,235,0.15)',
                  color: '#2563eb',
                  border: '1.5px solid rgba(37,99,235,0.45)',
                  borderRadius: 6,
                  padding: '2px 9px',
                  fontSize: 12,
                  fontWeight: 700,
                  lineHeight: 1.5,
                }}>
                  {cluster.suggested_fund}
                </span>
                {' '}and consider exiting the rest.
              </span>
            </div>
          )}
          <div style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.6, fontWeight: 400 }}>
            {cluster.recommendation || 'These funds share significant holdings. Consider consolidating to avoid paying overlapping expense ratios for the same exposure.'}
          </div>
        </div>

      </div>

      {/* Expandable pairwise detail */}
      {pairs.length > 0 && (
        <div style={{ width: '100%' }}>
          <button
            onClick={() => setExpanded(e => !e)}
            style={{ width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--border)', padding: '10px 0', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontFamily: 'Outfit, sans-serif', fontSize: 11, fontWeight: 600, color: 'var(--text3)', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'left', transition: 'color 0.15s' }}
            onMouseOver={e => e.currentTarget.style.color = 'var(--text2)'}
            onMouseOut={e => e.currentTarget.style.color = 'var(--text3)'}
          >
            <span style={{ transition: 'transform 0.2s', transform: expanded ? 'rotate(180deg)' : 'none', display: 'inline-block' }}>▼</span>
            Show Pairwise Comparisons
          </button>

          <div style={{ maxHeight: expanded ? '800px' : '0', overflow: 'hidden', transition: 'max-height 0.3s ease-in-out', opacity: expanded ? 1 : 0, transitionDelay: 'opacity 0.1s' }}>
            <div style={{ padding: '16px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 12 }}>
                Overlap matches across {cluster.cluster_name || 'this group'}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3)', padding: '6px 0', borderBottom: '1px solid var(--border)', textAlign: 'left' }}>Fund A</th>
                    <th style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3)', padding: '6px 0', borderBottom: '1px solid var(--border)', textAlign: 'right' }}>Match %</th>
                    <th style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text3)', padding: '6px 0', borderBottom: '1px solid var(--border)', textAlign: 'right' }}>Fund B</th>
                  </tr>
                </thead>
                <tbody>
                  {pairs.map((p, i) => (
                    <tr key={i}>
                      <td style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: 12, color: 'var(--text)', verticalAlign: 'middle', maxWidth: '30%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.fund_a}
                      </td>
                      <td style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.03)', verticalAlign: 'middle', textAlign: 'right', width: 140 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                          <span style={{ fontSize: 12, fontWeight: 600, color: p.overlap_percentage > 60 ? '#f87171' : '#fbbf24' }}>
                            {p.overlap_percentage}%
                          </span>
                          <div style={{ width: 48, height: 4, background: 'var(--surface)', borderRadius: 2, overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${p.overlap_percentage}%`, background: p.overlap_percentage > 60 ? '#f87171' : '#fbbf24', borderRadius: 2 }} />
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: 12, color: 'var(--text)', verticalAlign: 'middle', textAlign: 'right', maxWidth: '30%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.fund_b}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function PortfolioInsightsPage() {
  const { memberId } = useParams()
  const navigate = useNavigate()
  const { showToast } = useApp()

  const [member, setMember] = useState(null)
  const [insights, setInsights] = useState(null)
  const [loading, setLoading] = useState(false)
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
          {(() => {
            const clusters = ij.overlap_clusters || []
            const allPairs = (ij.overlapping_funds || []).filter(p => p.overlap_percentage < 100)
            const clusteredFunds = new Set(clusters.flatMap(c => c.funds || []))
            const standalone = allPairs.filter(p => !clusteredFunds.has(p.fund_a) && !clusteredFunds.has(p.fund_b))

            // Filter out clusters that are 100% overlap
            const enriched = clusters
              .map(c => ({
                ...c,
                pairs: allPairs.filter(p => (c.funds || []).includes(p.fund_a) && (c.funds || []).includes(p.fund_b)),
              }))
              .filter(c => c.overlap_range?.max < 100 && c.overlap_range?.min < 100)

            const hasAny = enriched.length > 0 || standalone.length > 0

            return (
              <>
                <div className="sec-hd">
                  <div>
                    <div className="sec-title">🔁 Overlapping Funds</div>
                    <div className="sec-sub">
                      {enriched.length > 0
                        ? `${enriched.length} overlap cluster${enriched.length !== 1 ? 's' : ''} · ${enriched.reduce((n, c) => n + (c.funds?.length || 0), 0)} funds involved`
                        : 'Fund pairs with shared holdings or category exposure'}
                    </div>
                  </div>
                </div>

                {!hasAny && (
                  <div className="card" style={{ marginBottom: 16, textAlign: 'center', padding: '24px 16px' }}>
                    <div style={{ fontSize: 28, marginBottom: 8 }}>✅</div>
                    <div style={{ fontSize: 13, color: 'var(--text2)' }}>No significant fund overlap detected — great diversification!</div>
                  </div>
                )}

                {/* High-overlap cluster cards */}
                {enriched.length > 0 && (
                  <div style={{ marginBottom: standalone.length ? 8 : 16 }}>
                    {enriched.map((c, i) => (
                      <OverlapClusterCard key={i} cluster={c} idx={i} total={enriched.length} />
                    ))}
                  </div>
                )}

                {/* Moderate / standalone pairs (30–50%) */}
                {standalone.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    <div style={{
                      fontSize: 11, color: 'var(--text3)', fontWeight: 600,
                      letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 8,
                    }}>
                      Moderate Overlap (30–50%)
                    </div>
                    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                      {standalone.map((row, i) => (
                        <div key={i} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 10,
                          padding: '10px 14px', fontSize: 12,
                          borderBottom: i < standalone.length - 1 ? '1px solid var(--border)' : 'none',
                        }}>
                          <span style={{
                            padding: '1px 7px', borderRadius: 4, fontWeight: 700,
                            fontSize: 11, flexShrink: 0, marginTop: 2,
                            background: 'rgba(245,158,11,0.12)', color: '#fbbf24',
                          }}>{row.overlap_percentage}%</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ color: 'var(--text)', lineHeight: 1.4 }}>
                              {row.fund_a} <span style={{ color: 'var(--text3)' }}>↔</span> {row.fund_b}
                            </div>
                            {row.observation && (
                              <div style={{ color: 'var(--text2)', marginTop: 3, lineHeight: 1.5 }}>
                                {row.observation}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )
          })()}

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
                { label: 'Top 2 Funds', value: cr.top_2_funds_percentage, threshold: 45, unit: '%' },
                { label: 'Top AMC', value: cr.top_amc_percentage, threshold: 50, unit: '%' },
                { label: 'Top Category', value: cr.top_category_percentage, threshold: 50, unit: '%' },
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
