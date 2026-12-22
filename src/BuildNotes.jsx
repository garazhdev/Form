import { useState } from 'react'
import { ChevronDown, ClipboardList } from 'lucide-react'
import { fmt, size } from './Panel.jsx'
const equipment = {
  mill: ['CNC mill', 'Face mill', 'End mill', 'Vise'],
  print: ['Filament printer', 'Slicer'],
  resin: ['Resin printer', 'Build platform', 'Wash station', 'Curing station'],
  laser: ['Laser cutter', 'Sheet stock'],
  bend: ['Sheet laser', 'Press brake', 'Square'],
  lathe: ['Lathe', 'Chuck', 'Facing tool', 'Turning tool', 'Drill', 'Caliper'],
}
export default function BuildNotes({ parts, method, picker, canSwitch }) {
  const [message, setMessage] = useState('')
  const [fallback, setFallback] = useState('')
  const tools = equipment[method] || []
  const rows = parts.map(
    (p) =>
      p.name + ' · ' + (p.material || 'Material unassigned') + ' · ' + size(p).map(fmt).join(' × ') + ' mm',
  )
  const copy = async () => {
    const text = rows.join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Copied')
      setTimeout(() => setMessage(''), 2000)
    } catch {
      setFallback(text)
    }
  }
  return (
    <>
      <details className="plan-options">
        <summary>
          <span>
            Tools <small>{tools.length}</small>
          </span>
          <ChevronDown />
        </summary>
        {canSwitch && picker}
        <ul>
          {tools.map((tool) => (
            <li key={tool}>{tool}</li>
          ))}
        </ul>
      </details>
      {['bend', 'lathe', 'laser', 'resin'].includes(method) && (
        <div className="materials-row">
          <ClipboardList />
          <div>
            <b>Materials</b>
            <button type="button" onClick={copy}>
              {message || 'Copy list'}
            </button>
          </div>
          <span>
            {parts.length} {parts.length === 1 ? 'item' : 'items'}
          </span>
          {fallback && (
            <textarea
              aria-label="Materials list"
              readOnly
              value={fallback}
              autoFocus
              onFocus={(e) => e.target.select()}
            />
          )}
        </div>
      )}
    </>
  )
}
