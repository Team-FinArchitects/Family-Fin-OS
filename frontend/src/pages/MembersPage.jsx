import { useState, useEffect } from 'react'
import { membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import Modal from '../components/Modal'

const RELATIONS = ['Self', 'Spouse', 'Child', 'Parent', 'Sibling', 'Other']
const BLANK = { name: '', relation: 'Spouse', pan: '', email: '' }

function validatePAN(p) { return !p || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(p.toUpperCase()) }
function validateEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) }

export default function MembersPage() {
  const { showToast } = useApp()
  const [members, setMembers] = useState([])
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [invited, setInvited] = useState([]) // ids that got invite sent this session

  useEffect(() => { load() }, [])

  function load() {
    membersApi.list().then(r => setMembers(r.data)).catch(() => { })
  }

  function validate() {
    const errs = {}
    if (!form.name.trim()) errs.name = 'Full name is required.'
    if (!form.email.trim()) errs.email = 'Email is required.'
    else if (!validateEmail(form.email)) errs.email = 'Enter a valid email address.'
    if (form.pan && !validatePAN(form.pan)) errs.pan = 'PAN format: ABCDE1234F'
    return errs
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      const res = await membersApi.add({
        name: form.name.trim(),
        relation: form.relation,
        email: form.email.trim(),
        pan: form.pan.trim().toUpperCase() || undefined,
      })
      setModal(false)
      setForm(BLANK)
      setErrors({})
      load()
      setInvited(ids => [...ids, res.data.id])
      showToast(`${form.name} added and invitation email sent! 📧`, 'success')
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

  const clearErr = f => setErrors(e => { const n = { ...e }; delete n[f]; return n })

  return (
    <div className="page">
      <div className="sec-hd">
        <div>
          <div className="sec-title">Family Members</div>
          <div className="sec-sub">Invite and manage all family members in FamilyFinOs</div>
        </div>
        <button className="btn btn-blue" onClick={() => { setForm(BLANK); setErrors({}); setModal(true) }}>
          + Add Member
        </button>
      </div>

      {members.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">👨‍👩‍👧</div>
          <p>No members yet. Add your first family member to get started.</p>
        </div>
      ) : (
        <div className="grid-3">
          {members.map(m => (
            <div key={m.id} className="member-card">
              <div style={{ width: 60, height: 60, borderRadius: '50%', background: `${m.color}22`, color: m.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, margin: '0 auto 12px' }}>
                {m.initials}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>{m.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text2)', margin: '4px 0 8px' }}>{m.relation}</div>
              {m.email && (
                <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 6 }}>
                  ✉️ {m.email}
                  {invited.includes(m.id) && <span className="tag tag-green" style={{ marginLeft: 6, fontSize: 10 }}>Invited ✓</span>}
                </div>
              )}
              {m.pan
                ? <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 6 }}>🪪 {m.pan}</div>
                : <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 6 }}>🪪 No PAN</div>
              }
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 14 }}>
                <span className="tag tag-blue">{m.mf_count} folios</span>
                <span className="tag tag-green">{m.policy_count} policies</span>
              </div>
              <button className="btn btn-danger btn-sm" style={{ width: '100%' }}
                onClick={() => removeMember(m.id, m.name)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Add Member Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title="Add Family Member">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Full Name <span style={{ color: '#ef4444', fontSize: 11 }}>*</span></label>
            <div className="input-wrap">
              <span className="input-icon">👤</span>
              <input type="text" placeholder="Member's full name" value={form.name}
                className={errors.name ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, name: e.target.value })); clearErr('name') }} />
            </div>
            {errors.name && <div className="form-err show">{errors.name}</div>}
          </div>

          <div className="form-group">
            <label>Relationship</label>
            <select className="form-select" value={form.relation} onChange={e => setForm(f => ({ ...f, relation: e.target.value }))}>
              {RELATIONS.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label>Email Address <span style={{ color: '#ef4444', fontSize: 11 }}>*</span></label>
            <div className="input-wrap">
              <span className="input-icon">✉️</span>
              <input type="email" placeholder="member@example.com" value={form.email}
                className={errors.email ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, email: e.target.value })); clearErr('email') }} />
            </div>
            {errors.email && <div className="form-err show">{errors.email}</div>}
            <div className="form-hint">An invitation email will be sent to this address</div>
          </div>

          <div className="form-group">
            <label>PAN Number <span style={{ color: 'var(--text3)', fontWeight: 400, fontSize: 11 }}>(optional)</span></label>
            <div className="input-wrap">
              <span className="input-icon">🪪</span>
              <input type="text" placeholder="XXXXX0000X" maxLength={10} value={form.pan}
                className={errors.pan ? 'err' : ''}
                onChange={e => { setForm(f => ({ ...f, pan: e.target.value.toUpperCase() })); clearErr('pan') }} />
            </div>
            {errors.pan && <div className="form-err show">{errors.pan}</div>}
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={loading}>
              {loading ? 'Adding…' : '+ Add & Invite'}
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
