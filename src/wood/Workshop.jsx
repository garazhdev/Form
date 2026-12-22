import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Check, ClipboardList } from 'lucide-react'
import Fabricate from './Fabricate.jsx'
import Assemble from './Assemble.jsx'
import { fmt, size } from '../Panel.jsx'
import './workshop.css'

export function WoodScene({ plan, parts, progress, index, units }) {
  const stage = plan.stages[index]
  const t = Math.min(1, Math.max(0, (progress - stage.t) / (stage.end - stage.t)))
  if (stage.assembly !== null)
    return <Assemble parts={parts} steps={plan.assembly} index={stage.assembly} progress={t} />
  return <Fabricate part={stage.part} operation={stage.operation} progress={t} units={units} />
}
export function Workshop({ plan, doc, parts, step, go, picker, exportAs, Thumbnail }) {
  const active = plan.bundles.findIndex((b) => b.items.some((s) => s.index === step))
  const [copied, setCopied] = useState(false)
  const [expanded, toggle] = useState(false)
  const scroll = useRef(null)
  const extras = parts.filter((p) => !plan.bundles.some((b) => !b.assemble && b.ids.includes(p.id)))
  const materials = plan.bundles
    .filter((b) => !b.assemble)
    .map(
      (b) =>
        b.ids.length +
        ' × ' +
        b.name +
        ' · ' +
        (b.part.material || 'material unspecified') +
        ' · ' +
        size(b.part)
          .sort((a, b) => b - a)
          .map(fmt)
          .join(' × ') +
        ' mm',
    )
  materials.push(...extras.map((p) => p.name + ' · ' + (p.material || 'material unspecified')))
  const entries = plan.automatic ? null : doc.workshop?.supplies
  if (Array.isArray(entries))
    materials.push(...entries.filter((s) => typeof s === 'string' && s.length <= 300))
  const tools = [
    ...new Set(
      plan.stages
        .map(
          (s) =>
            ({
              saw: 'Saw',
              curve: 'Jigsaw',
              glue: 'Glue and clamps',
              drill: 'Drill',
              route: 'Router',
              screw: 'Driver',
              measure: 'Ruler and pencil',
            })[s.operation],
        )
        .filter(Boolean),
    ),
  ]
  useEffect(() => {
    const holder = scroll.current?.closest('.plan'),
      target = scroll.current?.querySelector('[aria-current="step"]')
    if (!holder || !target) return
    const item = target.getBoundingClientRect(),
      box = holder.getBoundingClientRect()
    if (item.bottom > box.bottom - 68 || item.top < box.top + 32)
      holder.scrollTo({ top: holder.scrollTop + item.top - box.top - box.height * 0.34, behavior: 'smooth' })
  }, [step])
  async function copy() {
    try {
      await navigator.clipboard.writeText(materials.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toggle(true)
    }
  }
  return (
    <div className="wood-plan" ref={scroll}>
      <details className="plan-options">
        <summary>
          <span>
            Tools <small>{tools.length}</small>
          </span>
          <ChevronDown />
        </summary>
        {picker}
        <ul>
          {tools.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
      <div className="materials-row">
        <ClipboardList />
        <div>
          <b>Materials</b>
          <button onClick={copy}>{copied ? 'Copied' : 'Copy list'}</button>
        </div>
        <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          {materials.length} items <ChevronDown />
        </button>
      </div>
      {expanded && (
        <div className="stock">
          <p>These are overall dimensions in mm. Check stock sizes and allowances before cutting.</p>
          {materials.map((s, i) => (
            <div key={i}>{s}</div>
          ))}
        </div>
      )}
      {plan.changed && (
        <p role="alert">
          The design changed. Review this suggested sequence before using any earlier instructions.
        </p>
      )}
      {plan.bundles.map((b, k) => (
        <div className={'plan-item' + (active === k ? ' current' : '')} key={k}>
          <div className="plan-main">
            <div className="part-thumb">
              <Thumbnail part={b.part} />
              {active > k && <Check />}
            </div>
            <div>
              <button
                aria-expanded={active === k}
                className="plan-name"
                onClick={() => go({ t: b.items[0].t })}
              >
                <span>
                  {b.assemble
                    ? b.name
                    : 'Make the ' + b.name.toLowerCase() + (b.ids.length > 1 ? ' ×' + b.ids.length : '')}
                </span>
                <small>
                  {b.items.length} step{b.items.length > 1 ? 's' : ''}
                </small>
              </button>
              {!b.assemble && (
                <div className="file-actions">
                  <button className="plan-save" onClick={() => exportAs('step', b.ids)}>
                    Download STEP
                  </button>
                  <small>{b.part.material || 'Stock'}</small>
                </div>
              )}
            </div>
          </div>
          {k === active &&
            b.items.map((s) => (
              <button
                key={s.index}
                className="plan-step"
                aria-current={s.index === step ? 'step' : undefined}
                onClick={() => go({ t: s.t })}
              >
                <span>{s.index + 1}</span>
                <div>
                  <strong>{s.title}</strong>
                  {s.index === step && (
                    <p>
                      {s.text ||
                        (!b.assemble
                          ? size(b.part)
                              .sort((a, b) => b - a)
                              .map(fmt)
                              .join(' × ') +
                            ' mm · ' +
                            (b.part.material || 'Stock')
                          : '')}
                    </p>
                  )}
                </div>
              </button>
            ))}
        </div>
      ))}
      <p className="plan-disclaimer">
        {plan.automatic ? 'Suggested sequence. ' : ''}Illustration only. Verify dimensions and joinery.
      </p>
    </div>
  )
}
