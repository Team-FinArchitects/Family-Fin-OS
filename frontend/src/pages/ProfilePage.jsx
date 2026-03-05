import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { authApi } from '../api/client'
import { initials } from '../utils/format'
import { shareApi } from '../api/client'

const SHARE_OPTIONS = [
  { key: 'MF Portfolios', desc: 'All mutual fund holdings' },
  { key: 'Insurance Policies', desc: 'All policy details & coverage' },
  { key: 'Net Worth', desc: 'Assets and liabilities breakdown' },
  { key: 'Tax Harvesting', desc: 'LTCG/STCG analysis report' },
  { key: 'Bank Accounts', desc: 'Balance and statements' },
  { key: 'Stocks & Demat', desc: 'Equity holdings' },
]

function validatePAN(pan) {
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan.toUpperCase())
}

export default function ProfilePage() {
  const { user, login, showToast } = useApp()

  // Profile edit state
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState(user?.full_name || '')
  const [editPAN, setEditPAN] = useState(user?.pan || '')
  const [panErr, setPanErr] = useState('')
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [saving, setSaving] = useState(false)

  // Share-link state
  const [perms, setPerms] = useState(['MF Portfolios', 'Insurance Policies', 'Tax Harvesting'])
  const [shareLink, setShareLink] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)

  function togglePerm(key) {
    setPerms(p => p.includes(key) ? p.filter(k => k !== key) : [...p, key])
  }

  async function handleSaveProfile(e) {
    e.preventDefault()
    const panVal = editPAN.trim().toUpperCase()
    if (panVal && !validatePAN(panVal)) {
      setPanErr('PAN format: 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)')
      return
    }
    setPanErr('')
    if (newPw && newPw.length < 8) {
      showToast('New password must be at least 8 characters.', 'error'); return
    }

    setSaving(true)
    try {
      const payload = {}
      if (editName.trim()) payload.full_name = editName.trim()
      if (panVal) payload.pan = panVal
      if (newPw) {
        if (!curPw) { showToast('Enter your current password to change it.', 'error'); setSaving(false); return }
        payload.current_password = curPw
        payload.new_password = newPw
      }

      const { data } = await authApi.updateProfile(payload)
      // Update local user in context (re-login keeps token, updates user obj)
      const token = localStorage.getItem('token')
      login(data, token)
      showToast('Profile updated! ✓', 'success')
      setEditing(false)
      setCurPw(''); setNewPw('')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Update failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function generateLink() {
    if (perms.length === 0) { showToast('Select at least one data category to share.', 'error'); return }
    setLinkLoading(true)
    try {
      const { data } = await shareApi.generate({ permissions: perms })
      setShareLink(data.url)
      showToast('Shareable link generated! 🔗', 'success')
    } catch (err) {
      showToast('Failed to generate link.', 'error')
    } finally {
      setLinkLoading(false)
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(shareLink)
    showToast('Link copied to clipboard!', 'success')
  }

  const av = user ? initials(user.full_name) : '?'

  return (
    <div className="page">
      <div className="grid-2">
        {/* Profile Card */}
        <div className="card">
          <div className="card-hd">
            <div className="card-title">My Profile</div>
            {!editing && (
              <button className="btn btn-ghost btn-sm" onClick={() => { setEditing(true); setEditName(user?.full_name || ''); setEditPAN(user?.pan || '') }}>
                ✏️ Edit
              </button>
            )}
          </div>

          {/* Avatar */}
          <div style={{ textAlign: 'center', padding: '10px 0 20px' }}>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent), var(--purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 700, margin: '0 auto 12px', color: '#fff' }}>
              {av}
            </div>
            <div style={{ fontSize: 18, fontWeight: 600 }}>{user?.full_name}</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 4 }}>{user?.email}</div>
            <div style={{ marginTop: 8, display: 'flex', gap: 6, justifyContent: 'center' }}>
              <span className="tag tag-blue">Family Admin</span>
              {user?.pan && <span className="tag tag-teal">PAN ✓</span>}
            </div>
          </div>

          {!editing ? (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
              {[
                ['🏠 Family Name', user?.family_name],
                ['📧 Email', user?.email],
                ['🪪 PAN', user?.pan || <span style={{ color: 'var(--text3)', fontSize: 12 }}>Not added — click Edit to add</span>],
              ].map(([label, val]) => (
                <div key={label} className="toggle-row">
                  <div className="toggle-info">
                    <div className="t-name">{label}</div>
                    <div className="t-desc">{val}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <form onSubmit={handleSaveProfile} style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
              <div className="form-group">
                <label>Full Name</label>
                <div className="input-wrap">
                  <span className="input-icon">👤</span>
                  <input type="text" value={editName} onChange={e => setEditName(e.target.value)} placeholder="Your full name" />
                </div>
              </div>

              <div className="form-group">
                <label>PAN Number <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
                <div className="input-wrap">
                  <span className="input-icon">🪪</span>
                  <input type="text" maxLength={10} value={editPAN}
                    placeholder="ABCDE1234F"
                    className={panErr ? 'err' : ''}
                    onChange={e => { setEditPAN(e.target.value.toUpperCase()); setPanErr('') }} />
                </div>
                {panErr && <div className="form-err show">{panErr}</div>}
                <div className="form-hint">Required to unlock password-protected CAS PDFs</div>
              </div>

              <div style={{ background: 'var(--surface2)', borderRadius: 8, padding: '12px 16px', marginBottom: 16, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 10 }}>CHANGE PASSWORD (optional)</div>
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <div className="input-wrap">
                    <span className="input-icon">🔒</span>
                    <input type="password" placeholder="Current password" value={curPw} onChange={e => setCurPw(e.target.value)} />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <div className="input-wrap">
                    <span className="input-icon">🔑</span>
                    <input type="password" placeholder="New password (min 8 chars)" value={newPw} onChange={e => setNewPw(e.target.value)} />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={saving}>
                  {saving ? 'Saving…' : '✓ Save Changes'}
                </button>
                <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Share with Advisor */}
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Share with Advisor</div>
              <div className="card-sub">Control what your financial advisor can see</div>
            </div>
            <button className="btn btn-teal btn-sm" onClick={generateLink} disabled={linkLoading}>
              {linkLoading ? 'Generating…' : 'Generate Link'}
            </button>
          </div>

          {SHARE_OPTIONS.map(opt => (
            <div key={opt.key} className="toggle-row">
              <div className="toggle-info">
                <div className="t-name">{opt.key}</div>
                <div className="t-desc">{opt.desc}</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={perms.includes(opt.key)}
                  onChange={() => togglePerm(opt.key)}
                />
                <div className="sw-track" />
              </label>
            </div>
          ))}

          {shareLink && (
            <div style={{ marginTop: 14 }}>
              <div className="share-link-box" onClick={copyLink} style={{ cursor: 'pointer' }} title="Click to copy">
                {shareLink}
              </div>
              <p style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6 }}>
                Link valid for 7 days · Read-only access · Click to copy
              </p>
            </div>
          )}
        </div>
      </div>

      {/* About FamilyFinOs */}
      <div className="card">
        <div className="card-hd">
          <div className="card-title">About FamilyFinOs</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
          {[
            { icon: '🔒', title: 'Bank-grade Security', desc: 'JWT auth, bcrypt passwords, no plain-text credentials stored' },
            { icon: '🤖', title: 'Claude AI Powered', desc: 'Tax harvesting, portfolio insights via Anthropic Claude' },
            { icon: '📊', title: 'Complete Net Worth', desc: 'MF, stocks, gold, property, FD, EPF/NPS in one view' },
            { icon: '🔗', title: 'Future Integrations', desc: 'EPFO, Account Aggregator, NPS, DigiLocker coming soon' },
            { icon: '🌾', title: 'Tax Harvesting', desc: 'Per-member LTCG/STCG analysis with AI recommendations' },
            { icon: '👨‍👩‍👧', title: 'Family-first Design', desc: 'Track finances for entire family with member-wise views' },
          ].map(item => (
            <div key={item.title} style={{ padding: 16, background: 'var(--surface2)', borderRadius: 8, border: '1px solid var(--border)' }}>
              <div style={{ fontSize: 24, marginBottom: 8 }}>{item.icon}</div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{item.title}</div>
              <div style={{ fontSize: 11, color: 'var(--text3)' }}>{item.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
