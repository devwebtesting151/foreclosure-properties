import { useMemo } from 'react'
import Icon from './Icons'
import { compact, money, num, parseDate } from '../lib/format'

const COLORS = ['#2f5bea', '#7a5cff', '#12a594', '#f08c00', '#e5484d', '#3e9bd6', '#8e8e93']

const BUCKETS = [
  ['<50k', 0, 5e4],
  ['50–100k', 5e4, 1e5],
  ['100–200k', 1e5, 2e5],
  ['200–350k', 2e5, 3.5e5],
  ['350–500k', 3.5e5, 5e5],
  ['500k–1M', 5e5, 1e6],
  ['1M+', 1e6, Infinity]
]

const tally = (records, fn, top = 8) => {
  const m = new Map()
  records.forEach((r) => {
    const k = fn(r)
    if (k) m.set(k, (m.get(k) || 0) + 1)
  })
  return [...m.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, top)
}

function Kpi({ label, value, sub, icon }) {
  return (
    <div className="card kpi">
      <div className="kpi-icon">
        <Icon name={icon} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        {sub && <em>{sub}</em>}
      </div>
    </div>
  )
}

function BarList({ data, onPick, empty = 'No data' }) {
  if (!data.length) return <div className="muted pad">{empty}</div>
  const max = Math.max(...data.map((d) => d.value))
  return (
    <div className="barlist">
      {data.map((d, i) => (
        <button key={d.label} className="barrow" onClick={() => onPick?.(d.label)}>
          <span className="barlabel">{d.label}</span>
          <span className="bartrack">
            <span className="barfill" style={{ width: `${(d.value / max) * 100}%`, background: COLORS[i % COLORS.length] }} />
          </span>
          <span className="barval">{num(d.value)}</span>
        </button>
      ))}
    </div>
  )
}

function Columns({ data }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="columns">
      {data.map((d) => (
        <div className="col" key={d.label} title={`${d.label}: ${d.value}`}>
          <span className="col-val">{d.value || ''}</span>
          <span className="col-bar" style={{ height: `${(d.value / max) * 100}%` }} />
          <span className="col-label">{d.label}</span>
        </div>
      ))}
    </div>
  )
}

function Donut({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const C = 2 * Math.PI * 54
  let off = 0
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 140 140" width="150" height="150">
        <circle cx="70" cy="70" r="54" fill="none" stroke="var(--surface-2)" strokeWidth="18" />
        {data.map((d, i) => {
          const len = (d.value / total) * C
          const el = (
            <circle
              key={d.label}
              cx="70"
              cy="70"
              r="54"
              fill="none"
              stroke={COLORS[i % COLORS.length]}
              strokeWidth="18"
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={-off}
              transform="rotate(-90 70 70)"
            />
          )
          off += len
          return el
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--text)">
          {num(total)}
        </text>
        <text x="70" y="86" textAnchor="middle" fontSize="10" fill="var(--muted)">
          records
        </text>
      </svg>
      <ul className="legend">
        {data.map((d, i) => (
          <li key={d.label}>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            <span>{d.label}</span>
            <b>{num(d.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function DashboardView({ records, pick }) {
  const m = useMemo(() => {
    const priced = records.filter((r) => r.price !== null)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const dates = new Map()
    records.forEach((r) => {
      const d = parseDate(r.date)
      if (!d) return
      const k = d.getTime()
      dates.set(k, (dates.get(k) || 0) + 1)
    })
    const timeline = [...dates.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([k]) => k >= today.getTime())
      .slice(0, 14)
      .map(([k, v]) => ({ label: new Date(k).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' }), value: v }))

    return {
      total: records.length,
      priced: priced.length,
      sum: priced.reduce((s, r) => s + r.price, 0),
      avg: priced.length ? priced.reduce((s, r) => s + r.price, 0) / priced.length : null,
      upcoming: records.filter((r) => {
        const d = parseDate(r.date)
        return d && d >= today
      }).length,
      sources: tally(records, (r) => r.sourceName, 7),
      states: tally(records, (r) => r.state, 8),
      counties: tally(records, (r) => r.county, 8),
      statuses: tally(records, (r) => r.status, 6),
      buckets: BUCKETS.map(([label, lo, hi]) => ({
        label,
        value: priced.filter((r) => r.price >= lo && r.price < hi).length
      })),
      timeline
    }
  }, [records])

  if (!records.length) {
    return (
      <div className="empty">
        <Icon name="chart" size={40} />
        <h3>No data to visualise yet</h3>
        <p className="muted">Run a scrape and the dashboard fills in live.</p>
      </div>
    )
  }

  return (
    <div className="stack wide">
      <div className="kpis">
        <Kpi icon="database" label="Total records" value={num(m.total)} sub={`${num(m.priced)} with a price`} />
        <Kpi icon="calendar" label="Upcoming sales" value={num(m.upcoming)} sub="Dated today or later" />
        <Kpi icon="chart" label="Total listed value" value={`$${compact(m.sum)}`} sub="Sum of prices / bids" />
        <Kpi icon="filter" label="Average price" value={money(m.avg === null ? null : Math.round(m.avg))} sub={`${m.states.length} states`} />
      </div>

      <div className="dash-grid">
        <div className="card panel">
          <h3>By source</h3>
          <Donut data={m.sources} />
        </div>
        <div className="card panel">
          <h3>By status</h3>
          <BarList data={m.statuses} onPick={(v) => pick({ status: v })} />
        </div>
        <div className="card panel">
          <h3>Top states</h3>
          <BarList data={m.states} onPick={(v) => pick({ state: v })} />
        </div>
        <div className="card panel">
          <h3>Top counties</h3>
          <BarList data={m.counties} onPick={(v) => pick({ county: v })} />
        </div>
        <div className="card panel span2">
          <h3>Price distribution</h3>
          <Columns data={m.buckets} />
        </div>
        <div className="card panel span2">
          <h3>Sales calendar (next dates)</h3>
          {m.timeline.length ? <Columns data={m.timeline} /> : <div className="muted pad">No upcoming dated sales.</div>}
        </div>
      </div>
      <div className="hint">Click any bar to open Results filtered to it.</div>
    </div>
  )
}