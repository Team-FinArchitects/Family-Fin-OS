import { useState, useEffect } from 'react'
import { taxApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import { fmtLakh } from '../utils/format'
import MemberTabs from '../components/MemberTabs'
import MemberBanner from '../components/MemberBanner'
import MV from '../components/MV'

export default function TaxHarvestPage() {
  const { fy, showToast, selectedMember } = useApp()
  const [members,  setMembers]  = useState([])
  const [plan,     setPlan]     = useState(null)
  const [loading,  setLoading]  = useState(false)
  const [generated, setGenerated] = useState(false)

  useEffect(() => {
    membersApi.list().then(r => setMembers(r.data)).catch(() => {})
  }, [])

  // Clear plan whenever member or FY changes
  useEffect(() => {
    setPlan(null)
    setGenerated(false)
  }, [selectedMember, fy])

  async function generatePlan() {
    const id = selectedMember === 'all' ? null : parseInt(selectedMember)
    if (!id) {
      showToast('Please select a specific member from the tabs above.', 'error', 4000)
      return
    }
    setLoading(true)
    setPlan(null)
    try {
      const { data } = await taxApi.agentPlan(id, fy)
      setPlan(data)
      setGenerated(true)
    } catch (err) {
      const detail = err.response?.data?.detail
      showToast(detail || 'Failed to generate harvest plan.', 'error', 5000)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      {/* ── Member selector tabs ──────────────────────────────────────── */}
      <MemberTabs members={members} />
      <MemberBanner members={members} />

      {/* ── AI Agent prompt card ──────────────────────────────────────── */}
      <div className="card" style={{
        background: 'linear-gradient(135deg,rgba(37,99,235,0.08),rgba(8,145,178,0.08))',
        borderColor: 'rgba(37,99,235,0.3)',
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <div style={{ fontSize: 26, flexShrink: 0 }}>🤖</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
              AI Tax Harvesting Agent
            </div>
            <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6, marginBottom: 10 }}>
              Reads your mutual fund folios, computes LTCG/STCG, applies the{' '}
              <strong>₹1.25 L LTCG exemption (equity only)</strong> at{' '}
              <strong>12.5 % LTCG / 20 % STCG</strong> (post Budget 2024), and
              recommends only the funds worth harvesting — not your entire portfolio.
            </div>

            {/* Warning when no specific member is selected */}
            {selectedMember === 'all' && (
              <div style={{
                fontSize: 12, color: '#f59e0b',
                background: 'rgba(245,158,11,0.1)',
                border: '1px solid rgba(245,158,11,0.3)',
                borderRadius: 6, padding: '6px 10px', marginBottom: 10,
              }}>
                ⚠ Select a specific member from the tabs above to generate a harvest plan.
              </div>
            )}

            <button
              className="btn btn-blue btn-sm"
              onClick={generatePlan}
              disabled={loading || selectedMember === 'all'}
            >
              {loading
                ? <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                    Generating…
                  </span>
                : '🌾 Generate Harvest Plan'}
            </button>

            {plan && !loading && (
              <button
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: 8 }}
                onClick={generatePlan}
              >
                ↻ Refresh
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Loading state ─────────────────────────────────────────────── */}
      {loading && (
        <div className="empty-state">
          <div className="spinner" />
          <p style={{ marginTop: 12, color: 'var(--text2)', fontSize: 13 }}>
            AI agent is analysing your portfolio… this may take a few seconds.
          </p>
        </div>
      )}

      {/* ── Empty prompt (before first generate) ──────────────────────── */}
      {!plan && !loading && !generated && selectedMember !== 'all' && (
        <div className="empty-state">
          <div className="empty-icon">🌾</div>
          <p>Click <strong>Generate Harvest Plan</strong> to see AI-powered,
            member-specific tax harvesting recommendations.</p>
        </div>
      )}

      {/* ── Plan results ─────────────────────────────────────────────── */}
      {plan && !loading && (
        <HarvestPlanView plan={plan} fy={fy} showToast={showToast} />
      )}
    </div>
  )
}


// ── Sub-component: full structured plan view ──────────────────────────────────
function HarvestPlanView({ plan, fy, showToast }) {
  const {
    summary,
    harvest_recommendations: recs,
    loss_booking,
    reinvestment_suggestions: reinvest,
    ai_commentary,
  } = plan

  const exPct = Math.min(
    Math.round((summary.exemption_used / summary.exemption_limit) * 100),
    100,
  )

  return (
    <>
      {/* ── Section A: Harvesting Summary ─────────────────────────────── */}
      <div className="sec-hd">
        <div>
          <div className="sec-title">📊 Harvesting Summary</div>
          <div className="sec-sub">FY {fy} · {summary.member_name}</div>
        </div>
      </div>

      <div className="stats-row">
        {[
          {
            icon: '💰', label: 'Total Equity LTCG',
            value: fmtLakh(summary.total_equity_gain),
            sub: 'Equity funds gain',        color: 'var(--gold)',
          },
          {
            icon: '📊', label: 'Exemption Remaining',
            value: fmtLakh(summary.exemption_remaining),
            sub: 'of ₹1.25 L limit',         color: 'var(--green)',
          },
          {
            icon: '✅', label: 'Est. Tax Saved',
            value: fmtLakh(summary.tax_saved_estimate),
            sub: 'At 12.5 % LTCG rate',      color: 'var(--accent)',
          },
          {
            icon: '🎯', label: 'Funds to Harvest',
            value: String(summary.funds_recommended),
            sub: 'Recommended only',          color: 'var(--blue, #2563eb)',
          },
        ].map((c, i) => (
          <div className="stat-card" key={i}>
            <div className="stat-accent-bar"
              style={{ background: `linear-gradient(90deg,${c.color},${c.color}99)` }} />
            <div className="sc-icon">{c.icon}</div>
            <div className="sc-label">{c.label}</div>
            <div className="sc-value" style={{ fontSize: 20 }}>
              <MV>{c.value}</MV>
            </div>
            <div className="sc-change neutral">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* LTCG exemption progress bar */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          fontSize: 12, color: 'var(--text2)', marginBottom: 6,
        }}>
          <span>
            LTCG Exemption Used: {fmtLakh(summary.exemption_used)} of ₹1.25 L
          </span>
          <span>{exPct}%</span>
        </div>
        <div className="prog-bar">
          <div className="prog-fill" style={{
            width: `${exPct}%`,
            background: exPct >= 80 ? 'var(--red-lt)' : 'var(--green-lt)',
          }} />
        </div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
          {summary.taxable_ltcg > 0
            ? `₹${summary.taxable_ltcg.toLocaleString('en-IN')} above exemption — taxed at 12.5 % LTCG`
            : '✅ All gains are within the exemption limit — zero tax on LTCG!'}
        </div>
      </div>

      {/* ── Section B: Recommended Funds ──────────────────────────────── */}
      <div className="sec-hd">
        <div>
          <div className="sec-title">🌾 Recommended Funds for Harvesting</div>
          <div className="sec-sub">
            Only equity funds recommended by agent — not your entire portfolio
          </div>
        </div>
      </div>

      {recs.length === 0 ? (
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--text2)', fontSize: 13 }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
            No equity harvest opportunities found.<br />
            All gains may already be within the ₹1.25 L exemption or no positive gains exist.
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {[
                    'Fund Name', 'Folio', 'Invested', 'Current',
                    'Gain / Loss', 'Suggested Harvest', 'Tax Impact', 'Action',
                  ].map(h => (
                    <th key={h} style={{
                      padding: '10px 12px', textAlign: 'left',
                      fontWeight: 600, fontSize: 11, color: 'var(--text2)',
                      whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)',
                    }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recs.map((rec, i) => (
                  <tr key={i} style={{
                    borderBottom: i < recs.length - 1 ? '1px solid var(--border)' : 'none',
                    background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.015)',
                  }}>
                    <td style={{ padding: '12px 12px' }}>
                      <div style={{ fontWeight: 600, marginBottom: 2, lineHeight: 1.3 }}>
                        {rec.fund_name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text3)' }}>
                        {rec.category}
                      </div>
                    </td>
                    <td style={{ padding: '12px 12px', fontSize: 11, color: 'var(--text2)' }}>
                      {rec.folio_number || '—'}
                    </td>
                    <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                      <MV>{fmtLakh(rec.invested_value)}</MV>
                    </td>
                    <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                      <MV>{fmtLakh(rec.current_value)}</MV>
                    </td>
                    <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                      <div style={{ color: rec.gain >= 0 ? 'var(--green-lt)' : 'var(--red-lt)', fontWeight: 600 }}>
                        {rec.gain >= 0 ? '+' : ''}<MV>{fmtLakh(rec.gain)}</MV>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text3)' }}>
                        {rec.gain >= 0 ? '+' : ''}{rec.gain_pct}%
                      </div>
                    </td>
                    <td style={{ padding: '12px 12px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      <MV>{fmtLakh(rec.suggested_harvest)}</MV>
                    </td>
                    <td style={{ padding: '12px 12px', whiteSpace: 'nowrap' }}>
                      {rec.tax_impact === 0
                        ? <span style={{ color: 'var(--green-lt)', fontWeight: 600 }}>₹0 — Tax Free</span>
                        : <MV>{fmtLakh(rec.tax_impact)}</MV>}
                    </td>
                    <td style={{ padding: '12px 12px' }}>
                      <button
                        className="btn btn-teal btn-sm"
                        onClick={() => showToast(
                          'Harvest simulation — consult your advisor before redeeming.',
                          'success',
                        )}
                      >
                        Harvest →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Table footer note */}
          <div style={{
            padding: '8px 12px',
            fontSize: 11, color: 'var(--text3)',
            borderTop: '1px solid var(--border)',
            background: 'var(--surface2)',
          }}>
            💡 Strategy: Redeem the recommended amount and immediately reinvest in the same / similar fund
            to reset cost basis — this is legal tax harvesting.
          </div>
        </div>
      )}

      {/* ── Section C: Loss Booking ────────────────────────────────────── */}
      {loss_booking.length > 0 && (
        <>
          <div className="sec-hd">
            <div>
              <div className="sec-title">📉 Loss Booking Opportunities</div>
              <div className="sec-sub">Book these equity losses to offset future gains</div>
            </div>
          </div>
          <div className="card" style={{ marginBottom: 16 }}>
            {loss_booking.map((lb, i) => (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '10px 0',
                borderBottom: i < loss_booking.length - 1 ? '1px solid var(--border)' : 'none',
              }}>
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 2 }}>{lb.fund_name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                    {lb.category}
                    {lb.folio_number ? ` · ${lb.folio_number}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: 'var(--red-lt)', fontWeight: 700 }}>
                    −{fmtLakh(lb.loss)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>
                    {lb.action}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Section D: Reinvestment Suggestions ───────────────────────── */}
      {reinvest.length > 0 && (
        <>
          <div className="sec-hd">
            <div>
              <div className="sec-title">💡 Reinvestment Suggestions</div>
              <div className="sec-sub">Where to reinvest the redeemed amount</div>
            </div>
          </div>
          <div className="stats-row" style={{ marginBottom: 16 }}>
            {reinvest.map((s, i) => (
              <div className="stat-card" key={i}>
                <div className="stat-accent-bar"
                  style={{ background: 'linear-gradient(90deg,var(--accent),var(--accent)99)' }} />
                <div className="sc-icon">💡</div>
                <div className="sc-label" style={{ fontSize: 12, lineHeight: 1.3 }}>
                  {s.fund_name}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 4 }}>
                  {s.category}
                </div>
                <div style={{
                  fontSize: 12, color: 'var(--text2)',
                  marginTop: 6, lineHeight: 1.5,
                }}>
                  {s.reason}
                </div>
                {s.suggested_amount && (
                  <div style={{ marginTop: 8, fontWeight: 700, color: 'var(--green-lt)', fontSize: 14 }}>
                    {s.suggested_amount}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Section E: AI Commentary ───────────────────────────────────── */}
      {ai_commentary && (
        <div className="card" style={{
          background: 'linear-gradient(135deg,rgba(37,99,235,0.06),rgba(8,145,178,0.06))',
          borderColor: 'rgba(37,99,235,0.2)',
          marginBottom: 16,
        }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ fontSize: 22, flexShrink: 0 }}>🤖</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>
                AI Commentary
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.7 }}>
                {ai_commentary}
              </div>
              <div style={{
                fontSize: 11, color: 'var(--text3)', marginTop: 10,
                padding: '6px 0', borderTop: '1px solid var(--border)',
              }}>
                ⚠ AI-generated analysis for informational purposes only.
                Consult a SEBI-registered financial advisor before redeeming or switching funds.
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
