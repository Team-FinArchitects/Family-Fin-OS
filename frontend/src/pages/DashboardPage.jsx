import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { dashboardApi, membersApi, portfolioApi } from '../api/client'
import MemberTabs from '../components/MemberTabs'
import StatCard from '../components/StatCard'
import DonutChart from '../components/DonutChart'
import { fmtLakh, fmtCr } from '../utils/format'

export default function DashboardPage() {
  const { selectedMember, user } = useApp()
  const navigate = useNavigate()
  const [stats, setStats]     = useState(null)
  const [members, setMembers] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    membersApi.list().then(r => setMembers(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    const mid = selectedMember === 'all' ? undefined : parseInt(selectedMember)
    dashboardApi.summary(mid)
      .then(r => setStats(r.data))
      .catch(() => setStats(null))
      .finally(() => setLoading(false))
  }, [selectedMember])

  if (loading) return (
    <div className="page">
      <MemberTabs members={members} />
      <div className="empty-state"><div className="spinner" /><p style={{ marginTop: 16 }}>Loading dashboard…</p></div>
    </div>
  )

  const s = stats || {}
  const allocData = (s.allocation || []).map(a => ({ ...a, amt: a.value }))

  const cardData = [
    { label: 'Net Worth',        value: fmtCr(s.net_worth || 0),       change: 'Assets − Liabilities', cls: 'up',      icon: '💰', color: 'var(--accent)' },
    { label: 'MF Holdings',      value: fmtLakh(s.mf_current || 0),    change: `${fmtLakh(s.mf_gain || 0)} gain`,    cls: (s.mf_gain || 0) >= 0 ? 'up' : 'dn', icon: '📈', color: 'var(--teal)' },
    { label: 'Total Folios',     value: s.total_folios || 0,            change: 'Mutual fund folios',   cls: 'neutral', icon: '📂', color: 'var(--gold)' },
    { label: 'Term Cover',       value: fmtCr(s.term_cover || 0),       change: `${s.policy_count || 0} policies`,   cls: 'neutral', icon: '🛡️', color: 'var(--green)' },
    { label: 'Tax Saving Avail', value: fmtLakh(s.tax_saving_available || 0), change: '80C limit ₹1.5L',     cls: 'up',      icon: '📋', color: 'var(--purple)' },
  ]

  return (
    <div className="page">
      <MemberTabs members={members} />

      <div className="stats-row">
        {cardData.map((c, i) => (
          <StatCard key={i} {...c} changeClass={c.cls} />
        ))}
      </div>

      <div className="grid-2">
        {/* Allocation Chart */}
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Asset Allocation</div>
              <div className="card-sub">
                {selectedMember === 'all'
                  ? 'Family portfolio'
                  : members.find(m => m.id === parseInt(selectedMember))?.name || ''}
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/networth')}>Full View →</button>
          </div>
          {allocData.length > 0
            ? <DonutChart data={allocData} centerLabel="Net Worth" />
            : <div className="empty-state"><div className="empty-icon">📊</div><p>No asset data. Add assets in Net Worth.</p></div>
          }
        </div>

        {/* Alerts */}
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Smart Alerts</div>
              <div className="card-sub">Action items</div>
            </div>
            {(s.alerts || []).length > 0 && (
              <span className="tag tag-red">{s.alerts.length} pending</span>
            )}
          </div>
          <div className="alert-list">
            {(s.alerts || []).length === 0
              ? <div className="empty-state"><div className="empty-icon">✅</div><p>No alerts. You're all good!</p></div>
              : s.alerts.map((a, i) => (
                <div key={i} className={`alert-item ${a.severity}`}>
                  <div className="alert-ico">{a.icon}</div>
                  <div className="alert-body">
                    <div className="a-title">{a.title}</div>
                    <div className="a-sub">{a.sub}</div>
                  </div>
                </div>
              ))
            }
          </div>
        </div>
      </div>

      {/* MF Holdings Table */}
      <div className="card">
        <div className="card-hd">
          <div>
            <div className="card-title">MF Holdings</div>
            <div className="card-sub">
              {selectedMember === 'all' ? 'All members' : members.find(m => m.id === parseInt(selectedMember))?.name || ''}
              {' · '}{s.total_folios || 0} folios
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/portfolio')}>Upload CAS</button>
            <button className="btn btn-blue btn-sm" onClick={() => navigate('/portfolio')}>Full Portfolio →</button>
          </div>
        </div>
        <MFHoldingsTable memberId={selectedMember === 'all' ? null : parseInt(selectedMember)} />
      </div>
    </div>
  )
}

function MFHoldingsTable({ memberId }) {
  const [holdings, setHoldings] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    portfolioApi.list(memberId)
      .then(r => setHoldings(r.data))
      .catch(() => setHoldings([]))
      .finally(() => setLoading(false))
  }, [memberId])

  if (loading) return <div style={{ textAlign: 'center', padding: 24 }}><div className="spinner" /></div>

  if (!holdings.length) return (
    <div className="empty-state">
      <div className="empty-icon">📂</div>
      <p>No folio data. Upload CAS to get started.</p>
    </div>
  )

  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Fund Name</th>
            <th>Member</th>
            <th>Folio</th>
            <th>Invested</th>
            <th>Current</th>
            <th>Gain/Loss</th>
            <th>XIRR (approx)</th>
          </tr>
        </thead>
        <tbody>
          {holdings.map(h => (
            <tr key={h.id}>
              <td>
                <div style={{ fontWeight: 500 }}>{h.fund_name}</div>
                <div style={{ fontSize: 11, color: 'var(--text3)' }}>{h.category}</div>
              </td>
              <td><span style={{ color: h.member_color }}>{h.member_name}</span></td>
              <td><span className="tag tag-blue">{h.folio_number || '—'}</span></td>
              <td>{fmtLakh(h.invested_value)}</td>
              <td style={{ fontWeight: 600 }}>{fmtLakh(h.current_value)}</td>
              <td>
                <span className={`tag ${h.gain >= 0 ? 'tag-green' : 'tag-red'}`}>
                  {h.gain >= 0 ? '▲' : '▼'} {fmtLakh(Math.abs(h.gain))}
                </span>
              </td>
              <td>
                <span className={`tag ${h.xirr_approx >= 12 ? 'tag-green' : h.xirr_approx >= 6 ? 'tag-gold' : 'tag-red'}`}>
                  {h.xirr_approx.toFixed(1)}%
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
