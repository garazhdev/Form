import './tokens.css'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Box, Plus, Check, X, LoaderCircle } from 'lucide-react'
import { WorkspaceBar, ChangeBox } from './WorkspaceBar.jsx'
import Entryway from './bench/Entryway.jsx'
import { benchFit } from './bench/fit.js'
import { section } from './stress/beam.js'
import StressView from './StressView.jsx'
import { ViewDialog } from './Views.jsx'
import TryScene from './TryScene.jsx'
import BuildView from './BuildView.jsx'
import { outlineSvg } from './profile.js'
import { featureFaces } from './features.js'
import Viewport from './Viewport.jsx'
import Panel, { Btn, joint, size, fmt } from './Panel.jsx'
import { Library, Menu, Modal } from './Projects.jsx'
import { call, connect, download, embedded, publish } from './bridge.js'
import { arrange } from './bed.js'
import './style.css'
import './workspace.css'

const empty = { project: null, projects: [], parts: [] }
const mime = { step: 'model/step', stl: 'model/stl', '3mf': 'model/3mf', json: 'application/json' }
function App() {
  const [state, setState] = useState(empty),
    [ready, loaded] = useState(false)
  const [theme, setTheme] = useState('light'),
    [mode, selectMode] = useState('design')
  const [busy, loading] = useState('Opening workspace'),
    [error, setError] = useState(''),
    [notice, tell] = useState('')
  const [selection, select] = useState([]),
    [hidden, setHidden] = useState([]),
    [feature, setFeature] = useState(null)
  const [surface, setSurface] = useState(null)
  const [bottomInset, setBottomInset] = useState(0)
  const [modal, setModal] = useState(null),
    [panel, setPanel] = useState(false)
  const [, refreshStyle] = useState(0)
  const [inspectorWidth, resizeInspector] = useState(340)
  const [tabs, openTabs] = useState([])
  const [methods, chooseMethod] = useState({})
  const [focus, setFocus] = useState(false)
  const [units, onUnits] = useState('engineering')
  const [featurePaths, setPaths] = useState([])
  const [editPart, setEditPart] = useState(null)
  const [attempt, retryAttachment] = useState(0)
  const [attachment, setAttachment] = useState(null)
  const [draft, attach] = useState('')
  const [inspect, showInspect] = useState(false)
  const [explode, setExplode] = useState(0),
    [bed, setBed] = useState(null),
    [check, checked] = useState(null),
    [pose, preview] = useState(null)
  const [history, versions] = useState([])
  const file = useRef(),
    live = useRef({}),
    lock = useRef(false)
  const { doc, project, revision } = state
  const parts = useMemo(() => state.parts.map((m, i) => ({ ...doc.parts[i], ...m })), [state])
  const [viewAction, configure] = useState(null)
  const fit = useMemo(() => doc && benchFit(doc, parts), [doc, parts])
  const views = useMemo(() => {
    if (doc?.views) return doc.views
    if (!fit) return []
    const candidates = [
      [fit.seatId, 'Seat under load'],
      [fit.shelfId, 'Stepping on shelf'],
    ]
    return candidates
      .filter(([id]) => id && section(parts.find((p) => p.id === id)))
      .map(([part, name], i) => ({ id: 'bench_load_' + i, type: 'load', part, name }))
  }, [fit, doc, parts])
  const current = views.find((v) => v.id === mode)
  useEffect(() => {
    if (!current && !['design', 'check', 'build'].includes(mode)) selectMode('design')
  }, [current, mode])
  const highlights = useMemo(
    () =>
      featureFaces(
        parts.find((p) => p.id === selection[0]),
        featurePaths,
        doc?.params,
      ),
    [parts, selection, featurePaths, doc],
  )
  const arrangement = useMemo(() => {
    if (!bed || mode !== 'build') return { parts }
    try {
      return { parts: arrange(parts, bed) }
    } catch (e) {
      return { parts, error: e.message }
    }
  }, [parts, bed, mode])
  const j = doc && joint(doc)
  const motion =
    j && pose != null && mode === 'check'
      ? { id: j.id, axis: j.axis, origin: j.origin, degrees: pose - j.value }
      : null
  const fail = (e) => {
    setError(e.message || String(e))
    tell('')
  }
  function clearFeature() {
    setFeature(null)
    setPaths([])
    setSurface(null)
    setEditPart(null)
  }
  function changePanel(value) {
    setPanel(value)
    if (!value) clearFeature()
  }
  function reset() {
    setExplode(0)
    setBed(null)
    preview(null)
    checked(null)
    setHidden([])
    changePanel(false)
    showInspect(false)
    attach('')
  }
  function changeMode(next) {
    tell('')
    if (mode === next) return
    selectMode(next)
    reset()
    if (views.some((v) => v.id === next && v.type === 'exploded')) setExplode(0.65)
    select([])
  }
  function setSelection(ids, face = null) {
    clearFeature()
    setSurface(face)
    select(ids)
    checked(null)
    attach('')
  }
  function apply(next) {
    setSurface(null)
    if (!next.parts.length) selectMode('design')
    const old = live.current
    if (next.project !== old.project) {
      reset()
      select([])
      selectMode('design')
      if (next.project) openTabs((t) => (t.includes(next.project) ? t : [...t, next.project]))
      else setFocus(false)
    } else {
      const keep = (id) => next.parts.some((p) => p.id === id)
      if (!old.selection?.every(keep)) clearFeature()
      select((ids) => ids.filter(keep))
      setHidden((ids) => ids.filter(keep))
      checked(null)
      preview(null)
      attach('')
    }
    live.current = { ...old, project: next.project, revision: next.revision }
    setState(next)
    setModal(null)
    loaded(true)
  }
  async function task(label, fn) {
    if (lock.current) return
    lock.current = true
    loading(label)
    setError('')
    tell('')
    try {
      await fn()
    } catch (e) {
      if (e.message === 'Evaluation cancelled.') tell('Cancelled. No changes saved.')
      else fail(e)
    } finally {
      loading('')
      lock.current = false
      loaded(true)
    }
  }
  function run(request) {
    const labels = {
      view: 'Opening project',
      import: 'Importing model',
      undo: 'Undoing change',
      redo: 'Redoing change',
      restore: 'Restoring version',
      create: 'Creating project',
    }
    return task(labels[request.action] || 'Evaluating geometry', async () => {
      const next = await call({ project, revision, ...request })
      apply(next)
    })
  }
  const edit = (patch) => run({ action: 'edit', ...patch })
  function show(value) {
    setError('')
    if (value && !modal) opener.current = document.activeElement
    setModal(value)
    if (value === 'history') {
      versions([])
      call({ action: 'history', project })
        .then((r) => versions(r.versions))
        .catch((e) => {
          versions(null)
          fail(e)
        })
    }
  }
  async function refresh() {
    const prev = live.current
    if (!prev.ready || lock.current || document.hidden || prev.modal) return
    try {
      const s = await call({ action: 'status', project: prev.project })
      if (
        lock.current ||
        live.current !== prev ||
        !s.project ||
        (s.project === prev.project && s.revision === prev.revision)
      )
        return
      if (!prev.project && s.project === prev.libraryOrigin) return
      const next = await call({ action: 'view', project: s.project })
      if (!lock.current && live.current === prev) {
        apply(next)
        tell('Updated to v' + next.revision + ' · ' + next.name)
      }
    } catch (e) {
      fail(e)
    }
  }
  async function presence(visible) {
    if (!embedded) return
    const v = live.current
    await call({
      action: 'presence',
      project: v.project,
      selection: v.selection,
      revision: v.revision,
      surface: v.surface,
      feature: v.feature === null ? null : '/shape' + v.feature,
      visible: visible && !document.hidden,
    })
  }
  live.current = { ...live.current, project, revision, selection, surface, feature, ready, modal, draft }
  useEffect(() => {
    connect({
      onTheme: setTheme,
      onStyles: () => refreshStyle((v) => v + 1),
      onInsets: ({ bottom }) => setBottomInset(bottom),
      onError: fail,
      onContext: (request, success) => {
        if (!request || request !== live.current.draft) return
        setAttachment(success ? 'attached' : 'failed')
        if (success) tell('Request attached. Send your message in Codex.')
      },
      onRefresh: refresh,
      onTeardown: () => presence(false),
    })
      .then(() => run({ action: 'view' }))
      .catch((e) => {
        fail(e)
        loading('')
        loaded(true)
      })
    const poll = setInterval(refresh, 1600)
    const stamp = () => presence(true).catch(fail)
    const heartbeat = setInterval(stamp, 9000)
    document.addEventListener('visibilitychange', stamp)
    return () => {
      clearInterval(heartbeat)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', stamp)
    }
  }, [])
  useEffect(() => {
    if (!ready || !embedded) return
    presence(true).catch(fail)
    publish(
      project
        ? {
            project,
            revision,
            name: doc.name,
            selection,
            surface,
            feature: feature === null ? null : '/shape' + feature,
            mode,
            view: current,
            hidden,
            features: featurePaths.map((path) => '/shape' + path),
            requestedChange: draft || undefined,
            parameters: Object.keys(doc.params),
            parts: parts.map((p) => ({ id: p.id, name: p.name })),
          }
        : { name: 'Form', action: 'Create a new project with builds_change create.' },
    ).catch(fail)
  }, [project, revision, selection, feature, featurePaths, surface, mode, hidden, ready, draft, attempt])
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => tell(''), 3400)
      return () => clearTimeout(timer)
    }
  }, [notice])
  useEffect(() => {
    const key = (e) => {
      if (e.defaultPrevented || e.isComposing) return
      if (e.key === 'Escape' && document.querySelector('.float-menu,:popover-open')) return
      if (busy) {
        if (e.key === 'Tab') {
          e.preventDefault()
          document.querySelector('.wait button')?.focus()
        }
        return
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const menu =
          e.target.closest('.menu,.float-menu,.vp-list,[role=menu]') ||
          (e.target.matches('button[aria-expanded=true]') &&
            e.target.parentElement.querySelector('.float-menu,.vp-list'))
        if (menu) {
          const choices = [...menu.querySelectorAll('button:enabled')].filter(
            (el) => el.getClientRects().length,
          )
          const i = choices.indexOf(document.activeElement)
          const index =
            e.key === 'Home'
              ? 0
              : e.key === 'End' || (e.key === 'ArrowUp' && i === -1)
                ? choices.length - 1
                : (i + (e.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length
          e.preventDefault()
          choices[index]?.focus()
          return
        }
      }
      if (e.key === 'Tab' && modal) {
        const items = [
          ...document.querySelectorAll(
            '.dialog :is(input,textarea,select,button):enabled,.menu button:enabled',
          ),
        ].filter((el) => el.getClientRects().length)
        if (
          items.length &&
          (!items.includes(document.activeElement) ||
            document.activeElement === items[e.shiftKey ? 0 : items.length - 1])
        ) {
          e.preventDefault()
          items[e.shiftKey ? items.length - 1 : 0].focus()
        }
      }
      if (e.key === 'Escape') {
        if (error) setError('')
        else if (modal) setModal(null)
        else if (panel && !selection.length) changePanel(false)
        else if (focus && !selection.length) setFocus(false)
        else setSelection([])
        return
      }
      if (
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
        modal ||
        !project ||
        document.querySelector('.float-menu,.vp-pop,:popover-open')
      )
        return
      if (e.ctrlKey || e.metaKey) {
        if (['z', 'y'].includes(e.key.toLowerCase())) {
          e.preventDefault()
          const redo = e.shiftKey || e.key.toLowerCase() === 'y'
          if (redo ? state.canRedo : state.canUndo) run({ action: redo ? 'redo' : 'undo' })
        }
      } else if (e.key === 'Delete' && selection.length && mode === 'design' && feature == null)
        edit({ remove: selection })
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const opener = useRef()
  React.useLayoutEffect(() => {
    if (!modal) {
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true })
      opener.current = null
      return
    }
    const layer = document.querySelector('.dialog,.menu')
    if (!layer?.contains(document.activeElement))
      layer?.querySelector('input,textarea,select,button:not(:disabled)')?.focus()
  }, [modal])
  function upload() {
    setModal(null)
    file.current.click()
  }
  async function importFile(f) {
    if (!f || busy) return
    try {
      if (f.size > 11500000) throw Error('Import a project under 11 MB or STEP up to 8 MiB.')
      let doc
      if (/\.(st(e)?p|stl|obj|3mf)$/i.test(f.name)) {
        const name = f.name.replace(/\.[^.]+$/, '')
        const url = await new Promise((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result)
          r.onerror = reject
          r.readAsDataURL(f)
        })
        const type = f.name.split('.').at(-1).toLowerCase()
        if (['stl', 'obj', '3mf'].includes(type))
          return run({ action: 'import', importMesh: { type, name, base64: url.split(',')[1] } })
        doc = {
          name,
          version: 1,
          params: {},
          parts: [
            { id: 'imported', name, color: '#669391', shape: { op: 'step', base64: url.split(',')[1] } },
          ],
        }
      } else doc = JSON.parse(await f.text())
      run({ action: 'import', doc })
    } catch (e) {
      fail(e)
    }
  }
  function exportAs(format, selection = [], bed) {
    return task('Preparing ' + format.toUpperCase(), async () => {
      if (format === 'svg') {
        await download(doc.name + '.svg', new Blob([outlineSvg(parts[0])], { type: 'image/svg+xml' }))
        tell('Prepared midplane outline in mm')
        return
      }
      const data = await call({ action: 'export', project, revision, format, selection, bed })
      await download(
        data.name,
        new Blob([Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0))], { type: mime[format] }),
      )
      setModal(null)
      tell('Prepared ' + data.name)
    })
  }
  function runCheck() {
    return task('Checking solid intersections', async () => {
      const result = await call({
        action: 'check',
        project,
        revision,
        selection: selection.length > 1 ? selection : [],
        params: motion ? { [j.key]: pose } : undefined,
      })
      checked(result.interferences)
    })
  }
  function move(id, delta) {
    const p = doc.parts.find((p) => p.id === id)
    const move = (p.move ?? [0, 0, 0]).map((v, i) => {
      const d = +delta[i].toFixed(4)
      return !d ? v : typeof v === 'string' ? '(' + v + ')+' + d : +(v + d).toFixed(4)
    })
    edit({ parts: [{ ...p, move }] })
  }
  function home() {
    call({ action: 'list' })
      .then((data) => {
        live.current.libraryOrigin = data.active
        apply({ ...empty, projects: data.projects })
      })
      .catch(fail)
  }
  function closeTab(id) {
    const rest = tabs.filter((i) => i !== id)
    openTabs(rest)
    if (id === project) {
      const target = rest[Math.min(tabs.indexOf(id), rest.length - 1)]
      if (target) run({ action: 'view', project: target })
      else home()
    }
  }
  const requestChange = () => show('change')
  const requestReview = () => show('review')
  const add = () => {
    changeMode('design')
    show('add')
  }
  const duplicate = () =>
    edit({
      parts: doc.parts
        .filter((p) => selection.includes(p.id))
        .map((p) => ({
          ...p,
          name: p.name + ' copy',
          id: 'copy_' + crypto.randomUUID().slice(0, 8),
          move: (p.move ?? [0, 0, 0]).map((v, i) =>
            i ? v : '(' + v + ')+' + (size(parts.find((q) => q.id === p.id))[0] + 4).toFixed(4),
          ),
        })),
    })
  const onInspect = () => {
    changeMode('check')
    showInspect(true)
  }
  function manage(action, view) {
    if (action === 'new' || action === 'duplicate')
      view = {
        ...view,
        id: 'view_' + crypto.randomUUID().slice(0, 10),
        name: view.name + (action === 'duplicate' ? ' copy' : ''),
        part:
          view.part ??
          (view.type === 'load' ? parts.find((p) => p.id === selection[0] && section(p))?.id : undefined),
      }
    configure({ action, view })
    show('view')
  }
  function saveView(view, action = 'rename') {
    const list =
      action === 'remove'
        ? views.filter((v) => v.id !== view.id)
        : views.some((v) => v.id === view.id)
          ? views.map((v) => (v.id === view.id ? view : v))
          : [...views, view]
    task('Saving views', async () => {
      const next = await call({ action: 'edit', views: list, project, revision })
      apply(next)
      if (action === 'remove') changeMode('design')
      else if (mode !== view.id) {
        reset()
        select([])
        selectMode(view.id)
        if (view.type === 'exploded') setExplode(0.65)
      }
    })
  }
  const options = { state, run, upload, create: () => show('new'), show, home }
  return (
    <main
      style={{ '--inspector-size': inspectorWidth + 'px' }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!modal && !busy) importFile(e.dataTransfer.files[0])
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        accept=".step,.stp,.json,.obj,.3mf,.stl"
        onChange={(e) => {
          importFile(e.target.files[0])
          e.target.value = ''
        }}
      />
      {doc && (
        <>
          <WorkspaceBar
            {...{
              state,
              tabs,
              draft,
              attachment,
              views,
              manage,
              parts,
              closeTab,
              mode,
              changeMode,
              show,
              run,
              home,
              upload,
              focus,
              setFocus,
              requestChange,
              onInspect,
              requestReview,
              add,
            }}
          />
          <div className={'workspace mode-' + mode} key={project}>
            {(mode === 'design' || current?.type === 'exploded') && (
              <>
                <div className="scene">
                  <Viewport
                    {...{
                      project,
                      feature,
                      surface,
                      parts,
                      selection,
                      hidden,
                      mode,
                      explode,
                      theme,
                      bottomInset,
                      panel,
                      units,
                      onUnits,
                      highlights,
                    }}
                    onSelect={setSelection}
                    onPanel={changePanel}
                    onMove={move}
                    onExplode={setExplode}
                    onChangeRequest={requestChange}
                    onEdit={() => {
                      if (selection.length === 1) {
                        setEditPart(selection[0])
                        setPanel(true)
                      } else add()
                    }}
                    onShowAll={() => setHidden([])}
                    onHide={() => {
                      setHidden([...new Set([...hidden, ...selection])])
                      setSelection([])
                    }}
                    onIsolate={() =>
                      setHidden(parts.filter((p) => !selection.includes(p.id)).map((p) => p.id))
                    }
                    onDelete={() => edit({ remove: selection })}
                    onDuplicate={duplicate}
                    onExport={() => show('export')}
                    onCapture={(blob) => download(doc.name + '.png', blob).catch(fail)}
                  />
                  {!parts.length && (
                    <div className="starter">
                      <Box />
                      <h2>Start a model</h2>
                      <p>
                        {embedded
                          ? 'Describe your design in the Codex composer.'
                          : 'Add a shape or import an existing model.'}
                      </p>
                      <div className="group">
                        <button className="primary" onClick={add}>
                          <Plus />
                          Add shape
                        </button>
                        <button onClick={upload}>Import</button>
                      </div>
                    </div>
                  )}
                </div>
                {panel && (
                  <div className="floating-parts">
                    <div
                      className="inspector-resize"
                      role="separator"
                      aria-label="Resize parts panel"
                      aria-orientation="vertical"
                      aria-valuemin={290}
                      aria-valuemax={460}
                      aria-valuenow={inspectorWidth}
                      tabIndex={0}
                      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                      onPointerMove={(e) => {
                        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                        const right = e.currentTarget.parentElement.getBoundingClientRect().right
                        resizeInspector(Math.max(290, Math.min(460, Math.round(right - e.clientX))))
                      }}
                      onDoubleClick={() => resizeInspector(340)}
                      onKeyDown={(e) => {
                        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
                        e.preventDefault()
                        resizeInspector((w) =>
                          Math.max(290, Math.min(460, w + (e.key === 'ArrowLeft' ? 10 : -10))),
                        )
                      }}
                    />
                    <aside aria-label="Parts inspector">
                      <Panel
                        onEdited={() => setEditPart(null)}
                        {...{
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
                          units,
                          onUnits,
                          editPart,
                        }}
                        onChangeRequest={requestChange}
                        onClose={() => changePanel(false)}
                        setFeature={(path, paths) => {
                          setSurface(null)
                          setFeature(path)
                          setPaths(paths ?? (path === null ? [] : [path]))
                          attach('')
                        }}
                      />
                    </aside>
                  </div>
                )}
              </>
            )}
            {current?.type === 'load' && (
              <StressView
                key={current.id}
                {...{ parts, theme, bottomInset, units }}
                view={current}
                onSave={(patch) => saveView({ ...current, ...patch })}
                onChangeRequest={requestChange}
              />
            )}
            {(mode === 'check' || current?.type === 'scene') && fit && (
              <Entryway {...{ parts, fit, bottomInset }} onChangeRequest={requestChange} />
            )}
            {(mode === 'check' || current?.type === 'scene') && (!fit || inspect) && (
              <>
                {!fit && <TryScene {...{ parts, doc, theme, motion }} onChangeRequest={requestChange} />}
                {(parts.length > 1 || inspect) && (
                  <div className="fit-card">
                    <button aria-expanded={inspect} onClick={() => showInspect(!inspect)}>
                      {j ? 'Joint & fit' : 'Inspect fit'}
                    </button>
                    {inspect && (
                      <div>
                        {j && (
                          <>
                            <div className="row">
                              {j.label || 'Joint angle'}
                              <b>{pose ?? j.value}°</b>
                            </div>
                            <input
                              aria-label="Joint preview"
                              type="range"
                              min={j.min ?? -180}
                              max={j.max ?? 180}
                              value={pose ?? j.value}
                              onChange={(e) => {
                                checked(null)
                                preview(+e.target.value)
                              }}
                            />
                            <button
                              className="wide"
                              disabled={pose === null}
                              onClick={() => edit({ params: { [j.key]: pose } })}
                            >
                              Apply angle
                            </button>
                          </>
                        )}
                        {parts.length > 1 && (
                          <button
                            className="wide primary"
                            disabled={parts.length > 12 || parts.some((p) => p.meshOnly)}
                            onClick={runCheck}
                          >
                            Check fit
                          </button>
                        )}
                        {check && (
                          <div className="result">
                            {check.length ? (
                              check.map((hit) => (
                                <p key={hit.a + hit.b}>
                                  {hit.a} + {hit.b} · {fmt(hit.volume)} mm³
                                </p>
                              ))
                            ) : (
                              <span className="success">
                                <Check />
                                No overlapping solids
                              </span>
                            )}
                          </div>
                        )}
                        <p>
                          {parts.length > 12
                            ? 'Check up to 12 solids at once using Codex and selected part IDs.'
                            : parts.some((p) => p.meshOnly)
                              ? 'This check requires CAD solids.'
                              : parts.length < 2
                                ? 'Add another solid to check overlap.'
                                : 'Checks solid overlap at this pose only.'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            {mode === 'build' && (
              <BuildView
                key={revision}
                method={methods[project]}
                setMethod={(id) => chooseMethod((m) => ({ ...m, [project]: id }))}
                {...{
                  doc,
                  parts,
                  theme,
                  exportAs,
                  requestChange,
                  bed,
                  setBed,
                  arrangement,
                  bottomInset,
                  units,
                }}
              />
            )}
          </div>
        </>
      )}
      {!doc && ready && <Library {...options} />}
      {modal === 'view' && viewAction ? (
        <ViewDialog
          {...viewAction}
          parts={parts}
          close={() => show(null)}
          commit={(view) => saveView(view, viewAction.action)}
        />
      ) : modal === 'change' || modal === 'review' ? (
        <ChangeBox
          {...{ state, selection, feature }}
          draft={
            modal === 'review'
              ? 'Review the current model, part list, joints and build steps together. Check for interference and stale dimensions. Flag assumptions and concerns before revising the design or build plan, then summarize what changed.'
              : draft
          }
          close={() => show(null)}
          attach={(text) => {
            attach(text)
            setAttachment(text ? 'pending' : null)
            if (!text) tell('Request cleared')
            else if (text === draft) retryAttachment((n) => n + 1)
          }}
        />
      ) : modal === 'menu' ? (
        <>
          <div className="outside" onClick={() => show(null)} />
          <Menu {...options} />
        </>
      ) : (
        modal && (
          <Modal
            kind={modal}
            close={() => show(null)}
            {...{ state, run, edit, selection, exportAs, history, fail }}
            bed={mode === 'build' ? bed : null}
          />
        )
      )}
      {busy && (
        <div className="wait">
          <div role="status">
            <LoaderCircle />
            {busy}
            {ready && <button onClick={() => call({ action: 'cancel' }).catch(fail)}>Cancel</button>}
          </div>
        </div>
      )}
      {(error || notice) && (
        <div className={'toast ' + (error ? 'error' : '')} role={error ? 'alert' : 'status'}>
          {!error && <Check />}
          <span>{error || notice}</span>
          <Btn
            title="Dismiss"
            onClick={() => {
              setError('')
              tell('')
            }}
          >
            <X />
          </Btn>
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
