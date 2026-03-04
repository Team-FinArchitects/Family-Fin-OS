import { useApp } from '../context/AppContext'

const INTEGRATIONS = [
  { name: 'MFCentral',          provider: 'AMFI',              ico: '📈', status: 'live',   statusTxt: 'Available',    desc: 'Fetch all MF folios directly (requires authorization)' },
  { name: 'CAMS / KFintech',    provider: 'RTAs',              ico: '📂', status: 'live',   statusTxt: 'Available',    desc: 'CAS upload supported — PDF & CSV' },
  { name: 'DigiLocker',         provider: 'Govt of India',     ico: '🔐', status: 'live',   statusTxt: 'Available',    desc: 'Fetch insurance & investment docs' },
  { name: 'Account Aggregator', provider: 'RBI AA Framework',  ico: '🏦', status: 'soon',   statusTxt: 'Coming Soon',  desc: 'Bank accounts, FDs, statements via RBI AA' },
  { name: 'EPFO UAN',           provider: 'EPFO',              ico: '🏛️', status: 'soon',   statusTxt: 'Coming Soon',  desc: 'EPF balance & passbook statements' },
  { name: 'NPS',                provider: 'PFRDA / NSDL',      ico: '📋', status: 'soon',   statusTxt: 'Coming Soon',  desc: 'NPS balance, transactions & statements' },
  { name: 'Stocks & Demat',     provider: 'CDSL / NSDL',       ico: '📊', status: 'future', statusTxt: 'Future Scope', desc: 'Equity holdings via SEBI CDG' },
  { name: 'Credit Cards',       provider: 'AA Framework',      ico: '💳', status: 'future', statusTxt: 'Future Scope', desc: 'Statements & outstanding via Account Aggregator' },
  { name: 'Insurance Policies', provider: 'IIB / DigiLocker',  ico: '🛡️', status: 'future', statusTxt: 'Future Scope', desc: 'Policy fetch via IIB registry & DigiLocker' },
  { name: 'GST / ITR Data',     provider: 'GSTN / Income Tax', ico: '📑', status: 'future', statusTxt: 'Future Scope', desc: 'Tax filing data & GST returns' },
]

export default function IntegrationsPage() {
  const { showToast } = useApp()

  return (
    <div className="page">
      <div className="sec-hd">
        <div>
          <div className="sec-title">Data Integrations</div>
          <div className="sec-sub">Connect your financial accounts for a complete picture</div>
        </div>
      </div>

      <div className="ai-banner" style={{ marginBottom: 24 }}>
        <div className="ai-banner-ico">ℹ️</div>
        <div className="ai-banner-body">
          <div className="ai-banner-title">Authorization Required for Some Integrations</div>
          <div className="ai-banner-sub">
            Integrations marked "Future Scope" require government / RBI authorization and will be enabled as regulations evolve.
            "Coming Soon" integrations are in development.
          </div>
        </div>
      </div>

      <div className="integ-grid">
        {INTEGRATIONS.map(i => (
          <div key={i.name} className="integ-card">
            <div className="integ-ico">{i.ico}</div>
            <div className="integ-name">{i.name}</div>
            <div className="integ-provider">{i.provider}</div>
            <div className={`integ-status ${i.status}`}>{i.statusTxt}</div>
            <p style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 12 }}>{i.desc}</p>
            {i.status === 'live' && (
              <button
                className="btn btn-teal btn-sm"
                style={{ width: '100%' }}
                onClick={() => showToast(`Connecting to ${i.name}…`, 'success')}
              >
                Connect
              </button>
            )}
            {i.status === 'soon' && (
              <button
                className="btn btn-ghost btn-sm"
                style={{ width: '100%' }}
                onClick={() => showToast('We\'ll notify you when this is ready!', 'success')}
              >
                Notify Me
              </button>
            )}
            {i.status === 'future' && (
              <button
                className="btn btn-sm"
                style={{ width: '100%', background: 'rgba(124,58,237,0.1)', color: 'var(--purple-lt)', border: '1px solid rgba(124,58,237,0.2)', cursor: 'default' }}
              >
                Future Scope
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Roadmap */}
      <div className="card" style={{ marginTop: 24 }}>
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
