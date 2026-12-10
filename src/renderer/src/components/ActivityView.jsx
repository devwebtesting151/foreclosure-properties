import { useEffect, useRef } from 'react'
import Icon from './Icons'
import { duration } from '../lib/format'

export default function ActivityView({ logs, progress, status, summary, recordCount, goResults }) {
  const endRef = useRef(null)
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [logs.length])

  const label = {
    idle: 'No run yet',
    running: progress.source ? `Scraping ${progress.source}` : 'Starting…',
    completed: 'Run completed',
    cancelled: 'Run cancelled',
    failed: 'Run failed'
  }[status]

  return (
    <div className="stack">
      <div className="card run-card">
        <div className="run-top">
          <div>
            <strong>{label}</strong>
            <div className="muted">{progress.message || 'Start a run from Data Sources.'}</div>
          </div>
          <div className="run-meta">
            <div><span>Records</span><strong>{recordCount}</strong></div>
            {summary && <div><span>Duration</span><strong>{duration(summary.durationMs)}</strong></div>}
          </div>
        </div>
        <div className="progress">
          <div className={`bar bar-${status}`} style={{ width: `${progress.percent}%` }} />
        </div>
        <div className="run-foot">
          <span className="muted">{progress.percent}%</span>
          {summary?.error && (
            <span className="err">
              <Icon name="alert" size={14} /> {summary.error}
            </span>
          )}
          {summary?.failures > 0 && <span className="warn-text">{summary.failures} source(s) had errors</span>}
          {recordCount > 0 && status !== 'running' && (
            <button className="btn btn-primary" onClick={goResults}>
              <Icon name="table" size={16} /> View {recordCount} results
            </button>
          )}
        </div>
      </div>

      <div className="card log">
        <div className="log-head">Live log</div>
        <div className="log-body">
          {!logs.length && <div className="muted pad">Waiting for activity…</div>}
          {logs.map((l) => (
            <div key={l.id} className={`log-line lv-${l.level}`}>
              <span className="ts">{new Date(l.ts).toLocaleTimeString()}</span>
              <span className="lvl">{l.level}</span>
              <span className="msg">{l.message}</span>
            </div>
          ))}
          <div ref={endRef} />
        </div>
      </div>
    </div>
  )
}