import puppeteer from 'puppeteer'
import { CATALOG } from './catalog'

const HUD_BASE = 'https://www.hudhomestore.gov'
const CV_BASE = 'https://salesweb.civilview.com'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jitter = (min, max) => sleep(min + Math.random() * (max - min))

class Cancelled extends Error {}
const guard = (ctx) => {
  if (ctx.ctrl.cancelled) throw new Cancelled('Cancelled')
}

const toNum = (v) => {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''))
  return Number.isFinite(n) ? n : null
}

// First value whose key matches one of the regexes
const pick = (obj, ...res) => {
  for (const re of res) {
    const k = Object.keys(obj || {}).find((key) => re.test(key) && obj[key] !== '' && obj[key] != null)
    if (k) return obj[k]
  }
  return ''
}

const camel = (s) =>
  String(s)
    .replace(/[^a-zA-Z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ''))
    .replace(/^./, (c) => c.toLowerCase())

// "706 East Kibby Street, Lima OH 45804" -> parts
function splitAddress(s) {
  const raw = String(s || '').replace(/\s+/g, ' ').trim()
  const m = raw.match(/^(.*?),\s*([^,]+?)[,\s]+([A-Z]{2})\s+(\d{5})(?:-\d{4})?$/)
  if (!m) return { street: raw, city: '', state: '', zip: '', full: raw }
  return { street: m[1], city: m[2], state: m[3], zip: m[4], full: raw }
}

// Every record gets the same shape so the UI can rely on it
const base = (o) => ({
  country: 'US',
  city: '',
  state: '',
  zip: '',
  county: '',
  price: null,
  appraised: null,
  status: '',
  beds: null,
  baths: null,
  sqft: null,
  yearBuilt: '',
  date: '',
  parcel: '',
  plaintiff: '',
  defendant: '',
  attorney: '',
  caseNumber: '',
  url: '',
  ...o
})

// ------------------------------------------------------------------
// CSV helpers (also used by the export IPC handler)
// ------------------------------------------------------------------
function csvEscape(v) {
  if (v === null || v === undefined) return ''
  const s = Array.isArray(v) ? v.join(' | ') : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows) {
  if (!rows.length) return ''
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const lines = [headers.join(',')]
  rows.forEach((r) => lines.push(headers.map((h) => csvEscape(r[h])).join(',')))
  return lines.join('\n')
}

// ------------------------------------------------------------------
// Browser
// ------------------------------------------------------------------
async function openBrowser(ctrl) {
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--window-size=1440,900'
    ]
  })
  ctrl.browser = browser

  const page = await browser.newPage()
  await page.setViewport({ width: 1440, height: 900 })
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  )
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
  })
  return page
}

// ------------------------------------------------------------------
// HUD HOMESTORE (unchanged logic)
// ------------------------------------------------------------------
async function hudSearch(ctx, query) {
  const { page, log } = ctx
  log('info', `HUD search: "${query}"`)

  await page.goto(`${HUD_BASE}/`, { waitUntil: 'networkidle2', timeout: 60000 })
  await page.waitForSelector('#cityStateZip', { timeout: 30000 })

  await page.click('#cityStateZip', { clickCount: 3 })
  await page.keyboard.press('Backspace')
  await page.type('#cityStateZip', query, { delay: 60 })
  await sleep(1200)

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => null),
    page.click('#searchFilterBtn')
  ])

  let found = await page.waitForSelector('#available_prop', { timeout: 15000 }).catch(() => null)
  if (!found) {
    const direct = `${HUD_BASE}/searchresult?citystate=${encodeURIComponent(query)}`
    log('warn', 'Search click did not reach results, trying direct URL')
    await page.goto(direct, { waitUntil: 'networkidle2', timeout: 60000 })
    found = await page.waitForSelector('#available_prop', { timeout: 15000 }).catch(() => null)
  }

  if (!found) {
    log('warn', `No results container for "${query}" (0 listings or blocked)`)
    return []
  }

  const { listings, countText } = await page.evaluate(() => {
    let listings = []
    try {
      listings = JSON.parse(document.getElementById('available_prop').value || '[]')
    } catch (e) {}
    const num = document.getElementById('resultnum')?.innerText?.trim() || ''
    const head = document.getElementById('results_heading')?.innerText?.trim() || ''
    return { listings, countText: `${num} ${head}`.trim() }
  })

  log('success', `${countText || 'Results'} → ${listings.length} listings parsed`)
  return listings
}

async function hudScrapeDetail(page, caseNumber) {
  const url = `${HUD_BASE}/propertydetails?caseNumber=${encodeURIComponent(caseNumber)}`
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 })
  await page.waitForSelector('#prop_details', { timeout: 20000 })

  const detail = await page.evaluate(() => {
    const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
    const abs = (h) => (h ? new URL(h, location.origin).href : '')
    const readJson = (id) => {
      try {
        return JSON.parse(document.getElementById(id).value)
      } catch (e) {
        return null
      }
    }

    const out = {}
    out.raw = readJson('prop_details')
    out.status = txt(document.querySelector('.badge-pill'))
    out.price = txt(document.querySelector('.rent-range'))
    out.availabilityNotice = txt(document.querySelector('p.text-danger'))
    out.timeRemaining =
      [...document.querySelectorAll('.font-weight-bold')]
        .map(txt)
        .find((t) => /Remaining To Bid/i.test(t)) || ''
    out.caseLine = txt(document.querySelector('.text-muted.mb-3'))
    out.addressBlock = txt(document.querySelector('.property-address'))
    out.flyerUrl = abs(document.querySelector('a[href*="propertyflyer"]')?.getAttribute('href'))
    out.nextPropertyUrl = abs(document.querySelector('#nextProperty')?.getAttribute('href'))

    const fields = {}
    document.querySelectorAll('p.text-muted').forEach((p) => {
      const label = txt(p)
      const val = p.nextElementSibling
      if (!label || !val) return
      fields[label] = val.tagName === 'UL' ? [...val.querySelectorAll('li')].map(txt) : txt(val)
    })
    out.fields = fields

    const flags = {}
    document.querySelectorAll('span[role="img"][aria-label]').forEach((s) => {
      const label = (txt(s.parentElement) || s.getAttribute('aria-label')).replace(/\*/g, '').trim()
      flags[label] = /fa-check-circle/.test(s.className)
    })
    out.flags = flags

    out.photos = [
      ...new Set([...document.querySelectorAll('.carousel-item a[href]')].map((a) => a.href))
    ]

    out.addendums = [...document.querySelectorAll('#addendums-section a')].map((a) => ({
      name: txt(a),
      url: abs(a.getAttribute('href'))
    }))

    const contacts = {}
    document.querySelectorAll('h2.h5').forEach((h) => {
      const title = txt(h)
      if (!/Asset Manager|Listing Broker|Field Service Manager/i.test(title)) return
      const row = h.closest('.row')
      if (!row) return
      const bolds = [...row.querySelectorAll('.col-lg-4 > .font-weight-bold')].map(txt)
      const commentLabel = [...row.querySelectorAll('.text-muted')].find((e) =>
        /Additional Comments/i.test(txt(e))
      )
      contacts[title] = {
        contactName: bolds[0] || '',
        company: bolds[1] || '',
        email: (row.querySelector('a[href^="mailto:"]')?.getAttribute('href') || '')
          .replace('mailto:', '')
          .trim(),
        phone: (row.querySelector('a[href^="tel:"]')?.getAttribute('href') || '')
          .replace('tel:', '')
          .trim(),
        website: row.querySelector('a[href^="http"]')?.href || '',
        address: txt(row.querySelector('.custom-white-space')),
        comments: txt(commentLabel?.nextElementSibling)
      }
    })
    out.contacts = contacts

    return out
  })

  detail.url = url
  return detail
}

function flattenHud(query, row, d) {
  const raw = d?.raw || {}
  const am = d?.contacts?.['Asset Manager'] || {}
  const lb = d?.contacts?.['Listing Broker'] || {}
  const fsm = d?.contacts?.['Field Service Manager'] || {}
  const f = d?.fields || {}
  const flags = d?.flags || {}

  return {
    query,
    caseNumber: row.propertyCaseNumber,
    url: d?.url || '',
    address: raw.Address || row.propertyAddress,
    city: raw.City || row.propertyCity,
    state: raw.State || row.propertyState,
    zip: raw.Zipcode || row.propertyZip,
    county: raw.County || row.propertyCounty,
    latitude: raw.Latitude || row.latitude,
    longitude: raw.Longitude || row.longitude,
    listPrice: raw.ListPrice ?? row.listPrice,
    status: raw.ListingStatus || row.propertyStatus,
    beds: raw.BedRooms ?? row.bedrooms,
    baths: raw.BathRooms ?? row.bathrooms,
    totalRooms: raw.TotalRooms,
    sqft: raw.SquareFeet ?? row.squareFootage,
    yearBuilt: raw.Year ?? row.yearBuilt,
    housingType: raw.HousingType || row.propertyType,
    stories: raw.NoOfStories ?? row.numberOfStories,
    lotSizeAcres: raw.LotSize,
    hoaFees: raw.HOAFees,
    listingPeriod: raw.ListingPeriod || row.listingPeriod,
    listDate: raw.ListDate || row.listDate,
    periodDeadline: raw.PeriodDeadline || row.periodDeadlineDate,
    bidOpenDate: raw.BidOpenDate || row.bidOpenDate,
    timeRemaining: d?.timeRemaining,
    eligibleBidders: raw.EligibleBidders || row.eligibleBidders,
    bidderTypes: row.bidderTypes,
    fhaFinancing: raw.FHAFinancing || row.fhaFinancing,
    eligible203K: raw.Eligible203K,
    fha100Down: raw.SpecialProgram100Down || row.SpecialProgram100Down,
    revitalizationArea: raw.RevitalizationArea,
    opportunityZone: raw.OpportunityZone,
    femaFloodZone: raw.FEMAFloodZone,
    nationalRegister: raw.NationalRegister,
    historicDistrict: raw.HistoricDistrict,
    airportZone: raw.AirportZone,
    outdoorAmenities: f['Outdoor Amenities'] || row.outAmenities,
    indoorAmenities: row.inAmenities,
    parking: f['Parking'] || row.parkingType,
    foundationType: f['Foundation Type'],
    flags: Object.entries(flags).map(([k, v]) => `${k}: ${v ? 'Yes' : 'No'}`),
    assetManagerName: am.contactName,
    assetManagerCompany: am.company,
    assetManagerEmail: am.email,
    assetManagerPhone: am.phone,
    assetManagerWebsite: am.website,
    assetManagerAddress: am.address,
    listingBrokerName: lb.contactName,
    listingBrokerCompany: lb.company,
    listingBrokerEmail: lb.email,
    listingBrokerPhone: lb.phone,
    listingBrokerAddress: lb.address,
    fieldServiceManagerName: fsm.contactName,
    fieldServiceManagerCompany: fsm.company,
    fieldServiceManagerEmail: fsm.email,
    fieldServiceManagerPhone: fsm.phone,
    fieldServiceManagerAddress: fsm.address,
    availabilityNotice: d?.availabilityNotice,
    photoCount: d?.photos?.length || 0,
    photos: d?.photos,
    addendums: (d?.addendums || []).map((a) => `${a.name}: ${a.url}`),
    flyerUrl: d?.flyerUrl
  }
}

function normalizeHud(flat) {
  return base({
    id: `hud:${flat.caseNumber}`,
    source: 'hud',
    sourceName: 'HUD HomeStore',
    reference: flat.caseNumber,
    address: flat.address,
    city: flat.city,
    state: flat.state,
    zip: flat.zip,
    county: flat.county,
    price: toNum(flat.listPrice),
    status: flat.status,
    beds: toNum(flat.beds),
    baths: toNum(flat.baths),
    sqft: toNum(flat.sqft),
    yearBuilt: flat.yearBuilt,
    date: flat.bidOpenDate || flat.listDate || '',
    url: flat.url || `${HUD_BASE}/propertydetails?caseNumber=${encodeURIComponent(flat.caseNumber)}`,
    data: flat
  })
}

async function scrapeHud(ctx, params, onProgress) {
  const queries = (params.queries || []).map((s) => String(s).trim()).filter(Boolean)
  if (!queries.length) throw new Error('HUD HomeStore needs at least one location.')
  const maxDetails = Number(params.maxDetails) || 0 // 0 = every listing
  const includeDetails = params.includeDetails !== false
  const seen = new Set()

  for (let qi = 0; qi < queries.length; qi++) {
    guard(ctx)
    const query = queries[qi]
    onProgress(qi / queries.length, `Searching "${query}"`)

    let listings = []
    try {
      listings = await hudSearch(ctx, query)
    } catch (err) {
      guard(ctx)
      ctx.log('error', `Search failed for "${query}": ${err.message}`)
      continue
    }

    const slice = maxDetails ? listings.slice(0, maxDetails) : listings

    for (let i = 0; i < slice.length; i++) {
      guard(ctx)
      const row = slice[i]
      const caseNo = row.propertyCaseNumber
      if (!caseNo || seen.has(caseNo)) continue
      seen.add(caseNo)

      ctx.log('info', `[${i + 1}/${slice.length}] ${caseNo} · ${row.propertyAddress}, ${row.propertyCity}`)

      let detail = null
      if (includeDetails) {
        for (let attempt = 1; attempt <= 2 && !detail; attempt++) {
          try {
            detail = await hudScrapeDetail(ctx.page, caseNo)
          } catch (err) {
            guard(ctx)
            ctx.log('warn', `${caseNo}: attempt ${attempt} failed (${err.message})`)
            await sleep(2500)
          }
        }
      }

      ctx.push(normalizeHud(flattenHud(query, row, detail)))
      onProgress((qi + (i + 1) / slice.length) / queries.length, `${query}: ${i + 1}/${slice.length}`)

      if (includeDetails) await jitter(1500, 3000)
    }
  }
}

// ------------------------------------------------------------------
// CIVILVIEW (any county)
// ------------------------------------------------------------------
const normName = (s) =>
  String(s)
    .toLowerCase()
    .replace(/\b(county|parish|co)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// Reads the county links on the CivilView landing page (cached for the run)
async function cvDirectory(ctx) {
  if (ctx.cvDir) return ctx.cvDir
  ctx.log('info', 'Loading CivilView county directory')
  let dir = []
  try {
    await ctx.page.goto(`${CV_BASE}/`, { waitUntil: 'networkidle2', timeout: 45000 })
    dir = await ctx.page.evaluate(() => {
      const out = new Map()
      document.querySelectorAll('a[href*="countyId" i]').forEach((a) => {
        const m = a.href.match(/countyId=(\d+)/i)
        const name = (a.innerText || '').replace(/\s+/g, ' ').trim()
        if (m && name && !out.has(m[1])) out.set(m[1], { id: Number(m[1]), name })
      })
      return [...out.values()]
    })
  } catch (err) {
    ctx.log('warn', `Could not load county directory: ${err.message}`)
  }
  ctx.log(dir.length ? 'success' : 'warn', `${dir.length} counties in directory`)
  ctx.cvDir = dir
  return dir
}

// Accepts: "Allen County, OH" | "2" | "Essex (2)" | full URL containing countyId=
async function cvResolve(ctx, entry) {
  const s = String(entry).trim()
  const direct = s.match(/countyId=(\d+)/i) || s.match(/^#?(\d+)$/) || s.match(/\((\d+)\)\s*$/)
  if (direct) {
    const id = Number(direct[1])
    const known = CATALOG.civilviewCounties.find((c) => c.id === id)
    return { id, name: known ? `${known.name} County` : `County ${id}` }
  }

  const dir = await cvDirectory(ctx)
  if (!dir.length) return null

  const toks = (x) => normName(x).split(' ').filter(Boolean)
  const want = toks(s)
  const hasState = want.length > 1 && want[want.length - 1].length === 2
  const nameToks = hasState ? want.slice(0, -1) : want

  const scored = dir
    .map((d) => {
      const have = toks(d.name)
      let score = 0
      if (normName(d.name) === normName(s)) score = 3
      else if (want.every((t) => have.includes(t))) score = 2
      else if (nameToks.length && nameToks.every((t) => have.includes(t))) score = 1
      return { d, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)

  if (!scored.length) return null
  const top = scored.filter((x) => x.score === scored[0].score)
  if (top.length > 1) {
    ctx.log(
      'warn',
      `"${s}" matches ${top.length} counties (${top
        .slice(0, 4)
        .map((x) => x.d.name)
        .join('; ')}). Using the first – add the state or an ID to be exact.`
    )
  }
  return { id: top[0].d.id, name: top[0].d.name }
}

async function cvParseList(page) {
  return page.evaluate(() => {
    const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
    const title = txt(document.querySelector('main h1, h1'))
    const table = [...document.querySelectorAll('table')].find((t) =>
      [...t.querySelectorAll('thead th')].some((th) => /^(sheriff|sales? date|case)/i.test(txt(th)))
    )
    if (!table) return { title, headers: [], rows: [] }
    const headers = [...table.querySelectorAll('thead th')].map((th) => txt(th))
    const rows = []
    table.querySelectorAll('tbody tr').forEach((tr) => {
      const tds = [...tr.children]
      if (tds.length < 2) return
      const cells = {}
      tds.forEach((td, i) => {
        if (headers[i]) cells[headers[i]] = txt(td)
      })
      const a = tr.querySelector('a[href*="SaleDetails"]')
      rows.push({ cells, detailUrl: a ? a.href : '' })
    })
    return { title, headers, rows }
  })
}

async function cvSubmit(page) {
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 45000 }).catch(() => null),
    page.click('#search_form input[type="submit"]')
  ])
  await sleep(800)
}

async function cvList(ctx, county, mode) {
  const { page } = ctx
  const url = `${CV_BASE}/Sales/SalesSearch?countyId=${county.id}`
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 })
  await page.waitForSelector('#search_form', { timeout: 20000 }).catch(() => null)

  let parsed = await cvParseList(page)
  if (mode === 'sold') {
    // "Sold\Cancelled" radio reloads the filter lists via ajax, then the form is submitted
    await page.click('#sold-radio').catch(() => null)
    await sleep(1500)
    await cvSubmit(page)
    parsed = await cvParseList(page)
  } else if (!parsed.rows.length) {
    // Some counties only show results after pressing Search
    await cvSubmit(page)
    parsed = await cvParseList(page)
  }
  return { ...parsed, url }
}

async function cvDetail(page, url) {
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 })
  await page.waitForSelector('.sale-detail-item', { timeout: 20000 })
  return page.evaluate(() => {
    const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
    const fields = {}
    document.querySelectorAll('.sale-detail-item').forEach((it) => {
      const label = txt(it.querySelector('.sale-detail-label')).replace(/:\s*$/, '')
      const v = it.querySelector('.sale-detail-value')
      const val = (v?.innerText || '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
        .join(', ')
      if (label) fields[label] = val
    })
    const history = [...document.querySelectorAll('#longTable tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map(txt))
      .filter((c) => c[0])
      .map((c) => ({ status: c[0], date: c[1] || '' }))
    const statusLine = txt([...document.querySelectorAll('h2')].find((h) => /Status History/i.test(txt(h))))
    const note = txt(document.querySelector('h3'))
    return { fields, history, statusLine, note }
  })
}

function cvBuild(county, mode, row, detail, listUrl) {
  const f = { ...row.cells, ...(detail?.fields || {}) }
  const a = splitAddress(pick(f, /^address/i))
  const sheriffNo = pick(f, /sheriff/i)
  const propId = (row.detailUrl.match(/PropertyId=(\d+)/i) || [])[1] || ''
  const state = a.state || (county.name.match(/,\s*([A-Z]{2})\b/) || [])[1] || ''
  const countyName = county.name.replace(/,\s*[A-Z]{2}\s*$/, '')
  const cur = (detail?.statusLine || '').match(/Current Status:\s*(.+?)\s*(?:-\s*\d{1,2}\/|\)|$)/i)
  const status = (cur && cur[1].trim()) || (mode === 'sold' ? 'Sold / Cancelled' : 'Scheduled')

  const extra = {}
  Object.entries(f).forEach(([k, v]) => {
    extra[camel(k) || 'field'] = v
  })

  return base({
    id: `civilview:${county.id}:${sheriffNo || propId}:${mode}`,
    source: 'civilview',
    sourceName: 'CivilView Sheriff Sales',
    reference: sheriffNo,
    caseNumber: pick(f, /court case|case/i),
    address: a.street,
    city: a.city,
    state,
    zip: a.zip,
    county: countyName,
    price: toNum(pick(f, /starting bid|opening bid|upset|judgment|writ|approx/i)),
    appraised: toNum(pick(f, /apprais/i)),
    status,
    date: pick(f, /sales? date/i),
    parcel: pick(f, /parcel/i),
    plaintiff: pick(f, /^plaintiff/i),
    defendant: pick(f, /^defendant/i),
    attorney: pick(f, /attorney/i),
    url: row.detailUrl || listUrl,
    data: {
      county: countyName,
      countyId: county.id,
      ...extra,
      streetAddress: a.street,
      city: a.city,
      state,
      zip: a.zip,
      currentStatus: status,
      statusHistory: (detail?.history || []).map((h) => `${h.status} — ${h.date}`),
      note: detail?.note || '',
      detailUrl: row.detailUrl,
      listUrl,
      searchMode: mode
    }
  })
}

async function scrapeCivilView(ctx, params, onProgress) {
  const entries = (params.counties || []).map((s) => String(s).trim()).filter(Boolean)
  if (!entries.length) throw new Error('CivilView needs at least one county.')
  const includeDetails = params.includeDetails !== false
  const maxDetails = Number(params.maxDetails) || 0
  const status = ['open', 'sold', 'both'].includes(params.status) ? params.status : 'open'
  const modes = status === 'both' ? ['open', 'sold'] : [status]
  const total = entries.length * modes.length
  let step = 0

  for (const entry of entries) {
    guard(ctx)
    let county = null
    try {
      county = await cvResolve(ctx, entry)
    } catch (err) {
      guard(ctx)
      ctx.log('error', `${entry}: ${err.message}`)
    }
    if (!county) {
      ctx.log('error', `Could not match county "${entry}". Use the numeric countyId or paste the CivilView URL.`)
      step += modes.length
      continue
    }

    for (const mode of modes) {
      guard(ctx)
      onProgress(step / total, `${county.name} (${mode === 'sold' ? 'sold/cancelled' : 'open'})`)
      try {
        ctx.log('info', `${county.name} · ID ${county.id} · ${mode}`)
        const list = await cvList(ctx, county, mode)
        const t = (list.title || '').split(/\s+-\s+/)[0].trim()
        if (t && /,\s*[A-Z]{2}$/.test(t)) county = { ...county, name: t }

        const slice = maxDetails ? list.rows.slice(0, maxDetails) : list.rows
        ctx.log(list.rows.length ? 'success' : 'warn', `${county.name}: ${list.rows.length} listings found`)

        for (let i = 0; i < slice.length; i++) {
          guard(ctx)
          const row = slice[i]
          let detail = null
          if (includeDetails && row.detailUrl) {
            for (let attempt = 1; attempt <= 2 && !detail; attempt++) {
              try {
                detail = await cvDetail(ctx.page, row.detailUrl)
              } catch (err) {
                guard(ctx)
                ctx.log('warn', `Detail attempt ${attempt} failed (${err.message})`)
                await sleep(2000)
              }
            }
            await jitter(700, 1500)
          }
          ctx.push(cvBuild(county, mode, row, detail, list.url))
          onProgress((step + (i + 1) / slice.length) / total, `${county.name}: ${i + 1}/${slice.length}`)
        }
      } catch (err) {
        guard(ctx)
        ctx.log('error', `${county.name}: ${err.message}`)
      }
      step++
    }
  }
}

// ------------------------------------------------------------------
// REALFORECLOSE (Miami-Dade by default, any subdomain)
// ------------------------------------------------------------------
function upcomingWeekdays(n) {
  const out = []
  const d = new Date()
  const pad = (x) => String(x).padStart(2, '0')
  while (out.length < n) {
    d.setDate(d.getDate() + 1)
    if (d.getDay() !== 0 && d.getDay() !== 6) {
      out.push(`${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`)
    }
  }
  return out
}

function normDate(s) {
  const t = String(s).trim()
  let m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return `${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}/${m[1]}`
  return null
}

function rfSubdomain(v) {
  const s = String(v || 'miamidade').trim().toLowerCase()
  const fromUrl = s.match(/https?:\/\/([a-z0-9-]+)\.realforeclose\.com/)
  if (fromUrl) return fromUrl[1]
  return /^[a-z0-9-]+$/.test(s) ? s : 'miamidade'
}

async function scrapeRealForeclose(ctx, params, onProgress) {
  const sub = rfSubdomain(params.county)
  let dates = (params.dates || []).map((d) => ({ raw: d, v: normDate(d) }))
  dates.filter((d) => !d.v).forEach((d) => ctx.log('warn', `Skipping invalid date "${d.raw}"`))
  dates = [...new Set(dates.filter((d) => d.v).map((d) => d.v))]
  if (!dates.length && params.days) dates = upcomingWeekdays(Math.min(Math.max(Number(params.days) || 5, 1), 20))
  if (!dates.length) throw new Error('RealForeclose needs at least one auction date.')

  for (let i = 0; i < dates.length; i++) {
    guard(ctx)
    const date = dates[i]
    onProgress(i / dates.length, `${sub} · ${date}`)
    try {
      const url = `https://${sub}.realforeclose.com/index.cfm?zaction=AUCTION&zmethod=PREVIEW&AuctionDate=${date}`
      ctx.log('info', `${sub} ${date}`)
      await ctx.page.goto(url, { waitUntil: 'networkidle2', timeout: 40000 })
      await ctx.page.waitForSelector('.AUCTION_ITEM', { timeout: 8000 }).catch(() => null)
      await sleep(1500)

      const result = await ctx.page.evaluate(() => {
        const txt = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim()
        const out = []

        document.querySelectorAll('.AUCTION_ITEM').forEach((el) => {
          const fields = {}
          let last = ''
          el.querySelectorAll('tr').forEach((tr) => {
            const c = [...tr.children]
            if (c.length < 2) return
            const label = txt(c[0]).replace(/:\s*$/, '')
            const val = txt(c[1])
            if (!label && last && val) {
              fields[last] = `${fields[last]}, ${val}` // address continuation line (city/zip)
              return
            }
            if (label) {
              fields[label] = val
              last = label
            }
          })
          out.push({ fields, stats: txt(el.querySelector('.AUCTION_STATS')), snippet: txt(el).slice(0, 400) })
        })
        if (out.length) return { mode: 'structured', items: out }

        // Fallback: regex scan of generic blocks
        const seen = new Set()
        document
          .querySelectorAll('[id*="Auction"], table tr, .item, div[class*="property"]')
          .forEach((el) => {
            const text = txt(el)
            if (text.length < 40) return
            const snippet = text.slice(0, 300)
            if (seen.has(snippet)) return
            const c = text.match(/(?:Case|Case Number|Case#)[:\s#]*([A-Z0-9\-/]+)/i)
            const p = text.match(/(?:Parcel|Folio|Parcel ID|Tax ID)[:\s#]*([A-Z0-9-]+)/i)
            const j = text.match(/(?:Judgment|Final Judgment|Amount)[:\s$]*([\d,]+\.?\d*)/i)
            const a =
              text.match(/(\d{1,5}\s+[\w\s.#]+(?:AVE|ST|RD|DR|BLVD|LN|CT|PL|WAY|TER|CIR)[\w\s,]*FL?\s*\d{5})/i) ||
              text.match(/(?:Address|Property)[:\s]*(.+?)(?:Case|Parcel|Judgment|$)/i)
            if (c || p || a) {
              seen.add(snippet)
              out.push({
                fields: {
                  'Case #': c ? c[1].trim() : '',
                  'Parcel ID': p ? p[1].trim() : '',
                  'Final Judgment': j ? j[1].replace(/,/g, '') : '',
                  'Property Address': a ? a[1].trim().slice(0, 150) : ''
                },
                stats: '',
                snippet
              })
            }
          })
        return { mode: 'fallback', items: out }
      })

      result.items.forEach((it, idx) => {
        const f = it.fields
        const a = splitAddress(pick(f, /address/i))
        const reference = pick(f, /^case/i) || pick(f, /parcel/i)
        const st = /cancel/i.test(it.stats)
          ? 'Cancelled'
          : /postpone/i.test(it.stats)
            ? 'Postponed'
            : /sold/i.test(it.stats)
              ? 'Sold'
              : 'Auction'
        const extra = {}
        Object.entries(f).forEach(([k, v]) => {
          extra[camel(k) || 'field'] = v
        })
        ctx.push(
          base({
            id: `realforeclose:${sub}:${date}:${reference || 'n'}:${idx}`,
            source: 'miamidade',
            sourceName: sub === 'miamidade' ? 'Miami-Dade RealForeclose' : `RealForeclose · ${sub}`,
            reference,
            caseNumber: pick(f, /^case/i),
            address: a.street,
            city: a.city,
            state: a.state || (sub === 'miamidade' ? 'FL' : ''),
            zip: a.zip,
            county: sub === 'miamidade' ? 'Miami-Dade' : sub,
            price: toNum(pick(f, /judgment/i)),
            appraised: toNum(pick(f, /assess|apprais/i)),
            status: st,
            date,
            parcel: pick(f, /parcel/i),
            plaintiff: pick(f, /^plaintiff$/i),
            defendant: pick(f, /^defendant$/i),
            url,
            data: { ...extra, auctionStatusText: it.stats, auctionDate: date, parseMode: result.mode, rawSnippet: it.snippet }
          })
        )
      })

      result.items.length
        ? ctx.log('success', `${date}: ${result.items.length} items (${result.mode})`)
        : ctx.log('warn', `${date}: no items (no auction that day, or page is empty/protected)`)
    } catch (err) {
      guard(ctx)
      ctx.log('error', `${date}: ${err.message}`)
    }
    onProgress((i + 1) / dates.length, `${date} done`)
  }
}

// ------------------------------------------------------------------
// JOB RUNNER
// ------------------------------------------------------------------
const RUNNERS = { hud: scrapeHud, civilview: scrapeCivilView, miamidade: scrapeRealForeclose }

export async function runJob(job, emit, ctrl) {
  const log = (level, message) => emit({ type: 'log', level, message, ts: Date.now() })
  const startedAt = Date.now()
  let count = 0
  let failures = 0
  let result = { status: 'completed' }

  try {
    const selected = job?.sources || []
    if (!selected.length) throw new Error('No data sources selected.')

    emit({ type: 'progress', percent: 0, message: 'Launching browser…', source: '' })
    log('info', 'Launching headless browser')
    const page = await openBrowser(ctrl)
    const ctx = {
      page,
      ctrl,
      log,
      push: (record) => {
        count++
        emit({ type: 'record', record })
      }
    }

    for (let i = 0; i < selected.length; i++) {
      guard(ctx)
      const { id, params } = selected[i]
      const meta = CATALOG.sources.find((s) => s.id === id)
      const runner = RUNNERS[id]
      if (!meta || !runner) {
        log('error', `Unknown source "${id}"`)
        continue
      }
      log('info', `▶ ${meta.name}`)
      const onProgress = (fraction, message) =>
        emit({
          type: 'progress',
          percent: Math.min(99, Math.round(((i + fraction) / selected.length) * 100)),
          message,
          source: meta.name
        })

      try {
        await runner(ctx, params || {}, onProgress)
      } catch (err) {
        if (err instanceof Cancelled || ctrl.cancelled) throw err
        failures++
        log('error', `${meta.name} failed: ${err.message}`)
      }
    }
  } catch (err) {
    if (err instanceof Cancelled || ctrl.cancelled) {
      result = { status: 'cancelled' }
      log('warn', 'Run cancelled')
    } else {
      result = { status: 'failed', error: err.message }
      log('error', err.message)
    }
  } finally {
    try {
      await ctrl.browser?.close()
    } catch (e) {}
    ctrl.browser = null
  }

  emit({
    type: 'done',
    ...result,
    count,
    failures,
    durationMs: Date.now() - startedAt
  })
}