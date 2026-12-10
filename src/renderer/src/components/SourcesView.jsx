import Icon from './Icons'
import ChipInput from './ChipInput'
import { classifyCounty, classifyQuery, normDate, upcomingWeekdays } from '../lib/format'

function Toggle({ checked, onChange, disabled, title, hint }) {
  return (
    <label className="switch-row">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" />
      <span>
        <strong>{title}</strong>
        <span className="hint block">{hint}</span>
      </span>
    </label>
  )
}

function SourceConfig({ source, cfg, setCfg, catalog, disabled }) {
  if (source.kind === 'query') {
    return (
      <div className="config">
        <label className="field-label">Locations to search</label>
        <ChipInput
          value={cfg.queries}
          onChange={(queries) => setCfg({ ...cfg, queries })}
          presets={catalog.hudPresets.map((p) => ({ label: p, value: p }))}
          classify={classifyQuery}
          placeholder="ZIP code, city, county, address or HUD case #  — press Enter to add"
          disabled={disabled}
        />
        <div className="config-row">
          <div>
            <label className="field-label">Max listings per search</label>
            <input
              type="number"
              min="0"
              className="input narrow"
              value={cfg.maxDetails}
              disabled={disabled}
              onChange={(e) => setCfg({ ...cfg, maxDetails: Math.max(0, Number(e.target.value) || 0) })}
            />
            <div className="hint">0 = every listing found</div>
          </div>
          <Toggle
            checked={cfg.includeDetails}
            disabled={disabled}
            onChange={(includeDetails) => setCfg({ ...cfg, includeDetails })}
            title="Fetch full property details"
            hint="Contacts, photos, documents, flags. Slower (~3s per listing)."
          />
        </div>
      </div>
    )
  }

  if (source.kind === 'counties') {
    return (
      <div className="config">
        <label className="field-label">Counties</label>
        <ChipInput
          value={cfg.counties}
          onChange={(counties) => setCfg({ ...cfg, counties })}
          presets={catalog.civilviewCounties.map((c) => ({ label: `${c.name} (NJ)`, value: `${c.name} (${c.id})` }))}
          classify={classifyCounty}
          placeholder='County name ("Allen County, OH"), numeric countyId, or CivilView URL — press Enter to add'
          disabled={disabled}
        />
        <div className="hint">
          Names are matched against the CivilView county directory. If a name isn't found, use the number from the URL
          (…SalesSearch?countyId=<b>N</b>).
        </div>
        <div className="config-row">
          <div>
            <label className="field-label">Sale status</label>
            <select
              className="input"
              value={cfg.status}
              disabled={disabled}
              onChange={(e) => setCfg({ ...cfg, status: e.target.value })}
            >
              <option value="open">Open (upcoming)</option>
              <option value="sold">Sold / Cancelled</option>
              <option value="both">Both</option>
            </select>
          </div>
          <div>
            <label className="field-label">Max listings per county</label>
            <input
              type="number"
              min="0"
              className="input narrow"
              value={cfg.maxDetails}
              disabled={disabled}
              onChange={(e) => setCfg({ ...cfg, maxDetails: Math.max(0, Number(e.target.value) || 0) })}
            />
            <div className="hint">0 = all</div>
          </div>
          <Toggle
            checked={cfg.includeDetails}
            disabled={disabled}
            onChange={(includeDetails) => setCfg({ ...cfg, includeDetails })}
            title="Open each listing for full details"
            hint="Case #, starting bid, appraised value, attorney, parcel # and status history (~1–2s per listing)."
          />
        </div>
      </div>
    )
  }

  const next5 = upcomingWeekdays(5)
  return (
    <div className="config">
      <label className="field-label">Auction dates</label>
      <ChipInput
        value={cfg.dates}
        onChange={(dates) => setCfg({ ...cfg, dates })}
        presets={next5.map((d) => ({ label: d, value: d }))}
        classify={() => 'Date'}
        normalize={normDate}
        placeholder="MM/DD/YYYY or YYYY-MM-DD — press Enter to add"
        disabled={disabled}
      />
      <div className="config-row">
        <div>
          <label className="field-label">County subdomain</label>
          <input
            className="input"
            list="rf-counties"
            value={cfg.county}
            disabled={disabled}
            onChange={(e) => setCfg({ ...cfg, county: e.target.value })}
          />
          <datalist id="rf-counties">
            {catalog.realforecloseCounties.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="hint">
            The part before <code>.realforeclose.com</code>. Suggestions are not verified.
          </div>
        </div>
      </div>
    </div>
  )
}

export default function SourcesView({ catalog, country, setCountry, selected, toggleSource, config, setConfig, running }) {
  if (!catalog) return <div className="empty">Loading catalog…</div>
  const sources = catalog.sources.filter((s) => s.country === country)

  return (
    <div className="stack">
      <section>
        <div className="section-head">
          <h2>1 · Choose a country</h2>
          <span className="muted">{catalog.countries.filter((c) => c.status === 'available').length} available</span>
        </div>
        <div className="country-grid">
          {catalog.countries.map((c) => {
            const available = c.status === 'available'
            return (
              <button
                key={c.code}
                disabled={!available || running}
                onClick={() => setCountry(c.code)}
                className={`country ${country === c.code ? 'active' : ''}`}
              >
                <span className="country-code">{c.code}</span>
                <span className="country-body">
                  <strong>{c.name}</strong>
                  <span className="muted small">{c.description}</span>
                </span>
                <span className={`badge ${available ? 'badge-ok' : ''}`}>{available ? 'Available' : 'Coming soon'}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>2 · Select sources &amp; configure</h2>
          <span className="muted">{sources.filter((s) => selected[s.id]).length} selected</span>
        </div>
        <div className="source-list">
          {sources.map((s) => {
            const on = !!selected[s.id]
            return (
              <div key={s.id} className={`card source ${on ? 'on' : ''}`}>
                <div
                  className="source-head"
                  role="button"
                  tabIndex={0}
                  onClick={() => !running && toggleSource(s.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !running && toggleSource(s.id)}
                >
                  <span className={`checkbox ${on ? 'on' : ''}`}>{on && <Icon name="check" size={14} />}</span>
                  <div className="source-title">
                    <strong>{s.name}</strong>
                    <span className="muted">{s.tagline}</span>
                  </div>
                  <div className="tags">
                    {s.tags.map((t) => (
                      <span className="tag" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                {on && (
                  <>
                    <p className="source-desc">{s.description}</p>
                    <SourceConfig
                      source={s}
                      cfg={config[s.id]}
                      setCfg={(v) => setConfig({ ...config, [s.id]: v })}
                      catalog={catalog}
                      disabled={running}
                    />
                  </>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}