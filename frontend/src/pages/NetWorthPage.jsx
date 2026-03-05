import { useState, useEffect } from 'react'
import { networthApi, membersApi } from '../api/client'
import { useApp } from '../context/AppContext'
import MemberTabs from '../components/MemberTabs'
import DonutChart from '../components/DonutChart'
import Modal from '../components/Modal'
import { fmtFull, fmtLakh } from '../utils/format'

const ASSET_CATS = ['Mutual Funds', 'Stocks', 'FD / Bonds', 'Savings Account', 'Gold', 'Property', 'EPF / NPS', 'Others']
const ICON_MAP   = { 'Mutual Funds': '📈', 'Stocks': '📊', 'FD / Bonds': '💳', 'Savings Account': '🏦', 'Gold': '🥇', 'Property': '🏠', 'EPF / NPS': '🏛️', 'Others': '💰', 'Home Loan': '🏠', 'Vehicle Loan': '🚗', 'Personal Loan': '💸' }

export default function NetWorthPage() {
  const { selectedMember, showToast } = useApp()
  const [members, setMembers]   = useState([])
  const [summary, setSummary]   = useState(null)
  const [assetModal, setAssetModal] = useState(false)
  const [liabModal,  setLiabModal]  = useState(false)
  const [editTarget, setEditTarget] = useState(null)  // { type: 'asset'|'liability', id }
  const [form, setForm] = useState({ name: '', category: 'Others', member_id: '', value: '', is_family_wide: false })

  useEffect(() => {
    membersApi.list().then(r => {
      setMembers(r.data)
      setForm(f => ({ ...f, member_id: r.data[0]?.id ? String(r.data[0].id) : '' }))
    })
    loadSummary()
  }, [])

  useEffect(() => { loadSummary() }, [selectedMember])

  function loadSummary() {
    const mid = selectedMember === 'all' ? null : parseInt(selectedMember)
    networthApi.summary(mid).then(r => setSummary(r.data)).catch(() => {})
  }

  async function saveAsset(e) {
    e.preventDefault()
    try {
      const payload = {
        name: form.name,
        category: form.category,
        value: parseFloat(form.value) || 0,
        is_family_wide: form.is_family_wide,
        member_id: form.is_family_wide ? null : (parseInt(form.member_id) || null),
      }
      if (editTarget?.type === 'asset') {
        await networthApi.updateAsset(editTarget.id, { value: payload.value })
      } else {
        await networthApi.addAsset(payload)
      }
      setAssetModal(false)
      setEditTarget(null)
      loadSummary()
      showToast('Asset saved! ✓', 'success')
    } catch (err) {
      showToast('Failed to save asset.', 'error')
    }
  }

  async function saveLiab(e) {
    e.preventDefault()
    try {
      const payload = {
        name: form.name,
        category: form.category,
        value: parseFloat(form.value) || 0,
        member_id: parseInt(form.member_id) || (members[0]?.id),
      }
      if (editTarget?.type === 'liability') {
        await networthApi.updateLiab(editTarget.id, { value: payload.value })
      } else {
        await networthApi.addLiab(payload)
      }
      setLiabModal(false)
      setEditTarget(null)
      loadSummary()
      showToast('Liability saved! ✓', 'success')
    } catch (err) {
      showToast('Failed to save liability.', 'error')
    }
  }

  async function removeAsset(id) {
    if (!window.confirm('Remove this asset?')) return
    await networthApi.removeAsset(id)
    loadSummary()
    showToast('Asset removed.', 'success')
  }

  async function removeLiab(id) {
    if (!window.confirm('Remove this liability?')) return
    await networthApi.removeLiab(id)
    loadSummary()
    showToast('Liability removed.', 'success')
  }

  function openEditAsset(asset) {
    setForm({ name: asset.name, category: asset.category, member_id: String(asset.member_id || ''), value: String(asset.value), is_family_wide: asset.is_family_wide })
    setEditTarget({ type: 'asset', id: asset.id })
    setAssetModal(true)
  }

  function openEditLiab(liab) {
    setForm({ name: liab.name, category: liab.category, member_id: String(liab.member_id || ''), value: String(liab.value), is_family_wide: false })
    setEditTarget({ type: 'liability', id: liab.id })
    setLiabModal(true)
  }

  const s = summary || {}
  const nw = (s.net_worth || 0)
  const allocData = (s.allocation || []).map(a => ({ ...a, amt: a.value }))

  return (
    <div className="page">
      <MemberTabs members={members} />

      {/* Net Worth Hero */}
      <div className="stats-row">
        <div className="stat-card" style={{ gridColumn: '1/-1' }}>
          <div className="stat-accent-bar" style={{ background: 'linear-gradient(90deg, var(--accent), var(--teal))' }}/>
          <div className="sc-icon">💰</div>
          <div className="sc-label">Family Net Worth</div>
          <div className="sc-value">{fmtFull(nw)}</div>
          <div className={`sc-change ${nw >= 0 ? 'up' : 'dn'}`}>
            Assets {fmtFull(s.total_assets || 0)} − Liabilities {fmtFull(s.total_liabilities || 0)}
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Assets */}
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Assets</div>
              <div className="card-sub">Total: {fmtFull(s.total_assets || 0)}</div>
            </div>
            <button className="btn btn-blue btn-sm" onClick={() => { setEditTarget(null); setForm({ name: '', category: 'Others', member_id: members[0]?.id ? String(members[0].id) : '', value: '', is_family_wide: false }); setAssetModal(true) }}>
              + Add Asset
            </button>
          </div>
          {(s.assets || []).length === 0
            ? <div className="empty-state"><div className="empty-icon">🏦</div><p>No assets yet. Add your assets.</p></div>
            : (s.assets || []).map(a => (
              <div key={a.id} className="asset-row">
                <div className="asset-ico" style={{ background: 'var(--surface3)' }}>{ICON_MAP[a.category] || '💰'}</div>
                <div className="asset-info">
                  <div className="asset-name">{a.name}</div>
                  <div className="asset-owner">
                    {a.is_family_wide ? 'All Members' : (a.member_name || '')} · {a.category}
                  </div>
                </div>
                <div className="asset-amt">{fmtLakh(a.value)}</div>
                {a.id !== 0 && (
                  <>
                    <button className="asset-edit" onClick={() => openEditAsset(a)}>✏️</button>
                    <button className="asset-edit" onClick={() => removeAsset(a.id)}>🗑</button>
                  </>
                )}
              </div>
            ))
          }
        </div>

        {/* Liabilities */}
        <div className="card">
          <div className="card-hd">
            <div>
              <div className="card-title">Liabilities</div>
              <div className="card-sub">Total: {fmtFull(s.total_liabilities || 0)}</div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => { setEditTarget(null); setForm({ name: '', category: 'Home Loan', member_id: members[0]?.id ? String(members[0].id) : '', value: '', is_family_wide: false }); setLiabModal(true) }}>
              + Add Liability
            </button>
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
                <div className="asset-amt" style={{ color: 'var(--red-lt)' }}>− {fmtLakh(l.value)}</div>
                <button className="asset-edit" onClick={() => openEditLiab(l)}>✏️</button>
                <button className="asset-edit" onClick={() => removeLiab(l.id)}>🗑</button>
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

      {/* Asset Modal */}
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

      {/* Liability Modal */}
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
