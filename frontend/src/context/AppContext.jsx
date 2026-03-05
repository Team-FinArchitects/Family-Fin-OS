import { createContext, useContext, useState, useCallback, useRef } from 'react'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user')) } catch { return null }
  })
  const [fy, setFy] = useState(() => {
    const today = new Date()
    const month = today.getMonth() // 0-indexed
    const year = today.getFullYear()
    if (month < 3) { // Jan-Mar
      return `${year - 1}-${String(year).slice(-2)}`
    }
    return `${year}-${String(year + 1).slice(-2)}`
  })
  const [selectedMember, setSelectedMember] = useState('all')
  const [toast, setToast] = useState({ msg: '', type: 'success', show: false })
  const toastTimer = useRef(null)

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

  const showToast = useCallback((msg, type = 'success') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type, show: true })
    toastTimer.current = setTimeout(() => {
      setToast((t) => ({ ...t, show: false }))
    }, 3000)
  }, [])

  return (
    <AppContext.Provider value={{
      user, login, logout,
      fy, setFy,
      selectedMember, setSelectedMember,
      toast, showToast,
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
