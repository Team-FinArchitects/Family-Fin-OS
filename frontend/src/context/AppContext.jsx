import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user')) } catch { return null }
  })
  const [fy, setFy] = useState(() => {
    const today = new Date()
    const month = today.getMonth()
    const year = today.getFullYear()
    if (month < 3) return `${year - 1}-${String(year).slice(-2)}`
    return `${year}-${String(year + 1).slice(-2)}`
  })
  const [selectedMember, setSelectedMember] = useState('all')
  const [masked, setMasked] = useState(false)
  const [toast, setToast] = useState({ msg: '', type: 'success', show: false })
  const toastTimer = useRef(null)

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('theme') || 'dark'
  })

  useEffect(() => {
    localStorage.setItem('theme', theme)
    if (theme === 'light') {
      document.documentElement.classList.add('light')
    } else {
      document.documentElement.classList.remove('light')
    }
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme(t => t === 'light' ? 'dark' : 'light')
  }, [])

  const login = useCallback((userData, token) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(userData))
    setUser(userData)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
  }, [])

  const showToast = useCallback((msg, type = 'success', duration = 3000) => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type, show: true })
    toastTimer.current = setTimeout(() => {
      setToast((t) => ({ ...t, show: false }))
    }, duration)
  }, [])

  const toggleMask = useCallback(() => setMasked(m => !m), [])

  return (
    <AppContext.Provider value={{
      user, login, logout,
      fy, setFy,
      selectedMember, setSelectedMember,
      masked, toggleMask,
      toast, showToast,
      theme, toggleTheme,
    }}>
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
