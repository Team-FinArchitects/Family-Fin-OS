import { useState, useEffect } from 'react'
import { taxApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import { fmtLakh } from '../utils/format'

export default function TaxHarvestPage() {
  const { fy, showToast }     = useApp()
  const [members, setMembers] = useState([])
  const [data, setData]       = useState(null)
  const [filterMid, setFilterMid] = useState('all')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText]   = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    membersApi.list().then(r => setMembers(r.data))
    loadRecs('all')
  }, [fy])

  function loadRecs(mid) {
    setLoading(true)
    const id = mid === 'all' ? null : parseInt(mid)
    taxApi.recommendations(id, fy)
      .then(r => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false))
  }

  async function runAI() {
    setAiLoading(true)
    setAiText('')
    try {
      const id = filterMid === 'all' ? null : parseInt(filterMid)
      const { data: ai } = await taxApi.aiAnalysis(id, fy)
      setAiText(ai.analysis)
    } catch (err) {
      showToast('AI analysis failed.', 'error')
    } finally {
      setAiLoading(false)
    }
  }

  function handleMemberFilter(val) {
    setFilterMid(val)
    loadRecs(val)
  }

  const members_data = data?.members || []
  const filtered = filterMid === 'all'
    ? members_data
    : members_data.filter(m => m.member_id === parseInt(filterMid))

  // Family-level LTCG summary
  const totalLtcg     = members_data.reduce((s, m) => s + (m.ltcg_gain || 0), 0)
  const totalExemUsed = members_data.reduce((s, m) => s + (m.exemption_used || 0), 0)
  const totalSaved    = members_data.reduce((s, m) => s + (m.tax_saved_estimate || 0), 0)

  return (
    <div className="page">
      {/* AI Agent Banner */}
      <div className="ai-banner">
        <div className="ai-banner-ico">🤖</div>
        <div className="ai-banner-body">
          <div className="ai-banner-title">AI Tax Harvesting Agent</div>
          <div className="ai-banner-sub">Analyses your portfolio to find LTCG/STCG harvesting opportunities per member</div>
        </div>
        <button className="btn btn-blue btn-sm" onClick={runAI} disabled={aiLoading}>
          {aiLoading ? 'Analysing…' : 'Analyse Now'}
        </button>
      </div>

      {(aiLoading || aiText) && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-hd">
            <div className="card-title">AI Analysis — FY {fy}</div>
          </div>
          {aiLoading
            ? <div className="ai-thinking" style={{ padding: 16 }}><span/><span/><span/></div>
            : <div className="ai-result-box">{aiText}</div>
          }
        </div>
      )}

      {/* Section Header */}
      <div className="sec-hd">
        <div>
          <div className="sec-title">Tax Harvesting Recommendations</div>
          <div className="sec-sub">FY {fy} · Individual member view</div>
        </div>
        <select
          className="form-select"
          style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}
          value={filterMid}
          onChange={e => handleMemberFilter(e.target.value)}
        >
          <option value="all">All Members</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>

      {/* Per-member harvest cards */}
      {loading
        ? <div className="empty-state"><div className="spinner"/></div>
        : filtered.length === 0
          ? <div className="empty-state"><div className="empty-icon">🌾</div><p>No harvest opportunities. Upload CAS first.</p></div>
          : filtered.map(m => <MemberHarvestCard key={m.member_id} data={m} showToast={showToast} />)
      }

      {/* LTCG Family Summary */}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-hd">
          <div className="card-title">LTCG Family Summary — FY {fy}</div>
        </div>
        <div className="stats-row">
          {[
            { label: 'Total LTCG Gain',    val: fmtLakh(totalLtcg),     ch: 'Across all members', color: 'var(--gold)' },
            { label: 'Exemption Used',     val: fmtLakh(totalExemUsed), ch: 'of ₹1L per member', color: 'var(--green)' },
            { label: 'Tax Saved (Est.)',   val: fmtLakh(totalSaved),    ch: 'at 10% LTCG rate',   color: 'var(--accent)' },
          ].map((c, i) => (
            <div className="stat-card" key={i}>
              <div className="stat-accent-bar" style={{ background: `linear-gradient(90deg, ${c.color}, ${c.color}99)` }}/>
              <div className="sc-label">{c.label}</div>
              <div className="sc-value" style={{ fontSize: 20 }}>{c.val}</div>
              <div className="sc-change neutral">{c.ch}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function MemberHarvestCard({ data, showToast }) {
  const exPct = Math.min(Math.round((data.exemption_used / 100000) * 100), 100)

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', background: `${data.member_color}22`, color: data.member_color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
          {data.member_name.slice(0, 2).toUpperCase()}
        </div>
        <div style={{ fontFamily: 'Playfair Display, serif', fontSize: 16, fontWeight: 700 }}>{data.member_name}</div>
        <span className="tag tag-blue">LTCG ₹{data.exemption_used?.toLocaleString('en-IN') || 0} used</span>
        <span className="tag tag-green">₹{data.tax_saved_estimate?.toLocaleString('en-IN') || 0} saved</span>
      </div>

      {/* Exemption progress */}
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text2)', marginBottom: 6 }}>
          <span>LTCG Exemption Used: {fmtLakh(data.exemption_used || 0)} of ₹1 L</span>
          <span>{exPct}%</span>
        </div>
        <div className="prog-bar">
          <div className="prog-fill" style={{ width: `${exPct}%`, background: exPct >= 80 ? 'var(--red-lt)' : 'var(--green-lt)' }}/>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
          Remaining exemption: {fmtLakh(data.exemption_remaining || 0)}
        </div>
      </div>

      {/* Holdings with harvest opportunity */}
      {(data.holdings || []).filter(h => h.gain > 0).map((h, i) => (
        <div key={i} className="harvest-card">
          <div className="hc-hd">
            <div>
              <div className="hc-fund">{h.fund_name}</div>
              <div className="hc-member">
                <span className={`tag ${h.gain_type === 'LTCG' ? 'tag-green' : 'tag-gold'}`} style={{ fontSize: 10 }}>
                  {h.gain_type}
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="hc-gain">+{fmtLakh(h.gain)}</div>
              <div className="hc-tax">Est. tax: {fmtLakh(h.estimated_tax)}</div>
            </div>
          </div>
          <div className="hc-grid">
            <div className="hc-item"><div className="hi-l">Invested</div><div className="hi-v">{fmtLakh(h.invested_value)}</div></div>
            <div className="hc-item"><div className="hi-l">Current</div><div className="hi-v">{fmtLakh(h.current_value)}</div></div>
            <div className="hc-item"><div className="hi-l">Gain %</div><div className="hi-v" style={{ color: 'var(--green-lt)' }}>+{h.gain_pct}%</div></div>
            <div className="hc-item"><div className="hi-l">Units</div><div className="hi-v">{h.units?.toFixed(3)}</div></div>
            <div className="hc-item"><div className="hi-l">Type</div><div className="hi-v">{h.gain_type}</div></div>
            <div className="hc-item">
              <div className="hi-l">Action</div>
              <div className="hi-v">
                <button className="btn btn-teal btn-sm"
                  onClick={() => showToast('Harvest simulation — consult your advisor before redeeming.', 'success')}>
                  Harvest →
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Recommendations */}
      {(data.recommended_harvest || []).length > 0 && (
        <div className="card" style={{ borderLeft: '3px solid var(--green-lt)' }}>
          <div className="card-title" style={{ marginBottom: 10 }}>🎯 Recommended Actions</div>
          {data.recommended_harvest.map((rec, i) => (
            <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
              <strong>{rec.fund_name}</strong> — {rec.reason}
              <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>{rec.action}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
