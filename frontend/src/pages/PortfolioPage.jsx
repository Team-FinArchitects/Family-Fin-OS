import { useState, useEffect, useRef } from 'react'
import { portfolioApi, membersApi, aiApi } from '../api/client'
import { useApp } from '../context/AppContext'
import { fmtLakh } from '../utils/format'
import Modal from '../components/Modal'

export default function PortfolioPage() {
  const { showToast } = useApp()
  const [members, setMembers] = useState([])
  const [holdings, setHoldings] = useState([])
  const [filterMid, setFilterMid] = useState('all')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiText, setAiText] = useState('')
  const [dragging, setDragging] = useState(false)
  const [casLoading, setCasLoading] = useState(false)
  const [addModal, setAddModal] = useState(false)

  // CAS password popup
  const [pwdModal, setPwdModal] = useState(false)
  const [pdfPassword, setPdfPassword] = useState('')
  const [pendingFile, setPendingFile] = useState(null)
  const [pendingMember, setPendingMember] = useState(null)

  // Upload member selector
  const [uploadMid, setUploadMid] = useState('')

  const [form, setForm] = useState({
    member_id: '', fund_name: '', category: '', folio_number: '',
    units: '', nav: '', invested_value: '', current_value: ''
  })
  const fileRef = useRef()

  useEffect(() => {
    membersApi.list().then(r => {
      setMembers(r.data)
      if (r.data.length) {
        setForm(f => ({ ...f, member_id: String(r.data[0].id) }))
        setUploadMid(String(r.data[0].id))
      }
    })
    loadHoldings()
  }, [])

  function loadHoldings(mid) {
    const id = mid ? parseInt(mid) : null
    portfolioApi.list(id).then(r => setHoldings(r.data)).catch(() => { })
  }

  function handleFilterChange(val) {
    setFilterMid(val)
    loadHoldings(val === 'all' ? null : val)
  }

  // Main CAS upload function
  async function handleCASFile(file, password = null, memberId = null) {
    if (!file) return
    const mid = memberId || (uploadMid ? parseInt(uploadMid) : members[0]?.id)
    if (!mid) { showToast('Please select a member first.', 'error'); return }

    const fd = new FormData()
    fd.append('file', file)
    fd.append('member_id', mid)
    if (password) fd.append('pdf_password', password)

    setCasLoading(true)
    setAiText('')
    try {
      const { data } = await portfolioApi.uploadCas(fd)
      setPwdModal(false)
      setPdfPassword('')
      setPendingFile(null)
      setPendingMember(null)
      showToast(`✓ ${data.message}`, 'success')
      loadHoldings(filterMid === 'all' ? null : filterMid)

      // AI analysis with real numbers
      setAiLoading(true)
      const fundList = (data.funds || []).slice(0, 8).join(', ')
      const invested = data.total_invested ? `₹${(data.total_invested / 100000).toFixed(1)}L` : 'unknown'
      const current = data.total_current ? `₹${(data.total_current / 100000).toFixed(1)}L` : 'unknown'
      const gain = data.gain ? `₹${(data.gain / 100000).toFixed(1)}L` : 'unknown'

      try {
        const ai = await aiApi.analyse({
          prompt:
            `CAS imported for ${data.member}: ${data.folios_imported} folios. ` +
            `Invested: ${invested}, Current value: ${current}, Gain/Loss: ${gain}. ` +
            `Funds in portfolio: ${fundList}. ` +
            `In 3-4 sentences: confirm what was imported and give 2 specific insights ` +
            `about this portfolio's category mix, diversification, or overlap.`,
        })
        setAiText(ai.data.result || '')
      } catch {
        // AI failure is non-critical
        setAiText('')
      }
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (detail === 'PDF_PASSWORD_REQUIRED' || detail.includes('PDF_PASSWORD')) {
        // Store file + member for retry, show password popup
        setPendingFile(file)
        setPendingMember(mid)
        setPwdModal(true)
      } else {
        if (typeof detail === 'string') {
          showToast(detail || 'CAS upload failed.', 'error')
        } else if (Array.isArray(detail)) {
          showToast(detail[0]?.msg || 'Validation error.', 'error')
        } else {
          showToast('CAS upload failed.', 'error')
        }
      }
    } finally {
      setCasLoading(false)
      setAiLoading(false)
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault()
    if (!pdfPassword.trim()) { showToast('Please enter the PDF password.', 'error'); return }
    await handleCASFile(pendingFile, pdfPassword.trim(), pendingMember)
  }

  async function addHolding(e) {
    e.preventDefault()
    try {
      await portfolioApi.add({
        member_id: parseInt(form.member_id),
        fund_name: form.fund_name,
        category: form.category,
        folio_number: form.folio_number,
        units: parseFloat(form.units) || 0,
        nav: parseFloat(form.nav) || 0,
        invested_value: parseFloat(form.invested_value) || 0,
        current_value: parseFloat(form.current_value) || 0,
      })
      setAddModal(false)
      loadHoldings(filterMid === 'all' ? null : filterMid)
      showToast('Holding added!', 'success')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Failed to add holding.', 'error')
    }
  }

  async function removeHolding(id) {
    if (!window.confirm('Remove this holding?')) return
    await portfolioApi.remove(id)
    loadHoldings(filterMid === 'all' ? null : filterMid)
    showToast('Holding removed.', 'success')
  }

  return (
    <div className="page">
      <div className="grid-2" style={{ marginBottom: 16 }}>
        {/* Upload CAS */}
        <div className="card" style={{ margin: 0 }}>
          <div className="card-hd">
            <div className="card-title">Upload CAS</div>
          </div>
          {/* Member selector for upload */}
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
                <div className="uz-title">Upload CAS (PDF/CSV)</div>
                <div className="uz-sub">Drag & drop or click to browse<br />CAMS / KFintech / MFCentral</div>
              </>
            }
            <input ref={fileRef} type="file" accept=".pdf,.csv,.txt"
              style={{ display: 'none' }}
              onChange={e => handleCASFile(e.target.files[0])} />
          </div>
        </div>

        {/* Download CAS links */}
        <div className="card" style={{ margin: 0 }}>
          <div className="card-hd"><div className="card-title">Download CAS</div></div>
          <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
            Download your Consolidated Account Statement from official portals.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              ['📥 CAMS CAS Portal', 'https://www.camsonline.com/Investors/Statements/ConsolidatedAccountStatement'],
              ['📥 MFCentral Portal', 'https://mfcentral.com'],
              ['📥 KFintech Portal', 'https://www.kfintech.com'],
            ].map(([label, url]) => (
              <a key={url} href={url} target="_blank" rel="noreferrer"
                className="btn btn-ghost" style={{ justifyContent: 'center' }}>
                {label}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* AI Banner — null-guard on aiText */}
      {(aiLoading || aiText) && (
        <div className="ai-banner">
          <div className="ai-banner-ico">🤖</div>
          <div className="ai-banner-body">
            <div className="ai-banner-title">
              {aiLoading ? 'AI Agent Analysing CAS…' : 'AI Analysis Complete'}
            </div>
            {aiLoading
              ? <div className="ai-thinking"><span /><span /><span /></div>
              : <div className="ai-banner-sub">{(aiText || '').slice(0, 200)}…</div>
            }
          </div>
        </div>
      )}
      {aiText && (
        <div className="ai-result-box" style={{ marginBottom: 16 }}>{aiText}</div>
      )}

      {/* Holdings Table */}
      <div className="card">
        <div className="card-hd">
          <div>
            <div className="card-title">MF Portfolio — All Members</div>
            <div className="card-sub">{holdings.length} folios</div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select className="form-select" style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}
              value={filterMid} onChange={e => handleFilterChange(e.target.value)}>
              <option value="all">All Members</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button className="btn btn-blue btn-sm" onClick={() => setAddModal(true)}>+ Add Manually</button>
          </div>
        </div>
        {holdings.length === 0
          ? <div className="empty-state"><div className="empty-icon">📈</div><p>No portfolio data. Upload your CAS file above.</p></div>
          : (
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fund Name</th><th>Category</th><th>Member</th><th>Folio</th>
                    <th>Units</th><th>NAV</th><th>Invested</th><th>Current Value</th>
                    <th>Gain</th><th>XIRR</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {holdings.map(h => (
                    <tr key={h.id}>
                      <td><div style={{ fontWeight: 500 }}>{h.fund_name}</div></td>
                      <td><span className="tag tag-blue">{h.category}</span></td>
                      <td><span style={{ color: h.member_color, fontSize: 12 }}>{h.member_name}</span></td>
                      <td><span className="tag tag-teal">{h.folio_number || '—'}</span></td>
                      <td>{h.units.toFixed(3)}</td>
                      <td>₹{h.nav.toFixed(2)}</td>
                      <td>{fmtLakh(h.invested_value)}</td>
                      <td style={{ fontWeight: 600 }}>{fmtLakh(h.current_value)}</td>
                      <td><span className={`tag ${h.gain >= 0 ? 'tag-green' : 'tag-red'}`}>{h.gain >= 0 ? '+' : ''}{fmtLakh(h.gain)}</span></td>
                      <td><span className={`tag ${h.xirr_approx >= 12 ? 'tag-green' : h.xirr_approx >= 6 ? 'tag-gold' : 'tag-red'}`}>{h.xirr_approx.toFixed(1)}%</span></td>
                      <td><button className="asset-edit" onClick={() => removeHolding(h.id)}>🗑</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </div>

      {/* PDF Password Popup */}
      <Modal open={pwdModal} onClose={() => { setPwdModal(false); setPendingFile(null) }} title="🔒 PDF Password Required">
        <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>
          This CAS PDF is password-protected. Enter the password to unlock it.
          <br /><span style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6, display: 'block' }}>
            💡 Tip: CAMS CAS password is usually your PAN in uppercase (e.g. ABCDE1234F)
          </span>
        </p>
        <form onSubmit={handlePasswordSubmit}>
          <div className="form-group">
            <label>PDF Password</label>
            <div className="input-wrap">
              <span className="input-icon">🔑</span>
              <input type="text" placeholder="e.g. ABCDE1234F"
                value={pdfPassword}
                autoFocus
                onChange={e => setPdfPassword(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-blue" style={{ flex: 1 }} disabled={casLoading}>
              {casLoading ? 'Unlocking…' : '🔓 Unlock & Import'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }}
              onClick={() => { setPwdModal(false); setPendingFile(null) }}>
              Cancel
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Holding Modal */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title="Add MF Holding Manually">
        <form onSubmit={addHolding}>
          <div className="form-group">
            <label>Member</label>
            <select className="form-select" value={form.member_id} onChange={e => setForm(f => ({ ...f, member_id: e.target.value }))}>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          {[
            ['Fund Name', 'fund_name', 'text', 'e.g. Parag Parikh Flexi Cap Fund'],
            ['Category', 'category', 'text', 'e.g. Flexi Cap'],
            ['Folio Number', 'folio_number', 'text', 'e.g. 123456789'],
            ['Units', 'units', 'number', '0.000'],
            ['NAV (₹)', 'nav', 'number', '0.00'],
            ['Invested Value (₹)', 'invested_value', 'number', '0'],
            ['Current Value (₹)', 'current_value', 'number', '0'],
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
            <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setAddModal(false)}>Cancel</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
