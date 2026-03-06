import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { authApi } from '../api/client'

export default function AuthPage() {
  const { login, showToast } = useApp()
  const navigate = useNavigate()
  const [phone, setPhone]   = useState('')
  const [step, setStep]     = useState('phone') // 'phone' | 'otp'
  const [otp, setOtp]       = useState(['','','','','',''])
  const [loading, setLoading] = useState(false)
  const [devOtp, setDevOtp] = useState(null)
  const refs = [useRef(), useRef(), useRef(), useRef(), useRef(), useRef()]

  async function sendOtp() {
    if (phone.length < 10) { showToast('Enter a valid 10-digit mobile number', 'error'); return }
    setLoading(true)
    try {
      const res = await authApi.sendOtp(phone)
      setDevOtp(res.data?.dev_otp || null)
      setStep('otp')
      setTimeout(() => refs[0].current?.focus(), 100)
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (detail.includes('not registered')) {
        // Try register-mobile
        try {
          const rRes = await authApi.registerMobile({ mobile: phone, full_name: 'New User', family_name: 'My Family' })
          setDevOtp(rRes.data?.dev_otp || null)
          setStep('otp')
          setTimeout(() => refs[0].current?.focus(), 100)
        } catch {
          showToast('Could not send OTP. Try again.', 'error')
        }
      } else {
        showToast(detail || 'Failed to send OTP', 'error')
      }
    } finally { setLoading(false) }
  }

  function handleOtpInput(val, idx) {
    const digits = val.replace(/\D/g,'').slice(-1)
    const next = [...otp]; next[idx] = digits
    setOtp(next)
    if (digits && idx < 5) refs[idx + 1].current?.focus()
  }

  function handleOtpKey(e, idx) {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0) refs[idx - 1].current?.focus()
  }

  async function verify() {
    const code = otp.join('')
    if (code.length < 6) { showToast('Enter the 6-digit OTP', 'error'); return }
    setLoading(true)
    try {
      const res = await authApi.verifyOtp(phone, code)
      login(res.data.user, res.data.access_token)
      showToast('Welcome to FamilyFinOS!', 'success')
      navigate('/')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Invalid OTP', 'error')
    } finally { setLoading(false) }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-gem">F</div>
        <h2 style={{ fontSize: '24px', marginBottom: '6px' }}>FamilyFinOS</h2>
        <p style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '28px' }}>
          Your family's financial operating system.
        </p>

        {step === 'phone' && (
          <>
            <div className="phone-input-wrap">
              <span className="phone-prefix">🇮🇳 +91</span>
              <input
                className="phone-input"
                type="tel"
                maxLength={10}
                placeholder="Enter mobile number"
                value={phone}
                onChange={e => setPhone(e.target.value.replace(/\D/g,''))}
                onKeyDown={e => e.key === 'Enter' && sendOtp()}
                autoFocus
              />
            </div>
            <button className="login-btn" onClick={sendOtp} disabled={loading}>
              {loading ? 'Sending…' : 'Send OTP →'}
            </button>
            <div className="login-divider">or</div>
            <button className="btn btn-ghost" style={{ width: '100%', padding: '11px', borderRadius: '9px', fontSize: '13px' }}>
              📧 &nbsp;Email / PAN Login
            </button>
          </>
        )}

        {step === 'otp' && (
          <>
            <p style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '14px' }}>
              OTP sent to <strong>+91 {phone.slice(0,5)} {phone.slice(5)}</strong>
            </p>
            {devOtp && (
              <div style={{ background: 'rgba(37,99,235,0.1)', border: '1px solid var(--accent)', borderRadius: '8px', padding: '10px', marginBottom: '12px', fontSize: '13px', color: 'var(--accent-lt)' }}>
                📱 SMS unavailable — Your OTP: <strong style={{ fontSize: '18px', letterSpacing: '4px' }}>{devOtp}</strong>
              </div>
            )}
            <div className="otp-row">
              {otp.map((d, i) => (
                <input
                  key={i}
                  ref={refs[i]}
                  className="otp-box"
                  maxLength={1}
                  type="text"
                  inputMode="numeric"
                  value={d}
                  onChange={e => handleOtpInput(e.target.value, i)}
                  onKeyDown={e => handleOtpKey(e, i)}
                />
              ))}
            </div>
            <button className="login-btn" onClick={verify} disabled={loading}>
              {loading ? 'Verifying…' : 'Verify & Enter →'}
            </button>
            <button
              className="btn btn-ghost"
              style={{ width: '100%', marginTop: '10px', padding: '10px', borderRadius: '9px' }}
              onClick={() => { setStep('phone'); setOtp(['','','','','','']); setDevOtp(null) }}
            >
              ← Change Number
            </button>
          </>
        )}

        <p style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '16px' }}>
          Encrypted • Never sold • Aadhaar-grade security
        </p>
      </div>
    </div>
  )
}
