import { useState, useEffect } from 'react'
import { membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import Modal from '../components/Modal'

const RELATIONS = ['Self', 'Spouse', 'Child', 'Parent', 'Sibling', 'Other']
const BLANK = { name: '', relation: 'Spouse', pan: '', email: '' }

export default function MembersPage() {
  const { showToast }       = useApp()
  const [members, setMembers] = useState([])
  const [modal, setModal]   = useState(false)
  const [form, setForm]     = useState(BLANK)
  const [loading, setLoading] = useState(false)

  useEffect(() => { load() }, [])

  function load() {
    membersApi.list().then(r => setMembers(r.data)).catch(() => {})
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) { showToast('Name is required.', 'error'); return }
    setLoading(true)
    try {
      await membersApi.add({
        name: form.name.trim(),
        relation: form.relation,
        pan: form.pan.trim().toUpperCase() || undefined,
        email: form.email.trim() || undefined,
      })
      setModal(false)
      setForm(BLANK)
      load()
      showToast(`${form.name} added to family! 👨‍👩‍👧`, 'success')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to add member.', 'error')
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
    } catch (err) {
      showToast('Failed to remove member.', 'error')
    }
  }

  return (
    <div className="page">
      <div className="sec-hd">
        <div>
          <div className="sec-title">Family Members</div>
          <div className="sec-sub">Add, manage and onboard members to FamilyFinOs</div>
        </div>
        <button className="btn btn-blue" onClick={() => { setForm(BLANK); setModal(true) }}>+ Add Member</button>
      </div>

      {members.length === 0
        ? (
          <div className="empty-state">
            <div className="empty-icon">👨‍👩‍👧</div>
            <p>No members yet. Add your family members to get started.</p>
          </div>
        )
        : (
          <div className="grid-3">
            {members.map(m => (
              <div key={m.id} className="member-card">
                <div style={{ width: 60, height: 60, borderRadius: '50%', background: `${m.color}22`, color: m.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, margin: '0 auto 12px' }}>
                  {m.initials}
                </div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{m.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text2)', margin: '4px 0 14px' }}>{m.relation}</div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14 }}>
                  <span className="tag tag-blue">{m.mf_count} folios</span>
                  <span className="tag tag-green">{m.policy_count} policies</span>
                </div>
                {m.pan
                  ? <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 8 }}>PAN: {m.pan}</div>
                  : <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 8 }}>No PAN added</div>
                }
                {m.email && <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 8 }}>{m.email}</div>}
                <button
                  className="btn btn-danger btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => removeMember(m.id, m.name)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )
      }

      {/* Add Member Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title="Add Family Member">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Full Name</label>
            <div className="input-wrap">
              <span className="input-icon">👤</span>
              <input type="text" placeholder="Member's full name" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Relationship</label>
            <select className="form-select" value={form.relation} onChange={e => setForm(f => ({ ...f, relation: e.target.value }))}>
              {RELATIONS.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>PAN (Optional)</label>
            <div className="input-wrap">
              <span className="input-icon">🪪</span>
              <input type="text" placeholder="XXXXX0000X" maxLength={10} value={form.pan}
                onChange={e => setForm(f => ({ ...f, pan: e.target.value.toUpperCase() }))} />
            </div>
          </div>
          <div className="form-group">
            <label>Email (Optional)</label>
            <div className="input-wrap">
              <span className="input-icon">✉️</span>
              <input type="email" placeholder="member@example.com" value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={loading}>
              {loading ? 'Adding…' : 'Add Member'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
