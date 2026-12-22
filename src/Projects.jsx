import { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  Box,
  FileUp,
  Plus,
  Folder,
  Copy,
  History,
  X,
  Download,
  Braces,
  Pencil,
  ChevronRight,
} from 'lucide-react'
import { Btn } from './Panel.jsx'
import plate from '../examples/plate.json'
import hinge from '../examples/hinge.json'
import enclosure from '../examples/enclosure.json'
import vase from '../examples/vase.json'
import desk from '../examples/desk.json'
import a from './thumbs/plate.png'
import b from './thumbs/hinge.png'
import c from './thumbs/enclosure.png'
import d from './thumbs/vase.png'
import e from './thumbs/desk.png'
import listing from '../plugin/.codex-plugin/plugin.json'
const examples = [
  [plate, a],
  [hinge, b],
  [enclosure, c],
  [vase, d],
  [desk, e],
]
const formats = [
  ['step', 'STEP', 'Analytic CAD solids'],
  ['3mf', '3MF', 'Print mesh with colors'],
  ['stl', 'STL', 'Triangle mesh in mm'],
  ['json', 'Editable project', 'All parts and dimensions'],
]
export function Library({ state, run, upload, create }) {
  return (
    <div className="library">
      <div>
        <div className="row">
          <div>
            <h1>{listing.interface.displayName}</h1>
            <p>{listing.description}</p>
            <a className="form-credit" href="https://github.com/garazhdev/Form" target="_blank" rel="noreferrer">
              Form by @garazhdev
            </a>
          </div>
          <div className="group">
            <button onClick={upload}>
              <FileUp />
              Import
            </button>
            <button className="primary" onClick={create}>
              <Plus />
              New project
            </button>
          </div>
        </div>
        <h3>Examples</h3>
        <div className="examples">
          {examples.map(([doc, img]) => (
            <button key={doc.name} onClick={() => run({ action: 'create', doc })}>
              <div>
                <img alt="" src={img} />
              </div>
              <span>
                {doc.name}
                <ArrowUpRight />
              </span>
            </button>
          ))}
        </div>
        {!!state.projects.length && (
          <>
            <h3>Recent projects</h3>
            <div className="recents">
              {state.projects.map((i) => (
                <button key={i.project} onClick={() => run({ action: 'view', project: i.project })}>
                  <Box />
                  <span title={i.name}>{i.name}</span>
                  <small>
                    v{i.revision} · {new Date(i.modified).toLocaleDateString()}
                  </small>
                  <ChevronRight />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
export function Menu({ state, show, upload, run, create, home }) {
  const d = state.doc
  return (
    <div className="menu">
      <button onClick={home}>
        <Folder />
        All projects
      </button>
      <button onClick={create}>
        <Plus />
        New project
      </button>
      <button onClick={upload}>
        <FileUp />
        Import 3D file or project
      </button>
      {d && (
        <>
          <hr />
          <button onClick={() => show('rename')}>
            <Pencil />
            Rename
          </button>
          <button onClick={() => run({ action: 'create', doc: { ...d, name: d.name + ' copy' } })}>
            <Copy />
            Duplicate
          </button>
          <button onClick={() => show('history')}>
            <History />
            Version history
          </button>
          <button onClick={() => show('source')}>
            <Braces />
            Edit source
          </button>
        </>
      )}
      <hr />
      {state.projects.slice(0, 6).map((p) => (
        <button key={p.project} onClick={() => run({ action: 'view', project: p.project })}>
          <Box />
          <span>{p.name}</span>
        </button>
      ))}
    </div>
  )
}
const names = {
  add: 'Add geometry',
  new: 'New project',
  rename: 'Rename project',
  export: 'Export',
  source: 'Edit project source',
  history: 'Version history',
}
export function Modal({ kind, close, state, run, edit, selection, exportAs, history, bed, fail }) {
  const { doc } = state
  const meshOnly = doc?.parts.some(
    (p) => p.shape.op === 'mesh' && (!selection.length || selection.includes(p.id)),
  )
  const [format, setFormat] = useState(bed || meshOnly ? '3mf' : 'step')
  const [scope, choose] = useState(selection.length ? 'selected' : 'all')
  const [op, setOp] = useState('box')
  const [method, how] = useState('part')
  const [name, setName] = useState(kind === 'rename' ? doc.name : kind === 'new' ? 'Untitled project' : '')
  const dims =
    op === 'box'
      ? ['Width', 'Depth', 'Height', 'Corner radius']
      : op === 'sphere'
        ? ['Diameter']
        : ['Diameter', 'Height']
  const [raw, write] = useState(() => (kind === 'source' ? JSON.stringify(doc, null, 2) : ''))
  function save(e) {
    e.preventDefault()
    if (kind === 'new') return run({ action: 'create', doc: { version: 1, name, params: {}, parts: [] } })
    if (kind === 'rename') return edit({ name })
    if (kind === 'export')
      return exportAs(
        format,
        format === 'json' || scope === 'all' ? [] : selection,
        format === '3mf' ? bed : null,
      )
    if (kind === 'source') {
      try {
        return edit({ doc: JSON.parse(raw) })
      } catch (error) {
        return fail(error)
      }
    }
    if (kind === 'add') {
      const data = new FormData(e.currentTarget)
      const v = (k) => Number(data.get(k))
      const part = doc.parts.find((p) => p.id === selection[0])
      const shape = {
        op,
        at: ['X', 'Y', 'Z'].map(v),
        ...(op === 'box'
          ? { size: dims.slice(0, 3).map(v), radius: v('Corner radius') }
          : { diameter: v('Diameter'), ...(op === 'sphere' ? {} : { height: v('Height') }) }),
      }
      if (method !== 'part' && part)
        return edit({ parts: [{ ...part, shape: { op: method, children: [part.shape, shape] } }] })
      return edit({
        parts: [
          {
            id: 'part_' + crypto.randomUUID().slice(0, 8),
            name: name || op[0].toUpperCase() + op.slice(1),
            color: '#568bae',
            shape,
          },
        ],
      })
    }
  }
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        aria-modal="true"
        className={'dialog ' + kind}
        role="dialog"
        aria-label={names[kind]}
        onSubmit={save}
      >
        <div className="row">
          <h2>{names[kind]}</h2>
          <Btn type="button" title="Close" onClick={close}>
            <X />
          </Btn>
        </div>
        {(kind === 'rename' || kind === 'new' || (kind === 'add' && method === 'part')) && (
          <input
            aria-label="Name"
            maxLength="110"
            autoFocus
            required={kind !== 'add'}
            value={name}
            placeholder={kind === 'add' ? 'Part name' : 'Project name'}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
        )}
        {kind === 'source' && (
          <>
            <p>Edit the project JSON. Form checks the model before saving.</p>
            <textarea
              spellCheck={false}
              value={raw}
              onChange={(e) => write(e.target.value)}
              aria-label="Project JSON"
            />
          </>
        )}
        {kind === 'add' && (
          <>
            <div className="tabs">
              {['box', 'cylinder', 'sphere'].map((i) => (
                <button
                  type="button"
                  aria-pressed={i === op}
                  className={i === op ? 'active' : ''}
                  key={i}
                  onClick={() => setOp(i)}
                >
                  {i}
                </button>
              ))}
            </div>
            {selection.length === 1 && !meshOnly && (
              <select aria-label="Operation" value={method} onChange={(e) => how(e.target.value)}>
                <option value="part">New part</option>
                <option value="cut">Cut from selection</option>
                <option value="fuse">Join to selection</option>
                <option value="intersect">Intersect selection</option>
              </select>
            )}
            <p>
              {method === 'part'
                ? 'Dimensions and center in mm'
                : 'Dimensions and center in local part coordinates · mm'}
            </p>
            <div className="inputs" key={op}>
              {[...dims, 'X', 'Y', 'Z'].map((k, i) => (
                <label className={k === 'X' ? 'axis-start' : undefined} key={k}>
                  {k}
                  <input
                    name={k}
                    required
                    type="number"
                    step="any"
                    defaultValue={
                      i >= dims.length || k === 'Corner radius'
                        ? 0
                        : k === 'Diameter'
                          ? 10
                          : k === 'Height'
                            ? 12
                            : 30
                    }
                  />
                </label>
              ))}
            </div>
          </>
        )}
        {kind === 'history' && (
          <div className="versions">
            {!history ? (
              <p>Couldn’t load versions. Close and reopen history to retry.</p>
            ) : (
              !history.length && <p role="status">Loading versions…</p>
            )}
            {history?.map((v) => (
              <div className="row" key={v.revision}>
                <div>
                  <b>
                    v{v.revision} · {v.description}
                  </b>
                  <small>{new Date(v.modified).toLocaleString()}</small>
                </div>
                <button
                  type="button"
                  disabled={v.revision === state.revision}
                  onClick={() => run({ action: 'restore', target: v.revision })}
                >
                  {v.revision === state.revision ? 'Current' : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        )}
        {kind === 'export' && (
          <>
            {selection.length > 0 && format !== 'json' && (
              <select
                aria-label="Export scope"
                value={scope}
                onChange={(e) => {
                  choose(e.target.value)
                  if (format === 'step' && doc.parts.some((p) => p.shape.op === 'mesh')) setFormat('3mf')
                }}
              >
                <option value="selected">Selection ({selection.length})</option>
                <option value="all">All parts</option>
              </select>
            )}
            <div className="formats">
              {formats.map(([id, title, desc]) => (
                <button
                  aria-pressed={format === id}
                  className={format === id ? 'active' : ''}
                  disabled={
                    id === 'step' &&
                    doc.parts.some(
                      (p) => p.shape.op === 'mesh' && (scope === 'all' || selection.includes(p.id)),
                    )
                  }
                  onClick={() => setFormat(id)}
                  key={id}
                  type="button"
                >
                  <Check />
                  <span>{title}</span>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
            {doc.parts.some((p) => p.shape.op === 'mesh') && (
              <p>Imported meshes are triangulated. For STEP, select only CAD solids.</p>
            )}
            {format === 'stl' && doc.parts.length > 1 && (
              <p>STL uses assembled positions. Export touching parts separately or use the print bed.</p>
            )}
            {format === '3mf' && (
              <p>
                {bed
                  ? 'Arrange on the chosen bed.'
                  : 'Parts stay assembled. To separate them, choose a print bed in Build it.'}
              </p>
            )}
          </>
        )}
        {kind !== 'history' && (
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="primary">
              {kind === 'export' ? (
                <>
                  <Download />
                  Download
                </>
              ) : kind === 'new' ? (
                'Create project'
              ) : kind === 'add' ? (
                'Apply'
              ) : (
                'Save'
              )}
            </button>
          </footer>
        )}
      </form>
    </div>
  )
}
