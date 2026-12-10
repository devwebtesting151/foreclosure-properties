import { useCallback, useEffect, useRef, useState } from 'react'

export default function useScraper() {
  const [catalog, setCatalog] = useState(null)
  const [records, setRecords] = useState([])
  const [logs, setLogs] = useState([])
  const [status, setStatus] = useState('idle') // idle | running | completed | cancelled | failed
  const [progress, setProgress] = useState({ percent: 0, message: '', source: '' })
  const [summary, setSummary] = useState(null)
  const seen = useRef(new Set())
  const logId = useRef(0)

  const pushLog = useCallback((level, message) => {
    const entry = { id: ++logId.current, level, message, ts: Date.now() }
    setLogs((p) => [...p.slice(-999), entry])
  }, [])

  useEffect(() => {
    window.api.getCatalog().then(setCatalog)

    const off = window.api.onScrapeEvent((evt) => {
      switch (evt.type) {
        case 'log': {
          const entry = { id: ++logId.current, level: evt.level, message: evt.message, ts: evt.ts }
          setLogs((p) => [...p.slice(-999), entry])
          break
        }
        case 'record':
          if (!seen.current.has(evt.record.id)) {
            seen.current.add(evt.record.id)
            setRecords((p) => [...p, evt.record])
          }
          break
        case 'progress':
          setProgress({ percent: evt.percent, message: evt.message, source: evt.source })
          break
        case 'done':
          setStatus(evt.status)
          setSummary(evt)
          if (evt.status === 'completed') setProgress((p) => ({ ...p, percent: 100, message: 'Finished' }))
          break
      }
    })
    return off
  }, [])

  const start = useCallback(
    async (job) => {
      seen.current = new Set()
      setRecords([])
      setLogs([])
      setSummary(null)
      setProgress({ percent: 0, message: 'Preparing…', source: '' })
      setStatus('running')
      const res = await window.api.startScrape(job)
      if (!res.ok) {
        setStatus('failed')
        pushLog('error', res.error || 'Could not start run')
      }
    },
    [pushLog]
  )

  const cancel = useCallback(() => window.api.cancelScrape(), [])

  return { catalog, records, logs, status, progress, summary, start, cancel }
}