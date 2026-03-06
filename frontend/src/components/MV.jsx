// MV = Masked Value — respects global mask toggle
import { useApp } from '../context/AppContext'

export default function MV({ children, className = '' }) {
  const { masked } = useApp()
  return (
    <span
      className={`mv ${className}`}
      style={masked ? { letterSpacing: '3px', fontSize: '13px' } : {}}
    >
      {masked ? '●●●●●' : children}
    </span>
  )
}
