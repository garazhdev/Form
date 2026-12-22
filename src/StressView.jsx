import { useLayoutEffect, useRef, useState } from 'react'
import { Box, Layers, Grid3X3, MessagesSquare, MousePointer2, Weight } from 'lucide-react'
import { estimate, section } from './stress/beam.js'
import { createScene } from './stress/scene.js'
import './stress/scene.css'

const fields = [
  ['span', 'Support span', 'mm'],
  ['load', 'Center load', 'N'],
  ['modulus', 'Young’s modulus', 'MPa'],
  ['strength', 'Strength', 'MPa'],
]
const display = (n) =>
  n !== 0 && (Math.abs(n) < 0.001 || Math.abs(n) > 1e6) ? n.toExponential(2) : String(+n.toFixed(3))
const initial = (view) =>
  Object.fromEntries(['part', ...fields.map((f) => f[0])].map((key) => [key, String(view[key] ?? '')]))
const clear = { span: '', load: '', modulus: '', strength: '' }

function Inspector({ parts, view, onSave, theme, bottomInset, units, onChangeRequest }) {
  const canvas = useRef(null),
    scene = useRef(null),
    tags = useRef(null)
  const [exaggerate, scale] = useState(false),
    [peak, mark] = useState(true),
    [editing, edit] = useState(
      !estimate(
        parts.find((p) => p.id === view.part),
        view,
      ),
    )
  const [expanded, toggle] = useState(true)
  const [draft, set] = useState(() => initial(view))
  const [error, fail] = useState('')
  const candidates = parts.filter(section)
  const member = candidates.find((p) => p.id === draft.part)
  const beam = section(member)
  const previous = initial(view)
  const dirty = Object.keys(draft).some((k) => draft[k] !== previous[k])
  const values = { part: draft.part }
  for (const [key] of fields) values[key] = draft[key].trim() === '' ? undefined : Number(draft[key])
  const result = estimate(member, values)
  const valid = !!result
  const imperial = units === 'imperial'
  const force = !valid
    ? ''
    : imperial
      ? display(values.load / 4.448221615) + ' lbf'
      : display(values.load) + ' N'
  const stress = (n) =>
    imperial
      ? (n * 145.037738 < 1 ? display(n * 145.037738) : Math.round(n * 145.037738).toLocaleString('en-US')) +
        ' psi'
      : display(n) + ' MPa'
  const distance = (n) => (imperial ? display(n / 25.4) + ' in' : display(n) + ' mm')
  const factor = valid ? Math.max(1, Math.min(6, Math.floor((0.12 * values.span) / result.deflection))) : 1
  const beyondScale = valid && result.deflection > values.span * 0.12
  const configure = () => {
    toggle(true)
    edit(true)
  }
  function center() {
    scene.current?.reset()
    mark(true)
  }
  const issue = !beam
    ? candidates.length
      ? 'Choose a horizontal rectangular member.'
      : 'This estimate needs a straight horizontal box with square corners and no cuts.'
    : fields.some(([k]) => values[k] !== undefined && (!Number.isFinite(values[k]) || values[k] <= 0))
      ? 'Use positive values.'
      : values.span > beam.length
        ? 'The support span exceeds the member length.'
        : !valid
          ? 'Enter the support spacing, downward force and elastic modulus.'
          : ''
  function choose(id) {
    configure()
    set({ part: id, ...clear })
  }
  useLayoutEffect(() => {
    try {
      scene.current = createScene(canvas.current, parts, theme, choose, tags.current)
      fail('')
    } catch {
      fail('Unable to open the 3D view. Check WebGL availability.')
    }
    return () => {
      scene.current?.dispose()
      scene.current = null
    }
  }, [parts, theme])
  useLayoutEffect(() => {
    scene.current?.update(member, values, result, expanded, beyondScale ? 0 : exaggerate ? factor : 1)
  }, [parts, theme, draft, expanded, exaggerate])
  useLayoutEffect(()=>scene.current?.resize(),[bottomInset])
  return (
    <div className="load-view">
      <canvas
        ref={canvas}
        aria-label="Beam bending estimate. Drag to orbit, right-drag to pan, scroll to zoom."
      />
      {error && <p role="alert">{error}</p>}

      <div className="load-tags" ref={tags} hidden={!valid}>
        <div className="load-force">
          <span>Center load {force}</span>
          <i />
        </div>
        <div className="load-point left">
          <span>Left support</span>
        </div>
        <div className="load-point right">
          <span>Right support</span>
        </div>
        <div className="load-peak" hidden={!peak}>
          <span>Peak {valid && stress(result.stress)}</span>
        </div>
      </div>
      <div className="load-toolbar">
        <button title="Reset view" onClick={center}>
          <Box />
        </button>
        <button title="Toggle assembly" onClick={() => scene.current?.ghost()}>
          <Layers />
        </button>
        <button title="Toggle grid" onClick={() => scene.current?.grid()}>
          <Grid3X3 />
        </button>
        <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          Results
        </button>
      </div>
      {expanded && (
        <div className="load-inspector expanded">
          {result && (
            <div className="load-summary" aria-live="polite">
              <div>
                <strong>Deflection {distance(result.deflection)}</strong>
                <span>Estimate</span>
              </div>
              <small>Movement at the center</small>
              {result.factor != null && (
                <>
                  <div>
                    <strong>Strength ratio {display(result.factor)}</strong>
                  </div>
                  <small>Material limit ÷ peak stress</small>
                </>
              )}
            </div>
          )}
          <div className="load-body">
            {result && (
              <>
                {onChangeRequest && (
                  <button
                    className="load-explain"
                    disabled={dirty}
                    title={dirty ? 'Save these inputs to explain the result' : 'Explain this result'}
                    onClick={() => onChangeRequest()}
                  >
                    <MessagesSquare />
                    Explain this result
                  </button>
                )}
                <div className="load-pair">
                  <span>
                    Peak stress<strong>{stress(result.stress)}</strong>
                  </span>
                  <span>
                    Material limit<strong>{values.strength ? stress(values.strength) : 'Unspecified'}</strong>
                  </span>
                </div>
                <div
                  className="load-spectrum"
                  aria-label="Stress range from zero to peak"
                  style={{
                    '--extent': Math.min(1, result.stress / (values.strength || result.stress)) * 100 + '%',
                  }}
                >
                  <i />
                </div>
                <button className="load-find" onClick={() => (peak ? mark(false) : center())}>
                  {peak ? 'Hide peak' : 'Find peak'}
                </button>
                <label className="load-exaggerate">
                  Exaggerate bending <span>×{factor}</span>
                  <input
                    type="checkbox"
                    checked={exaggerate && factor > 1}
                    disabled={factor <= 1}
                    onChange={(e) => scale(e.target.checked)}
                  />
                </label>
                <p>
                  Two simple supports. One centered force on {member.name}. {member.material || ''}
                </p>
                {beyondScale && (
                  <p role="alert">
                    Deflection is too large for this small-deflection model. Showing the undeformed shape.
                  </p>
                )}
              </>
            )}
            <details
              open={editing || !result}
              onToggle={(e) => {
                if (result) edit(e.currentTarget.open)
              }}
            >
              <summary>{result ? 'Details' : 'Set up bending estimate'}</summary>
              <label className="load-member">
                <span>Member</span>
                <select
                  aria-label="Member"
                  value={member?.id || ''}
                  disabled={!candidates.length}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option disabled value="">
                    {candidates.length ? 'Select a part' : 'No eligible parts'}
                  </option>
                  {candidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {beam && (
                <>
                  <div className="load-size">
                    {[beam.length, beam.width, beam.height].map(display).join(' × ')} mm
                    {member.material ? ' · ' + member.material : ''}
                  </div>
                  {fields.map(([key, name, unit]) => (
                    <label className="load-field" key={key}>
                      <span>
                        {name}
                        {key === 'strength' && <small> (optional)</small>}
                      </span>
                      <span>
                        <input
                          aria-label={name}
                          autoComplete="off"
                          type="text"
                          inputMode="decimal"
                          value={draft[key]}
                          onChange={(e) => set({ ...draft, [key]: e.target.value })}
                        />
                        <span>{unit}</span>
                      </span>
                    </label>
                  ))}
                </>
              )}
              {issue && <p className="load-hint">{issue}</p>}

              <p>
                Use N, mm and MPa for inputs. Assumes a slender, solid rectangular member with symmetric
                supports and small elastic deflection. Ignores shear deformation, self-weight, joints, load
                sharing, contact stress and infill.
              </p>
              <p>
                Colors show relative bending stress. Red is the peak at this load. Verify independently before
                use.
              </p>
              {beam && (
                <div className="load-actions">
                  {dirty && <button onClick={() => set(previous)}>Revert</button>}
                  <button className="load-save" disabled={!valid || !dirty} onClick={() => onSave(values)}>
                    Save view
                  </button>
                </div>
              )}
            </details>
            <small className="load-note">
              Single-member estimate only. Real assemblies may behave differently.
            </small>
          </div>
        </div>
      )}
      <div className={'load-dock' + (expanded ? ' with-panel' : '')}>
        <button onClick={center} title="Reset beam view">
          <MousePointer2 />
        </button>
        <button
          onClick={() => {
            configure()
            requestAnimationFrame(() =>
              canvas.current?.parentNode.querySelector('input[aria-label="Center load"]')?.focus(),
            )
          }}
        >
          <Weight />
          Edit force
        </button>
        {onChangeRequest && (
          <button onClick={() => onChangeRequest()}>
            <MessagesSquare />
            Change
          </button>
        )}
      </div>
    </div>
  )
}
export default function StressView(props) {
  const { id, part, span, load, modulus, strength } = props.view
  return <Inspector key={JSON.stringify([id, part, span, load, modulus, strength])} {...props} />
}
