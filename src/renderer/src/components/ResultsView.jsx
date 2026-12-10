import { useEffect, useMemo, useState } from 'react'
import Icon from './Icons'
import { EMPTY_FILTERS, applyFilters, distinct, humanize, money, num, statusTone } from '../lib/format'

const COLS = [
  { key: 'reference', label: 'Reference', cls: 'mono' },
  { key: 'address', label: 'Address', cls: 'strong' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'zip', label: 'ZIP' },
  { key: 'county', label: 'County' },
  { key: 'price', label: 'Price / Bid', align: 'r', fmt: money },
  { key: 'appraised', label: 'Appraised', align: 'r', fmt: money },
  { key: 'status', label: 'Status', badge: true },
  { key: 'date', label: 'Sale date' },
  { key: 'plaintiff', label: 'Plaintiff' },
  { key: 'defendant', label: 'Defendant' },
  { key: 'attorney', label: 'Attorney' },
  { key: 'parcel', label: 'Parcel #', cls: 'mono' },
  { key: 'beds', label: 'Beds', align: 'r', fmt: num },
  { key: 'baths', label: 'Baths', align: 'r', fmt: num },
  { key: 'sqft', label: 'Sq ft', align: 'r', fmt: num },
  { key: 'sourceName', label: 'Source', cls: 'muted' }
]
const DEFAULT_VISIBLE = ['reference', 'address', 'city', 'state', 'price', 'status', 'date', 'sourceName']

const loadCols = () => {
  try {
    const v = JSON.parse(localStorage.getItem('cols'))
    if (Array.isArray(v) && v.length) return v
  } catch (e) {}
  return DEFAULT_VISIBLE
}

const empty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)

function Status({ value }) {
  return value ? <span className={`badge tone-${statusTone(value)}`}>{value}</span> : '—'
}

function Drawer({ rows, index, onNav, onClose }) {
  const record = rows[index]
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onNav(1)
      if (e.key === 'ArrowLeft') onNav(-1)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose, onNav])

  const d = record.data || {}
  const history = Array.isArray(d.statusHistory) ? d.statusHistory : []
  const entries = Object.entries(d).filter(([k, v]) => !empty(v) && k !== 'statusHistory' && k !== 'rawSnippet')
  const links = entries.filter(([, v]) => typeof v === 'string' && /^https?:\/\//.test(v))
  const rest = entries.filter(([k]) => !links.some(([lk]) => lk === k))
  const fullAddress = [record.address, record.city, [record.state, record.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullAddress)
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    } catch (e) {}
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Record details">
        <header className="drawer-head">
          <div>
            <div className="row-gap">
              <span className="tag">{record.sourceName}</span>
              <Status value={record.status} />
            </div>
            <h3>{record.address || record.reference || 'Record'}</h3>
            <div className="muted">
              {[record.city, record.state, record.zip].filter(Boolean).join(', ')}
              {record.county ? ` · ${record.county}` : ''}
            </div>
          </div>
          <div className="row-gap top">
            <button className="icon-btn" onClick={() => onNav(-1)} disabled={index === 0} aria-label="Previous" title="Previous (←)">
              <Icon name="left" />
            </button>
            <button className="icon-btn" onClick={() => onNav(1)} disabled={index === rows.length - 1} aria-label="Next" title="Next (→)">
              <Icon name="right" />
            </button>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
        </header>
        <div className="muted small">
          {index + 1} of {rows.length}
        </div>

        <div className="drawer-kpis">
          <div><span>Price / bid</span><strong>{money(record.price)}</strong></div>
          <div><span>Appraised</span><strong>{money(record.appraised)}</strong></div>
          <div><span>Sale date</span><strong>{record.date || '—'}</strong></div>
          <div><span>Reference</span><strong className="mono">{record.reference || '—'}</strong></div>
        </div>

        <div className="drawer-actions">
          {record.url && (
            <button className="btn btn-primary" onClick={() => window.api.openExternal(record.url)}>
              <Icon name="external" size={16} /> Open source page
            </button>
          )}
          <button className="btn" onClick={copy}>
            <Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy address'}
          </button>
          {links
            .filter(([k]) => !/^(url|detailUrl|listUrl)$/.test(k))
            .map(([k, v]) => (
              <button key={k} className="btn" onClick={() => window.api.openExternal(v)}>
                <Icon name="external" size={16} /> {humanize(k)}
              </button>
            ))}
        </div>

        {(record.plaintiff || record.defendant || record.attorney || record.caseNumber || record.parcel) && (
          <section className="dsec">
            <h4>Case &amp; parties</h4>
            <dl className="kv">
              {[
                ['Plaintiff', record.plaintiff],
                ['Defendant', record.defendant],
                ['Attorney', record.attorney],
                ['Case #', record.caseNumber],
                ['Parcel #', record.parcel]
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
          </section>
        )}

        {history.length > 0 && (
          <section className="dsec">
            <h4>Status history</h4>
            <ol className="timeline">
              {history.map((h, i) => (
                <li key={i} className={i === history.length - 1 ? 'current' : ''}>
                  {h}
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="dsec">
          <h4>All fields</h4>
          <dl className="kv">
            {rest.map(([k, v]) => (
              <div key={k}>
                <dt>{humanize(k)}</dt>
                <dd>{Array.isArray(v) ? v.join(' · ') : String(v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </aside>
    </>
  )
}

export default function ResultsView({ records, status, filters, setFilters }) {
  const [sort, setSort] = useState({ key: null, dir: 'asc' })
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [view, setView] = useState('table')
  const [dense, setDense] = useState(false)
  const [cols, setCols] = useState(loadCols)
  const [showCols, setShowCols] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [toast, setToast] = useState(null)

  useEffect(() => {
    try {
      localStorage.setItem('cols', JSON.stringify(cols))
    } catch (e) {}
  }, [cols])

  const setF = (patch) => setFilters({ ...filters, ...patch })
  const activeFilters = Object.entries(filters).filter(([, v]) => v !== '' && v !== 'all').length

  const opts = useMemo(
    () => ({
      sources: distinct(records, 'sourceName'),
      states: distinct(records, 'state'),
      counties: distinct(records, 'county'),
      statuses: distinct(records, 'status')
    }),
    [records]
  )

  const rows = useMemo(() => {
    let out = applyFilters(records, filters)
    if (sort.key) {
      const dir = sort.dir === 'asc' ? 1 : -1
      out = [...out].sort((a, b) => {
        const x = a[sort.key]
        const y = b[sort.key]
        if (empty(x)) return 1
        if (empty(y)) return -1
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir
      })
    }
    return out
  }, [records, filters, sort])

  useEffect(() => setPage(0), [filters, sort, pageSize])

  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const pageRows = rows.slice(page * pageSize, (page + 1) * pageSize)
  const openIndex = openId ? rows.findIndex((r) => r.id === openId) : -1
  const visible = COLS.filter((c) => cols.includes(c.key))

  const priced = rows.filter((r) => r.price !== null)
  const sum = priced.reduce((s, r) => s + r.price, 0)

  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  const toggleSel = (id) =>
    setSelected((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  const pageAllSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id))
  const togglePage = () =>
    setSelected((s) => {
      const n = new Set(s)
      pageRows.forEach((r) => (pageAllSelected ? n.delete(r.id) : n.add(r.id)))
      return n
    })

  const doExport = async (format) => {
    const target = selected.size ? records.filter((r) => selected.has(r.id)) : rows
    const res = await window.api.exportRecords(format, target)
    if (res.ok) setToast({ path: res.filePath, n: target.length })
  }

  const nav = (delta) => {
    const next = rows[openIndex + delta]
    if (next) setOpenId(next.id)
  }

  if (!records.length) {
    return (
      <div className="empty">
        <Icon name="inbox" size={40} />
        <h3>{status === 'running' ? 'Collecting records…' : 'No results yet'}</h3>
        <p className="muted">Pick a country and sources, then run a scrape. Results appear here as they arrive.</p>
      </div>
    )
  }

  return (
    <div className="stack wide">
      <div className="toolbar wrap">
        <div className="search">
          <Icon name="search" size={16} />
          <input
            placeholder="Search address, city, ZIP, parcel, plaintiff, defendant, case…"
            value={filters.q}
            onChange={(e) => setF({ q: e.target.value })}
          />
          {filters.q && (
            <button className="icon-btn sm" onClick={() => setF({ q: '' })} aria-label="Clear search">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        <div className="spacer" />
        <div className="seg">
          <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')} title="Table">
            <Icon name="list" size={16} />
          </button>
          <button className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')} title="Cards">
            <Icon name="grid" size={16} />
          </button>
        </div>
        <button className={`btn ${dense ? 'btn-active' : ''}`} onClick={() => setDense(!dense)}>
          Compact
        </button>
        <div className="popwrap">
          <button className="btn" onClick={() => setShowCols(!showCols)}>
            <Icon name="columns" size={16} /> Columns
          </button>
          {showCols && (
            <div className="popover">
              {COLS.map((c) => (
                <label key={c.key}>
                  <input
                    type="checkbox"
                    checked={cols.includes(c.key)}
                    onChange={(e) => setCols(e.target.checked ? [...cols, c.key] : cols.filter((k) => k !== c.key))}
                  />
                  {c.label}
                </label>
              ))}
              <button className="link-btn" onClick={() => setCols(DEFAULT_VISIBLE)}>
                Reset
              </button>
            </div>
          )}
        </div>
        <button className="btn" onClick={() => doExport('csv')}>
          <Icon name="download" size={16} /> CSV{selected.size ? ` (${selected.size})` : ''}
        </button>
        <button className="btn" onClick={() => doExport('json')}>
          <Icon name="download" size={16} /> JSON
        </button>
      </div>

      <div className="filterbar">
        <Icon name="filter" size={16} />
        <select className="input" value={filters.source} onChange={(e) => setF({ source: e.target.value })}>
          <option value="all">All sources</option>
          {opts.sources.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input" value={filters.state} onChange={(e) => setF({ state: e.target.value })}>
          <option value="all">All states</option>
          {opts.states.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input" value={filters.county} onChange={(e) => setF({ county: e.target.value })}>
          <option value="all">All counties</option>
          {opts.counties.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input" value={filters.status} onChange={(e) => setF({ status: e.target.value })}>
          <option value="all">All statuses</option>
          {opts.statuses.map((s) => <option key={s}>{s}</option>)}
        </select>
        <input className="input price" type="number" min="0" placeholder="Min $" value={filters.min} onChange={(e) => setF({ min: e.target.value })} />
        <input className="input price" type="number" min="0" placeholder="Max $" value={filters.max} onChange={(e) => setF({ max: e.target.value })} />
        {activeFilters > 0 && (
          <button className="link-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
            Reset ({activeFilters})
          </button>
        )}
        <div className="spacer" />
        <span className="muted">
          <b>{num(rows.length)}</b> of {num(records.length)} · {money(sum)} total
        </span>
      </div>

      {toast && (
        <div className="toast">
          <Icon name="check" size={16} /> Exported {toast.n} records
          <button className="link-btn" onClick={() => window.api.revealFile(toast.path)}>
            <Icon name="folder" size={14} /> Show in folder
          </button>
          <button className="icon-btn sm" onClick={() => setToast(null)} aria-label="Dismiss">
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {selected.size > 0 && (
        <div className="selbar">
          {selected.size} selected — exports will include only these rows.
          <button className="link-btn" onClick={() => setSelected(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {view === 'table' ? (
        <div className={`card table-wrap ${dense ? 'dense' : ''}`}>
          <table className="table">
            <thead>
              <tr>
                <th className="chk">
                  <input type="checkbox" checked={pageAllSelected} onChange={togglePage} aria-label="Select page" />
                </th>
                {visible.map((c) => (
                  <th key={c.key} className={c.align === 'r' ? 'r' : ''} onClick={() => sortBy(c.key)}>
                    {c.label}
                    {sort.key === c.key && <span className="sort">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((r) => (
                <tr key={r.id} className={selected.has(r.id) ? 'sel' : ''} onClick={() => setOpenId(r.id)}>
                  <td className="chk" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSel(r.id)} aria-label="Select row" />
                  </td>
                  {visible.map((c) => {
                    const v = r[c.key]
                    return (
                      <td key={c.key} className={`${c.align === 'r' ? 'r' : ''} ${c.cls || ''}`}>
                        {c.badge ? <Status value={v} /> : c.fmt ? c.fmt(v) : empty(v) ? '—' : v}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="empty small">No records match your filters.</div>}
        </div>
      ) : (
        <div className="cards">
          {pageRows.map((r) => (
            <div key={r.id} className={`card rcard ${selected.has(r.id) ? 'sel' : ''}`} onClick={() => setOpenId(r.id)}>
              <div className="rcard-top">
                <Status value={r.status} />
                <input
                  type="checkbox"
                  checked={selected.has(r.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleSel(r.id)}
                  aria-label="Select"
                />
              </div>
              <strong className="rcard-addr">{r.address || r.reference || '—'}</strong>
              <span className="muted">{[r.city, r.state, r.zip].filter(Boolean).join(', ') || r.county || '—'}</span>
              <div className="rcard-price">{money(r.price)}</div>
              <div className="rcard-meta">
                {r.date && <span>{r.date}</span>}
                {r.plaintiff && <span>{r.plaintiff}</span>}
                {r.beds !== null && <span>{num(r.beds)} bd / {num(r.baths)} ba</span>}
              </div>
              <span className="muted small">{r.sourceName}</span>
            </div>
          ))}
          {!rows.length && <div className="empty small">No records match your filters.</div>}
        </div>
      )}

      <div className="pager">
        <span className="muted">
          {rows.length ? `${page * pageSize + 1}–${Math.min(rows.length, (page + 1) * pageSize)}` : '0'} of {num(rows.length)}
        </span>
        <div className="spacer" />
        <select className="input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
          {[25, 50, 100, 250, 500].map((n) => <option key={n} value={n}>{n} / page</option>)}
        </select>
        <button className="icon-btn" disabled={page === 0} onClick={() => setPage(0)} aria-label="First">«</button>
        <button className="icon-btn" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
          <Icon name="left" size={16} />
        </button>
        <span>
          Page {page + 1} / {pages}
        </span>
        <button className="icon-btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">
          <Icon name="right" size={16} />
        </button>
        <button className="icon-btn" disabled={page >= pages - 1} onClick={() => setPage(pages - 1)} aria-label="Last">»</button>
      </div>

      {openIndex >= 0 && <Drawer rows={rows} index={openIndex} onNav={nav} onClose={() => setOpenId(null)} />}
    </div>
  )
}