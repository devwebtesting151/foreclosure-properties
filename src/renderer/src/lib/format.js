export const money = (n) =>
  n === null || n === undefined
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)

export const num = (n) => (n === null || n === undefined || n === '' ? '—' : new Intl.NumberFormat('en-US').format(n))

export const compact = (n) =>
  n === null || n === undefined ? '—' : new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export const duration = (ms) => {
  const s = Math.round((ms || 0) / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

export const humanize = (key) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())

// ---- chip classifiers / normalizers ----
export function classifyQuery(q) {
  const s = q.trim()
  if (/^\d{5}(-\d{4})?$/.test(s)) return 'ZIP'
  if (/^\d{3}-\d{6}$/.test(s)) return 'Case #'
  if (/county/i.test(s)) return 'County'
  if (/^\d+\s+\S+/.test(s)) return 'Address'
  return 'Place'
}

export function classifyCounty(s) {
  if (/countyId=/i.test(s)) return 'URL'
  if (/^#?\d+$/.test(s) || /\(\d+\)\s*$/.test(s)) return 'ID'
  return 'Name'
}

export function normDate(s) {
  const t = String(s).trim()
  let m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return `${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}/${m[1]}`
  return null
}

export function upcomingWeekdays(n) {
  const out = []
  const d = new Date()
  const pad = (x) => String(x).padStart(2, '0')
  while (out.length < n) {
    d.setDate(d.getDate() + 1)
    if (d.getDay() !== 0 && d.getDay() !== 6) out.push(`${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`)
  }
  return out
}

// ---- records ----
export function parseDate(s) {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  return m ? new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])) : null
}

export const statusTone = (s) => {
  if (/sold/i.test(s) && !/cancel/i.test(s)) return 'ok'
  if (/cancel|postpone|withdraw|expired/i.test(s)) return 'bad'
  if (/schedul|auction|active|available|bid/i.test(s)) return 'info'
  return ''
}

export const distinct = (records, key) => [...new Set(records.map((r) => r[key]).filter(Boolean))].sort()

export const EMPTY_FILTERS = { q: '', source: 'all', state: 'all', county: 'all', status: 'all', min: '', max: '' }

const SEARCH_KEYS = ['reference', 'caseNumber', 'address', 'city', 'state', 'zip', 'county', 'status', 'plaintiff', 'defendant', 'attorney', 'parcel']

export function applyFilters(records, f) {
  const needle = f.q.trim().toLowerCase()
  const min = f.min === '' ? null : Number(f.min)
  const max = f.max === '' ? null : Number(f.max)
  return records.filter((r) => {
    if (f.source !== 'all' && r.sourceName !== f.source) return false
    if (f.state !== 'all' && r.state !== f.state) return false
    if (f.county !== 'all' && r.county !== f.county) return false
    if (f.status !== 'all' && r.status !== f.status) return false
    if (min !== null && !(r.price !== null && r.price >= min)) return false
    if (max !== null && !(r.price !== null && r.price <= max)) return false
    if (!needle) return true
    return SEARCH_KEYS.some((k) => r[k] && String(r[k]).toLowerCase().includes(needle))
  })
}