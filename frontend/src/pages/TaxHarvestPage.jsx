import { useState, useEffect } from 'react'
import { taxApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import { fmtLakh } from '../utils/format'
import MemberTabs from '../components/MemberTabs'
import MemberBanner from '../components/MemberBanner'
import MV from '../components/MV'

export default function TaxHarvestPage() {
  const { fy, showToast, selectedMember } = useApp()
  const [members,   setMembers]   = useState([])
  const [data,      setData]      = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText,    setAiText]    = useState('')
  const [loading,   setLoading]   = useState(true)

  useEffect(() => {
    membersApi.list().then(r => setMembers(r.data)).catch(() => {})
  }, [])

  // Reload whenever fy or global member filter changes
  useEffect(() => {
    loadRecs()
  }, [fy, selectedMember])

  function loadRecs() {
    setLoading(true)
    const id = selectedMember === 'all' ? null : parseInt(selectedMember)
    taxApi.recommendations(id, fy)
      .then(r => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false))
  }

  async function runAI() {
    setAiLoading(true)
    setAiText('')
    try {
      const id = selectedMember === 'all' ? null : parseInt(selectedMember)
      const { data: ai } = await taxApi.aiAnalysis(id, fy)
      setAiText(ai.analysis)
    } catch {
      showToast('AI analysis failed.', 'error')
    } finally {
      setAiLoading(false)
    }
  }

  const members_data   = data?.members || []
  const totalLtcg      = members_data.reduce((s, m) => s + (m.ltcg_gain         || 0), 0)
  const totalExemUsed  = members_data.reduce((s, m) => s + (m.exemption_used     || 0), 0)
  const totalSaved     = members_data.reduce((s, m) => s + (m.tax_saved_estimate || 0), 0)
  const totalRemaining = members_data.reduce((s, m) => s + (m.exemption_remaining|| 0), 0)

  return (
    <div className="page">
      {/* ── Member Tabs + Banner ──────────────────────────────────────── */}
      <MemberTabs members={members} />
      <MemberBanner members={members} />

      {/* ── 3 Stat Cards (mirrors reference: Exemption Left / Harvestable / Saved) ── */}
      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-accent-bar" style={{ background: 'var(--green)' }} />
          <div className="sc-icon">📊</div>
          <div className="sc-label">LTCG Exemption Left</div>
          <div className="sc-value"><MV>{fmtLakh(totalRemaining)}</MV></div>
          <div className="sc-change up">of ₹1.25 L per member</div>
        </div>
        <div className="stat-card">
          <div className="stat-accent-bar" style={{ background: 'var(--accent)' }} />
          <div className="sc-icon">💰</div>
          <div className="sc-label">Harvestable Gain</div>
          <div className="sc-value"><MV>{fmtLakh(totalLtcg)}</MV></div>
          <div className="sc-change up">{members_data.length} member{members_data.length !== 1 ? 's' : ''}</div>
        </div>
        <div className="stat-card">
          <div className="stat-accent-bar" style={{ background: 'var(--gold)' }} />
          <div className="sc-icon">📋</div>
          <div className="sc-label">Tax Saved (est.)</div>
          <div className="sc-value"><MV>{fmtLakh(totalSaved)}</MV></div>
          <div className="sc-change up">If harvested now</div>
        </div>
      </div>

      {/* ── AI Recommendation Card (mirrors reference style) ─────────── */}
      <div className="card" style={{
        background: 'linear-gradient(135deg,rgba(37,99,235,0.08),rgba(8,145,178,0.08))',
        borderColor: 'rgba(37,99,235,0.3)',
        marginBottom: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <div style={{ fontSize: 24, flexShrink: 0 }}>🤖</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
              AI Tax Harvesting Recommendation
            </div>
            {aiText ? (
              <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{aiText}</div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
                Analyses your portfolio to find LTCG/STCG harvesting opportunities per member.{' '}
                {aiLoading && (
                  <div className="ai-thinking" style={{ marginTop: 8 }}>
                    <span /><span /><span />
                  </div>
                )}
              </div>
            )}
            <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
              <button className="btn btn-blue btn-sm" onClick={runAI} disabled={aiLoading}>
                {aiLoading ? 'Analysing…' : 'Generate Harvest Plan'}
              </button>
              <button className="btn btn-ghost btn-sm">View Details</button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Per-Member Harvest Cards ──────────────────────────────────── */}
      <div className="sec-hd">
        <div>
          <div className="sec-title">Tax Harvesting Recommendations</div>
          <div className="sec-sub">FY {fy} · Individual member view</div>
        </div>
      </div>

      {loading ? (
        <div className="empty-state"><div className="spinner" /></div>
      ) : members_data.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">🌾</div>
          <p>No harvest opportunities. Upload CAS first.</p>
        </div>
      ) : (
        members_data.map(m => (
          <MemberHarvestCard key={m.member_id} data={m} showToast={showToast} />
        ))
      )}

      {/* ── LTCG Family Summary ───────────────────────────────────────── */}
      {members_data.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="card-hd">
            <div className="card-title">LTCG Family Summary — FY {fy}</div>
          </div>
          <div className="stats-row">
            {[
              { label: 'Total LTCG Gain',  val: totalLtcg,     ch: 'Across all members',     color: 'var(--gold)' },
              { label: 'Exemption Used',   val: totalExemUsed, ch: 'of ₹1.25 L per member',  color: 'var(--green)' },
              { label: 'Tax Saved (Est.)', val: totalSaved,    ch: 'at 10% LTCG rate',        color: 'var(--accent)' },
            ].map((c, i) => (
              <div className="stat-card" key={i}>
                <div className="stat-accent-bar"
                  style={{ background: `linear-gradient(90deg,${c.color},${c.color}99)` }} />
                <div className="sc-label">{c.label}</div>
                <div className="sc-value" style={{ fontSize: 20 }}>
                  <MV>{fmtLakh(c.val)}</MV>
                </div>
                <div className="sc-change neutral">{c.ch}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Sub-component: per-member harvest card ────────────────────────────────────
function MemberHarvestCard({ data, showToast }) {
  const exPct = Math.min(Math.round(((data.exemption_used || 0) / 125000) * 100), 100)

  return (
    <div style={{ marginBottom: 24 }}>
      {/* Member header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{
          width: 32, height: 32, borderRadius: '50%',
          background: `${data.member_color}22`, color: data.member_color,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700,
        }}>
          {data.member_name.slice(0, 2).toUpperCase()}
        </div>
        <div style={{ fontFamily: "'Playfair Display',serif", fontSize: 16, fontWeight: 700 }}>
          {data.member_name}
        </div>
        <span className="tag tag-blue">
          LTCG <MV>₹{(data.exemption_used || 0).toLocaleString('en-IN')}</MV> used
        </span>
        <span className="tag tag-green">
          <MV>₹{(data.tax_saved_estimate || 0).toLocaleString('en-IN')}</MV> saved
        </span>
      </div>

      {/* Exemption progress bar */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          fontSize: 12, color: 'var(--text2)', marginBottom: 6,
        }}>
          <span>
            LTCG Exemption Used: {fmtLakh(data.exemption_used || 0)} of ₹1.25 L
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
          Remaining exemption: {fmtLakh(data.exemption_remaining || 0)}
        </div>
      </div>

      {/* Individual holdings with harvest opportunity */}
      {(data.holdings || []).filter(h => h.gain > 0).map((h, i) => (
        <div key={i} className="harvest-card">
          <div className="hc-hd">
            <div>
              <div className="hc-fund">{h.fund_name}</div>
              <div className="hc-member">
                <span className={`tag ${h.gain_type === 'LTCG' ? 'tag-green' : 'tag-gold'}`}
                  style={{ fontSize: 10 }}>
                  {h.gain_type}
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="hc-gain">+<MV>{fmtLakh(h.gain)}</MV></div>
              <div className="hc-tax">Est. tax: <MV>{fmtLakh(h.estimated_tax)}</MV></div>
            </div>
          </div>
          <div className="hc-grid">
            <div className="hc-item">
              <div className="hi-l">Invested</div>
              <div className="hi-v"><MV>{fmtLakh(h.invested_value)}</MV></div>
            </div>
            <div className="hc-item">
              <div className="hi-l">Current</div>
              <div className="hi-v"><MV>{fmtLakh(h.current_value)}</MV></div>
            </div>
            <div className="hc-item">
              <div className="hi-l">Gain %</div>
              <div className="hi-v" style={{ color: 'var(--green-lt)' }}>+{h.gain_pct}%</div>
            </div>
            <div className="hc-item">
              <div className="hi-l">Units</div>
              <div className="hi-v">{h.units?.toFixed(3)}</div>
            </div>
            <div className="hc-item">
              <div className="hi-l">Type</div>
              <div className="hi-v">{h.gain_type}</div>
            </div>
            <div className="hc-item">
              <div className="hi-l">Action</div>
              <div className="hi-v">
                <button className="btn btn-teal btn-sm"
                  onClick={() => showToast(
                    'Harvest simulation — consult your advisor before redeeming.',
                    'success'
                  )}>
                  Harvest →
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Recommended actions */}
      {(data.recommended_harvest || []).length > 0 && (
        <div className="card" style={{ borderLeft: '3px solid var(--green-lt)' }}>
          <div className="card-title" style={{ marginBottom: 10 }}>🎯 Recommended Actions</div>
          {data.recommended_harvest.map((rec, i) => (
            <div key={i} style={{
              padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13,
            }}>
              <strong>{rec.fund_name}</strong> — {rec.reason}
              <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>
                {rec.action}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
