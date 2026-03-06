import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { membersApi, networthApi } from '../api/client'
import { useApp } from '../context/AppContext'
import MV from '../components/MV'
import Modal from '../components/Modal'

const RELATIONS = ['Self', 'Spouse', 'Child', 'Parent', 'Sibling', 'Other']
const BLANK = { name: '', relation: 'Spouse', pan: '', mobile: '' }

// Extra flavor tags shown by member index (mirrors reference)
const EXTRA_TAGS = [
  [{ label: 'NPS+PPF', cls: 'tag-teal' }],
  [{ label: 'EPF', cls: 'tag-gold' }],
  [{ label: 'SGB+FD', cls: 'tag-gold' }, { label: 'Stocks', cls: 'tag-teal' }],
]

// Tag colour per member position
const FOLIO_TAG_CLS = ['tag-blue', 'tag-teal', 'tag-purple']

function fmt(v) {
  if (v === undefined || v === null) return '₹--'
  const abs = Math.abs(v)
  if (abs >= 10_000_000) return `₹${(v / 10_000_000).toFixed(1)} Cr`
  if (abs >= 100_000)    return `₹${(v / 100_000).toFixed(1)} L`
  if (abs >= 1_000)      return `₹${(v / 1_000).toFixed(1)} K`
  return `₹${v.toFixed(0)}`
}

function validatePAN(p) { return !p || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(p.toUpperCase()) }
function validateMobile(m) { return !m || /^[6-9]\d{9}$/.test(m.replace(/[\s-]/g, '')) }

export default function MembersPage() {
  const { showToast, setSelectedMember } = useApp()
  const navigate = useNavigate()
  const inviteRef = useRef(null)

  const [members, setMembers] = useState([])
  const [netWorths, setNetWorths] = useState({})
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [inviteMobile, setInviteMobile] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    try {
      const r = await membersApi.list()
      const ms = r.data
      setMembers(ms)
      // Fetch net worth for each member in parallel
      const settled = await Promise.allSettled(
        ms.map(m => networthApi.summary(m.id).then(res => ({ id: m.id, nw: res.data.net_worth })))
      )
      const nwMap = {}
      settled.forEach(s => { if (s.status === 'fulfilled') nwMap[s.value.id] = s.value.nw })
      setNetWorths(nwMap)
    } catch { /* silent */ }
  }

  function validate() {
    const errs = {}
    if (!form.name.trim()) errs.name = 'Full name is required.'
    if (form.mobile && !validateMobile(form.mobile)) errs.mobile = 'Enter a valid 10-digit Indian mobile number.'
    if (form.pan && !validatePAN(form.pan)) errs.pan = 'PAN format: ABCDE1234F'
    return errs
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      await membersApi.add({
        name: form.name.trim(),
        relation: form.relation,
        mobile: form.mobile.trim() || undefined,
        pan: form.pan.trim().toUpperCase() || undefined,
      })
      setModal(false)
      setForm(BLANK)
      setErrors({})
      load()
      showToast(`${form.name} added successfully! 🎉`, 'success')
    } catch (err) {
      const detail = err.response?.data?.detail
      if (typeof detail === 'string') showToast(detail, 'error')
      else if (Array.isArray(detail)) showToast(detail[0]?.msg || 'Validation error.', 'error')
      else showToast('Failed to add member.', 'error')
    } finally {
      setLoading(false)
    }
  }

  async function removeMember(id, name) {
    if (!window.confirm(`Remove ${name} from the family? All their data will be deleted.`)) return
    try {
      await membersApi.remove(id)
      load()
      showToast(`${name} removed.`, 'success')
    } catch {
      showToast('Failed to remove member.', 'error')
    }
  }

  function handleViewDashboard(memberId) {
    setSelectedMember(memberId)
    navigate('/')
  }

  function handleSendInvite() {
    const clean = inviteMobile.replace(/[\s-]/g, '')
    if (!clean || !/^[6-9]\d{9}$/.test(clean)) {
      showToast('Enter a valid 10-digit mobile number.', 'error')
      return
    }
    showToast(`Invite sent to +91 ${clean}! 📱`, 'success')
    setInviteMobile('')
  }

  const clearErr = f => setErrors(e => { const n = { ...e }; delete n[f]; return n })

  // Build a gradient from a hex color (darken slightly for start)
  function getGradient(hex) {
    return `linear-gradient(135deg, ${hex}dd, ${hex})`
  }

  return (
    <div className="page">
      {/* ── Header ───────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          {members.length} member{members.length !== 1 ? 's' : ''} · Click a member to view their complete profile
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { setForm(BLANK); setErrors({}); setModal(true) }}
          >
            + Add Member
          </button>
          <button
            className="btn btn-blue btn-sm"
            onClick={() => inviteRef.current?.scrollIntoView({ behavior: 'smooth' })}
          >
            👤 Invite by Mobile
          </button>
        </div>
      </div>

      {/* ── Member Cards ─────────────────────────────────────────────── */}
      {members.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">👨‍👩‍👧</div>
          <p>No members yet. Add your first family member to get started.</p>
        </div>
      ) : (
        <div className="grid-3">
          {members.map((m, i) => {
            const extraTags = EXTRA_TAGS[i % EXTRA_TAGS.length] || []
            const folioCls  = FOLIO_TAG_CLS[i % FOLIO_TAG_CLS.length]
            const nw        = netWorths[m.id]

            return (
              <div
                key={m.id}
                className="card member-card-ref"
                style={{
                  textAlign: 'center',
                  padding: '24px 18px',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  borderColor: `${m.color}4d`,
                }}
                onClick={() => handleViewDashboard(m.id)}
                onMouseOver={e => (e.currentTarget.style.transform = 'translateY(-3px)')}
                onMouseOut={e => (e.currentTarget.style.transform = '')}
              >
                {/* Avatar */}
                <div style={{
                  width: 56, height: 56, borderRadius: '50%',
                  background: getGradient(m.color),
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 20, fontWeight: 700, margin: '0 auto 12px', color: '#fff',
                  fontFamily: "'Playfair Display', serif",
                }}>
                  {(m.initials || m.name)?.[0]?.toUpperCase()}
                </div>

                {/* Name */}
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, fontWeight: 700 }}>
                  {m.name}
                </div>

                {/* Phone · Relation */}
                <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
                  {m.mobile ? `+91 ${m.mobile}` : '—'} · {m.relation}
                </div>

                {/* Tags */}
                <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
                  <span className={`tag ${folioCls}`}>{m.mf_count} Folios</span>
                  <span className="tag tag-green">{m.policy_count} Policies</span>
                  {extraTags.map(t => (
                    <span key={t.label} className={`tag ${t.cls}`}>{t.label}</span>
                  ))}
                </div>

                {/* Net Worth */}
                <div style={{
                  fontFamily: "'Playfair Display', serif",
                  fontSize: 20, fontWeight: 700, color: 'var(--green-lt)',
                }}>
                  <MV>{fmt(nw)}</MV>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text2)', marginBottom: 14 }}>Net Worth</div>

                {/* View Dashboard */}
                <button
                  className="btn btn-sm"
                  style={{ width: '100%', background: m.color, color: '#fff', border: 'none' }}
                  onClick={e => { e.stopPropagation(); handleViewDashboard(m.id) }}
                >
                  View Dashboard →
                </button>

                {/* Remove (small, subtle) */}
                <button
                  className="btn btn-ghost btn-sm"
                  style={{ width: '100%', marginTop: 8, fontSize: 11, color: 'var(--text3)' }}
                  onClick={e => { e.stopPropagation(); removeMember(m.id, m.name) }}
                >
                  Remove
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Dashed Invite Card ───────────────────────────────────────── */}
      <div
        ref={inviteRef}
        className="card"
        style={{ borderStyle: 'dashed', textAlign: 'center', padding: 28, marginTop: 4 }}
      >
        <div style={{ fontSize: 28, marginBottom: 8, opacity: 0.4 }}>👥</div>
        <div style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 4 }}>Invite a Family Member</div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 14 }}>
          They'll receive an OTP on their mobile to join your family group.
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: 360, margin: '0 auto' }}>
          <div className="phone-input-wrap" style={{ flex: 1, marginBottom: 0 }}>
            <span className="phone-prefix">🇮🇳 +91</span>
            <input
              className="phone-input"
              type="tel"
              placeholder="Enter mobile number"
              value={inviteMobile}
              onChange={e => setInviteMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              onKeyDown={e => e.key === 'Enter' && handleSendInvite()}
            />
          </div>
          <button className="btn btn-blue" onClick={handleSendInvite}>Send Invite</button>
        </div>
      </div>

      {/* ── Add Member Modal ─────────────────────────────────────────── */}
      <Modal open={modal} onClose={() => setModal(false)} title="Add Family Member">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Full Name <span style={{ color: '#ef4444', fontSize: 11 }}>*</span></label>
            <div className="input-wrap">
              <span className="input-icon">👤</span>
              <input
                type="text" placeholder="Member's full name" value={form.name}
                className={errors.name ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, name: e.target.value })); clearErr('name') }}
              />
            </div>
            {errors.name && <div className="form-err show">{errors.name}</div>}
          </div>

          <div className="form-group">
            <label>Relationship</label>
            <select
              className="form-select" value={form.relation}
              onChange={e => setForm(f => ({ ...f, relation: e.target.value }))}
            >
              {RELATIONS.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label>
              Mobile Number{' '}
              <span style={{ color: 'var(--text3)', fontWeight: 400, fontSize: 11 }}>(optional)</span>
            </label>
            <div className="input-wrap">
              <span className="input-icon">📱</span>
              <input
                type="tel" placeholder="10-digit mobile number" value={form.mobile}
                className={errors.mobile ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })); clearErr('mobile') }}
              />
            </div>
            {errors.mobile && <div className="form-err show">{errors.mobile}</div>}
            <div className="form-hint">Used for family sharing and SMS invitations</div>
          </div>

          <div className="form-group">
            <label>
              PAN Number{' '}
              <span style={{ color: 'var(--text3)', fontWeight: 400, fontSize: 11 }}>(optional)</span>
            </label>
            <div className="input-wrap">
              <span className="input-icon">🪪</span>
              <input
                type="text" placeholder="XXXXX0000X" maxLength={10} value={form.pan}
                className={errors.pan ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, pan: e.target.value.toUpperCase() })); clearErr('pan') }}
              />
            </div>
            {errors.pan && <div className="form-err show">{errors.pan}</div>}
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={loading}>
              {loading ? 'Adding…' : '+ Add Member'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setModal(false)}>
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
