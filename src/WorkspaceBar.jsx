import { useState, useEffect, useRef } from 'react'
import {
  Box,
  Pointer,
  Wrench,
  Plus,
  Maximize2,
  Minimize2,
  Ellipsis,
  X,
  Download,
  Layers,
  Paperclip,
  LoaderCircle,
  CircleAlert,
  MessageCircle,
  ChevronDown,
  Undo2,
  Redo2,
  Folder,
  FileUp,
  ScanLine,
  History,
  Copy,
  Check,
} from 'lucide-react'
import { Btn } from './Panel.jsx'
import { ViewTabs } from './Views.jsx'
import { embedded } from './bridge.js'

const modes = [
  ['design', Box, 'Editor'],
  ['check', Pointer, 'Try it'],
  ['build', Wrench, 'Build it'],
]
export function WorkspaceBar({
  state,
  draft,
  attachment,
  tabs,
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
  views,
  manage,
  parts,
}) {
  const [popover, drop] = useState(null)
  const { project, projects, revision, doc } = state
  const row = useRef(null)
  const entries = tabs.map((id) => projects.find((p) => p.project === id)).filter(Boolean)
  useEffect(() => {
    drop(null)
    if (!row.current) return
    const active = row.current.querySelector('[aria-selected="true"]')
    const observer = new ResizeObserver(() =>
      active?.parentElement.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
    )
    observer.observe(row.current)
    return () => observer.disconnect()
  }, [project, focus])
  useEffect(() => {
    if (!popover) return
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return
      if (!e.target.closest('.bar-actions') || e.key === 'Escape') {
        if (e.key === 'Escape') document.querySelector('.workbar button[aria-expanded=true]')?.focus()
        drop(null)
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [popover])
  const toggle = (value) => drop((old) => (old === value ? null : value))
  const hide = (fn) => () => {
    drop(null)
    fn()
  }
  return (
    <header
      className={
        'workbar' + (entries.length > 1 || views.length ? ' stacked' : '') + (focus ? ' focused' : '')
      }
    >
      {!focus && (
        <div className="projects-line">
          <div
            className="projects-row"
            onWheel={(e) => {
              if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY
            }}
            ref={row}
            role="tablist"
            aria-label="Open projects"
          >
            {entries.map((p) => (
              <div className={'project-tab' + (p.project === project ? ' current' : '')} key={p.project}>
                <button
                  className="project"
                  title={p.name}
                  role="tab"
                  onKeyDown={(e) => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
                    e.preventDefault()
                    const list = [...row.current.querySelectorAll('[role=tab]')]
                    const index = list.indexOf(e.currentTarget)
                    const next =
                      e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? list.length - 1
                          : (index + list.length + (e.key === 'ArrowLeft' ? -1 : 1)) % list.length
                    list[next].focus()
                  }}
                  aria-selected={p.project === project}
                  onClick={() => {
                    if (p.project !== project) run({ action: 'view', project: p.project })
                  }}
                >
                  <Layers />
                  <span>{p.name}</span>
                </button>
                {p.project === project && (
                  <Btn title="Projects" onClick={() => show('menu')}>
                    <Ellipsis />
                  </Btn>
                )}
                <Btn title={'Close ' + p.name} className="tab-close" onClick={() => closeTab(p.project)}>
                  <X />
                </Btn>
              </div>
            ))}
          </div>
          <Btn title="Open or create project" onClick={home}>
            <Plus />
          </Btn>
          <Btn title="Focus workspace" onClick={() => setFocus(true)}>
            <Maximize2 />
          </Btn>
        </div>
      )}
      <div className="modes-line">
        <nav aria-label="Workspace mode">
          {modes.map(([id, Icon, title]) => (
            <button
              key={id}
              aria-label={title}
              disabled={id !== 'design' && !doc.parts.length}
              aria-pressed={mode === id}
              title={title}
              onClick={hide(() => changeMode(id))}
            >
              <Icon />
              <span>{title}</span>
            </button>
          ))}
          {!!views.length && <ViewTabs {...{ views, parts, mode, changeMode, manage }} />}
          <div className="bar-actions">
            <Btn title="New view" aria-expanded={popover === 'more'} onClick={() => toggle('more')}>
              <Plus />
            </Btn>
            {popover === 'more' && (
              <div className="float-menu views-more">
                <button
                  disabled={!parts.length}
                  onClick={hide(() => manage('new', { type: 'load', name: 'Load estimate' }))}
                >
                  <ScanLine />
                  Load estimate
                </button>
                <button
                  disabled={parts.length < 2}
                  onClick={hide(() => manage('new', { type: 'exploded', name: 'Exploded view' }))}
                >
                  <Box />
                  Exploded view
                </button>
                <button
                  disabled={!parts.length}
                  onClick={hide(() => manage('new', { type: 'scene', name: 'In use' }))}
                >
                  <Pointer />
                  Try it view
                </button>
                <hr />
                <button onClick={hide(add)}>
                  <Box />
                  Add shape
                </button>
                <button disabled={!doc.parts.length} onClick={hide(onInspect)}>
                  <ScanLine />
                  Inspect fit
                </button>
                <button disabled={!doc.parts.length} onClick={hide(requestReview)}>
                  <Check /> Review build plan
                </button>
                <button
                  className="compact-history"
                  disabled={!state.canUndo}
                  onClick={hide(() => run({ action: 'undo' }))}
                >
                  <Undo2 />
                  Undo
                </button>
                <button
                  className="compact-history"
                  disabled={!state.canRedo}
                  onClick={hide(() => run({ action: 'redo' }))}
                >
                  <Redo2 />
                  Redo
                </button>
                <button onClick={hide(upload)}>
                  <FileUp />
                  Import
                </button>
                <button onClick={hide(home)}>
                  <Folder />
                  All projects
                </button>
              </div>
            )}
          </div>
        </nav>
        <div className="bar-actions right-actions">
          <div className="history-tools">
            <Btn
              title="Undo · Ctrl+Z"
              aria-label="Undo"
              aria-keyshortcuts="Control+Z Meta+Z"
              disabled={!state.canUndo}
              onClick={hide(() => run({ action: 'undo' }))}
            >
              <Undo2 />
            </Btn>
            <Btn
              title="Redo · Ctrl+Y"
              aria-label="Redo"
              aria-keyshortcuts="Control+Y Meta+Shift+Z"
              disabled={!state.canRedo}
              onClick={hide(() => run({ action: 'redo' }))}
            >
              <Redo2 />
            </Btn>
          </div>
          <Btn title="Version history" className="revision" onClick={hide(() => show('history'))}>
            <History />v{revision}
          </Btn>
          <i />
          <Btn
            aria-label="Request a change"
            title={
              !draft
                ? 'Request a change'
                : attachment === 'pending'
                  ? 'Attaching request…'
                  : attachment === 'failed'
                    ? 'Attachment failed. Open to retry'
                    : 'Request attached. Edit or clear it.'
            }
            className={draft ? 'active' : ''}
            onClick={hide(requestChange)}
          >
            {!draft ? (
              <MessageCircle />
            ) : attachment === 'failed' ? (
              <CircleAlert />
            ) : attachment === 'pending' ? (
              <LoaderCircle />
            ) : (
              <Paperclip />
            )}
          </Btn>
          <Btn
            title="Project actions"
            aria-expanded={popover === 'actions'}
            className="caret"
            onClick={() => toggle('actions')}
          >
            <ChevronDown />
          </Btn>
          {popover === 'actions' && (
            <div className="float-menu">
              <button onClick={hide(() => show('history'))}>
                <History />
                Version history
              </button>
              <button onClick={hide(() => show('menu'))}>
                <Ellipsis />
                Project menu
              </button>
              <button onClick={hide(() => show('source'))}>
                <Box />
                Edit source
              </button>
            </div>
          )}
          <button
            className="share"
            aria-label="Share"
            title="Export or duplicate a local copy"
            aria-expanded={popover === 'share'}
            disabled={!doc.parts.length}
            onClick={() => toggle('share')}
          >
            <Download />
            <span>Share</span>
          </button>
          {popover === 'share' && (
            <div className="float-menu">
              <button onClick={hide(() => show('export'))}>
                <Download />
                Export
              </button>
              <button
                onClick={hide(() => run({ action: 'create', doc: { ...doc, name: doc.name + ' copy' } }))}
              >
                <Copy />
                Duplicate project
              </button>
              <small>Exports stay on your computer.</small>
            </div>
          )}
          {focus && (
            <Btn title="Restore project tabs" onClick={() => setFocus(false)}>
              <Minimize2 />
            </Btn>
          )}
        </div>
      </div>
    </header>
  )
}

export function ChangeBox({ state, selection, feature, close, attach, draft }) {
  const [value, set] = useState(draft || '')
  const [copied, confirm] = useState(false)
  const [manual, setManual] = useState('')
  const input = useRef()
  const targets =
    state.doc.parts
      .filter((p) => selection.includes(p.id))
      .map((p) => p.name)
      .join(', ') || state.name
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        className="dialog change-box"
        role="dialog"
        aria-modal="true"
        aria-label="Change"
        onSubmit={async (e) => {
          e.preventDefault()
          if (manual) {
            input.current.select()
            return
          }
          if (!value.trim()) return
          if (embedded) {
            attach(value.trim())
            close()
            return
          }
          const text =
            'In Form, edit ' +
            state.name +
            ' (' +
            state.project +
            ', revision ' +
            state.revision +
            '), ' +
            targets +
            (selection.length ? ' [parts ' + selection.join(', ') + ']' : '') +
            (feature != null ? ' /shape' + feature : '') +
            '. ' +
            value.trim()
          try {
            await navigator.clipboard.writeText(text)
            confirm(true)
          } catch {
            setManual(text)
          }
        }}
      >
        <div className="row">
          <h2>Request a change</h2>
          <Btn type="button" title="Close" onClick={close}>
            <X />
          </Btn>
        </div>
        <div className="target">
          <Layers />
          <span title={targets}>
            {targets}
            {feature != null ? ' · Selected feature' : ''}
          </span>
          <small>v{state.revision}</small>
        </div>
        <textarea
          ref={input}
          placeholder="What would you like to change?"
          readOnly={!!manual}
          aria-label="Change request"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.currentTarget.form.requestSubmit()
          }}
          autoFocus
          maxLength={1800}
          value={manual || value}
          onChange={(e) => {
            set(e.target.value)
            confirm(false)
          }}
        />
        <p>
          {manual
            ? 'Clipboard unavailable. Select and copy the instruction above.'
            : embedded
              ? 'Attach the request, then send your message in Codex.'
              : 'Copy the instruction and paste it into Codex.'}
        </p>
        <footer>
          {draft && (
            <button
              type="button"
              onClick={() => {
                attach('')
                close()
              }}
            >
              Clear request
            </button>
          )}
          {manual && (
            <button type="button" onClick={() => setManual('')}>
              Edit request
            </button>
          )}
          <button type="submit" className="primary" disabled={!value.trim()}>
            {manual ? (
              'Select instruction'
            ) : embedded ? (
              'Attach to Codex'
            ) : copied ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              'Copy instruction'
            )}
          </button>
        </footer>
      </form>
    </div>
  )
}
