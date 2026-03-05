import { useState, useEffect } from 'react'
import { insuranceApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import MemberTabs from '../components/MemberTabs'
import StatCard from '../components/StatCard'
import Modal from '../components/Modal'
import { fmtLakh, fmtNum } from '../utils/format'

const POLICY_TYPES = ['Term Life', 'Health', 'ULIP', 'Endowment', 'Vehicle', 'Travel']

// Major Indian insurers — searchable
const LIFE_INSURERS = [
  'LIC of India', 'HDFC Life', 'ICICI Prudential Life', 'SBI Life', 'Max Life',
  'Bajaj Allianz Life', 'Tata AIA Life', 'Kotak Life', 'Aditya Birla Sun Life',
  'PNB MetLife', 'Canara HSBC Life', 'Edelweiss Tokio Life', 'IndiaFirst Life',
  'Pramerica Life', 'Reliance Nippon Life', 'Bharti AXA Life', 'Future Generali Life',
]
const HEALTH_INSURERS = [
  'Star Health & Allied Insurance', 'HDFC ERGO Health', 'Niva Bupa Health Insurance',
  'Care Health Insurance', 'Aditya Birla Health Insurance', 'ManipalCigna Health',
  'ICICI Lombard General', 'Bajaj Allianz General', 'New India Assurance',
  'United India Insurance', 'Oriental Insurance', 'National Insurance',
]
const GENERAL_INSURERS = [
  'HDFC ERGO', 'Bajaj Allianz General', 'ICICI Lombard', 'Tata AIG', 'Reliance General',
  'SBI General', 'Oriental Insurance', 'New India Assurance', 'United India Insurance',
]

function getInsurers(policyType) {
  if (policyType === 'Health') return HEALTH_INSURERS
  if (policyType === 'Term Life' || policyType === 'ULIP' || policyType === 'Endowment') return LIFE_INSURERS
  return GENERAL_INSURERS
}

const TYPE_META = {
  'Term Life': { icon: '🛡️', bg: '#0a1a2a', tagClass: 'tag-blue' },
  'Health': { icon: '🏥', bg: '#0a1a0a', tagClass: 'tag-green' },
  'ULIP': { icon: '📊', bg: '#1a0a2a', tagClass: 'tag-purple' },
  'Endowment': { icon: '📋', bg: '#1a1200', tagClass: 'tag-gold' },
  'Vehicle': { icon: '🚗', bg: '#0a1020', tagClass: 'tag-teal' },
  'Travel': { icon: '✈️', bg: '#1a0a10', tagClass: 'tag-red' },
}

const BLANK_FORM = { member_id: '', name: '', policy_type: 'Term Life', insurer: '', policy_number: '', sum_assured: '', annual_premium: '', premium_due_date: '' }

export default function InsurancePage() {
  const { selectedMember, showToast } = useApp()
  const [members, setMembers] = useState([])
  const [policies, setPolicies] = useState([])
  const [summary, setSummary] = useState({})
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(BLANK_FORM)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    membersApi.list().then(r => {
      setMembers(r.data)
      setForm(f => ({ ...f, member_id: r.data[0]?.id ? String(r.data[0].id) : '' }))
    })
    insuranceApi.summary().then(r => setSummary(r.data))
    loadPolicies()
  }, [])

  useEffect(() => { loadPolicies() }, [selectedMember])

  function loadPolicies() {
    const mid = selectedMember === 'all' ? null : parseInt(selectedMember)
    insuranceApi.list(mid).then(r => setPolicies(r.data)).catch(() => { })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) { showToast('Policy name is required.', 'error'); return }
    setLoading(true)
    try {
      await insuranceApi.add({
        member_id: parseInt(form.member_id),
        name: form.name,
        policy_type: form.policy_type,
        insurer: form.insurer,
        policy_number: form.policy_number || null,
        sum_assured: parseFloat(form.sum_assured) || 0,
        annual_premium: parseFloat(form.annual_premium) || 0,
        premium_due_date: form.premium_due_date || null,
      })
      setModal(false)
      setForm(BLANK_FORM)
      loadPolicies()
      insuranceApi.summary().then(r => setSummary(r.data))
      showToast('Policy added! 🛡️', 'success')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to add policy.', 'error')
    } finally {
      setLoading(false)
    }
  }

  async function removePolicy(id) {
    if (!window.confirm('Remove this policy?')) return
    await insuranceApi.remove(id)
    loadPolicies()
    insuranceApi.summary().then(r => setSummary(r.data))
    showToast('Policy removed.', 'success')
  }

  const termCover = summary.term_cover || 0
  const healthCover = summary.health_cover || 0
  const totalPrem = summary.total_premium || 0
  const policyCount = summary.policy_count || 0

  return (
    <div className="page">
      <MemberTabs members={members} />

      <div className="stats-row">
        <StatCard label="Total Term Cover" value={fmtLakh(termCover)} change={`${policyCount} policies`} icon="🛡️" color="var(--accent)" changeClass="neutral" />
        <StatCard label="Total Health Cover" value={fmtLakh(healthCover)} change="Health floater" icon="🏥" color="var(--green)" changeClass="neutral" />
        <StatCard label="Annual Premium" value={fmtLakh(totalPrem)} change="Total outflow/year" icon="💳" color="var(--gold)" changeClass="neutral" />
        <StatCard label="Active Policies" value={policyCount} change="Across family" icon="📋" color="var(--purple)" changeClass="neutral" />
      </div>

      <div className="sec-hd">
        <div>
          <div className="sec-title">All Policies</div>
          <div className="sec-sub">Member-wise insurance details</div>
        </div>
        <button className="btn btn-blue" onClick={() => { setForm(f => ({ ...f, member_id: members[0]?.id ? String(members[0].id) : '' })); setModal(true) }}>
          + Add Policy
        </button>
      </div>

      {policies.length === 0
        ? <div className="empty-state"><div className="empty-icon">🛡️</div><p>No policies yet. Add your first insurance policy.</p></div>
        : policies.map(p => <PolicyCard key={p.id} policy={p} onRemove={removePolicy} />)
      }

      {/* Add Policy Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title="Add Insurance Policy">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Policy Holder (Member)</label>
            <select className="form-select" value={form.member_id} onChange={e => setForm(f => ({ ...f, member_id: e.target.value }))}>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Policy Name</label>
            <div className="input-wrap">
              <span className="input-icon">🛡️</span>
              <input type="text" placeholder="e.g. HDFC Life Term Plan" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Policy Type</label>
            <select className="form-select" value={form.policy_type} onChange={e => setForm(f => ({ ...f, policy_type: e.target.value }))}>
              {POLICY_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Insurer</label>
            <div className="input-wrap">
              <span className="input-icon">🏢</span>
              <input
                type="text"
                list="insurer-list"
                placeholder="Search insurer or type custom…"
                value={form.insurer}
                onChange={e => setForm(f => ({ ...f, insurer: e.target.value }))}
              />
            </div>
            <datalist id="insurer-list">
              {getInsurers(form.policy_type).map(ins => (
                <option key={ins} value={ins} />
              ))}
            </datalist>
          </div>
          <div className="form-group">
            <label>Sum Assured (₹)</label>
            <div className="input-wrap">
              <span className="input-icon">💰</span>
              <input type="number" placeholder="e.g. 10000000" value={form.sum_assured}
                onChange={e => setForm(f => ({ ...f, sum_assured: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Annual Premium (₹)</label>
            <div className="input-wrap">
              <span className="input-icon">💳</span>
              <input type="number" placeholder="e.g. 24500" value={form.annual_premium}
                onChange={e => setForm(f => ({ ...f, annual_premium: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Premium Due Date</label>
            <div className="input-wrap">
              <span className="input-icon">📅</span>
              <input type="date" value={form.premium_due_date}
                onChange={e => setForm(f => ({ ...f, premium_due_date: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={loading}>
              {loading ? 'Saving…' : 'Add Policy'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function PolicyCard({ policy: p, onRemove }) {
  const meta = TYPE_META[p.policy_type] || TYPE_META['Term Life']
  const isWarning = p.status === 'warning'

  return (
    <div className="policy-card">
      <div className="pol-icon" style={{ background: meta.bg }}>{meta.icon}</div>
      <div className="pol-body">
        <div className="pol-name">{p.name}</div>
        <div className="pol-meta">
          <span>{p.insurer}</span>
          <span>·</span>
          <span style={{ color: p.member_color }}>{p.member_name}</span>
          <span>·</span>
          <span className={`tag ${meta.tagClass}`}>{p.policy_type}</span>
          {isWarning && <span className="tag tag-red">⚠ Due Soon</span>}
        </div>
      </div>
      <div className="pol-right">
        <div className="pol-cov">₹{(p.sum_assured / 100000).toFixed(0)} L</div>
        <div className="pol-due">Premium: {fmtNum(p.annual_premium)}/yr</div>
        {p.premium_due_date && <div className="pol-due">Due: {p.premium_due_date}</div>}
      </div>
      <button className="asset-edit" onClick={() => onRemove(p.id)} title="Remove">🗑</button>
    </div>
  )
}
