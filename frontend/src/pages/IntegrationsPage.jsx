import { useNavigate } from 'react-router-dom'

export default function IntegrationsPage() {
  const navigate = useNavigate()

  return (
    <div className="page">
      <div className="sec-hd">
        <div>
          <div className="sec-title">Data Integrations</div>
          <div className="sec-sub">Connect your financial accounts for a complete picture</div>
        </div>
      </div>

      <div className="ai-banner" style={{ marginBottom: 24 }}>
        <div className="ai-banner-ico">🔗</div>
        <div className="ai-banner-body">
          <div className="ai-banner-title">Integrations have moved to Net Worth</div>
          <div className="ai-banner-sub">
            All data integrations are now available per family member inside the <strong>Net Worth</strong> tab.
            Connect MFCentral, Account Aggregator, DigiLocker, and more — individually for each member.
          </div>
        </div>
        <button
          className="btn btn-teal btn-sm"
          style={{ marginLeft: 'auto', flexShrink: 0 }}
          onClick={() => navigate('/networth')}
        >
          Go to Net Worth →
        </button>
      </div>

      {/* Roadmap kept here for reference */}
      <div className="card" style={{ marginTop: 8 }}>
        <div className="card-hd">
          <div className="card-title">Integration Roadmap</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          {[
            { phase: 'Phase 1 — Now', color: 'var(--green-lt)', items: ['CAS Upload (PDF/CSV)', 'Manual data entry', 'MFCentral CAS', 'DigiLocker docs'] },
            { phase: 'Phase 2 — Q2 2025', color: 'var(--gold-lt)', items: ['Account Aggregator', 'EPFO balance fetch', 'NPS integration', 'Bank statements'] },
            { phase: 'Phase 3 — Future', color: 'var(--purple-lt)', items: ['SEBI CDG (Stocks)', 'IIB Insurance registry', 'GST/ITR data', 'Credit card fetch'] },
          ].map(ph => (
            <div key={ph.phase}>
              <div style={{ fontSize: 12, fontWeight: 600, color: ph.color, marginBottom: 10 }}>{ph.phase}</div>
              {ph.items.map(item => (
                <div key={item} style={{ fontSize: 12, color: 'var(--text2)', padding: '4px 0', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: ph.color }}>•</span> {item}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
