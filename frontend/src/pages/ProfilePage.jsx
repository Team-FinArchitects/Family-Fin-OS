import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { shareApi } from '../api/client'
import { initials } from '../utils/format'

const SHARE_OPTIONS = [
  { key: 'MF Portfolios',      desc: 'All mutual fund holdings' },
  { key: 'Insurance Policies', desc: 'All policy details & coverage' },
  { key: 'Net Worth',          desc: 'Assets and liabilities breakdown' },
  { key: 'Tax Harvesting',     desc: 'LTCG/STCG analysis report' },
  { key: 'Bank Accounts',      desc: 'Balance and statements' },
  { key: 'Stocks & Demat',     desc: 'Equity holdings' },
]

export default function ProfilePage() {
  const { user, showToast } = useApp()
  const [perms, setPerms]   = useState(['MF Portfolios', 'Insurance Policies', 'Tax Harvesting'])
  const [shareLink, setShareLink] = useState('')
  const [linkLoading, setLinkLoading] = useState(false)

  function togglePerm(key) {
    setPerms(p => p.includes(key) ? p.filter(k => k !== key) : [...p, key])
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
            <div className="card-title">Profile</div>
          </div>
          <div style={{ textAlign: 'center', padding: '10px 0 20px' }}>
            <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent), var(--purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 700, margin: '0 auto 12px', color: '#fff' }}>
              {av}
            </div>
            <div style={{ fontSize: 18, fontWeight: 600 }}>{user?.full_name}</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 4 }}>{user?.email}</div>
            <div style={{ marginTop: 8 }}><span className="tag tag-blue">Family Admin</span></div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16 }}>
            <div className="toggle-row">
              <div className="toggle-info">
                <div className="t-name">Family Name</div>
                <div className="t-desc">{user?.family_name}</div>
              </div>
            </div>
            <div className="toggle-row">
              <div className="toggle-info">
                <div className="t-name">PAN</div>
                <div className="t-desc">{user?.pan || 'Not added'}</div>
              </div>
            </div>
            <div className="toggle-row">
              <div className="toggle-info">
                <div className="t-name">Email</div>
                <div className="t-desc">{user?.email}</div>
              </div>
            </div>
          </div>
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
            { icon: '🔒', title: 'Bank-grade Security',     desc: 'JWT auth, bcrypt passwords, no plain-text credentials stored' },
            { icon: '🤖', title: 'Claude AI Powered',        desc: 'Tax harvesting, portfolio insights via Anthropic Claude' },
            { icon: '📊', title: 'Complete Net Worth',       desc: 'MF, stocks, gold, property, FD, EPF/NPS in one view' },
            { icon: '🔗', title: 'Future Integrations',      desc: 'EPFO, Account Aggregator, NPS, DigiLocker coming soon' },
            { icon: '🌾', title: 'Tax Harvesting',           desc: 'Per-member LTCG/STCG analysis with AI recommendations' },
            { icon: '👨‍👩‍👧', title: 'Family-first Design',   desc: 'Track finances for entire family with member-wise views' },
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
