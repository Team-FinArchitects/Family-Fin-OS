import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { portfolioAIInsightsApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'

// ── Severity / priority colour maps ──────────────────────────────────────────
const SEVERITY_STYLE = {
  high:   { bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.35)',  color: '#f87171' },
  medium: { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)', color: '#fbbf24' },
  low:    { bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.35)', color: '#34d399' },
}

const PRIORITY_STYLE = {
  high:   { bg: 'rgba(239,68,68,0.12)',  border: 'rgba(239,68,68,0.4)',  color: '#f87171', label: 'HIGH' },
  medium: { bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.4)', color: '#fbbf24', label: 'MEDIUM' },
  low:    { bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.4)', color: '#34d399', label: 'LOW' },
}

const VOLATILITY_COLOR = {
  high:   '#f87171',
  medium: '#fbbf24',
  low:    '#34d399',
}

const CATEGORY_LABELS = {
  rebalancing:     'Rebalancing',
  diversification: 'Diversification',
  risk_reduction:  'Risk Reduction',
  opportunity:     'Opportunity',
}

// ── Risk / Tailwind card ──────────────────────────────────────────────────────
function RiskCard({ item, kind }) {
  const isRisk = kind === 'risk'
  const sev    = (item.severity || 'medium').toLowerCase()
  const style  = SEVERITY_STYLE[sev] || SEVERITY_STYLE.medium
  const title  = isRisk ? item.risk_factor : item.factor
  const desc   = isRisk ? item.description : item.description
  const tags   = isRisk ? (item.affected_sectors || []) : (item.benefiting_sectors || [])
  const impact = item.portfolio_impact || ''

  return (
    <div style={{
      background: 'var(--surface2)',
      border: '1px solid var(--border)',
      borderRadius: 10,
      padding: '14px 16px',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
        {isRisk && (
          <span style={{
            padding: '2px 8px',
            background: style.bg,
            border: `1px solid ${style.border}`,
            borderRadius: 6,
            color: style.color,
            fontSize: 10, fontWeight: 700,
            whiteSpace: 'nowrap', flexShrink: 0, marginTop: 2,
          }}>
            {sev.toUpperCase()}
          </span>
        )}
        {!isRisk && (
          <span style={{
            padding: '2px 8px',
            background: 'rgba(16,185,129,0.12)',
            border: '1px solid rgba(16,185,129,0.35)',
            borderRadius: 6, color: '#34d399',
            fontSize: 10, fontWeight: 700,
            whiteSpace: 'nowrap', flexShrink: 0, marginTop: 2,
          }}>
            TAILWIND
          </span>
        )}
        <div style={{ fontWeight: 600, fontSize: 14 }}>{title}</div>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6, marginBottom: tags.length ? 10 : 0 }}>
        {desc}
      </div>

      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: impact ? 10 : 0 }}>
          {tags.map((t, i) => (
            <span key={i} style={{
              padding: '2px 8px', background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 12, fontSize: 11, color: 'var(--text2)',
            }}>
              {t}
            </span>
          ))}
        </div>
      )}

      {impact && (
        <div style={{
          fontSize: 12, color: 'var(--text2)', lineHeight: 1.5,
          borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 2,
        }}>
          <span style={{ color: 'var(--text3)', fontWeight: 600 }}>Portfolio impact: </span>
          {impact}
        </div>
      )}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function PortfolioAIAnalysisPage() {
  const { memberId } = useParams()
  const navigate     = useNavigate()
  const { showToast } = useApp()

  const [member,      setMember]      = useState(null)
  const [analysis,    setAnalysis]    = useState(null)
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
        const { data } = await portfolioAIInsightsApi.get(memberId)
        if (!cancelled) setAnalysis(data)
      } catch (err) {
        if (err.response?.status !== 404) {
          showToast('Could not load AI analysis.', 'error')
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
      const { data } = await portfolioAIInsightsApi.generate(memberId)
      setAnalysis(data)
      showToast('AI analysis generated!', 'success')
    } catch (err) {
      const detail = err.response?.data?.detail
      showToast(detail || 'Failed to generate AI analysis.', 'error', 5000)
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

  const macro  = analysis?.macro_analysis_json  || null
  const recs   = analysis?.recommendations_json || []

  return (
    <div className="page">
      {/* ── Page Header ───────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ marginBottom: 4 }}>
            <button
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent)', fontSize: 13, padding: 0 }}
              onClick={() => navigate(`/members/${memberId}/portfolio-insights`)}
            >
              ← Back to Portfolio Insights
            </button>
          </div>
          <h2 style={{ fontFamily: 'Playfair Display, serif', fontSize: 22, margin: 0 }}>
            AI Macro Analysis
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
              {analysis && (
                <span style={{ marginLeft: 10, color: 'var(--text3)', fontSize: 11 }}>
                  · Last generated: {fmtDate(analysis.generated_at)}
                </span>
              )}
            </div>
          )}
        </div>

        {analysis && !loading && (
          <button className="btn btn-ghost btn-sm" onClick={handleGenerate} disabled={loading}>
            ↻ Regenerate Analysis
          </button>
        )}
      </div>

      {/* ── Long-running loading state ────────────────────────────────── */}
      {loading && (
        <div className="card" style={{ textAlign: 'center', padding: '56px 24px', marginBottom: 16 }}>
          <div className="spinner" style={{ margin: '0 auto 16px' }} />
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Consulting AI analyst for your portfolio…</div>
          <div style={{ fontSize: 12, color: 'var(--text2)', maxWidth: 400, margin: '0 auto' }}>
            Analysing macroeconomic conditions, geopolitical factors, and their impact on your specific holdings. This may take 15–25 seconds.
          </div>
        </div>
      )}

      {/* ── Empty state (not yet generated) ─────────────────────────── */}
      {!analysis && !loading && (
        <div className="card" style={{ textAlign: 'center', padding: '56px 24px', marginBottom: 16 }}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>🌐</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>AI analysis has not been run yet for this portfolio.</div>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24, maxWidth: 440, margin: '0 auto 24px' }}>
            Get a deep macro and geopolitical analysis — covering RBI policy, crude oil, FII flows, US-China tensions, and tailored recommendations for {member?.name || 'this member'}'s portfolio.
          </div>
          <button className="btn btn-blue" onClick={handleGenerate} disabled={loading}>
            Generate AI Analysis
          </button>
        </div>
      )}

      {/* ── Analysis display ─────────────────────────────────────────── */}
      {analysis && macro && !loading && (
        <>
          {/* ── 1. Macro Risks ───────────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">🌐 Macro Risks</div>
              <div className="sec-sub">Macroeconomic and geopolitical risks affecting your portfolio</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            {(macro.macro_risks || []).length === 0 && (
              <div className="card" style={{ textAlign: 'center', padding: '20px', color: 'var(--text2)', fontSize: 13 }}>
                No macro risks identified.
              </div>
            )}
            {(macro.macro_risks || []).map((risk, i) => (
              <RiskCard key={i} item={risk} kind="risk" />
            ))}
          </div>

          {/* ── 2. Macro Tailwinds ───────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">📈 Macro Tailwinds</div>
              <div className="sec-sub">Positive macroeconomic factors benefiting your holdings</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            {(macro.macro_tailwinds || []).length === 0 && (
              <div className="card" style={{ textAlign: 'center', padding: '20px', color: 'var(--text2)', fontSize: 13 }}>
                No tailwinds identified.
              </div>
            )}
            {(macro.macro_tailwinds || []).map((tw, i) => (
              <RiskCard key={i} item={tw} kind="tailwind" />
            ))}
          </div>

          {/* ── 3. Volatility Risk ───────────────────────────────────── */}
          {macro.volatility_risk && (
            <>
              <div className="sec-hd">
                <div>
                  <div className="sec-title">📊 Volatility Risk</div>
                  <div className="sec-sub">Portfolio volatility based on market-cap and sector composition</div>
                </div>
              </div>
              <div className="card" style={{ marginBottom: 16 }}>
                {(() => {
                  const vr = macro.volatility_risk
                  const rating = (vr.overall_volatility_rating || 'medium').toLowerCase()
                  const color = VOLATILITY_COLOR[rating] || 'var(--text2)'
                  return (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                        <div style={{
                          padding: '6px 18px',
                          background: `${color}22`,
                          border: `1px solid ${color}55`,
                          borderRadius: 8, color,
                          fontSize: 14, fontWeight: 700,
                        }}>
                          {rating.toUpperCase()} VOLATILITY
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
                          {vr.explanation}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        {vr.market_cap_risk && (
                          <div style={{
                            flex: '1 1 200px',
                            background: 'var(--surface2)', border: '1px solid var(--border)',
                            borderRadius: 8, padding: '12px 14px',
                          }}>
                            <div style={{ fontSize: 11, color: 'var(--text3)', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Market Cap Risk</div>
                            <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{vr.market_cap_risk}</div>
                          </div>
                        )}
                        {vr.sector_concentration_risk && (
                          <div style={{
                            flex: '1 1 200px',
                            background: 'var(--surface2)', border: '1px solid var(--border)',
                            borderRadius: 8, padding: '12px 14px',
                          }}>
                            <div style={{ fontSize: 11, color: 'var(--text3)', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Sector Concentration Risk</div>
                            <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{vr.sector_concentration_risk}</div>
                          </div>
                        )}
                      </div>
                    </>
                  )
                })()}
              </div>
            </>
          )}

          {/* ── 4. Portfolio Risk Summary ────────────────────────────── */}
          {macro.portfolio_risk_summary && (
            <>
              <div className="sec-hd">
                <div>
                  <div className="sec-title">🔎 Portfolio Risk Summary</div>
                  <div className="sec-sub">Overall macro risk picture for this portfolio</div>
                </div>
              </div>
              <div className="card" style={{ marginBottom: 16 }}>
                <div style={{
                  fontSize: 14, color: 'var(--text2)', lineHeight: 1.8,
                  borderLeft: '3px solid var(--accent)', paddingLeft: 14,
                }}>
                  {macro.portfolio_risk_summary}
                </div>
              </div>
            </>
          )}

          {/* ── 5. Recommendations ───────────────────────────────────── */}
          <div className="sec-hd">
            <div>
              <div className="sec-title">💡 Recommendations</div>
              <div className="sec-sub">Priority-sorted action plan based on macro analysis</div>
            </div>
          </div>
          <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
            {recs.length === 0 && (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text2)', fontSize: 13 }}>
                No recommendations generated.
              </div>
            )}
            {[...recs]
              .sort((a, b) => {
                const order = { high: 0, medium: 1, low: 2 }
                return (order[a.priority] ?? 2) - (order[b.priority] ?? 2)
              })
              .map((rec, i, arr) => {
                const ps = PRIORITY_STYLE[rec.priority] || PRIORITY_STYLE.low
                const catLabel = CATEGORY_LABELS[rec.category] || rec.category || ''
                return (
                  <div key={i} style={{
                    padding: '14px 16px',
                    borderBottom: i < arr.length - 1 ? '1px solid var(--border)' : 'none',
                    display: 'flex', gap: 14, alignItems: 'flex-start',
                  }}>
                    <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start', marginTop: 2 }}>
                      <span style={{
                        padding: '3px 10px',
                        background: ps.bg, border: `1px solid ${ps.border}`,
                        borderRadius: 6, color: ps.color,
                        fontSize: 10, fontWeight: 700,
                      }}>
                        {ps.label}
                      </span>
                      {catLabel && (
                        <span style={{
                          padding: '2px 8px',
                          background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
                          borderRadius: 12, color: 'var(--text3)',
                          fontSize: 10,
                        }}>
                          {catLabel}
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{rec.action}</div>
                      <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6 }}>{rec.rationale}</div>
                    </div>
                  </div>
                )
              })
            }
          </div>

          {/* ── Disclaimer ───────────────────────────────────────────── */}
          <div style={{
            fontSize: 11, color: 'var(--text3)', textAlign: 'center', padding: '0 0 24px',
            lineHeight: 1.6,
          }}>
            ⚠ AI-generated macro analysis for informational purposes only.
            Consult a SEBI-registered financial advisor before making investment decisions.
          </div>
        </>
      )}
    </div>
  )
}
