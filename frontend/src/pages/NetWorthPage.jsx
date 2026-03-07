import { useState, useEffect } from 'react'
import { networthApi, membersApi, aggregatorApi, digilockerApi, insuranceApi, integrationsApi } from '../api/client'
import { useApp } from '../context/AppContext'
import MemberTabs from '../components/MemberTabs'
import MemberBanner from '../components/MemberBanner'
import MV from '../components/MV'
import DonutChart from '../components/DonutChart'
import Modal from '../components/Modal'
import { fmtFull, fmtLakh } from '../utils/format'
import { EditIcon, DeleteIcon } from '../components/Icons'

const ASSET_CATS = ['Mutual Funds', 'Stocks', 'FD / Bonds', 'Savings Account', 'Gold', 'Property', 'EPF / NPS', 'Others']
const ICON_MAP = { 'Mutual Funds': '📈', 'Stocks': '📊', 'FD / Bonds': '💳', 'Savings Account': '🏦', 'Gold': '🥇', 'Property': '🏠', 'EPF / NPS': '🏛️', 'Others': '💰', 'Home Loan': '🏠', 'Vehicle Loan': '🚗', 'Personal Loan': '💸' }

// ─── Integration definitions ───────────────────────────────────────────────────
const INTEGRATIONS = [
  {
    key: 'aa',
    name: 'Account Aggregator',
    provider: 'Finvu · RBI AA',
    ico: '🏦',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Connect bank accounts, FDs, RDs via RBI AA. Redirects to Finvu for secure consent.',
  },
  {
    key: 'mfcentral',
    name: 'MF Central',
    provider: 'AMFI',
    ico: '📈',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Fetch all MF folios across CAMS & KFintech RTAs. Redirects to MF Central for PAN-based OTP auth.',
  },
  {
    key: 'cibil',
    name: 'CIBIL',
    provider: 'TransUnion',
    ico: '📊',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Fetch credit score, active loans & credit card liabilities via CIBIL.',
  },
  {
    key: 'digilocker',
    name: 'DigiLocker',
    provider: 'Govt of India',
    ico: '🔐',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Fetch insurance policy docs from your DigiLocker account.',
  },
  {
    key: 'cams',
    name: 'CAMS / KFintech',
    provider: 'RTAs',
    ico: '📂',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Upload Consolidated Account Statement (CAS) — PDF & CSV supported.',
  },
  {
    key: 'epfo',
    name: 'EPFO UAN',
    provider: 'EPFO',
    ico: '🏛️',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Auto-fetch EPF balance & passbook statements via UAN.',
  },
  {
    key: 'nps',
    name: 'NPS',
    provider: 'PFRDA / NSDL',
    ico: '📋',
    status: 'live',
    statusTxt: 'Available',
    desc: 'NPS account balance, transactions & statements via NSDL CRA.',
  },
  {
    key: 'stocks',
    name: 'Stocks & Demat',
    provider: 'CDSL / NSDL',
    ico: '📊',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Equity & demat holdings via SEBI CDG framework.',
  },
  {
    key: 'creditcard',
    name: 'Credit Cards',
    provider: 'AA Framework',
    ico: '💳',
    status: 'live',
    statusTxt: 'Available',
    desc: 'Card statements & outstanding via Account Aggregator.',
  },
  {
    key: 'insurance_iib',
    name: 'Insurance Policies',
    provider: 'IIB / DigiLocker',
    ico: '🛡️',
    status: 'future',
    statusTxt: 'Future Scope',
    desc: 'Policy fetch via IIB registry & DigiLocker.',
  },
  {
    key: 'gst',
    name: 'GST / ITR Data',
    provider: 'GSTN / Income Tax',
    ico: '📑',
    status: 'future',
    statusTxt: 'Future Scope',
    desc: 'Tax filing data & GST returns from government portals.',
  },
]

export default function NetWorthPage() {
  const { selectedMember, showToast } = useApp()
  const [members, setMembers] = useState([])
  const [summary, setSummary] = useState(null)
  const [assetModal, setAssetModal] = useState(false)
  const [liabModal, setLiabModal] = useState(false)
  const [editTarget, setEditTarget] = useState(null)
  const [form, setForm] = useState({ name: '', category: 'Others', member_id: '', value: '', is_family_wide: false })

  // ── Integration states ──────────────────────────────────────────────────────
  // connStatus: { [integ_key]: { [member_id]: { loading, connected, data } } }
  const [connStatus, setConnStatus] = useState({})
  // Per-integration selected member
  const [integMember, setIntegMember] = useState({})
  // MFCentral modal
  const [mfcModal, setMfcModal] = useState(false)
  const [mfcPan, setMfcPan] = useState('')
  const [mfcTargetMid, setMfcTargetMid] = useState(null)
  // DigiLocker modal
  const [dlModal, setDlModal] = useState(false)
  const [dlPolicies, setDlPolicies] = useState([])
  const [dlTargetMid, setDlTargetMid] = useState(null)

  useEffect(() => {
    membersApi.list().then(r => {
      setMembers(r.data)
      const defaultId = r.data[0]?.id ? String(r.data[0].id) : ''
      setForm(f => ({ ...f, member_id: defaultId }))
      const defaults = {}
      INTEGRATIONS.forEach(i => { defaults[i.key] = defaultId })
      setIntegMember(defaults)

      // Handle provider callbacks — e.g. /?aa_connected=3#/networth
      const params = new URLSearchParams(window.location.search)
      const checks = [
        { param: 'aa_connected', key: 'aa', msg: 'Bank accounts connected via Account Aggregator! 🏦' },
        { param: 'mfc_connected', key: 'mfcentral', msg: 'Mutual fund folios fetched from MF Central! 📈' },
        { param: 'cibil_connected', key: 'cibil', msg: 'Credit report & liabilities fetched via CIBIL! 📊' },
        { param: 'dl_connected', key: 'digilocker', msg: 'DigiLocker documents imported! 🔐' },
      ]
      checks.forEach(({ param, key, msg }) => {
        const mid = params.get(param)
        if (mid) {
          setConnStatus(prev => ({
            ...prev,
            [key]: { ...(prev[key] || {}), [mid]: { loading: false, connected: true, data: [] } },
          }))
          showToast(msg, 'success')
        }
      })
      if ([...params.keys()].some(k => checks.map(c => c.param).includes(k))) {
        window.history.replaceState({}, '', window.location.pathname + window.location.hash)
      }
    })
    loadSummary()
  }, [])

  useEffect(() => { loadSummary() }, [selectedMember])

  function loadSummary() {
    const mid = selectedMember === 'all' ? null : parseInt(selectedMember)
    networthApi.summary(mid).then(r => setSummary(r.data)).catch(() => { })
  }

  // ── helpers ─────────────────────────────────────────────────────────────────
  function getMemberName(mid) {
    return members.find(m => String(m.id) === String(mid))?.name || 'Member'
  }

  function setStatus(key, mid, patch) {
    setConnStatus(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [mid]: { ...(prev[key]?.[mid] || {}), ...patch },
      },
    }))
  }

  function getStatus(key, mid) {
    return connStatus[key]?.[mid] || { loading: false, connected: false, data: null }
  }

  // ── Asset / Liability CRUD ──────────────────────────────────────────────────
  async function saveAsset(e) {
    e.preventDefault()
    try {
      const payload = {
        name: form.name, category: form.category,
        value: parseFloat(form.value) || 0,
        is_family_wide: form.is_family_wide,
        member_id: form.is_family_wide ? null : (parseInt(form.member_id) || null),
      }
      if (editTarget?.type === 'asset') {
        await networthApi.updateAsset(editTarget.id, { value: payload.value })
      } else {
        await networthApi.addAsset(payload)
      }
      setAssetModal(false); setEditTarget(null)
      loadSummary(); showToast('Asset saved! ✓', 'success')
    } catch { showToast('Failed to save asset.', 'error') }
  }

  async function saveLiab(e) {
    e.preventDefault()
    try {
      const payload = {
        name: form.name, category: form.category,
        value: parseFloat(form.value) || 0,
        member_id: parseInt(form.member_id) || members[0]?.id,
      }
      if (editTarget?.type === 'liability') {
        await networthApi.updateLiab(editTarget.id, { value: payload.value })
      } else {
        await networthApi.addLiab(payload)
      }
      setLiabModal(false); setEditTarget(null)
      loadSummary(); showToast('Liability saved! ✓', 'success')
    } catch { showToast('Failed to save liability.', 'error') }
  }

  async function removeAsset(id) {
    if (!window.confirm('Remove this asset?')) return
    await networthApi.removeAsset(id); loadSummary()
    showToast('Asset removed.', 'success')
  }

  async function removeLiab(id) {
    if (!window.confirm('Remove this liability?')) return
    await networthApi.removeLiab(id); loadSummary()
    showToast('Liability removed.', 'success')
  }

  function openEditAsset(asset) {
    setForm({ name: asset.name, category: asset.category, member_id: String(asset.member_id || ''), value: String(asset.value), is_family_wide: asset.is_family_wide })
    setEditTarget({ type: 'asset', id: asset.id }); setAssetModal(true)
  }

  function openEditLiab(liab) {
    setForm({ name: liab.name, category: liab.category, member_id: String(liab.member_id || ''), value: String(liab.value), is_family_wide: false })
    setEditTarget({ type: 'liability', id: liab.id }); setLiabModal(true)
  }

  // ── Integration handlers (FOLO-style: redirect to real provider) ────────────

  // Account Aggregator — redirect to Finvu for bank consent
  async function handleAAConnect(mid) {
    setStatus('aa', mid, { loading: true })
    try {
      const res = await integrationsApi.connect({ member_id: parseInt(mid), integration_name: 'Account Aggregator' })
      setStatus('aa', mid, {
        loading: false,
        connected: true,
        data: [{ name: `Imported ${res.data.details.assets_processed} assets & ${res.data.details.liabilities_processed} liabilities` }]
      });
      showToast(`Account Aggregator connected successfully! 🏦`, 'success');
      loadSummary();
    } catch {
      setStatus('aa', mid, { loading: false });
      showToast('Failed to connect Account Aggregator', 'error');
    }
  }

  // MF Central — open modal for PAN, then redirect to MF Central
  function openMFCentral(mid) {
    setMfcTargetMid(mid)
    setMfcPan(members.find(m => String(m.id) === String(mid))?.pan || '')
    setMfcModal(true)
  }

  async function handleMFCentralFetch(e) {
    e.preventDefault()
    if (!mfcPan.trim()) { showToast('Please enter PAN.', 'error'); return }
    const mid = mfcTargetMid
    setStatus('mfcentral', mid, { loading: true })
    setMfcModal(false)
    try {
      const res = await integrationsApi.connect({ member_id: parseInt(mid), integration_name: 'MF Central' })
      setStatus('mfcentral', mid, {
        loading: false,
        connected: true,
        data: [{ name: `Imported ${res.data.details.assets_processed} mutual funds` }]
      });
      showToast(`Mutual fund folios fetched from MF Central! 📈`, 'success');
      loadSummary();
    } catch {
      setStatus('mfcentral', mid, { loading: false });
      showToast('Failed to fetch MF Central', 'error');
    }
  }

  // CIBIL — redirect to CIBIL portal for credit report
  async function handleCIBIL(mid) {
    setStatus('cibil', mid, { loading: true })
    try {
      const res = await integrationsApi.connect({ member_id: parseInt(mid), integration_name: 'CIBIL' })
      setStatus('cibil', mid, {
        loading: false,
        connected: true,
        data: [{ name: `Imported ${res.data.details.liabilities_processed} loans/cards` }]
      });
      showToast(`Credit report & liabilities fetched via CIBIL! 📊`, 'success');
      loadSummary();
    } catch {
      setStatus('cibil', mid, { loading: false });
      showToast('Failed to fetch CIBIL', 'error');
    }
  }

  // DigiLocker — redirect to DigiLocker for document consent
  async function handleDigiLocker(mid) {
    setStatus('digilocker', mid, { loading: true })
    try {
      const res = await integrationsApi.connect({ member_id: parseInt(mid), integration_name: 'DigiLocker' })
      setStatus('digilocker', mid, {
        loading: false,
        connected: true,
        data: [{ name: `Imported ${res.data.details.assets_processed} policies` }]
      });
      showToast(`DigiLocker documents imported! 🔐`, 'success');
      loadSummary();
    } catch {
      setStatus('digilocker', mid, { loading: false });
      showToast('Failed to import DigiLocker', 'error');
    }
  }

  async function importDlPolicy(p) {
    if (!dlTargetMid) return
    try {
      await insuranceApi.add({
        member_id: parseInt(dlTargetMid),
        name: p.name, policy_type: p.policy_type, insurer: p.insurer,
        policy_number: p.policy_number || null,
        sum_assured: p.sum_assured || 0, annual_premium: p.annual_premium || 0,
        premium_due_date: null,
      })
      showToast(`"${p.name}" imported! 🛡️`, 'success')
    } catch { showToast('Failed to import policy.', 'error') }
  }

  // CAMS — navigate to portfolio upload
  function handleCAMS(mid) {
    showToast(`Upload CAS for ${getMemberName(mid)} on the Portfolio page.`, 'success')
  }

  // Generic handler for others
  async function handleGenericConnect(key, mid, integration_name, icon, msg) {
    setStatus(key, mid, { loading: true })
    try {
      const res = await integrationsApi.connect({ member_id: parseInt(mid), integration_name })
      setStatus(key, mid, {
        loading: false,
        connected: true,
        data: [{ name: `Imported ${res.data.details.assets_processed} assets & ${res.data.details.liabilities_processed} liabilities` }]
      });
      showToast(`${msg} ${icon}`, 'success');
      loadSummary();
    } catch {
      setStatus(key, mid, { loading: false });
      showToast(`Failed to connect ${integration_name}`, 'error');
    }
  }

  // Connect dispatcher
  function handleConnect(key, mid) {
    if (key === 'aa') return handleAAConnect(mid)
    if (key === 'mfcentral') return openMFCentral(mid)
    if (key === 'cibil') return handleCIBIL(mid)
    if (key === 'digilocker') return handleDigiLocker(mid)
    if (key === 'cams') return handleCAMS(mid)
    if (key === 'epfo') return handleGenericConnect(key, mid, 'EPFO', '🏛️', 'EPF details fetched!')
    if (key === 'nps') return handleGenericConnect(key, mid, 'NPS', '📋', 'NPS details fetched!')
    if (key === 'stocks') return handleGenericConnect(key, mid, 'Stocks & Demat', '📊', 'Stocks & Demat details fetched!')
    if (key === 'creditcard') return handleGenericConnect(key, mid, 'Credit Cards', '💳', 'Credit Cards details fetched!')
  }

  const s = summary || {}
  const nw = s.net_worth || 0
  const allocData = (s.allocation || []).map(a => ({ ...a, amt: a.value }))

  return (
    <div className="page">
      <MemberTabs members={members} />
      <MemberBanner members={members} />

      {/* Net Worth Hero */}
      <div className="stats-row">
        <div className="stat-card" style={{ gridColumn: '1/-1' }}>
          <div className="stat-accent-bar" style={{ background: 'linear-gradient(90deg, var(--accent), var(--teal))' }} />
          <div className="sc-icon">💰</div>
          <div className="sc-label">Family Net Worth</div>
          <div className="sc-value"><MV>{fmtFull(nw)}</MV></div>
          <div className={`sc-change ${nw >= 0 ? 'up' : 'dn'}`}>
            Assets <MV>{fmtFull(s.total_assets || 0)}</MV> − Liabilities <MV>{fmtFull(s.total_liabilities || 0)}</MV>
          </div>
        </div>
      </div>

      {/* ── Data Integrations (per-member) ── */}
      <div className="sec-hd" style={{ marginBottom: 14 }}>
        <div>
          <div className="sec-title">Data Integrations</div>
          <div className="sec-sub">Connect each member's financial accounts for a complete picture</div>
        </div>
      </div>

      <div className="ai-banner" style={{ marginBottom: 20 }}>
        <div className="ai-banner-ico">ℹ️</div>
        <div className="ai-banner-body">
          <div className="ai-banner-title">Select a member on each card before connecting</div>
          <div className="ai-banner-sub">
            All items require government / RBI authorization. Using mock Data
          </div>
        </div>
      </div>

      <div className="integ-grid" style={{ marginBottom: 28 }}>
        {INTEGRATIONS.map(integ => {
          const mid = integMember[integ.key] || (members[0]?.id ? String(members[0].id) : '')
          const st = getStatus(integ.key, mid)

          return (
            <div key={integ.key} className="integ-card">
              <div className="integ-ico">{integ.ico}</div>
              <div className="integ-name">{integ.name}</div>
              <div className="integ-provider">{integ.provider}</div>
              <div className={`integ-status ${integ.status}`}>{integ.statusTxt}</div>
              <p style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 10 }}>{integ.desc}</p>

              {/* Member selector — only for live integrations */}
              {integ.status === 'live' && members.length > 0 && (
                <select
                  value={mid}
                  onChange={e => setIntegMember(prev => ({ ...prev, [integ.key]: e.target.value }))}
                  style={{
                    width: '100%', marginBottom: 8, padding: '6px 10px',
                    background: 'var(--bg2)', border: '1px solid var(--border)',
                    borderRadius: 6, color: 'var(--text)', fontSize: 12, outline: 'none',
                  }}
                >
                  {members.map(m => <option key={m.id} value={String(m.id)}>{m.name}</option>)}
                </select>
              )}

              {/* Live — connected state */}
              {integ.status === 'live' && st.connected && (
                <div>
                  <div className="tag tag-green" style={{ width: '100%', justifyContent: 'center', marginBottom: 6 }}>
                    ✓ Connected — {getMemberName(mid)}
                  </div>
                  {st.data && Array.isArray(st.data) && st.data.length > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 6 }}>
                      {st.data.slice(0, 2).map((d, i) => (
                        <div key={i} style={{ padding: '2px 0' }}>
                          • {d.fund || d.fip || d.name || JSON.stringify(d).slice(0, 40)}
                        </div>
                      ))}
                      {st.data.length > 2 && <div>+{st.data.length - 2} more</div>}
                    </div>
                  )}
                  <button className="btn btn-ghost btn-sm" style={{ width: '100%' }}
                    onClick={() => setStatus(integ.key, mid, { connected: false, data: null })}>
                    Disconnect
                  </button>
                </div>
              )}

              {/* Live — connect button */}
              {integ.status === 'live' && !st.connected && (
                <button
                  className="btn btn-teal btn-sm"
                  style={{ width: '100%' }}
                  disabled={st.loading}
                  onClick={() => handleConnect(integ.key, mid)}
                >
                  {st.loading ? '⏳ Connecting…' : 'Connect'}
                </button>
              )}

              {/* Coming Soon */}
              {integ.status === 'soon' && (
                <button className="btn btn-ghost btn-sm" style={{ width: '100%' }}
                  onClick={() => showToast("We'll notify you when this is ready!", 'success')}>
                  Notify Me
                </button>
              )}

              {/* Future Scope */}
              {integ.status === 'future' && (
                <button className="btn btn-sm" style={{
                  width: '100%', background: 'rgba(124,58,237,0.1)',
                  color: 'var(--purple-lt)', border: '1px solid rgba(124,58,237,0.2)',
                  cursor: 'default',
                }}>
                  Future Scope
                </button>
              )}
            </div>
          )
        })}
      </div>

      {/* ── Assets & Liabilities ── */}
      <div className="grid-2">
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Assets</div>
              <div className="card-sub">Total: <MV>{fmtFull(s.total_assets || 0)}</MV></div>
            </div>
            <button className="btn btn-blue btn-sm" onClick={() => {
              setEditTarget(null)
              setForm({ name: '', category: 'Others', member_id: members[0]?.id ? String(members[0].id) : '', value: '', is_family_wide: false })
              setAssetModal(true)
            }}>+ Add Asset</button>
          </div>
          {(s.assets || []).length === 0
            ? <div className="empty-state"><div className="empty-icon">🏦</div><p>No assets yet. Add your assets.</p></div>
            : (s.assets || []).map(a => (
              <div key={a.id} className="asset-row">
                <div className="asset-ico" style={{ background: 'var(--surface3)' }}>{ICON_MAP[a.category] || '💰'}</div>
                <div className="asset-info">
                  <div className="asset-name">{a.name}</div>
                  <div className="asset-owner">{a.is_family_wide ? 'All Members' : (a.member_name || '')} · {a.category}</div>
                </div>
                <div className="asset-amt"><MV>{fmtLakh(a.value)}</MV></div>
                {a.id !== 0 && (
                  <>
                    <button className="asset-edit" onClick={() => openEditAsset(a)}><EditIcon /></button>
                    <button className="asset-edit" onClick={() => removeAsset(a.id)}><DeleteIcon /></button>
                  </>
                )}
              </div>
            ))
          }
        </div>

        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Liabilities</div>
              <div className="card-sub">Total: <MV>{fmtFull(s.total_liabilities || 0)}</MV></div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => {
              setEditTarget(null)
              setForm({ name: '', category: 'Home Loan', member_id: members[0]?.id ? String(members[0].id) : '', value: '', is_family_wide: false })
              setLiabModal(true)
            }}>+ Add Liability</button>
          </div>
          {(s.liabilities || []).length === 0
            ? <div className="empty-state"><div className="empty-icon">📋</div><p>No liabilities. Great!</p></div>
            : (s.liabilities || []).map(l => (
              <div key={l.id} className="asset-row">
                <div className="asset-ico" style={{ background: '#1a0a0a' }}>{ICON_MAP[l.category] || '💰'}</div>
                <div className="asset-info">
                  <div className="asset-name">{l.name}</div>
                  <div className="asset-owner">{l.member_name} · {l.category}</div>
                </div>
                <div className="asset-amt" style={{ color: 'var(--red-lt)' }}>− <MV>{fmtLakh(l.value)}</MV></div>
                <button className="asset-edit" onClick={() => openEditLiab(l)}><EditIcon /></button>
                <button className="asset-edit" onClick={() => removeLiab(l.id)}><DeleteIcon /></button>
              </div>
            ))
          }
        </div>
      </div>

      {/* Allocation Chart */}
      {allocData.length > 0 && (
        <div className="card">
          <div className="card-hd"><div className="card-title">Allocation Breakdown</div></div>
          <DonutChart data={allocData} centerLabel="Net Worth" />
        </div>
      )}

      {/* ── Modals ── */}

      {/* MF Central */}
      <Modal open={mfcModal} onClose={() => setMfcModal(false)} title="Connect MF Central">
        <form onSubmit={handleMFCentralFetch}>
          <div style={{ background: 'rgba(37,99,235,0.08)', border: '1px solid rgba(37,99,235,0.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'var(--text2)' }}>
            ℹ️ Connecting <strong style={{ color: 'var(--text)' }}>{getMemberName(mfcTargetMid)}</strong> to MF Central.
            You will be redirected to MF Central where they will send an OTP to the mobile registered with CAMS/KFintech.
          </div>
          <div className="form-group">
            <label>PAN Number</label>
            <div className="input-wrap">
              <span className="input-icon">🪪</span>
              <input type="text" placeholder="ABCDE1234F" maxLength={10} value={mfcPan}
                onChange={e => setMfcPan(e.target.value.toUpperCase())} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }}>Go to MF Central →</button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setMfcModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>

      {/* DigiLocker import */}
      <Modal open={dlModal} onClose={() => setDlModal(false)} title="DigiLocker — Insurance Policies">
        <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--text2)' }}>
          Found <strong style={{ color: 'var(--text)' }}>{dlPolicies.length} insurance documents</strong> for{' '}
          <strong style={{ color: 'var(--text)' }}>{getMemberName(dlTargetMid)}</strong>. Import any below.
        </div>
        {dlPolicies.map((p, i) => (
          <div key={i} style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 8, padding: '12px 14px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{p.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 3 }}>{p.insurer} · {p.policy_type} · {p.policy_number}</div>
              {p.sum_assured > 0 && (
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                  Cover: ₹{(p.sum_assured / 100000).toFixed(0)}L · Premium: ₹{p.annual_premium?.toLocaleString('en-IN')}/yr
                </div>
              )}
            </div>
            <button className="btn btn-blue btn-sm" style={{ flexShrink: 0 }} onClick={() => importDlPolicy(p)}>Import</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setDlModal(false)}>Close</button>
          <button className="btn btn-blue" style={{ flex: 1 }}
            onClick={() => { dlPolicies.forEach(p => importDlPolicy(p)); setDlModal(false) }}>
            Import All
          </button>
        </div>
      </Modal>

      {/* Add / Edit Asset */}
      <Modal open={assetModal} onClose={() => setAssetModal(false)} title={editTarget ? 'Edit Asset' : 'Add Asset'}>
        <form onSubmit={saveAsset}>
          {!editTarget && (
            <>
              <div className="form-group">
                <label>Asset Name</label>
                <div className="input-wrap">
                  <span className="input-icon">🏷️</span>
                  <input type="text" placeholder="e.g. SBI Savings Account" value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label>Category</label>
                <select className="form-select" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  {ASSET_CATS.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.is_family_wide}
                    onChange={e => setForm(f => ({ ...f, is_family_wide: e.target.checked }))} />
                  Family-wide asset (e.g. combined MF folio value)
                </label>
              </div>
              {!form.is_family_wide && (
                <div className="form-group">
                  <label>Owner</label>
                  <select className="form-select" value={form.member_id} onChange={e => setForm(f => ({ ...f, member_id: e.target.value }))}>
                    {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="form-group">
            <label>Current Value (₹)</label>
            <div className="input-wrap">
              <span className="input-icon">💰</span>
              <input type="number" placeholder="e.g. 500000" value={form.value}
                onChange={e => setForm(f => ({ ...f, value: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }}>Save</button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setAssetModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Liability */}
      <Modal open={liabModal} onClose={() => setLiabModal(false)} title={editTarget ? 'Edit Liability' : 'Add Liability'}>
        <form onSubmit={saveLiab}>
          {!editTarget && (
            <>
              <div className="form-group">
                <label>Liability Name</label>
                <div className="input-wrap">
                  <span className="input-icon">🏷️</span>
                  <input type="text" placeholder="e.g. HDFC Home Loan" value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label>Category</label>
                <select className="form-select" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  {['Home Loan', 'Vehicle Loan', 'Personal Loan', 'Credit Card', 'Others'].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Owner</label>
                <select className="form-select" value={form.member_id} onChange={e => setForm(f => ({ ...f, member_id: e.target.value }))}>
                  {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
            </>
          )}
          <div className="form-group">
            <label>Outstanding Amount (₹)</label>
            <div className="input-wrap">
              <span className="input-icon">💸</span>
              <input type="number" placeholder="e.g. 1200000" value={form.value}
                onChange={e => setForm(f => ({ ...f, value: e.target.value }))} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }}>Save</button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setLiabModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
