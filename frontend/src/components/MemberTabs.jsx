import { useApp } from '../context/AppContext'

export default function MemberTabs({ members = [], onSelect }) {
  const { selectedMember, setSelectedMember } = useApp()

  const all = [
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
        {all.map((m) => (
          <div
            key={m.id}
            className={`mtab ${selectedMember === m.id ? 'active' : ''}`}
            onClick={() => handleSelect(m.id)}
          >
            <div
              className="mtab-av"
              style={{
                background: `${m.color}22`,
                color: m.color,
              }}
            >
              {m.initials || m.name.slice(0, 2).toUpperCase()}
            </div>
            {m.name}
          </div>
        ))}
      </div>
    </div>
  )
}
