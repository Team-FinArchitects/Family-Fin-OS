import { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { membersApi } from '../api/client'

const AVATAR_COLORS = ['#2563eb', '#0891b2', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0e7490', '#6d28d9']

export default function ProfilePage() {
  const { showToast } = useApp()
  const [members, setMembers] = useState([])
  const [activeTab, setActiveTab] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [form, setForm] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadMembers()
  }, [])

  async function loadMembers() {
    try {
      const { data } = await membersApi.list()
      setMembers(data)
      if (data.length > 0 && !activeTab) {
        setActiveTab(data[0].id)
      }
    } catch {
      showToast('Failed to load members.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const p = members.find((m) => m.id === activeTab) || null

  function openDrawer() {
    if (!p) return
    setForm({
      name: p.name || '',
      relation: p.relation || 'Self',
      mobile: p.mobile || '',
      pan: p.pan || '',
      color: p.color || '#2563eb',
    })
    setDrawerOpen(true)
  }

  function closeDrawer() {
    setDrawerOpen(false)
  }

  async function saveProfile() {
    setSaving(true)
    try {
      await membersApi.update(activeTab, {
        name: form.name,
        relation: form.relation,
        mobile: form.mobile || undefined,
        pan: form.pan || undefined,
        // color is typically auto-generated or not updated here, 
        // but if backend supported color update we could send it.
        // Currently the schema MemberCreate doesn't take color, so we rely on backend.
      })
      showToast('Profile saved successfully.', 'success')
      closeDrawer()
      loadMembers()
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to save profile.', 'error')
    } finally {
      setSaving(false)
    }
  }

  function set(key) {
    return (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  }

  if (loading) {
    return (
      <div className="page" style={{ padding: 40, textAlign: 'center', color: 'var(--text2)' }}>
        Loading Profiles…
      </div>
    )
  }

  if (members.length === 0) {
    return (
      <div className="page" style={{ padding: 40, textAlign: 'center', color: 'var(--text2)' }}>
        No members found. Add members from the Members page.
      </div>
    )
  }

  return (
    <div className="page">
      {/* Profile member tabs */}
      <div className="profile-member-tabs">
        {members.map((m) => (
          <div
            key={m.id}
            className={`pm-tab${activeTab === m.id ? ' active' : ''}`}
            onClick={() => setActiveTab(m.id)}
          >
            <div className="pm-av" style={{ background: m.color || '#2563eb' }}>
              {m.initials || m.name[0]}
            </div>
            <span className="pm-name">{m.name.split(' ')[0]}</span>
          </div>
        ))}
      </div>

      {p && (
        <>
          {/* Profile hero */}
          <div className="profile-hero" style={{ borderColor: `${p.color || '#2563eb'}44` }}>
            <div className="profile-avatar-wrap">
              <div
                className="profile-avatar"
                style={{
                  background: `linear-gradient(135deg, ${p.color}, ${p.color}bb)`,
                }}
              >
                {p.initials || p.name[0]}
              </div>
            </div>
            <div className="profile-info">
              <div className="profile-name">{p.name}</div>
              <div className="profile-role">
                {p.relation} {p.mobile ? ` · +91 ${p.mobile}` : ''}
              </div>
              <div className="profile-tags">
                {p.pan && (
                  <span className="tag" style={{ background: `${p.color}22`, color: p.color }}>
                    PAN: {p.pan}
                  </span>
                )}
                <span className="tag tag-teal">{p.policy_count || 0} Policies</span>
                <span className="tag tag-gold">{p.mf_count || 0} Folios</span>
              </div>
            </div>
            <div className="profile-hero-actions">
              <button className="btn btn-blue btn-sm" onClick={openDrawer}>
                ✏ Edit Profile
              </button>
            </div>
          </div>

          {/* Profile detail grid */}
          <div className="profile-grid" style={{ gridTemplateColumns: '1fr', maxWidth: '800px' }}>
            <div className="profile-section">
              <div className="profile-section-title">
                Personal Information
                <button className="btn btn-ghost btn-sm" onClick={openDrawer}>
                  ✏ Edit
                </button>
              </div>
              <div className="profile-field">
                <div className="pf-label">Full Name</div>
                <div className="pf-value">{p.name}</div>
              </div>
              <div className="profile-field">
                <div className="pf-label">Relationship</div>
                <div className="pf-value">{p.relation}</div>
              </div>
              <div className="profile-field">
                <div className="pf-label">Mobile Number</div>
                <div className="pf-value">{p.mobile ? `+91 ${p.mobile}` : '—'}</div>
              </div>
              <div className="profile-field">
                <div className="pf-label">PAN Number</div>
                <div className="pf-value">{p.pan || '—'}</div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Drawer overlay */}
      <div className={`drawer-overlay${drawerOpen ? ' open' : ''}`} onClick={closeDrawer} />

      {/* Edit drawer */}
      <div className={`drawer${drawerOpen ? ' open' : ''}`}>
        <div className="drawer-hd">
          <div className="drawer-title">Edit Profile</div>
          <button className="drawer-close" onClick={closeDrawer}>
            ✕
          </button>
        </div>

        <div className="drawer-body">
          <div className="form-section-label">Basic Info</div>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input className="form-input" value={form.name || ''} onChange={set('name')} />
          </div>
          <div className="form-group">
            <label className="form-label">Relationship</label>
            <select className="form-select" value={form.relation || ''} onChange={set('relation')}>
              {['Self', 'Spouse', 'Child', 'Parent', 'Sibling', 'Other'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="form-section-label">Identity & Contact</div>
          <div className="form-group">
            <label className="form-label">Mobile Number</label>
            <input
              className="form-input"
              value={form.mobile || ''}
              onChange={set('mobile')}
              placeholder="10-digit mobile"
              maxLength={10}
            />
          </div>
          <div className="form-group">
            <label className="form-label">PAN Number</label>
            <input
              className="form-input"
              value={form.pan || ''}
              onChange={set('pan')}
              placeholder="ABCDE1234F"
              maxLength={10}
              style={{ textTransform: 'uppercase' }}
            />
          </div>
        </div>

        <div className="drawer-footer">
          <button
            className="btn btn-blue"
            style={{ flex: 1, padding: '11px' }}
            onClick={saveProfile}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
          <button className="btn btn-ghost" style={{ padding: '11px 18px' }} onClick={closeDrawer}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
