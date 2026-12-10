import { useEffect, useMemo, useState } from 'react'
import Sidebar from './components/Sidebar'
import SourcesView from './components/SourcesView'
import DashboardView from './components/DashboardView'
import ResultsView from './components/ResultsView'
import ActivityView from './components/ActivityView'
import Icon from './components/Icons'
import useScraper from './hooks/useScraper'
import { EMPTY_FILTERS } from './lib/format'

const DEFAULT_CONFIG = {
  hud: { queries: [], maxDetails: 25, includeDetails: true },
  civilview: { counties: [], status: 'open', maxDetails: 0, includeDetails: true },
  miamidade: { county: 'miamidade', dates: [] }
}

const TITLES = {
  sources: ['Data Sources', 'Choose where to collect property data and how to search.'],
  dashboard: ['Dashboard', 'A visual overview of everything collected. Click a bar to drill down.'],
  results: ['Results', 'Search, filter, sort and export the collected records.'],
  activity: ['Activity', 'Live progress and logs for the current run.']
}

export default function App() {
  const { catalog, records, logs, status, progress, summary, start, cancel } = useScraper()
  const [view, setView] = useState('sources')
  const [country, setCountry] = useState('US')
  const [selected, setSelected] = useState({ hud: true })
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])

  const running = status === 'running'
  const activeSources = useMemo(
    () => (catalog?.sources || []).filter((s) => s.country === country && selected[s.id]),
    [catalog, country, selected]
  )

  const issues = useMemo(() => {
    const out = []
    if (!activeSources.length) out.push('Select at least one data source')
    activeSources.forEach((s) => {
      if (s.id === 'hud' && !config.hud.queries.length) out.push('Add at least one location for HUD HomeStore')
      if (s.id === 'civilview' && !config.civilview.counties.length) out.push('Add at least one CivilView county')
      if (s.id === 'miamidade' && !config.miamidade.dates.length) out.push('Add at least one auction date for RealForeclose')
    })
    return out
  }, [activeSources, config])

  const toggleSource = (id) => setSelected((s) => ({ ...s, [id]: !s[id] }))

  const run = () => {
    start({ sources: activeSources.map((s) => ({ id: s.id, params: config[s.id] })) })
    setFilters(EMPTY_FILTERS)
    setView('activity')
  }

  const drill = (patch) => {
    setFilters({ ...EMPTY_FILTERS, ...patch })
    setView('results')
  }

  const summaryBits = [
    selected.hud && `${config.hud.queries.length} location${config.hud.queries.length === 1 ? '' : 's'}`,
    selected.civilview && `${config.civilview.counties.length} count${config.civilview.counties.length === 1 ? 'y' : 'ies'}`,
    selected.miamidade && `${config.miamidade.dates.length} date${config.miamidade.dates.length === 1 ? '' : 's'}`
  ].filter(Boolean)

  const [title, subtitle] = TITLES[view]

  return (
    <div className="app">
      <Sidebar
        view={view}
        setView={setView}
        resultCount={records.length}
        status={status}
        theme={theme}
        toggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />

      <main className="main">
        <header className="page-head">
          <div>
            <h1>{title}</h1>
            <p className="muted">{subtitle}</p>
          </div>
          {running && view !== 'activity' && (
            <button className="btn" onClick={() => setView('activity')}>
              <span className="pulse inline" /> Running · {progress.percent}% · {records.length} records
            </button>
          )}
        </header>

        <div className="content">
          {view === 'sources' && (
            <SourcesView
              catalog={catalog}
              country={country}
              setCountry={setCountry}
              selected={selected}
              toggleSource={toggleSource}
              config={config}
              setConfig={setConfig}
              running={running}
            />
          )}
          {view === 'dashboard' && <DashboardView records={records} pick={drill} />}
          {view === 'results' && <ResultsView records={records} status={status} filters={filters} setFilters={setFilters} />}
          {view === 'activity' && (
            <ActivityView
              logs={logs}
              progress={progress}
              status={status}
              summary={summary}
              recordCount={records.length}
              goResults={() => setView('results')}
            />
          )}
        </div>

        {view === 'sources' && (
          <footer className="runbar">
            <div className="runbar-info">
              <strong>
                {activeSources.length} source{activeSources.length === 1 ? '' : 's'}
                {summaryBits.length > 0 && ` · ${summaryBits.join(' · ')}`}
              </strong>
              {issues.length > 0 ? (
                <span className="warn-text">
                  <Icon name="alert" size={14} /> {issues[0]}
                </span>
              ) : (
                <span className="muted">Ready to run</span>
              )}
            </div>
            {running ? (
              <button className="btn btn-danger" onClick={cancel}>
                <Icon name="stop" size={16} /> Cancel run
              </button>
            ) : (
              <button className="btn btn-primary btn-lg" disabled={issues.length > 0} onClick={run}>
                <Icon name="play" size={16} /> Start scraping
              </button>
            )}
          </footer>
        )}
      </main>
    </div>
  )
}