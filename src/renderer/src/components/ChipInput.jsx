import { useRef, useState } from 'react'
import Icon from './Icons'

// Generic "type and press Enter" multi-value input. Separate entries with Enter or ";".
export default function ChipInput({ value, onChange, presets = [], placeholder, classify, normalize, disabled }) {
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const ref = useRef(null)

  const add = (items) => {
    const ok = []
    const bad = []
    items.forEach((raw) => {
      const v = normalize ? normalize(raw) : raw
      v ? ok.push(v) : bad.push(raw)
    })
    if (ok.length) onChange([...new Set([...value, ...ok])])
    setErr(bad.length ? `Not recognised: ${bad.join(', ')}` : '')
  }

  const commit = () => {
    const items = draft
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!items.length) return
    add(items)
    setDraft('')
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  const available = presets.filter((p) => !value.includes(p.value))

  return (
    <div>
      <div className={`chipbox ${disabled ? 'disabled' : ''}`} onClick={() => ref.current?.focus()}>
        {value.map((v) => (
          <span className="chip" key={v}>
            {classify && <em>{classify(v)}</em>}
            {v}
            <button aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} disabled={disabled}>
              <Icon name="x" size={12} />
            </button>
          </span>
        ))}
        <input
          ref={ref}
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={commit}
          placeholder={value.length ? 'Add another…' : placeholder}
        />
      </div>
      {err && <div className="field-error">{err}</div>}
      <div className="presets">
        {available.length > 0 && <span className="muted">Quick add:</span>}
        {available.map((p) => (
          <button key={p.value} className="preset" disabled={disabled} onClick={() => onChange([...value, p.value])}>
            + {p.label}
          </button>
        ))}
        {value.length > 0 && (
          <button className="link-btn push-right" disabled={disabled} onClick={() => onChange([])}>
            Clear all
          </button>
        )}
      </div>
    </div>
  )
}