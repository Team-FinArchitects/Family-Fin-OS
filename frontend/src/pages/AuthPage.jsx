/**
 * AuthPage — Mobile OTP authentication for FamilyFinOS.
 */

import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { authApi } from '../api/client'

// ── OTP input — 6 auto-advancing boxes ───────────────────────────────────────
function OtpBoxes({ value, onChange }) {
  const refs = Array.from({ length: 6 }, () => useRef())

  function handleInput(val, idx) {
    const digit = val.replace(/\D/g, '').slice(-1)
    const next = [...value]
    next[idx] = digit
    onChange(next)
    if (digit && idx < 5) refs[idx + 1].current?.focus()
  }

  function handleKey(e, idx) {
    if (e.key === 'Backspace' && !value[idx] && idx > 0) {
      refs[idx - 1].current?.focus()
    }
    // Allow paste of full 6-digit OTP
    if (e.key === 'Enter') e.target.closest('form')?.requestSubmit?.()
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (pasted.length === 6) {
      onChange(pasted.split(''))
      refs[5].current?.focus()
      e.preventDefault()
    }
  }

  return (
    <div className="otp-row" onPaste={handlePaste}>
      {value.map((d, i) => (
        <input
          key={i}
          ref={refs[i]}
          className="otp-box"
          maxLength={1}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={d}
          onChange={e => handleInput(e.target.value, i)}
          onKeyDown={e => handleKey(e, i)}
          aria-label={`OTP digit ${i + 1}`}
        />
      ))}
    </div>
  )
}

// ── Resend countdown button ───────────────────────────────────────────────────
function ResendButton({ onResend, loading }) {
  const [seconds, setSeconds] = useState(30)

  useEffect(() => {
    if (seconds <= 0) return
    const t = setTimeout(() => setSeconds(s => s - 1), 1000)
    return () => clearTimeout(t)
  }, [seconds])

  function handleClick() {
    setSeconds(30)
    onResend()
  }

  return seconds > 0 ? (
    <p style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '10px', textAlign: 'center' }}>
      Resend OTP in <strong>{seconds}s</strong>
    </p>
  ) : (
    <button
      type="button"
      className="btn-secondary"
      style={{ width: '100%', marginTop: '8px', border: 'none' }}
      onClick={handleClick}
      disabled={loading}
    >
      🔄 &nbsp;Resend OTP
    </button>
  )
}

// ── Validation helpers ────────────────────────────────────────────────────────
const MOBILE_RE = /^[6-9]\d{9}$/
const NAME_MIN = 2

// ── Main component ────────────────────────────────────────────────────────────
export default function AuthPage() {
  const { login, showToast } = useApp()
  const navigate = useNavigate()

  // step: 'phone' | 'register' | 'otp'
  const [step, setStep] = useState('phone')
  const [phone, setPhone] = useState('')
  const [fullName, setFullName] = useState('')
  const [familyName, setFamily] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [devOtp, setDevOtp] = useState(null)
  const [loading, setLoading] = useState(false)

  const phoneRef = useRef()
  const nameRef = useRef()
  const firstOtpRef = useRef()

  // Auto-focus first field on step change
  useEffect(() => {
    if (step === 'phone') phoneRef.current?.focus()
    if (step === 'register') nameRef.current?.focus()
    if (step === 'otp') setTimeout(() => firstOtpRef.current?.focus(), 80)
  }, [step])

  // ── Step 1: check mobile ──────────────────────────────────────────────────
  async function handlePhoneContinue(e) {
    e?.preventDefault?.()
    const cleaned = phone.trim().replace(/\D/g, '')
    if (!MOBILE_RE.test(cleaned)) {
      showToast('Enter a valid 10-digit Indian mobile number', 'error')
      return
    }
    setLoading(true)
    try {
      const res = await authApi.checkMobile(cleaned)
      if (res.data.registered) {
        // Existing user — send OTP directly
        await _sendOtpForExisting(cleaned)
      } else {
        // New user — collect name before sending OTP
        setStep('register')
      }
    } catch {
      showToast('Could not verify mobile. Please try again.', 'error')
    } finally {
      setLoading(false)
    }
  }

  // ── Step 2 (new user): register + send OTP ────────────────────────────────
  async function handleRegisterAndSendOtp(e) {
    e?.preventDefault?.()
    if (fullName.trim().length < NAME_MIN) {
      showToast('Please enter your full name (min 2 characters)', 'error')
      return
    }
    if (familyName.trim().length < NAME_MIN) {
      showToast('Please enter your family name (min 2 characters)', 'error')
      return
    }
    setLoading(true)
    try {
      const res = await authApi.registerMobile({
        mobile: phone,
        full_name: fullName.trim(),
        family_name: familyName.trim(),
      })
      setDevOtp(res.data?.dev_otp || null)
      setStep('otp')
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (detail.includes('already registered')) {
        // Race condition: registered between check and register
        await _sendOtpForExisting(phone)
      } else {
        showToast(detail || 'Could not send OTP. Try again.', 'error')
      }
    } finally {
      setLoading(false)
    }
  }

  // ── Send OTP to existing user (internal helper) ───────────────────────────
  const _sendOtpForExisting = useCallback(async (mobile) => {
    try {
      const res = await authApi.sendOtp(mobile)
      setDevOtp(res.data?.dev_otp || null)
      setStep('otp')
    } catch (err) {
      const detail = err.response?.data?.detail || 'Could not send OTP. Try again.'
      showToast(detail, 'error')
    }
  }, [showToast])

  // ── Resend OTP (from OTP step) ────────────────────────────────────────────
  async function handleResend() {
    setOtp(['', '', '', '', '', ''])
    setDevOtp(null)
    setLoading(true)
    try {
      // Try existing-user resend first; if 404, re-register
      const res = await authApi.sendOtp(phone)
      setDevOtp(res.data?.dev_otp || null)
      showToast('New OTP sent!', 'success')
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      if (detail.includes('not registered')) {
        // Shouldn't happen normally, but handle gracefully
        setStep('register')
      } else {
        showToast(detail || 'Could not resend OTP.', 'error')
      }
    } finally {
      setLoading(false)
    }
  }

  // ── Step 3: verify OTP ────────────────────────────────────────────────────
  async function handleVerify(e) {
    e?.preventDefault?.()
    const code = otp.join('')
    if (code.length < 6) {
      showToast('Enter the complete 6-digit OTP', 'error')
      return
    }
    setLoading(true)
    try {
      const res = await authApi.verifyOtp(phone, code)
      login(res.data.user, res.data.access_token)
      showToast('Welcome to FamilyFinOS! 🎉', 'success')
      navigate('/')
    } catch (err) {
      const detail = err.response?.data?.detail || 'Invalid OTP. Please try again.'
      showToast(detail, 'error')
      if (detail.includes('expired') || detail.includes('Too many')) {
        // Reset OTP boxes; user must resend
        setOtp(['', '', '', '', '', ''])
      }
    } finally {
      setLoading(false)
    }
  }

  // ── Masked phone display ──────────────────────────────────────────────────
  const maskedPhone = phone
    ? `+91 ${phone.slice(0, 2)}****${phone.slice(-4)}`
    : ''

  return (
    <div className="auth-split-layout">
      {/* ── LEFT HERO SIDE ── */}
      <div className="auth-hero-side">
        <div className="auth-hero-content">
          <h1 className="auth-hero-title">
            Wealth Management,<br />beautifully simplified.
          </h1>
          <p className="auth-hero-desc">
            All your family's finances in one place.
          </p>
        </div>

        {/* Floating Decorative Elements */}
        <div className="auth-float-group">
          <div className="float-card fc-1">
            <div className="fc-icon">💎</div>
            <div className="fc-line"></div>
            <div className="fc-line short"></div>
          </div>
          <div className="float-card fc-2">
            <div className="fc-icon">📈</div>
            <div className="fc-line"></div>
            <div className="fc-line short"></div>
          </div>
        </div>
      </div>

      {/* ── RIGHT FORM SIDE ── */}
      <div className="auth-form-side">
        <div className="auth-form-container">
          <div className="auth-form-header">
            <div className="afh-icon">F</div>
            <h2 className="afh-title">Welcome to FamilyFinOS</h2>
            <p className="afh-sub">Your family's financial hub.</p>
          </div>

          {step === 'phone' && (
            <form onSubmit={handlePhoneContinue} noValidate>
              <div className="phone-input-wrap">
                <span className="phone-prefix">🇮🇳 +91</span>
                <input
                  ref={phoneRef}
                  className="phone-input"
                  type="tel"
                  maxLength={10}
                  placeholder="Enter mobile number"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                  autoComplete="tel-national"
                />
              </div>

              <button className="btn-premium" type="submit" disabled={loading || phone.length < 10}>
                {loading ? 'Checking…' : 'Continue →'}
              </button>

              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: '16px', border: 'none' }}
                onClick={() => showToast('Email login coming soon', 'info')}
              >
                📧 &nbsp;Email / PAN Login
              </button>
            </form>
          )}

          {step === 'register' && (
            <form onSubmit={handleRegisterAndSendOtp} noValidate>
              <p style={{ fontSize: '14px', color: 'var(--text2)', marginBottom: '16px', lineHeight: '1.5', textAlign: 'center' }}>
                Welcome! You're new here.<br />
                <strong>{maskedPhone}</strong> — please tell us your name.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
                <div className="phone-input-wrap" style={{ marginBottom: 0 }}>
                  <input
                    ref={nameRef}
                    className="phone-input"
                    type="text"
                    placeholder="Your Full Name (e.g. Ramesh Sharma)"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    autoComplete="name"
                    maxLength={80}
                  />
                </div>

                <div className="phone-input-wrap" style={{ marginBottom: 0 }}>
                  <input
                    className="phone-input"
                    type="text"
                    placeholder="Family Name (e.g. Sharma Family)"
                    value={familyName}
                    onChange={e => setFamily(e.target.value)}
                    autoComplete="organization"
                    maxLength={80}
                  />
                </div>
                <p style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '2px', textAlign: 'center' }}>
                  This will be your family account name. You can change it later.
                </p>
              </div>

              <button className="btn-premium" type="submit" disabled={loading || fullName.trim().length < 2 || familyName.trim().length < 2}>
                {loading ? 'Sending OTP…' : 'Send OTP →'}
              </button>

              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: '16px', border: 'none' }}
                onClick={() => { setStep('phone'); setFullName(''); setFamily('') }}
              >
                ← Change Number
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerify} noValidate>
              <p style={{ fontSize: '14px', color: 'var(--text2)', marginBottom: '20px', textAlign: 'center' }}>
                We sent a 6-digit code to <strong>{maskedPhone}</strong>
              </p>

              {devOtp && (
                <div style={{ background: 'rgba(5,150,105,0.1)', border: '1px solid var(--accent)', borderRadius: '12px', padding: '14px', marginBottom: '24px', fontSize: '13px', color: 'var(--accent-lt)', textAlign: 'center' }}>
                  <div style={{ marginBottom: '6px' }}>📱 SMS unavailable</div>
                  Your OTP: <strong style={{ fontSize: '20px', letterSpacing: '4px', color: '#fff' }}>{devOtp}</strong>
                </div>
              )}

              <OtpBoxes value={otp} onChange={setOtp} />

              <button className="btn-premium" type="submit" disabled={loading || otp.join('').length < 6}>
                {loading ? 'Verifying…' : 'Verify & Enter →'}
              </button>

              <ResendButton onResend={handleResend} loading={loading} />

              <button
                type="button"
                className="btn-secondary"
                style={{ marginTop: '6px', border: 'none' }}
                onClick={() => {
                  setStep('phone')
                  setOtp(['', '', '', '', '', ''])
                  setDevOtp(null)
                  setFullName('')
                  setFamily('')
                }}
              >
                ← Change Number
              </button>
            </form>
          )}

          <div className="auth-form-footer">
            <p>End-to-End Encrypted • Bank-Grade Security</p>
          </div>
        </div>
      </div>
    </div>
  )
}
