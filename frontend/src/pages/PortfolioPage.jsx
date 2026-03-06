import { useState, useEffect, useRef } from 'react'
import { portfolioApi, membersApi, aiApi } from '../api/client'
import { useApp } from '../context/AppContext'
import { fmtLakh } from '../utils/format'
import MemberTabs from '../components/MemberTabs'
import MemberBanner from '../components/MemberBanner'
import StatCard from '../components/StatCard'
import MV from '../components/MV'
import Modal from '../components/Modal'

export default function PortfolioPage() {
  const { showToast, selectedMember } = useApp()
  const [members,    setMembers]    = useState([])
  const [holdings,   setHoldings]   = useState([])
  const [aiLoading,  setAiLoading]  = useState(false)
  const [aiText,     setAiText]     = useState('')
  const [dragging,   setDragging]   = useState(false)
  const [casLoading, setCasLoading] = useState(false)
  const [addModal,   setAddModal]   = useState(false)
  const [pwdModal,   setPwdModal]   = useState(false)
  const [pdfPwd,     setPdfPwd]     = useState('')
  const [pendingFile,setPendingFile]= useState(null)
  const [pendingMid, setPendingMid] = useState(null)
  const [uploadMid,  setUploadMid]  = useState('')     // which member CAS is for
  const [form, setForm] = useState({
    member_id: '', fund_name: '', category: '', folio_number: '',
    units: '', nav: '', invested_value: '', current_value: '',
  })
  const fileRef = useRef()

  // ── Bootstrap ────────────────────────────────────────────────────────────────
  useEffect(() => {
    membersApi.list().then(r => {
      setMembers(r.data)
      if (r.data.length) {
        const first = String(r.data[0].id)
        setForm(f => ({ ...f, member_id: first }))
        setUploadMid(first)
      }
    })
  }, [])

  // ── Reload holdings whenever global member filter changes ─────────────────
  useEffect(() => {
    const mid = selectedMember === 'all' ? null : parseInt(selectedMember)
    portfolioApi.list(mid)
      .then(r => setHoldings(r.data))
      .catch(() => {})
  }, [selectedMember])

  function reloadHoldings() {
    const mid = selectedMember === 'all' ? null : parseInt(selectedMember)
    portfolioApi.list(mid).then(r => setHoldings(r.data)).catch(() => {})
  }

  // ── Computed portfolio stats ─────────────────────────────────────────────────
  const totalInvested = holdings.reduce((s, h) => s + h.invested_value, 0)
  const totalCurrent  = holdings.reduce((s, h) => s + h.current_value,  0)
  const totalGain     = totalCurrent - totalInvested
  const avgXirr       = holdings.length
    ? holdings.reduce((s, h) => s + h.xirr_approx, 0) / holdings.length
    : 0

  const memberName = selectedMember === 'all'
    ? 'All Members'
    : members.find(m => String(m.id) === String(selectedMember))?.name || ''

  // ── CAS upload ───────────────────────────────────────────────────────────────
  async function handleCASFile(file, password = null, forMid = null) {
    if (!file) return
    const mid = forMid || (uploadMid ? parseInt(uploadMid) : members[0]?.id)
    if (!mid) { showToast('Select a member first.', 'error'); return }

    const fd = new FormData()
    fd.append('file', file)
    fd.append('member_id', mid)
    if (password) fd.append('pdf_password', password)

    setCasLoading(true)
    setAiText('')
    try {
      const { data } = await portfolioApi.uploadCas(fd)
      setPwdModal(false); setPdfPwd(''); setPendingFile(null); setPendingMid(null)
      showToast(`✓ ${data.message}`, 'success')
      reloadHoldings()

      // AI analysis
      setAiLoading(true)
      const fundList = (data.funds || []).slice(0, 8).join(', ')
      const inv = data.total_invested ? `₹${(data.total_invested / 1e5).toFixed(1)}L` : 'unknown'
      const cur = data.total_current  ? `₹${(data.total_current  / 1e5).toFixed(1)}L` : 'unknown'
      const gn  = data.gain           ? `₹${(data.gain           / 1e5).toFixed(1)}L` : 'unknown'
      try {
        const ai = await aiApi.analyse({
          prompt:
            `CAS imported for ${data.member}: ${data.folios_imported} folios. ` +
            `Invested: ${inv}, Current: ${cur}, Gain: ${gn}. Funds: ${fundList}. ` +
            `In 3-4 sentences give 2 insights on diversification or overlap.`,
        })
        setAiText(ai.data.result || '')
      } catch { setAiText('') }
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (detail === 'PDF_PASSWORD_REQUIRED' || detail.includes('PDF_PASSWORD')) {
        setPendingFile(file); setPendingMid(mid); setPwdModal(true)
      } else {
        const msg = typeof detail === 'string' ? detail
          : Array.isArray(detail) ? detail[0]?.msg : 'CAS upload failed.'
        showToast(msg || 'CAS upload failed.', 'error')
      }
    } finally {
      setCasLoading(false)
      setAiLoading(false)
    }
  }

  async function handlePwdSubmit(e) {
    e.preventDefault()
    if (!pdfPwd.trim()) { showToast('Enter the PDF password.', 'error'); return }
    await handleCASFile(pendingFile, pdfPwd.trim(), pendingMid)
  }

  // ── Add holding ──────────────────────────────────────────────────────────────
  async function addHolding(e) {
    e.preventDefault()
    try {
      await portfolioApi.add({
        member_id:      parseInt(form.member_id),
        fund_name:      form.fund_name,
        category:       form.category,
        folio_number:   form.folio_number,
        units:          parseFloat(form.units)          || 0,
        nav:            parseFloat(form.nav)            || 0,
        invested_value: parseFloat(form.invested_value) || 0,
        current_value:  parseFloat(form.current_value)  || 0,
      })
      setAddModal(false)
      reloadHoldings()
      showToast('Holding added!', 'success')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to add holding.', 'error')
    }
  }

  async function removeHolding(id) {
    if (!window.confirm('Remove this holding?')) return
    await portfolioApi.remove(id)
    reloadHoldings()
    showToast('Holding removed.', 'success')
  }

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="page">
      {/* ── Member Tabs + Banner ──────────────────────────────────────── */}
      <MemberTabs members={members} />
      <MemberBanner members={members} />

      {/* ── 4 Stat Cards (reference: Invested / Current / XIRR / Folios) ── */}
      <div className="stats-row" style={{ marginBottom: 16 }}>
        <StatCard
          label="Invested"
          value={<MV>{fmtLakh(totalInvested)}</MV>}
          icon="💸"
          color="var(--accent)"
          changeClass="neutral"
        />
        <StatCard
          label="Current Value"
          value={<MV>{fmtLakh(totalCurrent)}</MV>}
          change={`${totalGain >= 0 ? '▲' : '▼'} ${fmtLakh(Math.abs(totalGain))}`}
          changeClass={totalGain >= 0 ? 'up' : 'dn'}
          icon="📈"
          color="var(--green)"
        />
        <StatCard
          label="XIRR"
          value={`${avgXirr.toFixed(1)}%`}
          change="Blended return"
          changeClass={avgXirr >= 12 ? 'up' : 'neutral'}
          icon="⚡"
          color="var(--teal)"
        />
        <StatCard
          label="Active Folios"
          value={holdings.length}
          change={selectedMember === 'all' ? 'Across all members' : memberName}
          changeClass="neutral"
          icon="🔄"
          color="var(--gold)"
        />
      </div>

      {/* ── CAS Upload / Download ─────────────────────────────────────── */}
      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card" style={{ margin: 0 }}>
          <div className="card-hd">
            <div className="card-title">Upload CAS</div>
          </div>
          <div className="form-group" style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 12 }}>Upload for member</label>
            <select className="form-select" value={uploadMid}
              onChange={e => setUploadMid(e.target.value)}>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div
            className={`upload-zone ${dragging ? 'dragging' : ''}`}
            style={{ margin: 0 }}
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); handleCASFile(e.dataTransfer.files[0]) }}
          >
            {casLoading
              ? <><div className="uz-icon">⏳</div><div className="uz-title">Analysing CAS…</div></>
              : <>
                  <div className="uz-icon">📂</div>
                  <div className="uz-title">Upload CAS (PDF / CSV)</div>
                  <div className="uz-sub">
                    Drag & drop or click to browse<br />CAMS · KFintech · MFCentral
                  </div>
                </>
            }
            <input ref={fileRef} type="file" accept=".pdf,.csv,.txt"
              style={{ display: 'none' }}
              onChange={e => handleCASFile(e.target.files[0])} />
          </div>
        </div>

        <div className="card" style={{ margin: 0 }}>
          <div className="card-hd"><div className="card-title">Download CAS</div></div>
          <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
            Download your Consolidated Account Statement from official portals.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              ['📥 CAMS CAS Portal',   'https://www.camsonline.com/Investors/Statements/ConsolidatedAccountStatement'],
              ['📥 MFCentral Portal',  'https://mfcentral.com'],
              ['📥 KFintech Portal',   'https://www.kfintech.com'],
            ].map(([label, url]) => (
              <a key={url} href={url} target="_blank" rel="noreferrer"
                className="btn btn-ghost" style={{ justifyContent: 'center' }}>
                {label}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* ── AI Analysis Banner ────────────────────────────────────────── */}
      {(aiLoading || aiText) && (
        <div className="ai-banner">
          <div className="ai-banner-ico">🤖</div>
          <div className="ai-banner-body">
            <div className="ai-banner-title">
              {aiLoading ? 'AI Agent Analysing CAS…' : 'AI Analysis Complete'}
            </div>
            {aiLoading
              ? <div className="ai-thinking"><span /><span /><span /></div>
              : <div className="ai-banner-sub">{(aiText || '').slice(0, 220)}…</div>
            }
          </div>
        </div>
      )}
      {aiText && (
        <div className="ai-result-box" style={{ marginBottom: 16 }}>{aiText}</div>
      )}

      {/* ── All Holdings Table ────────────────────────────────────────── */}
      <div className="card">
        <div className="card-hd">
          <div>
            <div className="card-title">All Holdings</div>
            <div className="card-sub">
              {selectedMember === 'all' ? 'MF · Stocks · ETFs' : memberName}
              {' · '}{holdings.length} folios
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost btn-sm">Share MF Folio</button>
            <button className="btn btn-blue btn-sm" onClick={() => setAddModal(true)}>
              + Add
            </button>
          </div>
        </div>

        {holdings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📈</div>
            <p>No portfolio data. Upload your CAS file above.</p>
          </div>
        ) : (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fund / Stock</th>
                  <th>Member</th>
                  <th>Type</th>
                  <th>Invested</th>
                  <th>Current</th>
                  <th>Gain</th>
                  <th>XIRR</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {holdings.map(h => (
                  <tr key={h.id}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{h.fund_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                        {h.folio_number || '—'}
                      </div>
                    </td>
                    <td>
                      <span className="tag"
                        style={{ background: `${h.member_color}22`, color: h.member_color, fontSize: 12 }}>
                        {h.member_name}
                      </span>
                    </td>
                    <td>
                      <span className="tag tag-teal">{h.category || 'Equity MF'}</span>
                    </td>
                    <td><MV>{fmtLakh(h.invested_value)}</MV></td>
                    <td style={{ fontWeight: 600 }}><MV>{fmtLakh(h.current_value)}</MV></td>
                    <td>
                      <span className={`tag ${h.gain >= 0 ? 'tag-green' : 'tag-red'}`}>
                        {h.gain >= 0 ? '▲' : '▼'} <MV>{fmtLakh(Math.abs(h.gain))}</MV>
                      </span>
                    </td>
                    <td>
                      <span className={`tag ${
                        h.xirr_approx >= 12 ? 'tag-green'
                          : h.xirr_approx >= 6 ? 'tag-gold'
                          : 'tag-red'
                      }`}>
                        {h.xirr_approx.toFixed(1)}%
                      </span>
                    </td>
                    <td>
                      <button className="asset-edit" onClick={() => removeHolding(h.id)}>🗑</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── PDF Password Modal ────────────────────────────────────────── */}
      <Modal open={pwdModal}
        onClose={() => { setPwdModal(false); setPendingFile(null) }}
        title="🔒 PDF Password Required">
        <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
          This CAS PDF is password-protected. Enter the password to unlock it.
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)', marginTop: 6 }}>
            💡 CAMS password is usually your PAN in uppercase (e.g. ABCDE1234F)
          </span>
        </p>
        <form onSubmit={handlePwdSubmit}>
          <div className="form-group">
            <label>PDF Password</label>
            <div className="input-wrap">
              <span className="input-icon">🔑</span>
              <input type="text" placeholder="e.g. ABCDE1234F"
                value={pdfPwd} autoFocus
                onChange={e => setPdfPwd(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={casLoading}>
              {casLoading ? 'Unlocking…' : '🔓 Unlock & Import'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }}
              onClick={() => { setPwdModal(false); setPendingFile(null) }}>Cancel</button>
          </div>
        </form>
      </Modal>

      {/* ── Add Holding Modal ─────────────────────────────────────────── */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title="Add MF Holding Manually">
        <form onSubmit={addHolding}>
          <div className="form-group">
            <label>Member</label>
            <select className="form-select" value={form.member_id}
              onChange={e => setForm(f => ({ ...f, member_id: e.target.value }))}>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          {[
            ['Fund Name',          'fund_name',      'text',   'e.g. Parag Parikh Flexi Cap Fund (Direct)'],
            ['Category',           'category',       'text',   'e.g. Flexi Cap'],
            ['Folio Number',       'folio_number',   'text',   'e.g. 12345678'],
            ['Units',              'units',          'number', '0.000'],
            ['NAV (₹)',            'nav',            'number', '0.00'],
            ['Invested Value (₹)', 'invested_value', 'number', '0'],
            ['Current Value (₹)',  'current_value',  'number', '0'],
          ].map(([label, key, type, ph]) => (
            <div className="form-group" key={key}>
              <label>{label}</label>
              <div className="input-wrap">
                <input type={type} placeholder={ph} value={form[key]}
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                  style={{ paddingLeft: 14 }} />
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }}>Add Holding</button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }}
              onClick={() => setAddModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
