import React, { useLayoutEffect, useRef, useState } from 'react'
import { Vector3 } from 'three'
import {
  Camera,
  Box,
  Layers,
  MessageSquare,
  SlidersHorizontal,
  PanelRight,
  ChevronDown,
  Copy,
  Download,
  Ellipsis,
  Focus,
  Move3D,
  MousePointer2,
  Plus,
  RotateCcw,
  Ruler,
  Settings,
  Trash2,
  X,
} from 'lucide-react'

const faces = [
  ['Front', [0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ['Back', [0, 1, 0], [-1, 0, 0], [0, 0, 1]],
  ['Right', [1, 0, 0], [0, 1, 0], [0, 0, 1]],
  ['Left', [-1, 0, 0], [0, -1, 0], [0, 0, 1]],
  ['Top', [0, 0, 1], [1, 0, 0], [0, 1, 0]],
  ['Bottom', [0, 0, -1], [1, 0, 0], [0, -1, 0]],
]
const coords = (v, yUp) => (yUp ? [v[0], v[2], -v[1]] : v)
// Camera bookmarks are local to this open workspace. They never enter the
// model document, automatic history, or the agent's context.
const bookmarks = new Map()

// Project each face into the overlay. The cube is independent of the scene zoom.
export function renderCubes(element, inverse) {
  for (const svg of element.querySelectorAll('.vp-cube')) {
    const yUp = svg.dataset.up === 'Y'
    const project = (v) => new Vector3(...coords(v, yUp)).applyQuaternion(inverse)
    svg.querySelectorAll('g[data-face]').forEach((group, i) => {
      const [, normal, x, y] = faces[i]
      const n = project(normal),
        a = project(x),
        b = project(y)
      group.style.display = n.z > 0.00001 ? '' : 'none'
      if (n.z > 0.00001)
        group.setAttribute(
          'transform',
          'matrix(' + [a.x, -a.y, -b.x, b.y, 80 + n.x * 38, 80 - n.y * 38].join(' ') + ')',
        )
    })
    const corner = project([-1, -1, -1])
    const x = 80 + corner.x * 40,
      y = 80 - corner.y * 40
    svg.querySelectorAll('g[data-axis]').forEach((group, i) => {
      const v = project(i === 1 ? [1, 1, 1] : [i === 0 ? 1 : -1, -1, i === 2 ? 1 : -1])
      const u = i === 1 ? 80 + v.x * 46 : x + (v.x - corner.x) * (i === 2 ? 59 : 52)
      const t = i === 1 ? 80 - v.y * 46 : y - (v.y - corner.y) * (i === 2 ? 59 : 52)
      const line = group.querySelector('line')
      line.setAttribute('x1', i === 1 ? 80 + v.x * 36 : x)
      line.setAttribute('y1', i === 1 ? 80 - v.y * 36 : y)
      line.setAttribute('x2', u)
      line.setAttribute('y2', t)
      group.querySelector('g').setAttribute('transform', 'translate(' + u + ' ' + t + ')')
    })
  }
}
function Cube({ engine, up, pinned }) {
  const yUp = up === 'Y'
  useLayoutEffect(() => {
    engine.current?.redraw()
  }, [up])
  return (
    <svg
      viewBox="0 0 160 160"
      className={'vp-cube' + (pinned ? ' vp-pinned' : '')}
      data-up={up}
      aria-label="Orientation cube"
    >
      {Array.from(yUp ? 'XZY' : 'XYZ', (s, i) => (
        <g data-axis={s} key={s}>
          <line stroke="currentColor" strokeWidth="2.5" />
          <g>
            <circle r="9.5" fill="currentColor" />
            <text dy="4" textAnchor="middle">
              {s}
            </text>
          </g>
        </g>
      ))}
      {faces.map(([name, dir], i) => {
        const go = () => engine.current.fit(coords([dir[0], dir[2] ? -0.00001 : dir[1], dir[2]], yUp))
        return (
          <g
            data-face={name}
            key={name}
            role="button"
            tabIndex="0"
            aria-label={(pinned ? 'Pinned ' : '') + name + ' view'}
            onClick={go}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                go()
              }
            }}
          >
            <title>{name + ' view'}</title>
            <rect
              x="-38"
              y="-38"
              width="76"
              height="76"
              stroke="white"
              rx="2"
              fill={['#e4e3e0', '#d3d3d1', '#d8d8d6', '#dadad8', '#ededeb', '#cdcdca'][i]}
            />
            <text dy="4" textAnchor="middle">
              {name}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

const paths = {
  Section: <path d="M4 7l7-5 9 4v11l-7 5-9-4zM16 1 7 23" />,
  Display: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M16 5C22 15 12 20 6 17Q18 25 20 12Q20 8 16 5" fill="currentColor" stroke="none" />
    </>
  ),
  Transparent: (
    <>
      <circle cx="12" cy="12" r="10" />
      <ellipse cx="12" cy="12" rx="10" ry="3" />
    </>
  ),
}
function Icon({ name }) {
  const Glyph = { Views: Box, Explode: Layers, Edit: SlidersHorizontal, Change: MessageSquare }[name]
  if (Glyph) return <Glyph />
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
function Tool({ name, children, onClick, active, disabled, css = '', title = name, expanded }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={name}
      disabled={disabled}
      aria-pressed={active}
      aria-expanded={expanded}
      className={css + (!children || React.isValidElement(children) ? ' vp-icon' : '')}
      onClick={onClick}
    >
      {children ?? <Icon name={name} />}
    </button>
  )
}
function Toggle({ name, checked, change }) {
  return (
    <button className="vp-row" role="switch" aria-checked={checked} onClick={() => change(!checked)}>
      {name}
      <i />
    </button>
  )
}
function Options({ items, current, change, prefix = '' }) {
  return (
    <div className="vp-segment">
      {items.map((item) => (
        <Tool key={item} name={prefix + item} active={current === item} onClick={() => change(item)}>
          {item}
        </Tool>
      ))}
    </div>
  )
}

function Views({ config, edit, engine, fit, saved, save }) {
  const [rename, setRename] = useState(-1)
  return (
    <>
      <div className="vp-view-head">
        <div>
          <strong>Views</strong>
          <button onClick={() => engine.current.home()}>
            Home<kbd>4</kbd>
          </button>
          <button onClick={fit}>
            Fit<kbd>F</kbd>
          </button>
          <Toggle name="Keep cube" checked={config.pinned} change={(pinned) => edit({ pinned })} />
        </div>
        <Cube engine={engine} up={config.up} />
      </div>
      <hr />
      <div className="vp-muted">Saved views</div>
      {saved.map((v, index) => (
        <div className="vp-saved" key={index}>
          {index === rename ? (
            <input
              autoFocus
              defaultValue={v.label}
              onFocus={(e) => e.target.select()}
              maxLength={50}
              aria-label="View name"
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.target.blur()
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  e.target.value = v.label
                  e.target.blur()
                }
              }}
              onBlur={(e) => {
                save(
                  saved.map((s, i) => (i === index ? { ...s, label: e.target.value.trim() || v.label } : s)),
                )
                setRename(-1)
              }}
            />
          ) : (
            <button
              title={v.label}
              onDoubleClick={() => setRename(index)}
              onClick={() => {
                edit({ projection: v.projection, up: v.up })
                requestAnimationFrame(() => engine.current?.recall(v))
              }}
            >
              {v.label}
            </button>
          )}
          <Tool name={'Remove ' + v.label} onClick={() => save(saved.filter((s) => s !== v))}>
            <X />
          </Tool>
        </div>
      ))}
      <button
        onClick={() => {
          save([...saved, { ...engine.current.save(), label: 'View ' + (saved.length + 1) }])
          setRename(saved.length)
        }}
      >
        <Plus />
        Save this view
      </button>
    </>
  )
}

function Display({ engine, config, edit, units, onUnits, onCapture }) {
  const [samples, setSamples] = useState([])
  const [show, setShow] = useState(false)
  useLayoutEffect(() => {
    setSamples(engine.current.sample())
  }, [])
  return (
    <>
      <strong>
        Display <kbd>Shift</kbd>
        <kbd>T</kbd>
      </strong>
      <div className="vp-samples">
        {['Solid', 'Transparent'].map((label, i) => (
          <Tool
            key={label}
            name={label}
            active={config.style === (i ? 'X-ray' : 'Technical')}
            onClick={() => edit({ style: i ? 'X-ray' : 'Technical' })}
          >
            <img alt="" src={samples[i]} />
            {label}
          </Tool>
        ))}
      </div>
      <Options
        items={['Standard', 'Part colors', 'Realistic']}
        current={config.color}
        change={(color) => edit({ color })}
      />
      <Toggle name="Show edges" checked={config.edges} change={(edges) => edit({ edges })} />
      <hr />
      <label>
        Floor grid
        <select aria-label="Floor grid" value={config.grid} onChange={(e) => edit({ grid: e.target.value })}>
          <option value="auto">Auto ({engine.current.spacing()} mm)</option>
          <option value="off">Off</option>
          {[1, 2, 5, 10, 20, 50, 100].map((n) => (
            <option value={n} key={n}>
              {n} mm
            </option>
          ))}
        </select>
      </label>
      <div className="vp-row">
        <span>Up axis</span>
        <Options items={['Y', 'Z']} current={config.up} change={(up) => edit({ up })} />
      </div>
      {onUnits && (
        <label>
          Units
          <select aria-label="Units" value={units} onChange={(e) => onUnits(e.target.value)}>
            <option value="imperial">Imperial</option>
            <option value="metric">Metric</option>
            <option value="engineering">Engineering</option>
          </select>
        </label>
      )}
      <hr />
      <button
        className="vp-muted"
        aria-expanded={show}
        onClick={(e) => {
          setShow(!show)
          if (!show) {
            const box = e.currentTarget.parentElement
            requestAnimationFrame(() => (box.scrollTop = box.scrollHeight))
          }
        }}
      >
        <Settings />
        Settings
      </button>
      {show && (
        <>
          <label>
            Camera
            <select
              aria-label="Camera"
              value={config.projection}
              onChange={(e) => edit({ projection: e.target.value })}
            >
              <option>Orthographic</option>
              <option>Perspective</option>
            </select>
          </label>
          <Toggle
            name="Wireframe"
            checked={config.style === 'Wireframe'}
            change={(wire) => edit({ style: wire ? 'Wireframe' : 'Technical' })}
          />
          <Toggle name="Shadows" checked={config.shadows} change={(shadows) => edit({ shadows })} />
          <Toggle name="Scale bar" checked={config.scale} change={(scale) => edit({ scale })} />
          {onCapture && (
            <button onClick={() => engine.current.capture()}>
              <Camera />
              Save PNG
            </button>
          )}
          <p>
            Drag to orbit · Right-drag to pan
            <br />
            Scroll to zoom · Shift-click to add
          </p>
        </>
      )}
    </>
  )
}
function Position({ clip, config, units, placeCut, label }) {
  const { low, high } = clip
  const factor = units === 'imperial' ? 25.4 : 1
  const value = +((low + ((high - low) * config.cut) / 100) / factor).toFixed(factor === 1 ? 3 : 4)
  const [manual, set] = useState(null)
  return (
    <div className="vp-number">
      <input
        type="number"
        aria-label={label}
        value={manual ?? value}
        step="any"
        min={low / factor}
        max={high / factor}
        onChange={(e) => {
          set(e.target.value)
          if (e.target.value) placeCut(+e.target.value * factor)
        }}
        onBlur={() => set(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur()
        }}
      />
      {factor === 1 ? 'mm' : 'in'}
    </div>
  )
}
function Axis({ config, edit, prefix = 'Section ' }) {
  return (
    <Options
      items={['X', 'Y', 'Z']}
      current={'XYZ'[config.axis]}
      change={(s) => edit({ axis: 'XYZ'.indexOf(s), cut: 50 })}
      prefix={prefix}
    />
  )
}
function Section({ config, edit, clip, units, placeCut }) {
  return (
    <div className="vp-section">
      <div>
        <strong>
          Section <kbd>X</kbd>
        </strong>
        <div className="vp-row">
          Position
          <Position {...{ config, clip, units, placeCut }} label="Cut position" />
        </div>
        <div className="vp-row">
          Axis
          <Axis {...{ config, edit }} />
        </div>
        <div className="vp-buttons">
          <Tool
            name="Move cut"
            active={config.tool === 'Section'}
            onClick={() => edit({ tool: config.tool === 'Section' ? 'Select' : 'Section' })}
          >
            Move cut
          </Tool>
          <button onClick={() => edit({ reverse: !config.reverse })}>Flip</button>
        </div>
      </div>
      <input
        type="range"
        aria-label="Section position"
        min="0"
        max="100"
        step=".01"
        value={config.cut}
        onChange={(e) => edit({ cut: +e.target.value })}
        style={{ '--pos': config.cut + '%' }}
      />
    </div>
  )
}
function Handle({ engine, config, edit, clip, units, placeCut }) {
  const drag = useRef()
  return (
    <div className="vp-cut-handle">
      <Position {...{ config, clip, units, placeCut }} label="Slide plane to coordinate" />
      <svg
        width="59"
        height="18"
        viewBox="0 0 59 18"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const [dx, dy] = engine.current.cutDrag()
          drag.current = { x: e.clientX, y: e.clientY, dx, dy, cut: config.cut }
        }}
        onPointerMove={(e) => {
          if (!drag.current) return
          const { x, y, dx, dy, cut } = drag.current,
            span = dx * dx + dy * dy
          const t = span > 16 ? ((e.clientX - x) * dx + (e.clientY - y) * dy) / span : (y - e.clientY) / 170
          edit({ cut: Math.max(0, Math.min(100, cut + t * 100)) })
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <path d="M1 7H39V2L57 9 39 16V11H1Z" fill="#226aab" stroke="white" strokeWidth="1.6" />
      </svg>
    </div>
  )
}

export default function Controls(props) {
  const {
    engine,
    parts,
    selection,
    hidden,
    explode,
    panel,
    units,
    movable,
    config,
    edit,
    readout,
    clip,
    placeCut,
    onPanel,
    onExplode,
    onEdit,
    onChangeRequest,
    onHide,
    onIsolate,
    onDelete,
    onDuplicate,
    onExport,
    onCapture,
  } = props
  const [menu, setMenu] = useState(null),
    [saved, updateSaved] = useState(() => bookmarks.get(props.project) || [])
  const save = (views) => {
    if (props.project) bookmarks.set(props.project, views)
    updateSaved(views)
  }
  const tool = config.tool
  const visible = parts.filter((p) => selection.includes(p.id) && !hidden.includes(p.id))
  const context =
    visible.length && tool === 'Select' && onEdit && props.feature == null && !props.highlights?.length
  const diameter = props.surface?.diameter
  const needsReset = config.section || !!explode || config.style !== 'Technical' || !!hidden.length
  const reset = () => {
    edit({ section: false, tool: 'Select', style: 'Technical', cut: 50, reverse: false })
    onExplode?.(0)
    props.onShowAll?.()
    setMenu(null)
  }
  const open = (name) => {
    if (['Views', 'Section', 'Display', 'Explode'].includes(name)) onPanel?.(false)
    if (name === 'Section' && !config.section) edit({ section: true, tool: 'Section' })
    setMenu(menu === name ? null : name)
  }
  const select = (tool) => {
    edit({ tool })
    setMenu(null)
  }
  const fit = () => engine.current.fit(undefined, selection)
  useLayoutEffect(() => {
    if (panel) setMenu(null)
  }, [panel])
  useLayoutEffect(() => {
    engine.current?.redraw()
    function dismiss(e) {
      if (!e.target.closest?.('.vp-top,.vp-dock,.vp-context,.vp-cut-handle,.vp-pinned')) setMenu(null)
    }
    function key(e) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.closest?.('input,textarea,select,[contenteditable=true],dialog') ||
        document.querySelector('dialog[open],[aria-modal=true],.menu,.float-menu,.wait,:popover-open')
      )
        return
      if (e.key === 'Escape' && (menu || tool !== 'Select')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (menu) {
          document.querySelector('.vp-stage button[aria-expanded=true]:not([aria-label=Parts])')?.focus()
          setMenu(null)
        } else if (tool !== 'Select') {
          engine.current.cancel()
          select('Select')
        }
      }
      if (e.key.toLowerCase() === 'f') fit()
      if (e.key === '4') engine.current.home()
      if (e.key.toLowerCase() === 'x') {
        if (config.section) {
          edit({ section: false, tool: 'Select' })
          setMenu(null)
        } else open('Section')
      }
      if (e.shiftKey && e.key.toLowerCase() === 'e' && parts.length > 1) onExplode?.(explode ? 0 : 0.42)
      if (e.shiftKey && e.key.toLowerCase() === 't')
        edit({ style: config.style === 'X-ray' ? 'Technical' : 'X-ray' })
    }
    document.addEventListener('pointerdown', dismiss, true)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      window.removeEventListener('keydown', key, true)
    }
  })
  return (
    <>
      {config.section && (
        <svg className="vp-cut-guide">
          <polygon />
        </svg>
      )}
      {tool === 'Section' && <Handle {...{ engine, config, edit, clip, units, placeCut }} />}
      {config.pinned && <Cube engine={engine} up={config.up} pinned />}
      <div className="vp-top">
        <div className="vp-bar" role="group" aria-label="View tools">
          {needsReset && (
            <>
              <Tool name="Reset" css="vp-text" onClick={reset}>
                Reset
              </Tool>
              <Tool
                expanded={menu === 'Reset'}
                name="Reset options"
                css="vp-chevron"
                onClick={() => open('Reset')}
              >
                <ChevronDown />
              </Tool>
            </>
          )}
          {['Views', 'Explode', 'Section', 'Display'].map((name) => {
            const enabled =
              name === 'Explode'
                ? !!explode
                : name === 'Section'
                  ? config.section
                  : name === 'Display' && config.style !== 'Technical'
            return (
              <Tool
                key={name}
                name={name}
                css={[
                  menu === name ? 'vp-open' : '',
                  name === 'Explode' && parts.length < 2 ? 'vp-dim' : '',
                ].join(' ')}
                active={!!enabled}
                expanded={menu === name}
                title={
                  {
                    Section: 'Section · X',
                    Explode: 'Explode · Shift+E',
                    Views: 'Camera views',
                    Display: 'Display settings',
                  }[name]
                }
                onClick={() => open(name)}
              >
                <Icon name={name === 'Display' && config.style === 'X-ray' ? 'Transparent' : name} />
              </Tool>
            )
          })}
          {onPanel && (
            <>
              <i />
              <Tool
                name="Parts"
                expanded={panel}
                css={'vp-text ' + (panel ? 'vp-open' : '')}
                onClick={() => {
                  setMenu(null)
                  onPanel(!panel)
                }}
              >
                <PanelRight /> Parts
              </Tool>
            </>
          )}
        </div>
        {menu === 'Views' && (
          <div className="vp-pop vp-views">
            <Views {...{ config, edit, engine, fit, saved, save }} />
          </div>
        )}
        {menu === 'Display' && (
          <div className="vp-pop vp-display">
            <Display {...props} />
          </div>
        )}
        {menu === 'Section' && config.section && (
          <div className="vp-pop">
            <Section {...props} />
          </div>
        )}
        {menu === 'Explode' && (
          <div className="vp-pop vp-explode">
            <strong>
              Explode <kbd>Shift</kbd>
              <kbd>E</kbd>
            </strong>
            {parts.length < 2 ? (
              <div className="vp-muted">Needs 2 parts</div>
            ) : (
              <>
                <input
                  type="range"
                  aria-label="Explode distance"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explode}
                  onChange={(e) => onExplode?.(+e.target.value)}
                />
                <div className="vp-row">
                  <button onClick={() => onExplode?.(explode ? 0 : 0.42)}>
                    {explode ? 'Assemble' : 'Separate parts'}
                  </button>
                  {Math.round(100 * explode)}%
                </div>
              </>
            )}
          </div>
        )}
        {menu === 'Reset' && (
          <div className="vp-pop vp-list">
            {config.section && (
              <button
                onClick={() => {
                  edit({ section: false, tool: 'Select' })
                  setMenu(null)
                }}
              >
                Remove section
              </button>
            )}
            {!!explode && (
              <button
                onClick={() => {
                  onExplode(0)
                  setMenu(null)
                }}
              >
                Assemble
              </button>
            )}
            {!!hidden.length && props.onShowAll && (
              <button
                onClick={() => {
                  props.onShowAll()
                  setMenu(null)
                }}
              >
                Show all parts
              </button>
            )}
            <button
              onClick={() => {
                reset()
                engine.current.home()
              }}
            >
              <RotateCcw />
              Reset view
            </button>
          </div>
        )}
      </div>
      {context ? (
        <div className="vp-context">
          <div className="vp-chip" role="status" title={visible.map((p) => p.name).join(', ')}>
            {visible.length === 1 ? visible[0].name : visible.length + ' parts'}
            {diameter > 0 &&
              ' · Ø ' +
                Number((diameter / (units === 'imperial' ? 25.4 : 1)).toFixed(3)) +
                (units === 'imperial' ? ' in' : ' mm')}
          </div>
          <div className="vp-bar">
            {onChangeRequest && (
              <Tool name="Change selection" onClick={() => onChangeRequest()}>
                <Icon name="Change" />
                Change
              </Tool>
            )}
            <Tool name={visible.length === 1 ? 'Edit selection' : 'Add shape'} onClick={() => onEdit()}>
              {visible.length === 1 ? <Icon name="Edit" /> : <Plus />}
              {visible.length === 1 ? 'Edit part' : 'Add shape'}
            </Tool>
            <i />
            {onIsolate && parts.length > 1 && <button onClick={() => onIsolate()}>Isolate</button>}
            {onHide && <button onClick={() => onHide()}>Hide</button>}
            <i />
            <Tool expanded={menu === 'More'} name="More actions" onClick={() => open('More')}>
              <Ellipsis />
            </Tool>
          </div>
          {menu === 'More' && (
            <div className="vp-pop vp-list">
              <button
                onClick={() => {
                  fit()
                  setMenu(null)
                }}
              >
                <Focus />
                Fit selection
              </button>
              {movable && (
                <button onClick={() => select('Move')}>
                  <Move3D />
                  Move
                </button>
              )}
              {onDuplicate && (
                <button
                  onClick={() => {
                    onDuplicate()
                    setMenu(null)
                  }}
                >
                  <Copy />
                  Duplicate
                </button>
              )}
              {onExport && (
                <button
                  onClick={() => {
                    onExport()
                    setMenu(null)
                  }}
                >
                  <Download />
                  Export selection
                </button>
              )}
              {onDelete && (
                <button
                  onClick={() => {
                    onDelete()
                    setMenu(null)
                  }}
                >
                  <Trash2 />
                  Delete
                </button>
              )}
            </div>
          )}
        </div>
      ) : null}
      <div className="vp-dock">
        {menu === 'Tools' && (
          <div className="vp-pop vp-list">
            <button onClick={() => select('Select')}>
              <MousePointer2 />
              Select
            </button>
            {movable && (
              <button onClick={() => select('Move')}>
                <Move3D />
                Move
              </button>
            )}
            <button
              onClick={() => {
                fit()
                setMenu(null)
              }}
            >
              <Focus />
              Fit view<kbd>F</kbd>
            </button>
            {onCapture && (
              <button
                onClick={() => {
                  setMenu(null)
                  engine.current.capture()
                }}
              >
                <Camera />
                Save PNG
              </button>
            )}
            {!!hidden.length && props.onShowAll && (
              <button
                onClick={() => {
                  props.onShowAll()
                  setMenu(null)
                }}
              >
                Show all parts
              </button>
            )}
          </div>
        )}
        {(tool === 'Measure' || tool === 'Move') && (
          <div className="vp-helper" role="status">
            {readout ||
              (tool === 'Move'
                ? selection.length === 1
                  ? 'Drag an axis to move'
                  : 'Select one part to move'
                : 'Pick two points · Shift snaps to mesh vertices')}
          </div>
        )}
        {tool === 'Section' ? (
          <div className="vp-bar vp-place">
            <span>Click where to cut</span>
            <Axis config={config} edit={edit} prefix="Cut along " />
            <Tool name="Flip cut" css="vp-text" onClick={() => edit({ reverse: !config.reverse })}>
              Flip
            </Tool>
            <Tool name="Done" css="vp-text vp-done" onClick={() => select('Select')}>
              Done
            </Tool>
          </div>
        ) : (
          <div className="vp-bar" role="group" aria-label="Viewport tools">
            <Tool
              name="Select"
              title="Select · Shift-click for multiple"
              active={tool !== 'Measure'}
              onClick={() => select('Select')}
            >
              {tool === 'Move' ? <Move3D /> : <MousePointer2 fill="currentColor" />}
            </Tool>
            <Tool
              expanded={menu === 'Tools'}
              name="Selection tools"
              css="vp-chevron"
              onClick={() => open('Tools')}
            >
              <ChevronDown />
            </Tool>
            <Tool
              name="Measure"
              title={explode ? 'Assemble parts to measure' : 'Measure distance'}
              active={tool === 'Measure'}
              disabled={!!explode}
              onClick={() => select(tool === 'Measure' ? 'Select' : 'Measure')}
            >
              <Ruler />
            </Tool>
            <Tool name="Frame model" title="Fit view · F" onClick={fit}>
              <Focus />
            </Tool>
            {onEdit && (
              <>
                <i />
                <Tool
                  name="Edit by hand"
                  title={selection.length === 1 ? 'Edit part' : 'Add shape'}
                  onClick={() => onEdit()}
                >
                  {selection.length === 1 ? <Icon name="Edit" /> : <Plus />}
                </Tool>
              </>
            )}
            {onChangeRequest && (
              <Tool name="Change" title="Request a change" css="vp-text" onClick={() => onChangeRequest()}>
                <Icon name="Change" />
                <span>Change</span>
              </Tool>
            )}
          </div>
        )}
      </div>
    </>
  )
}
