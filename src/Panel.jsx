import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  Focus,
  MessageCircle,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { numbers } from './kernel/numbers.mjs'
import './parts.css'

export const fmt = (n) => Number(n.toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 })
const label = (s) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .replace(/^./, (v) => v.toUpperCase())
export const size = (p) => p.bounds[1].map((n, i) => n - p.bounds[0][i])
export function extents(parts) {
  return [0, 1, 2].map(
    (i) => Math.max(...parts.map((p) => p.bounds[1][i])) - Math.min(...parts.map((p) => p.bounds[0][i])),
  )
}
export function Btn({ title, children, ...props }) {
  return (
    <button title={title} aria-label={title} {...props}>
      {children}
    </button>
  )
}
export function Field({ value, commit, title, number = false, unit, tip, validate, display = title }) {
  const [draft, setDraft] = useState(null)
  const [error, warn] = useState('')
  function save(input) {
    const text = input.value.trim()
    setDraft(null)
    if (!text || text === String(value)) return
    const next = number ? Number(text) : text
    if (number && !Number.isFinite(next)) return warn('Enter a number.')
    if (validate && !validate(next)) return warn(tip)
    commit(next)
  }
  return (
    <label className="pi-field" title={tip}>
      <span>{display}</span>
      <span className="pi-input">
        <input
          autoComplete="off"
          spellCheck={false}
          aria-label={title}
          value={draft ?? String(value)}
          inputMode={number ? 'decimal' : 'text'}
          onChange={(e) => {
            warn('')
            setDraft(e.target.value)
          }}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => save(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (
              number &&
              ['ArrowUp', 'ArrowDown'].includes(e.key) &&
              e.currentTarget.value.trim() &&
              Number.isFinite(+e.currentTarget.value)
            ) {
              e.preventDefault()
              warn('')
              const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1
              setDraft(
                String(Number((+e.currentTarget.value + (e.key === 'ArrowUp' ? step : -step)).toFixed(10))),
              )
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              e.currentTarget.value = String(value)
              e.currentTarget.blur()
            }
          }}
        />
        {unit && <small>{unit}</small>}
      </span>
      {error && <small role="alert">{error}</small>}
    </label>
  )
}
export function joint(doc) {
  for (const p of doc.parts) {
    const axis = p.rotate?.findIndex(
      (v) => typeof v === 'string' && ['deg', '°'].includes(doc.params[v]?.unit),
    )
    if (
      axis >= 0 &&
      p.rotate.slice(axis + 1).every((x) => x === 0) &&
      doc.parts.every((q) => q.id === p.id || !JSON.stringify(q).includes('"' + p.rotate[axis] + '"'))
    ) {
      const key = p.rotate[axis]
      if (JSON.stringify(p.shape).includes('"' + key + '"')) continue
      return {
        id: p.id,
        axis,
        key,
        origin: (p.move ?? [0, 0, 0]).map(numbers(doc.params)),
        ...doc.params[key],
      }
    }
  }
}

const unitsTable = {
  imperial: ['Imperial', 'in, lb'],
  metric: ['Metric', 'mm, kg'],
  engineering: ['Engineering', 'mm, N, MPa'],
}
function UnitMenu({ units, onUnits }) {
  const trigger = useRef(null),
    popup = useRef(null)
  function toggle() {
    const el = popup.current
    if (el.matches(':popover-open')) return el.hidePopover()
    const r = trigger.current.getBoundingClientRect()
    el.style.right = Math.max(6, innerWidth - r.right - 6) + 'px'
    const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-bottom')) || 0
    el.style.top = (r.bottom + 125 < innerHeight - safe ? r.bottom + 6 : Math.max(6, r.top - 124)) + 'px'
    el.dataset.anchor = String(r.top)
    el.showPopover()
    el.querySelector('[aria-checked=true]')?.focus({ preventScroll: true })
  }
  useEffect(() => {
    const close = (event) => {
      const menu = popup.current
      if (!menu?.matches(':popover-open')) return
      if (
        event.type === 'scroll' &&
        (menu.contains(event.target) ||
          trigger.current?.getBoundingClientRect().top === Number(menu.dataset.anchor))
      )
        return
      menu.hidePopover()
    }
    window.addEventListener('resize', close)
    document.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('resize', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [])
  return (
    <div className="pi-stat">
      <span>Units</span>
      <button
        className="pi-units"
        ref={trigger}
        onClick={toggle}
        title="Switch display units"
        aria-haspopup="menu"
      >
        {unitsTable[units][0]}
        <ChevronDown />
      </button>
      <div
        className="pi-unitmenu"
        ref={popup}
        popover="auto"
        role="menu"
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.stopPropagation()
        }}
      >
        {Object.entries(unitsTable).map(([id, [name, description]]) => (
          <button
            key={id}
            role="menuitemradio"
            aria-label={name}
            aria-checked={units === id}
            onClick={() => {
              popup.current.hidePopover()
              onUnits(id)
              trigger.current.focus()
            }}
          >
            <span>{name}</span>
            <span>{description}</span>
            {units === id && <Check />}
          </button>
        ))}
      </div>
    </div>
  )
}
const csg = ['cut', 'fuse', 'intersect']
const xyz = ['X', 'Y', 'Z']
const scalar = (v) => (Number.isFinite(Number(v)) ? Number(v) : v)
const opLabel = {
  box: 'Extrude',
  cylinder: 'Extrude',
  step: 'STEP',
  mesh: 'Mesh',
  array: 'Repeat',
  cut: 'Cut',
  fuse: 'Union',
  intersect: 'Intersection',
}
const dimensions = ['radius', 'diameter', 'topDiameter', 'height', 'twist', 'count', 'angle']
const pathOf = (indices) => indices.map((i) => '/children/' + i).join('')
function updateAt(node, path, fn) {
  if (!path.length) return fn(node)
  return {
    ...node,
    children: node.children.map((child, i) => (i === path[0] ? updateAt(child, path.slice(1), fn) : child)),
  }
}
function dependencies(node, params) {
  const ids = new Set()
  function visit(n) {
    for (const k of ['size', ...dimensions, 'step', 'points', 'at', 'rotate']) {
      if (n[k] === undefined) continue
      for (const v of [n[k]].flat(2)) {
        if (typeof v !== 'string') continue
        for (const token of v.match(/[a-zA-Z_]\w*/g) || []) if (Object.hasOwn(params, token)) ids.add(token)
      }
    }
    n.children?.forEach(visit)
  }
  visit(node)
  return [...ids]
}

// Retain original source paths even when a repeated set is displayed as one operation.
function featureList(part, params) {
  const rows = []
  const read = numbers(params)
  function visit(node, path = [], parent = null) {
    if (csg.includes(node.op)) {
      node.children.forEach((child, i) => visit(child, [...path, i], node))
      return
    }
    const index = path.at(-1)
    const cutting = parent?.op === 'cut' && index > 0
    const hole = cutting && node.op === 'cylinder'
    const kind = hole
      ? 'Hole'
      : node.op === 'array'
        ? 'Repeat'
        : cutting
          ? 'Cut'
          : (opLabel[node.op] ?? label(node.op))
    const name = node.label || node.name || label(node.op)
    const row = { node, parent, path, indices: [index], name, kind, hole }
    const base = parent?.children[0]
    if (hole && base.op === 'box' && !node.rotate && !base.rotate) {
      const dz = Math.abs(read(node.at?.[2] ?? 0) - read(base.at?.[2] ?? 0))
      row.through = read(node.height) >= read(base.size[2]) + 2 * dz
      row.centered = [0, 1].every((k) => Math.abs(read(node.at?.[k] ?? 0) - read(base.at?.[k] ?? 0)) < 1e-6)
    }
    // Only link siblings with matching geometry, orientation and suppression.
    // The base solid is always independent of cutters and additive features.
    if (index > 0 && node.at && ['cylinder', 'box'].includes(node.op)) {
      const previous = rows.find(
        (r) =>
          r.indices[0] > 0 &&
          r.parent === parent &&
          r.node.op === node.op &&
          r.through === row.through &&
          r.centered === row.centered &&
          r.node.at &&
          parent.suppressed?.includes(r.indices[0]) === parent.suppressed?.includes(index) &&
          JSON.stringify(node.rotate) === JSON.stringify(r.node.rotate) &&
          JSON.stringify(node.size) === JSON.stringify(r.node.size) &&
          node.radius === r.node.radius &&
          node.diameter === r.node.diameter &&
          node.height === r.node.height,
      )
      if (previous) {
        previous.indices.push(index)
        return
      }
    }
    rows.push(row)
  }
  visit(part.shape)
  for (const row of rows) {
    const { node, indices, parent } = row
    if (indices.length > 1) {
      const group = indices.map((i) => parent.children[i])
      const names = new Set(
        group.map((n) =>
          (n.name || n.label || '')
            .replace(/^(?:(?:upper|middle|lower|front|back|left|right) )+/i, '')
            .replace(/\s+\d+$/, '')
            .trim(),
        ),
      )
      const common = names.size === 1 && [...names][0]
      row.name = common
        ? label(common) + ' × ' + group.length
        : row.hole
          ? 'Holes'
          : label(node.op) + ' pattern'
      if (!row.hole) row.kind = 'Repeat'
      if (!row.hole || node.rotate || !group.every((n) => n.at[2] === node.at[2])) continue
      const axes = [0, 1].map((axis) =>
        [...new Map(group.map((n) => [read(n.at[axis]), n.at[axis]])).entries()].sort(([a], [b]) => a - b),
      )
      if (
        axes.every((a) => a.length >= 2 && a.length <= 8) &&
        axes[0].length * axes[1].length === group.length &&
        new Set(group.map((n) => read(n.at[0]) + ',' + read(n.at[1]))).size === group.length &&
        axes.every((a) =>
          a.every(
            ([v], i) => Math.abs(v - (a[0][0] + (i * (a.at(-1)[0] - a[0][0])) / (a.length - 1))) < 1e-6,
          ),
        )
      ) {
        row.pattern = axes
        row.name = group.length === 4 ? 'Corner holes' : 'Hole pattern'
      }
    } else if (row.centered && ((!node.label && !node.name) || /center|centre/i.test(row.name)))
      row.name = 'Center hole'
    else if (row.hole && !node.label && !node.name) row.name = row.through ? 'Through hole' : 'Bore'
    else if (node.op === 'box' && !indices[0] && /plate$/i.test(part.name) && /blank|^box$/i.test(row.name))
      row.name = 'Plate'
  }
  // Put patterned holes immediately ahead of single holes in the same cut.
  for (const row of rows.filter((r) => r.pattern)) {
    const start = rows.findIndex((r) => r.parent === row.parent && r.hole)
    rows.splice(rows.indexOf(row), 1)
    rows.splice(start, 0, row)
  }
  return rows
}

function featureAction(root, row, action) {
  const { indices, path } = row
  return updateAt(root, path.slice(0, -1), (parent) => {
    const off = parent.suppressed ?? []
    if (action === 'suppress') {
      const restore = indices.every((i) => off.includes(i))
      return {
        ...parent,
        suppressed: restore ? off.filter((i) => !indices.includes(i)) : [...new Set([...off, ...indices])],
      }
    }
    const children = [],
      suppressed = []
    for (const [i, node] of parent.children.entries()) {
      if (indices.includes(i)) {
        if (i === indices[0] && Array.isArray(action)) {
          if (off.includes(i)) suppressed.push(...action.map((_, j) => children.length + j))
          children.push(...action)
        }
      } else {
        if (off.includes(i)) suppressed.push(children.length)
        children.push(node)
      }
    }
    if (children.length === 1) return children[0]
    return { ...parent, children, suppressed }
  })
}
function resizePattern(row, axis, count) {
  const coords = row.pattern.map((range, j) => {
    const n = axis === j ? count : range.length
    const lo = range[0][1],
      hi = range.at(-1)[1]
    return Array.from({ length: n }, (_, i) =>
      i === 0 ? lo : i === n - 1 ? hi : '(' + lo + ')+(' + hi + '-(' + lo + '))*' + i + '/' + (n - 1),
    )
  })
  return coords[0].flatMap((x, i) =>
    coords[1].map((y, j) => ({
      ...row.node,
      at: [x, y, row.node.at[2]],
      label: 'Hole ' + (i + 1) + ' × ' + (j + 1),
    })),
  )
}

// A coincident center bore would silently consume one of the requested holes.
function checkSpacing(row, axis, count, params) {
  if (!Number.isInteger(count) || count < 2 || count > 8) return false
  const read = numbers(params),
    radius = read(row.node.diameter) / 2
  const span = row.pattern[axis].at(-1)[0] - row.pattern[axis][0][0]
  if (span / (count - 1) <= 2 * radius) return false
  const neighbors = row.parent.children.filter(
    (n, i) =>
      i > 0 &&
      !row.indices.includes(i) &&
      !row.parent.suppressed?.includes(i) &&
      n.op === 'cylinder' &&
      !n.rotate,
  )
  return resizePattern(row, axis, count).every((n) =>
    neighbors.every((other) => {
      const d = [0, 1, 2].map((k) => read(n.at[k]) - read(other.at?.[k] ?? 0))
      return (
        Math.abs(d[2]) * 2 >= read(n.height) + read(other.height) ||
        Math.hypot(d[0], d[1]) > radius + read(other.diameter) / 2
      )
    }),
  )
}

function Parameter({ id, param, units, edit, display }) {
  const linear = !param.unit || param.unit === 'mm'
  const scale = linear && units === 'imperial' ? 25.4 : 1
  const name = param.label || label(id)
  const unit = linear ? (scale === 1 ? 'mm' : 'in') : param.unit === 'count' ? '' : param.unit
  return (
    <Field
      title={name}
      display={display || name}
      number
      value={+(param.value / scale).toFixed(6)}
      tip={id + ' · ' + (param.min ?? '−∞') + ' to ' + (param.max ?? '∞') + ' ' + (param.unit ?? 'mm')}
      unit={unit}
      commit={(v) => edit({ params: { [id]: v * scale } })}
    />
  )
}
function QuickFields({ row, params, units, edit, saveGroup, resize, onMore }) {
  const { node, hole, pattern } = row
  const group = row.parent ? row.indices.map((i) => row.parent.children[i]) : [node]
  const relevant = [
    ...new Set(
      group.flatMap((n) =>
        dependencies(row.through ? { diameter: n.diameter, at: n.at, rotate: n.rotate } : n, params),
      ),
    ),
  ]
  const fields = []
  const used = new Set()
  function addParam(id, title) {
    if (used.has(id) || !Object.hasOwn(params, id)) return
    used.add(id)
    fields.push(<Parameter key={id} id={id} param={params[id]} edit={edit} units={units} display={title} />)
  }
  function addValue(key, title, value, fn, kind = 'mm') {
    const scale = kind === 'mm' && units === 'imperial' ? 25.4 : 1
    if (typeof value === 'number')
      fields.push(
        <Field
          key={key}
          title={title}
          number
          unit={scale === 1 ? kind : 'in'}
          value={+(value / scale).toFixed(6)}
          commit={(v) => fn(v * scale)}
        />,
      )
    else addParam(value)
  }
  if (hole) {
    const title = pattern
      ? 'Corner hole diameter'
      : row.name === 'Center hole'
        ? 'Center hole diameter'
        : 'Diameter'
    if (typeof node.diameter === 'string') addParam(node.diameter, title)
    else addValue('diameter', title, node.diameter, (v) => saveGroup({ diameter: v }))
    if (!row.through && typeof node.height === 'number')
      addValue('height', 'Hole depth', node.height, (v) => saveGroup({ height: v }))
    if (pattern)
      pattern.forEach((a, j) =>
        fields.push(
          <Field
            key={'count' + j}
            title={'Count ' + xyz[j]}
            number
            value={a.length}
            tip="Use 2–8 evenly spaced holes without overlaps."
            validate={(v) => checkSpacing(row, j, v, params)}
            commit={(v) => resize(j, v)}
          />,
        ),
      )
  } else if (node.size) {
    for (const j of [2, 0, 1])
      addValue('size' + j, ['Width', 'Depth', 'Thickness'][j], node.size[j], (v) =>
        saveGroup({ size: node.size.map((x, i) => (i === j ? v : x)) }),
      )
  }
  if (!hole)
    for (const k of dimensions) {
      if (node[k] === undefined) continue
      addValue(
        k,
        label(k),
        node[k],
        (v) => saveGroup({ [k]: v }),
        k === 'count' ? '' : ['twist', 'angle'].includes(k) ? '°' : 'mm',
      )
    }
  relevant.forEach((k) => addParam(k, pattern && k === 'offset' ? 'Corner hole to edge' : undefined))
  return (
    <div className="pi-params">
      {fields.length ? (
        fields
      ) : (
        <button onClick={onMore}>
          Edit by hand <ChevronRight />
        </button>
      )}
    </div>
  )
}
function Vector({ name, vec = [0, 0, 0], save }) {
  return (
    <div className="pi-vector">
      <span>{name}</span>
      <div>
        {vec.map((v, i) => (
          <Field
            key={i}
            title={name + ' ' + xyz[i]}
            display={xyz[i]}
            value={v}
            commit={(s) => save(vec.map((a, j) => (i === j ? scalar(s) : a)))}
          />
        ))}
      </div>
    </div>
  )
}
function NodeEditor({ node, save, focus, trail = [], parent, active }) {
  const index = trail.at(-1)
  return (
    <details
      className="pi-node"
      open={active != null && (active === pathOf(trail) || active.startsWith(pathOf(trail) + '/'))}
    >
      <summary onClick={() => focus(pathOf(trail), [pathOf(trail)])}>
        {node.label || node.name || label(node.op)}
      </summary>
      {index > 0 && csg.includes(parent?.node.op) && (
        <button
          onClick={() => {
            const off = parent.node.suppressed ?? []
            parent.save({
              ...parent.node,
              suppressed: off.includes(index) ? off.filter((i) => i !== index) : [...off, index],
            })
          }}
        >
          {parent.node.suppressed?.includes(index) ? 'Restore operand' : 'Suppress operand'}
        </button>
      )}
      {dimensions
        .filter((k) => node[k] !== undefined || (node.op === 'box' && k === 'radius'))
        .map((k) => (
          <Field
            key={k}
            title={label(k)}
            value={node[k] ?? 0}
            commit={(v) => save({ ...node, [k]: scalar(v) })}
          />
        ))}
      {node.size && <Vector name="Size" vec={node.size} save={(size) => save({ ...node, size })} />}
      {node.step && <Vector name="Step" vec={node.step} save={(step) => save({ ...node, step })} />}
      {node.op !== 'mesh' && (
        <>
          <Vector name="Position" vec={node.at} save={(at) => save({ ...node, at })} />
          <Vector name="Rotation" vec={node.rotate} save={(rotate) => save({ ...node, rotate })} />
        </>
      )}
      {node.children?.map((child, i) => (
        <NodeEditor
          key={i}
          node={child}
          focus={focus}
          active={active}
          parent={{ node, save }}
          trail={[...trail, i]}
          save={(value) =>
            save({
              ...node,
              children: node.children.map((n, j) => (i === j ? value : n)),
            })
          }
        />
      ))}
    </details>
  )
}
function Stat({ title, value }) {
  return (
    <div className="pi-stat">
      <span>{title}</span>
      <span>{value}</span>
    </div>
  )
}
function Measurements({ chosen, units }) {
  const divisor = units === 'imperial' ? 25.4 : 10
  const unit = units === 'imperial' ? 'in' : 'cm'
  return (
    <div className="pi-measurements">
      <Stat
        title="Volume"
        value={fmt(chosen.reduce((a, p) => a + p.volume, 0) / divisor ** 3) + ' ' + unit + '³'}
      />
      <Stat
        title="Surface area"
        value={fmt(chosen.reduce((a, p) => a + p.area, 0) / divisor ** 2) + ' ' + unit + '²'}
      />
      <Stat title="Triangles" value={fmt(chosen.reduce((a, p) => a + p.indices.length / 3, 0))} />
      {chosen.length > 1 && <p>Totals count each part separately.</p>}
    </div>
  )
}
function Surface({ surface, units }) {
  const convert = (v) => fmt(v / (units === 'imperial' ? 25.4 : 1))
  const suffix = units === 'imperial' ? ' in' : ' mm'
  return (
    <details className="surface" open={surface.diameter != null}>
      <summary>{label(surface.type)} surface</summary>
      {surface.diameter != null && (
        <>
          <Stat title="Diameter" value={'Ø ' + convert(surface.diameter) + suffix} />
          <Stat title="Radius" value={convert(surface.diameter / 2) + suffix} />
          <Stat title="Axis point" value={surface.axisPoint.map(convert).join(', ') + suffix} />
          <Stat title="Direction" value={surface.axis.map(fmt).join(', ')} />
        </>
      )}
      <p>
        Picked near {surface.meshPoint.map(convert).join(', ')}
        {suffix}
      </p>
    </details>
  )
}
function Properties({ part, patch, focus, units, dims, close, actions, params, edit }) {
  return (
    <div className="pi-properties">
      <div className="pi-bar">
        <strong>Part properties</strong>
        <Btn title="Close properties" onClick={close}>
          <X />
        </Btn>
      </div>
      {actions}
      <Field title="Name" value={part.name} commit={(name) => patch({ name })} />
      <label className="pi-field">
        <span>Color</span>
        <input
          aria-label="Part color"
          type="color"
          defaultValue={part.color}
          key={part.color}
          onBlur={(e) => {
            if (e.target.value !== part.color) patch({ color: e.target.value })
          }}
        />
      </label>
      <label className="pi-field">
        <span>Finish</span>
        <select
          aria-label="Finish"
          value={part.finish ?? 'satin'}
          onChange={(e) => patch({ finish: e.target.value })}
        >
          <option value="satin">Satin</option>
          <option value="matte">Matte</option>
          <option value="metal">Metal</option>
        </select>
      </label>
      <Field
        title="Material"
        value={part.material ?? 'Unspecified'}
        commit={(material) => patch({ material })}
      />
      <Field
        title="Density"
        value={part.density ?? ''}
        number
        unit="g/cm³"
        commit={(density) => patch({ density })}
      />
      {part.density ? (
        <Stat title="Solid mass" value={fmt((part.volume * part.density) / 1000) + ' g'} />
      ) : (
        <p>Set a density to estimate weight for a solid part.</p>
      )}
      <Vector name="Move · mm" vec={part.move} save={(move) => patch({ move })} />
      <Vector name="Rotate · °" vec={part.rotate} save={(rotate) => patch({ rotate })} />
      {Object.keys(params).length > 0 && (
        <details>
          <summary>Parameters</summary>
          {Object.entries(params).map(([id, param]) => (
            <Parameter key={id} {...{ id, param, units, edit }} />
          ))}
        </details>
      )}
      <details>
        <summary>Features</summary>
        <p>Expressions use millimeters and degrees.</p>
        <NodeEditor node={part.shape} save={(shape) => patch({ shape })} focus={focus} />
      </details>
      <details>
        <summary>Measurements</summary>
        <Stat title="Size" value={dims(size(part))} />
        <Measurements chosen={[part]} units={units} />
      </details>
    </div>
  )
}

function FeatureRows({ source, params, units, edit, focus, active }) {
  const rows = useMemo(() => featureList(source, params), [source, params])
  const saveRoot = (shape) => edit({ parts: [{ ...source, shape }] })
  const [advanced, setAdvanced] = useState(null)
  // Editing the counts or undoing a pattern changes the set of highlighted faces.
  useEffect(() => {
    if (active == null) return
    const row = rows.find((r) => pathOf(r.path) === active)
    if (row?.indices.length > 1)
      focus(
        active,
        row.indices.map((i) => pathOf([...row.path.slice(0, -1), i])),
      )
  }, [rows])
  return (
    <div className="pi-branch">
      {rows.map((row, i) => {
        const { node, indices, path, parent } = row
        const key = pathOf(path)
        const paths = indices.map((j) => (path.length ? pathOf([...path.slice(0, -1), j]) : ''))
        const expanded = paths.some((path) => active === path || active?.startsWith(path + '/'))
        const canToggle = indices[0] > 0 && csg.includes(parent?.op)
        const off = indices.every((j) => parent?.suppressed?.includes(j))
        const canRemove =
          canToggle && (parent.children.length - indices.length > 1 || (!parent.at && !parent.rotate))
        const setRow = () => {
          setAdvanced(null)
          focus(key, paths)
        }
        const showDetails = () => {
          setAdvanced(advanced === key && expanded ? null : key)
          focus(key, paths)
        }
        const update = (action) => saveRoot(featureAction(source.shape, row, action))
        return (
          <div key={key} className={'feature' + (expanded ? ' pi-open' : '') + (off ? ' pi-off' : '')}>
            <div className="pi-line">
              <button
                className="pi-title"
                title={row.name}
                aria-label={row.name}
                aria-expanded={expanded}
                onClick={() => (expanded ? focus(null, []) : setRow())}
              >
                <span>{i + 1}</span>
                <span>{row.name}</span>
              </button>
              <span className="pi-tail">{off ? 'Suppressed' : row.kind}</span>
              <div className="pi-actions">
                <Btn
                  title="Edit feature details"
                  aria-pressed={advanced === key && expanded}
                  onClick={showDetails}
                >
                  <SlidersHorizontal />
                </Btn>
                <Btn
                  title={off ? 'Restore operand' : 'Suppress operand'}
                  disabled={!canToggle}
                  onClick={() => {
                    setRow()
                    update('suppress')
                  }}
                >
                  {off ? <Eye /> : <Ban />}
                </Btn>
                <Btn
                  title={'Delete ' + row.name}
                  disabled={!canRemove}
                  onClick={() => {
                    focus(null, [])
                    update('delete')
                  }}
                >
                  <Trash2 />
                </Btn>
              </div>
            </div>
            {expanded && advanced === key ? (
              <div className="pi-properties">
                <div className="pi-bar">
                  <strong>Feature details</strong>
                  <Btn title="Close feature details" onClick={() => setAdvanced(null)}>
                    <X />
                  </Btn>
                </div>
                <p>Expressions use millimeters and degrees.</p>
                {indices.map((j, k) => {
                  const trail = path.length ? [...path.slice(0, -1), j] : []
                  return (
                    <NodeEditor
                      key={paths[k]}
                      node={parent ? parent.children[j] : node}
                      trail={trail}
                      focus={focus}
                      active={key}
                      save={(value) => saveRoot(updateAt(source.shape, trail, () => value))}
                    />
                  )
                })}
              </div>
            ) : (
              expanded && (
                <QuickFields
                  {...{ row, params, units, edit }}
                  onMore={showDetails}
                  saveGroup={(patch) =>
                    saveRoot(
                      !path.length
                        ? { ...node, ...patch }
                        : updateAt(source.shape, path.slice(0, -1), (n) => ({
                            ...n,
                            children: n.children.map((v, i) =>
                              indices.includes(i) ? { ...v, ...patch } : v,
                            ),
                          })),
                    )
                  }
                  resize={(axis, count) => update(resizePattern(row, axis, count))}
                />
              )
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function Panel({
  surface,
  state,
  parts,
  selection,
  setSelection,
  hidden,
  setHidden,
  edit,
  show,
  feature,
  setFeature,
  units = 'engineering',
  onUnits,
  onClose,
  onChangeRequest,
  editPart,
  onEdited,
}) {
  const { doc } = state
  const [query, search] = useState('')
  const [details, describe] = useState(null)
  const [measuring, measure] = useState(false)
  const [localUnits, setUnits] = useState(units)
  if (!onUnits) units = localUnits
  const selected = selection.length === 1 ? selection[0] : null
  const filtered = parts.filter((p) => selection.includes(p.id))
  const multi = filtered.length > 1
  const jointInfo = joint(doc)
  const dims = (ns) =>
    ns.map((v) => fmt(v / (units === 'imperial' ? 25.4 : 1))).join(' × ') +
    (units === 'imperial' ? ' in' : ' mm')
  const mass = parts.every((p) => p.density)
    ? parts.reduce((a, p) => a + (p.volume * p.density) / 1000, 0)
    : null
  const weight =
    mass == null
      ? 'Unassigned'
      : units === 'imperial'
        ? fmt(mass / 453.59237) + ' lb'
        : units === 'metric'
          ? fmt(mass / 1000) + ' kg'
          : fmt(mass < 10 ? mass : Math.round(mass)) + ' g'
  const toggle = (id) => setHidden(hidden.includes(id) ? hidden.filter((n) => n !== id) : [...hidden, id])
  const assembly = Object.entries(doc.params).filter(([id]) => id !== jointInfo?.key)
  useEffect(() => {
    describe((v) => (v === selected ? v : null))
  }, [selected])
  useEffect(() => {
    if (editPart) {
      search('')
      describe(editPart)
      onEdited?.()
    }
  }, [editPart])
  function pick(e, id) {
    if (e.shiftKey || e.ctrlKey || e.metaKey)
      setSelection(selection.includes(id) ? selection.filter((k) => k !== id) : [...selection, id])
    else setSelection(id === selected ? [] : [id])
  }
  function controls(targets) {
    const ids = targets.map((p) => p.id)
    return (
      <div className="pi-tools">
        {onChangeRequest && (
          <Btn title="Change selection" onClick={() => onChangeRequest()}>
            <MessageCircle />
          </Btn>
        )}
        <Btn
          title="Isolate selection"
          onClick={() => setHidden(parts.filter((p) => !ids.includes(p.id)).map((p) => p.id))}
        >
          <Focus />
        </Btn>
        <Btn title="Export selection" onClick={() => show('export')}>
          <Download />
        </Btn>
        <Btn
          title="Duplicate selection"
          onClick={() =>
            edit({
              parts: doc.parts
                .filter((p) => ids.includes(p.id))
                .map((p) => ({
                  ...p,
                  name: p.name + ' copy',
                  id: 'copy_' + crypto.randomUUID().slice(0, 8),
                  move: (p.move ?? [0, 0, 0]).map((v, i) =>
                    i ? v : '(' + v + ')+' + (size(parts.find((q) => q.id === p.id))[0] + 4).toFixed(4),
                  ),
                })),
            })
          }
        >
          <Copy />
        </Btn>
        <Btn title="Delete selection" onClick={() => edit({ remove: ids })}>
          <Trash2 />
        </Btn>
      </div>
    )
  }
  return (
    <div
      className="parts-inspector"
      aria-label="Parts"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.stopPropagation()
        if (query && e.target.classList.contains('pi-search')) search('')
        else if (details) describe(null)
        else if (feature != null) {
          setFeature(null, [])
        } else onClose?.()
      }}
    >
      <div className="inspector-heading">
        <strong>
          Parts <small>{parts.length}</small>
        </strong>
        <Btn title="Close parts panel" onClick={onClose}>
          <X />
        </Btn>
      </div>
      {parts.length > 7 && (
        <input
          className="pi-search"
          placeholder="Filter parts"
          aria-label="Filter parts"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div className="pi-list">
        {query && !parts.some((p) => p.name.toLowerCase().includes(query.toLowerCase())) && (
          <p>No matching parts</p>
        )}
        {parts
          .filter((p) => !query || p.name.toLowerCase().includes(query.toLowerCase()))
          .map((part) => {
            const { id, name, color } = part
            const source = doc.parts.find((p) => p.id === id)
            const isOpen = selected === id,
              invisible = hidden.includes(id)
            const propertyOpen = details === id
            const toggleDetails = () => {
              if (!isOpen) setSelection([id])
              describe(propertyOpen ? null : id)
            }
            function focus(path, paths) {
              setFeature(path, paths)
            }
            return (
              <div key={id} className={'part' + (invisible ? ' pi-hidden' : '')}>
                <div className={'pi-line' + (selection.includes(id) ? ' pi-selected' : '')}>
                  <button
                    className="name"
                    title={name}
                    aria-label={name}
                    aria-expanded={isOpen}
                    aria-pressed={selection.includes(id)}
                    onClick={(e) => pick(e, id)}
                  >
                    {isOpen ? <ChevronDown /> : <ChevronRight />}
                    <span className="pi-chip" style={{ backgroundColor: color }} />
                    <span>{name}</span>
                  </button>
                  <span className="pi-tail">{invisible ? 'Hidden' : part.material}</span>
                  <div className="pi-actions">
                    <Btn title={(invisible ? 'Show ' : 'Hide ') + name} onClick={() => toggle(id)}>
                      {invisible ? <EyeOff /> : <Eye />}
                    </Btn>
                    <Btn title={'Edit ' + name + ' by hand'} onClick={toggleDetails}>
                      <Ellipsis />
                    </Btn>
                  </div>
                </div>
                {isOpen && (
                  <>
                    {surface && <Surface {...{ surface, units }} />}
                    {propertyOpen ? (
                      <Properties
                        {...{ part, units, dims, focus, edit }}
                        params={parts.length === 1 ? doc.params : {}}
                        patch={(delta) => edit({ parts: [{ ...source, ...delta }] })}
                        actions={controls([part])}
                        close={() => describe(null)}
                      />
                    ) : (
                      <FeatureRows {...{ source, units, edit, focus }} params={doc.params} active={feature} />
                    )}
                  </>
                )}
              </div>
            )
          })}
        {multi && (
          <div className="pi-bar">
            <span>{selection.length} selected</span>
            {controls(filtered)}
          </div>
        )}
        {hidden.length > 0 && (
          <button className="pi-show" onClick={() => setHidden([])}>
            <Eye />
            Show all
          </button>
        )}
        {!parts.length && (
          <button onClick={() => show('add')}>
            <Plus />
            Add shape
          </button>
        )}
      </div>
      {!!parts.length && (
        <div className="stats">
          <div className="pi-stat">
            <span>Total weight if solid</span>
            {mass === null ? (
              <button
                title="Edit density"
                onClick={() => {
                  const id = parts.find((p) => !p.density).id
                  if (selected !== id) setSelection([id])
                  describe(id)
                }}
              >
                {weight}
              </button>
            ) : (
              <span>{weight}</span>
            )}
          </div>
          <button
            className="pi-stat"
            aria-expanded={measuring}
            title="Show measurements"
            onClick={() => measure(!measuring)}
          >
            <span>Overall size</span>
            <span>{dims(extents(parts))}</span>
          </button>
          {measuring && (
            <>
              <Measurements chosen={parts} units={units} />
              {multi && (
                <>
                  <Stat title="Selected size" value={dims(extents(filtered))} />
                  <Measurements chosen={filtered} units={units} />
                </>
              )}
            </>
          )}
          {parts.some((p) => p.meshOnly) && <p>Includes mesh measurements.</p>}
          <UnitMenu units={units} onUnits={onUnits ?? setUnits} />
        </div>
      )}
      {(parts.length > 1 || parts.length === 0) && assembly.length > 0 && (
        <details className="pi-section">
          <summary>
            Assembly sizes <span>{assembly.length}</span>
            <ChevronDown />
          </summary>
          {assembly.map(([id, param]) => (
            <Parameter key={id} {...{ id, param, units, edit }} />
          ))}
        </details>
      )}
      {jointInfo && (
        <details className="pi-section">
          <summary>
            Joints <span>1</span>
            <ChevronDown />
          </summary>
          <Parameter id={jointInfo.key} param={doc.params[jointInfo.key]} {...{ units, edit }} />
        </details>
      )}
    </div>
  )
}
