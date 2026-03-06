import { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'

const AVATAR_COLORS = ['#2563eb','#0891b2','#7c3aed','#059669','#d97706','#dc2626','#0e7490','#6d28d9']

const DEFAULT_PROFILES = {
  neha: {
    name: 'Neha Gupta', role: 'Primary Account Holder', phone: '+91 98765 43210',
    email: 'neha.gupta@gmail.com', pan: 'ABCPG1234F', aadhaar: '••••-••••-3456',
    dob: '1988-03-15', gender: 'Female', address: '42, Shivaji Park, Dadar',
    city: 'Mumbai', state: 'Maharashtra', pincode: '400028',
    employer: 'TCS Limited', designation: 'Senior Manager',
    income: '18,00,000', risk: 'Moderate', investmentGoal: 'Children education + retirement corpus by 2040',
    nominee: 'Gunvant Gupta', nomineeRel: 'Spouse', nomineeDob: '1985-07-22',
    notes: '', color: '#2563eb',
  },
  gunvant: {
    name: 'Gunvant Gupta', role: 'Spouse', phone: '+91 87654 32109',
    email: 'gunvant.gupta@gmail.com', pan: 'BCDGH5678K', aadhaar: '••••-••••-7890',
    dob: '1985-07-22', gender: 'Male', address: '42, Shivaji Park, Dadar',
    city: 'Mumbai', state: 'Maharashtra', pincode: '400028',
    employer: 'Self-Employed', designation: 'Business Owner',
    income: '12,00,000', risk: 'Aggressive', investmentGoal: 'Business expansion + real estate',
    nominee: 'Neha Gupta', nomineeRel: 'Spouse', nomineeDob: '1988-03-15',
    notes: '', color: '#0891b2',
  },
  ravi: {
    name: 'Ravi Gupta', role: 'Child / Dependent', phone: '+91 76543 21098',
    email: 'ravi.gupta@gmail.com', pan: 'CDEHI9012P', aadhaar: '••••-••••-2345',
    dob: '2012-11-05', gender: 'Male', address: '42, Shivaji Park, Dadar',
    city: 'Mumbai', state: 'Maharashtra', pincode: '400028',
    employer: 'Student', designation: 'Class 10',
    income: '0', risk: 'Conservative', investmentGoal: 'Education fund maturity 2028',
    nominee: 'Neha Gupta', nomineeRel: 'Mother', nomineeDob: '1988-03-15',
    notes: 'Minor — guardian is Neha Gupta', color: '#7c3aed',
  },
}

function formatDate(d) {
  if (!d || d.includes('•')) return d
  const dt = new Date(d)
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function ProfilePage() {
  const { showToast } = useApp()
  const [activeTab, setActiveTab] = useState('neha')
  const [profiles, setProfiles] = useState(() => {
    try { return JSON.parse(localStorage.getItem('familyfinos_profiles')) || DEFAULT_PROFILES } catch { return DEFAULT_PROFILES }
  })
  const [drawer, setDrawer] = useState(null) // null | 'personal' | 'kyc' | 'financial' | 'nominee' | 'avatar'
  const [form, setForm] = useState({})

  const p = profiles[activeTab]

  function openDrawer(section) {
    setForm({ ...profiles[activeTab] })
    setDrawer(section)
  }

  function closeDrawer() { setDrawer(null) }

  function saveProfile() {
    const updated = { ...profiles, [activeTab]: { ...profiles[activeTab], ...form } }
    setProfiles(updated)
    localStorage.setItem('familyfinos_profiles', JSON.stringify(updated))
    closeDrawer()
    showToast('Profile saved successfully', 'success')
  }

  function set(key) { return e => setForm(f => ({ ...f, [key]: e.target.value })) }

  const TABS = [
    { id: 'neha',    label: 'Neha' },
    { id: 'gunvant', label: 'Gunvant' },
    { id: 'ravi',    label: 'Ravi' },
  ]

  return (
    <div className="page">
      {/* Profile member tabs */}
      <div className="profile-member-tabs">
        {TABS.map(t => (
          <div key={t.id} className={`pm-tab${activeTab === t.id ? ' active' : ''}`} onClick={() => setActiveTab(t.id)}>
            <div className="pm-av" style={{ background: profiles[t.id].color }}>{profiles[t.id].name[0]}</div>
            <span className="pm-name">{t.label}</span>
          </div>
        ))}
      </div>

      {/* Profile hero */}
      <div className="profile-hero" style={{ borderColor: p.color + '44' }}>
        <div className="profile-avatar-wrap">
          <div className="profile-avatar" style={{ background: `linear-gradient(135deg,${p.color},${p.color}bb)` }}>
            {p.name[0]}
          </div>
          <div className="profile-avatar-edit" onClick={() => openDrawer('avatar')} title="Change avatar">✏</div>
        </div>
        <div className="profile-info">
          <div className="profile-name">{p.name}</div>
          <div className="profile-role">{p.role} &nbsp;·&nbsp; {p.phone}</div>
          <div className="profile-tags">
            <span className="tag" style={{ background: p.color + '22', color: p.color }}>PAN: {p.pan}</span>
            <span className="tag tag-teal">Risk: {p.risk}</span>
            <span className="tag tag-gold">Income: ₹{p.income}/yr</span>
          </div>
        </div>
        <div className="profile-hero-actions">
          <button className="btn btn-blue btn-sm" onClick={() => openDrawer('personal')}>✏ Edit Profile</button>
          <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('financial')}>Financial Details</button>
          <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('nominee')}>Nominee Details</button>
        </div>
      </div>

      {/* Profile detail grid */}
      <div className="profile-grid">
        {/* Personal */}
        <div className="profile-section">
          <div className="profile-section-title">
            Personal Information
            <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('personal')}>✏ Edit</button>
          </div>
          <div className="profile-field"><div className="pf-label">Full Name</div><div className="pf-value">{p.name}</div></div>
          <div className="profile-field"><div className="pf-label">Date of Birth</div><div className="pf-value">{formatDate(p.dob)}</div></div>
          <div className="profile-field"><div className="pf-label">Gender</div><div className="pf-value">{p.gender}</div></div>
          <div className="profile-field"><div className="pf-label">Mobile</div><div className="pf-value">{p.phone}</div></div>
          <div className="profile-field"><div className="pf-label">Email</div><div className="pf-value muted">{p.email}</div></div>
          <div className="profile-field"><div className="pf-label">Address</div><div className="pf-value muted">{p.address}</div></div>
        </div>

        {/* KYC */}
        <div className="profile-section">
          <div className="profile-section-title">
            KYC & Identity
            <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('kyc')}>✏ Edit</button>
          </div>
          <div className="profile-field"><div className="pf-label">PAN Number</div><div className="pf-value">{p.pan}</div></div>
          <div className="profile-field"><div className="pf-label">Aadhaar (masked)</div><div className="pf-value">{p.aadhaar}</div></div>
          <div className="profile-field"><div className="pf-label">City</div><div className="pf-value">{p.city}</div></div>
          <div className="profile-field"><div className="pf-label">State</div><div className="pf-value">{p.state}</div></div>
          <div className="profile-field"><div className="pf-label">Pincode</div><div className="pf-value">{p.pincode}</div></div>
        </div>

        {/* Financial */}
        <div className="profile-section">
          <div className="profile-section-title">
            Financial Profile
            <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('financial')}>✏ Edit</button>
          </div>
          <div className="profile-field"><div className="pf-label">Employer</div><div className="pf-value">{p.employer}</div></div>
          <div className="profile-field"><div className="pf-label">Designation</div><div className="pf-value muted">{p.designation}</div></div>
          <div className="profile-field"><div className="pf-label">Annual Income</div><div className="pf-value">₹{p.income}</div></div>
          <div className="profile-field"><div className="pf-label">Risk Appetite</div><div className="pf-value"><span className="tag tag-teal">{p.risk}</span></div></div>
          <div className="profile-field"><div className="pf-label">Investment Goals</div><div className="pf-value muted">{p.investmentGoal}</div></div>
        </div>

        {/* Nominee */}
        <div className="profile-section">
          <div className="profile-section-title">
            Nominee Details
            <button className="btn btn-ghost btn-sm" onClick={() => openDrawer('nominee')}>✏ Edit</button>
          </div>
          <div className="profile-field"><div className="pf-label">Nominee Name</div><div className="pf-value">{p.nominee}</div></div>
          <div className="profile-field"><div className="pf-label">Relationship</div><div className="pf-value">{p.nomineeRel}</div></div>
          <div className="profile-field"><div className="pf-label">Nominee DOB</div><div className="pf-value muted">{formatDate(p.nomineeDob)}</div></div>
          <div className="profile-field"><div className="pf-label">Notes</div><div className="pf-value muted">{p.notes || '—'}</div></div>
        </div>
      </div>

      {/* Drawer overlay */}
      <div className={`drawer-overlay${drawer ? ' open' : ''}`} onClick={closeDrawer} />

      {/* Edit drawer */}
      <div className={`drawer${drawer ? ' open' : ''}`}>
        <div className="drawer-hd">
          <div className="drawer-title">
            {{ avatar: 'Change Avatar', personal: 'Edit Personal Info', kyc: 'Edit KYC & Address', financial: 'Edit Financial Profile', nominee: 'Edit Nominee Details' }[drawer] || 'Edit Profile'}
          </div>
          <button className="drawer-close" onClick={closeDrawer}>✕</button>
        </div>

        <div className="drawer-body">
          {drawer === 'avatar' && (
            <>
              <div className="avatar-picker">
                <div className="avatar-preview" style={{ background: `linear-gradient(135deg,${form.color},${form.color}bb)` }}>{p.name[0]}</div>
                <div>
                  <div style={{ fontSize: '12px', color: 'var(--text2)', marginBottom: '8px' }}>Pick avatar colour</div>
                  <div className="avatar-color-row">
                    {AVATAR_COLORS.map(c => (
                      <div key={c} className={`color-dot${form.color === c ? ' selected' : ''}`} style={{ background: c }} onClick={() => setForm(f => ({ ...f, color: c }))} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Display Name</label>
                <input className="form-input" value={form.name || ''} onChange={set('name')} />
              </div>
              <div className="form-group">
                <label className="form-label">Role / Title</label>
                <input className="form-input" value={form.role || ''} onChange={set('role')} />
              </div>
            </>
          )}

          {drawer === 'personal' && (
            <>
              <div className="form-section-label">Basic Info</div>
              <div className="form-group"><label className="form-label">Full Name</label><input className="form-input" value={form.name || ''} onChange={set('name')} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Date of Birth</label><input className="form-input" type="date" value={form.dob || ''} onChange={set('dob')} /></div>
                <div className="form-group"><label className="form-label">Gender</label>
                  <select className="form-select" value={form.gender || ''} onChange={set('gender')}>
                    <option>Male</option><option>Female</option><option>Other</option>
                  </select>
                </div>
              </div>
              <div className="form-section-label">Contact</div>
              <div className="form-group"><label className="form-label">Mobile Number</label><input className="form-input" value={form.phone || ''} onChange={set('phone')} /></div>
              <div className="form-group"><label className="form-label">Email Address</label><input className="form-input" type="email" value={form.email || ''} onChange={set('email')} /></div>
              <div className="form-section-label">Address</div>
              <div className="form-group"><label className="form-label">Street Address</label><input className="form-input" value={form.address || ''} onChange={set('address')} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">City</label><input className="form-input" value={form.city || ''} onChange={set('city')} /></div>
                <div className="form-group"><label className="form-label">Pincode</label><input className="form-input" value={form.pincode || ''} onChange={set('pincode')} /></div>
              </div>
              <div className="form-group"><label className="form-label">State</label>
                <select className="form-select" value={form.state || ''} onChange={set('state')}>
                  {['Maharashtra','Gujarat','Karnataka','Tamil Nadu','Delhi','Rajasthan','West Bengal','Uttar Pradesh','Telangana','Kerala'].map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
            </>
          )}

          {drawer === 'kyc' && (
            <>
              <div className="form-section-label">Identity Documents</div>
              <div className="form-group"><label className="form-label">PAN Number</label><input className="form-input" value={form.pan || ''} onChange={set('pan')} placeholder="ABCDE1234F" maxLength={10} style={{ textTransform: 'uppercase' }} /></div>
              <div className="form-group"><label className="form-label">Aadhaar (last 4 digits only stored)</label><input className="form-input" value={form.aadhaar || ''} onChange={set('aadhaar')} placeholder="Enter 12-digit Aadhaar" /></div>
              <div style={{ background: 'rgba(217,119,6,0.15)', border: '1px solid var(--gold)', borderRadius: '8px', padding: '10px 13px', fontSize: '12px', color: 'var(--gold-lt)', marginTop: '4px' }}>
                🔒 Full Aadhaar is never stored. Only the last 4 digits are saved for reference.
              </div>
            </>
          )}

          {drawer === 'financial' && (
            <>
              <div className="form-section-label">Employment</div>
              <div className="form-group"><label className="form-label">Employer / Company</label><input className="form-input" value={form.employer || ''} onChange={set('employer')} /></div>
              <div className="form-group"><label className="form-label">Designation / Role</label><input className="form-input" value={form.designation || ''} onChange={set('designation')} /></div>
              <div className="form-group"><label className="form-label">Annual Income (₹)</label><input className="form-input" value={form.income || ''} onChange={set('income')} /></div>
              <div className="form-section-label">Investment Preferences</div>
              <div className="form-group"><label className="form-label">Risk Appetite</label>
                <select className="form-select" value={form.risk || ''} onChange={set('risk')}>
                  <option>Conservative</option><option>Moderate</option><option>Aggressive</option>
                </select>
              </div>
              <div className="form-group"><label className="form-label">Investment Goals</label>
                <textarea className="form-textarea" value={form.investmentGoal || ''} onChange={set('investmentGoal')} />
              </div>
            </>
          )}

          {drawer === 'nominee' && (
            <>
              <div className="form-section-label">Primary Nominee</div>
              <div className="form-group"><label className="form-label">Nominee Full Name</label><input className="form-input" value={form.nominee || ''} onChange={set('nominee')} /></div>
              <div className="form-group"><label className="form-label">Relationship</label>
                <select className="form-select" value={form.nomineeRel || ''} onChange={set('nomineeRel')}>
                  {['Spouse','Father','Mother','Son','Daughter','Brother','Sister','Guardian','Other'].map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Nominee Date of Birth</label><input className="form-input" type="date" value={form.nomineeDob || ''} onChange={set('nomineeDob')} /></div>
              <div className="form-section-label">Additional Notes</div>
              <div className="form-group"><label className="form-label">Notes for family / advisor</label>
                <textarea className="form-textarea" value={form.notes || ''} onChange={set('notes')} placeholder="Any special instructions..." />
              </div>
            </>
          )}
        </div>

        <div className="drawer-footer">
          <button className="btn btn-blue" style={{ flex: 1, padding: '11px' }} onClick={saveProfile}>Save Changes</button>
          <button className="btn btn-ghost" style={{ padding: '11px 18px' }} onClick={closeDrawer}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
