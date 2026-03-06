import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { digilockerApi } from '../api/client'

const INTEGRATIONS = [
  { ico: '🔒', name: 'DigiLocker',         desc: 'Govt. document vault',    status: 'connected', bg: 'rgba(5,150,105,0.15)' },
  { ico: '🏦', name: 'Account Aggregator', desc: 'Bank + investment',        status: 'connected', bg: 'rgba(37,99,235,0.15)' },
  { ico: '📊', name: 'CDSL / NSDL',        desc: 'Demat holdings',           status: 'connected', bg: 'rgba(217,119,6,0.15)' },
  { ico: '📋', name: 'CAMS / KFintech',    desc: 'MF statement (CAS)',       status: 'connected', bg: 'rgba(8,145,178,0.15)' },
  { ico: '🏛️', name: 'EPFO Portal',        desc: 'EPF via UAN',              status: 'pending',   bg: 'rgba(220,38,38,0.15)' },
  { ico: '📜', name: 'NPS / PFRDA',        desc: 'Pension account',          status: 'pending',   bg: 'rgba(124,58,237,0.15)' },
  { ico: '🏆', name: 'MMTC-PAMP / SGX',   desc: 'Digital gold',             status: 'disconnected', bg: 'rgba(5,150,105,0.15)' },
  { ico: '📱', name: 'GST Portal',         desc: 'Business income',          status: 'disconnected', bg: 'rgba(217,119,6,0.15)' },
]

export default function DigiLockerPage() {
  const { showToast } = useApp()
  const [connecting, setConnecting] = useState(false)

  async function connectDigiLocker() {
    setConnecting(true)
    try {
      const res = await digilockerApi.getAuthUrl()
      const url = res.data?.auth_url
      if (url) window.open(url, '_blank')
      else showToast('DigiLocker URL generated (dev mode)', 'success')
    } catch {
      showToast('Could not connect DigiLocker', 'error')
    } finally { setConnecting(false) }
  }

  return (
    <div className="page">
      {/* Hero banner */}
      <div className="card" style={{
        background: 'linear-gradient(135deg,rgba(8,145,178,0.08),rgba(37,99,235,0.05))',
        borderColor: 'rgba(8,145,178,0.3)',
        marginBottom: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ fontSize: '36px' }}>🔒</div>
          <div>
            <div style={{ fontFamily: "'Playfair Display',serif", fontSize: '16px', fontWeight: 700, marginBottom: '4px' }}>
              DigiLocker Integration
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text2)' }}>
              Connect DigiLocker to auto-import insurance policies, EPF passbook, PAN, Aadhaar for each family member.
            </div>
          </div>
          <button
            className="btn btn-teal"
            style={{ marginLeft: 'auto', flexShrink: 0 }}
            onClick={connectDigiLocker}
            disabled={connecting}
          >
            {connecting ? 'Connecting…' : 'Connect DigiLocker'}
          </button>
        </div>
      </div>

      {/* Integration grid */}
      <div className="integration-grid">
        {INTEGRATIONS.map((item) => (
          <div key={item.name} className="integration-card">
            <div className="int-ico" style={{ background: item.bg }}>{item.ico}</div>
            <div>
              <div className="int-name">{item.name}</div>
              <div className="int-desc">{item.desc}</div>
            </div>
            <div className="int-status">
              <div className={`status-dot ${item.status}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
