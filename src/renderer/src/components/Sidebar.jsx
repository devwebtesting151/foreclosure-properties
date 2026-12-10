import Icon from './Icons'

const NAV = [
  { id: 'sources', label: 'Data Sources', icon: 'globe' },
  { id: 'dashboard', label: 'Dashboard', icon: 'chart' },
  { id: 'results', label: 'Results', icon: 'table' },
  { id: 'activity', label: 'Activity', icon: 'activity' }
]

export default function Sidebar({ view, setView, resultCount, status, theme, toggleTheme }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <Icon name="database" size={18} />
        </div>
        <div>
          <div className="brand-name">Property Data Hub</div>
          <div className="brand-sub">Foreclosure intelligence</div>
        </div>
      </div>

      <nav className="nav">
        {NAV.map((n) => (
          <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
            {n.id === 'results' && resultCount > 0 && <span className="nav-badge">{resultCount}</span>}
            {n.id === 'activity' && status === 'running' && <span className="pulse" />}
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className={`status-pill status-${status}`}>
          <span className="dot" />
          {{ idle: 'Ready', running: 'Running', completed: 'Completed', cancelled: 'Cancelled', failed: 'Failed' }[status]}
        </div>
        <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </div>
    </aside>
  )
}