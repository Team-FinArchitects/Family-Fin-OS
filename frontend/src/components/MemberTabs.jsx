import { useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'

export default function MemberTabs({ members = [], onSelect, hideAll = false }) {
  const { selectedMember, setSelectedMember } = useApp()
  const navigate = useNavigate()

  // Prepend 'All Members' synthetic entry if not hidden
  const tabs = hideAll ? [...members] : [
    { id: 'all', name: 'All Members', initials: 'ALL', color: 'var(--accent)' },
    ...members,
  ]

  function handleSelect(id) {
    setSelectedMember(id)
    onSelect?.(id)
  }

  return (
    <div className="member-scroller">
      <div className="member-tabs">
        {tabs.map(m => {
          const isActive =
            String(selectedMember) === String(m.id) ||
            (selectedMember === 'all' && m.id === 'all')
          return (
            <div
              key={m.id}
              className={`mtab ${isActive ? 'active' : ''}`}
              onClick={() => handleSelect(m.id)}
            >
              <div
                className="mtab-av"
                style={{
                  background: isActive ? 'rgba(255,255,255,0.25)' : `${m.color}22`,
                  color: isActive ? '#fff' : m.color,
                }}
              >
                {m.initials || m.name.slice(0, 2).toUpperCase()}
              </div>
              {m.name}
            </div>
          )
        })}

        {/* "+ Add" button — navigates to Members page */}
        <div
          className="mtab-add"
          onClick={() => navigate('/members')}
          title="Add or manage members"
        >
          +
        </div>
      </div>
    </div>
  )
}
