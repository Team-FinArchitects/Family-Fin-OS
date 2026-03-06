/**
 * AuthPage — Mobile OTP authentication for FamilyFinOS.
 *
 * Flow:
 *  Step 1  "phone"    — enter 10-digit Indian mobile number
 *  Step 2a "register" — NEW users: enter full name + family name
 *  Step 2b (skipped)  — existing users go straight to OTP
 *  Step 3  "otp"      — enter 6-digit OTP (with resend countdown)
 *
 * API endpoints used:
 *  POST /auth/check-mobile    → {registered, masked_name}
 *  POST /auth/register-mobile → {message, dev_otp}   (new user)
 *  POST /auth/send-otp        → {message, dev_otp}   (existing user)
 *  POST /auth/verify-otp      → {access_token, user}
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
      className="btn btn-ghost"
      style={{ width: '100%', marginTop: '8px', padding: '10px', borderRadius: '9px', fontSize: '13px' }}
      onClick={handleClick}
      disabled={loading}
    >
      🔄 &nbsp;Resend OTP
    </button>
  )
}

// ── Validation helpers ────────────────────────────────────────────────────────
const MOBILE_RE  = /^[6-9]\d{9}$/
const NAME_MIN   = 2

// ── Main component ────────────────────────────────────────────────────────────
export default function AuthPage() {
  const { login, showToast } = useApp()
  const navigate = useNavigate()

  // step: 'phone' | 'register' | 'otp'
  const [step, setStep]         = useState('phone')
  const [phone, setPhone]       = useState('')
  const [fullName, setFullName] = useState('')
  const [familyName, setFamily] = useState('')
  const [otp, setOtp]           = useState(['', '', '', '', '', ''])
  const [devOtp, setDevOtp]     = useState(null)
  const [loading, setLoading]   = useState(false)

  const phoneRef     = useRef()
  const nameRef      = useRef()
  const firstOtpRef  = useRef()

  // Auto-focus first field on step change
  useEffect(() => {
    if (step === 'phone')    phoneRef.current?.focus()
    if (step === 'register') nameRef.current?.focus()
    if (step === 'otp')      setTimeout(() => firstOtpRef.current?.focus(), 80)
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
        mobile:      phone,
        full_name:   fullName.trim(),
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

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="login-page">
      <div className="login-card">

        {/* Logo */}
        <div className="login-gem">F</div>
        <h2 style={{ fontSize: '24px', marginBottom: '4px' }}>FamilyFinOS</h2>
        <p style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '28px' }}>
          Your family's financial operating system
        </p>

        {/* ── Step 1: Phone number ──────────────────────────────────────── */}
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

            <button
              type="submit"
              className="login-btn"
              disabled={loading || phone.length < 10}
            >
              {loading ? 'Checking…' : 'Continue →'}
            </button>

            <div className="login-divider">or</div>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%', padding: '11px', borderRadius: '9px', fontSize: '13px' }}
              onClick={() => showToast('Email login coming soon', 'info')}
            >
              📧 &nbsp;Email / PAN Login
            </button>
          </form>
        )}

        {/* ── Step 2: Registration (new user) ───────────────────────────── */}
        {step === 'register' && (
          <form onSubmit={handleRegisterAndSendOtp} noValidate>
            <p style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '16px', lineHeight: '1.5' }}>
              Welcome! You're new here.<br />
              <strong>{maskedPhone}</strong> — please tell us your name.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '18px' }}>
              <div>
                <label style={{ fontSize: '11px', color: 'var(--text3)', display: 'block', marginBottom: '5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Your Full Name *
                </label>
                <input
                  ref={nameRef}
                  className="phone-input"
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  type="text"
                  placeholder="e.g. Ramesh Sharma"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  autoComplete="name"
                  maxLength={80}
                />
              </div>

              <div>
                <label style={{ fontSize: '11px', color: 'var(--text3)', display: 'block', marginBottom: '5px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Family Name *
                </label>
                <input
                  className="phone-input"
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  type="text"
                  placeholder="e.g. Sharma Family"
                  value={familyName}
                  onChange={e => setFamily(e.target.value)}
                  autoComplete="organization"
                  maxLength={80}
                />
                <p style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '4px' }}>
                  This will be your family account name. You can change it later.
                </p>
              </div>
            </div>

            <button
              type="submit"
              className="login-btn"
              disabled={loading || fullName.trim().length < 2 || familyName.trim().length < 2}
            >
              {loading ? 'Sending OTP…' : 'Send OTP →'}
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%', marginTop: '10px', padding: '10px', borderRadius: '9px' }}
              onClick={() => { setStep('phone'); setFullName(''); setFamily('') }}
            >
              ← Change Number
            </button>
          </form>
        )}

        {/* ── Step 3: OTP verification ──────────────────────────────────── */}
        {step === 'otp' && (
          <form onSubmit={handleVerify} noValidate>
            <p style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '14px', lineHeight: '1.6' }}>
              OTP sent to <strong>{maskedPhone}</strong>
            </p>

            {/* Dev mode OTP display */}
            {devOtp && (
              <div style={{
                background: 'rgba(37,99,235,0.08)',
                border: '1.5px dashed var(--accent)',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '14px',
              }}>
                <p style={{ fontSize: '11px', color: 'var(--text3)', marginBottom: '4px', fontWeight: 600 }}>
                  📵 SMS Unavailable — Dev Mode OTP
                </p>
                <p style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '6px', color: 'var(--accent)', margin: 0 }}>
                  {devOtp}
                </p>
                <p style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '4px' }}>
                  Configure SMS_API_KEY (Fast2SMS) in .env to enable real SMS
                </p>
              </div>
            )}

            <OtpBoxes value={otp} onChange={setOtp} />

            <button
              type="submit"
              className="login-btn"
              style={{ marginTop: '18px' }}
              disabled={loading || otp.join('').length < 6}
            >
              {loading ? 'Verifying…' : 'Verify & Enter →'}
            </button>

            <ResendButton onResend={handleResend} loading={loading} />

            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%', marginTop: '6px', padding: '10px', borderRadius: '9px' }}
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

        <p style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '18px' }}>
          🔒 &nbsp;AES-256 encrypted &nbsp;•&nbsp; Never sold &nbsp;•&nbsp; DPDPA compliant
        </p>
      </div>
    </div>
  )
}
