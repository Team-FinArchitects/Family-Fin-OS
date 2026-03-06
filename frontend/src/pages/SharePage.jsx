import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { shareApi } from '../api/client'

export default function SharePage() {
  const { showToast } = useApp()
  const [phone, setPhone]       = useState('')
  const [perms, setPerms]       = useState({ nw: true, assets: true, liabilities: false, mf: false, insurance: false })
  const [loading, setLoading]   = useState(false)
  const [genLoading, setGenLoading] = useState(false)
  const [links, setLinks]       = useState([
    { label: 'Full Portfolio View',    url: 'https://familyfinos.app/share/a8f3k2...', expire: 'Apr 01, 2025' },
    { label: 'MF Folio Only — Neha',  url: 'https://familyfinos.app/share/b7c1m9...', expire: 'Mar 20, 2025' },
  ])

  const PERM_OPTIONS = [
    { key: 'nw',         label: 'Net Worth Summary' },
    { key: 'assets',     label: 'Assets Breakdown' },
    { key: 'liabilities',label: 'Liabilities' },
    { key: 'mf',         label: 'MF Folio Details' },
    { key: 'insurance',  label: 'Insurance Policies' },
  ]

  function togglePerm(key) {
    setPerms(p => ({ ...p, [key]: !p[key] }))
  }

  async function handleShare() {
    if (!phone.trim()) { showToast('Enter a mobile number', 'error'); return }
    setLoading(true)
    try {
      const selected = PERM_OPTIONS.filter(o => perms[o.key]).map(o => o.label)
      await shareApi.generate({ permissions: selected })
      showToast('Shared successfully!', 'success')
      setPhone('')
    } catch {
      showToast('Share failed. Try again.', 'error')
    } finally { setLoading(false) }
  }

  async function generateLink() {
    setGenLoading(true)
    try {
      const selected = PERM_OPTIONS.filter(o => perms[o.key]).map(o => o.label)
      const res = await shareApi.generate({ permissions: selected })
      const newLink = {
        label: 'Advisor Link',
        url: res.data?.url || 'https://familyfinos.app/share/new...',
        expire: res.data?.expires_at?.slice(0,10) || '7 days',
      }
      setLinks(l => [newLink, ...l])
      showToast('Link generated!', 'success')
    } catch {
      showToast('Failed to generate link', 'error')
    } finally { setGenLoading(false) }
  }

  function copyLink(url) {
    navigator.clipboard.writeText(url).then(() => showToast('Link copied!', 'success'))
  }

  return (
    <div className="page">
      <div className="grid-2">
        {/* Left — share with family */}
        <div>
          <div className="card">
            <div className="card-hd">
              <div>
                <div className="card-title">Share Net Worth</div>
                <div className="card-sub">With family via mobile</div>
              </div>
            </div>
            <div className="share-section">
              <div className="share-row" style={{ marginBottom: '12px' }}>
                <div className="phone-input-wrap" style={{ flex: 1, marginBottom: 0 }}>
                  <span className="phone-prefix">🇮🇳 +91</span>
                  <input
                    className="phone-input"
                    type="tel"
                    maxLength={10}
                    placeholder="Family member's number"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                  />
                </div>
                <button className="btn btn-blue" onClick={handleShare} disabled={loading}>
                  {loading ? 'Sharing…' : 'Share'}
                </button>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text2)', marginBottom: '8px' }}>Select what to share:</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {PERM_OPTIONS.map(o => (
                  <label key={o.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={perms[o.key]} onChange={() => togglePerm(o.key)} />
                    {o.label}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ fontSize: '12.5px', fontWeight: 600, marginBottom: '8px', marginTop: '12px' }}>Shared With</div>
            <div className="shared-member-row">
              <div className="sm-avatar" style={{ background: 'linear-gradient(135deg,var(--teal),var(--accent))' }}>R</div>
              <div>
                <div className="sm-name">Ravi Gupta</div>
                <div className="sm-phone">+91 87654 32109</div>
              </div>
              <span className="tag tag-green" style={{ fontSize: '10px' }}>View Only</span>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: '4px' }} onClick={() => showToast('Access revoked', 'success')}>Revoke</button>
            </div>
          </div>
        </div>

        {/* Right — advisor links */}
        <div>
          <div className="card">
            <div className="card-hd">
              <div>
                <div className="card-title">Advisor Share Links</div>
                <div className="card-sub">Time-limited read-only</div>
              </div>
              <button className="btn btn-blue btn-sm" onClick={generateLink} disabled={genLoading}>
                {genLoading ? '…' : '+ New Link'}
              </button>
            </div>
            {links.map((lk, i) => (
              <div key={i} className="link-box">
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, marginBottom: '2px' }}>{lk.label}</div>
                  <div className="link-url">{lk.url}</div>
                  <div className="link-expire">Expires {lk.expire}</div>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => copyLink(lk.url)}>Copy</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
