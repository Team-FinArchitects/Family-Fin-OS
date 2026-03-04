import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../api/client'
import { useApp } from '../context/AppContext'

function validate(fields) {
  const errors = {}
  if ('email' in fields && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))
    errors.email = 'Please enter a valid email address.'
  if ('password' in fields && fields.password.length < 8)
    errors.password = 'Password must be at least 8 characters.'
  if ('pan' in fields && fields.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(fields.pan))
    errors.pan = 'PAN format: 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)'
  if ('family_name' in fields && !fields.family_name.trim())
    errors.family_name = 'Family name is required.'
  return errors
}

export default function AuthPage({ mode = 'login' }) {
  const [tab, setTab]     = useState(mode)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})
  const { login, showToast } = useApp()
  const navigate             = useNavigate()

  // Login form state
  const [lEmail, setLEmail] = useState('')
  const [lPw,    setLPw]    = useState('')
  const [lPan,   setLPan]   = useState('')

  // Register form state
  const [rFamily, setRFamily] = useState('')
  const [rName,   setRName]   = useState('')
  const [rEmail,  setREmail]  = useState('')
  const [rPw,     setRPw]     = useState('')

  async function handleLogin(e) {
    e.preventDefault()
    const pan = lPan.toUpperCase().trim()
    const errs = validate({ email: lEmail, password: lPw, pan })
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      const { data } = await authApi.login({ email: lEmail, password: lPw, pan })
      login(data.user, data.access_token)
      showToast(`Welcome back, ${data.user.full_name}! 👋`, 'success')
      navigate('/')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Login failed.', 'error')
    } finally {
      setLoading(false)
    }
  }

  async function handleRegister(e) {
    e.preventDefault()
    const errs = validate({ family_name: rFamily, email: rEmail, password: rPw })
    if (Object.keys(errs).length) { setErrors(errs); return }
    setLoading(true)
    try {
      const { data } = await authApi.register({
        family_name: rFamily.trim(),
        full_name: rName.trim() || 'Admin',
        email: rEmail,
        password: rPw,
      })
      login(data.user, data.access_token)
      showToast(`Welcome to FamilyFinOs, ${data.user.full_name}! 🎉`, 'success')
      navigate('/')
    } catch (err) {
      showToast(err.response?.data?.detail || 'Registration failed.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const clearErr = (field) => setErrors((e) => { const n = { ...e }; delete n[field]; return n })

  return (
    <div className="auth-screen">
      <div className="auth-wrap">
        <div className="auth-brand">
          <div className="auth-logo-row">
            <div className="logo-gem">💎</div>
            <div className="logo-text">FamilyFinOs</div>
          </div>
          <p className="auth-tagline">Your Family Financial Operating System</p>
        </div>

        <div className="auth-card">
          <div className="auth-tab-row">
            <button className={`auth-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => { setTab('login'); setErrors({}) }}>Sign In</button>
            <button className={`auth-tab ${tab === 'register' ? 'active' : ''}`} onClick={() => { setTab('register'); setErrors({}) }}>Register</button>
          </div>

          {tab === 'login' && (
            <form onSubmit={handleLogin}>
              <div className="form-group">
                <label>Email Address</label>
                <div className="input-wrap">
                  <span className="input-icon">✉️</span>
                  <input type="email" placeholder="you@example.com" value={lEmail}
                    className={errors.email ? 'err' : ''}
                    onChange={(e) => { setLEmail(e.target.value); clearErr('email') }} />
                </div>
                {errors.email && <div className="form-err show">{errors.email}</div>}
              </div>

              <div className="form-group">
                <label>Password</label>
                <div className="input-wrap">
                  <span className="input-icon">🔒</span>
                  <input type="password" placeholder="Minimum 8 characters" value={lPw}
                    className={errors.password ? 'err' : ''}
                    onChange={(e) => { setLPw(e.target.value); clearErr('password') }} />
                </div>
                {errors.password && <div className="form-err show">{errors.password}</div>}
              </div>

              <div className="form-group">
                <label>PAN Number</label>
                <div className="input-wrap">
                  <span className="input-icon">🪪</span>
                  <input type="text" placeholder="ABCDE1234F" maxLength={10} value={lPan}
                    className={errors.pan ? 'err' : ''}
                    onChange={(e) => { setLPan(e.target.value.toUpperCase()); clearErr('pan') }} />
                </div>
                {errors.pan && <div className="form-err show">{errors.pan}</div>}
                <div className="form-hint">Example: ABCDE1234F</div>
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign In →'}
              </button>
              <p className="auth-footer">
                New here?{' '}
                <span onClick={() => setTab('register')}>Create your family account</span>
              </p>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={handleRegister}>
              <div className="form-group">
                <label>Family / Household Name</label>
                <div className="input-wrap">
                  <span className="input-icon">🏠</span>
                  <input type="text" placeholder="e.g. The Sharma Family" value={rFamily}
                    className={errors.family_name ? 'err' : ''}
                    onChange={(e) => { setRFamily(e.target.value); clearErr('family_name') }} />
                </div>
                {errors.family_name && <div className="form-err show">{errors.family_name}</div>}
              </div>

              <div className="form-group">
                <label>Your Full Name</label>
                <div className="input-wrap">
                  <span className="input-icon">👤</span>
                  <input type="text" placeholder="Suresh Sharma" value={rName}
                    onChange={(e) => setRName(e.target.value)} />
                </div>
              </div>

              <div className="form-group">
                <label>Email Address</label>
                <div className="input-wrap">
                  <span className="input-icon">✉️</span>
                  <input type="email" placeholder="you@example.com" value={rEmail}
                    className={errors.email ? 'err' : ''}
                    onChange={(e) => { setREmail(e.target.value); clearErr('email') }} />
                </div>
                {errors.email && <div className="form-err show">{errors.email}</div>}
              </div>

              <div className="form-group">
                <label>Password</label>
                <div className="input-wrap">
                  <span className="input-icon">🔒</span>
                  <input type="password" placeholder="Minimum 8 characters" value={rPw}
                    className={errors.password ? 'err' : ''}
                    onChange={(e) => { setRPw(e.target.value); clearErr('password') }} />
                </div>
                {errors.password && <div className="form-err show">{errors.password}</div>}
              </div>

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Creating account…' : 'Create Family Account →'}
              </button>
              <p className="auth-footer">
                Already registered?{' '}
                <span onClick={() => setTab('login')}>Sign in</span>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
