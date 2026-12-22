import { useRef, useState, useLayoutEffect } from 'react'
import { Ellipsis, Copy, Pencil, Trash2, X, Activity, Layers } from 'lucide-react'
import { Btn } from './Panel.jsx'
import { estimate, section } from './stress/beam.js'
import './views.css'

function Preview({ view, parts }) {
  const canvas = useRef()
  const part = parts.find((p) => p.id === view.part)
  const result = view.type === 'load' ? estimate(part, view) : null
  useLayoutEffect(() => {
    const ctx = canvas.current.getContext('2d')
    const project = (x, y, z) => [x * 0.82 + y * 0.57, x * 0.29 - y * 0.41 - z * 0.86]
    const min = [Infinity, Infinity],
      max = [-Infinity, -Infinity]
    const frames = parts.map((p) => {
      const [lo, hi] = p.bounds
      const corners = Array.from({ length: 8 }, (_, i) =>
        project(...lo.map((a, k) => (i & (1 << k) ? hi[k] : a))),
      )
      corners.forEach((c) =>
        c.forEach((v, i) => {
          min[i] = Math.min(v, min[i])
          max[i] = Math.max(v, max[i])
        }),
      )
      return { p, corners }
    })
    const scale = Math.min(472 / (max[0] - min[0]), 266 / (max[1] - min[1]))
    const px = (p, i) => (i === 0 ? 260 : 151) + (p[i] - (min[i] + max[i]) / 2) * scale
    ctx.clearRect(0, 0, 520, 302)
    for (const { p, corners: c } of frames.sort((a, b) => Number(a.p === part) - Number(b.p === part))) {
      const gradient = ctx.createLinearGradient(px(c[4], 0), px(c[4], 1), px(c[5], 0), px(c[5], 1))
      ;['#3469b6', '#51a4d2', '#f8d45e', '#51a4d2', '#3469b6'].forEach((color, i) =>
        gradient.addColorStop(i * 0.25, color),
      )
      ctx.globalAlpha = p === part ? 1 : 0.22
      ctx.strokeStyle = '#1118'
      ctx.lineWidth = 1.4
      for (const face of [
        [0, 1, 5, 4],
        [1, 3, 7, 5],
        [4, 5, 7, 6],
      ]) {
        ctx.beginPath()
        face.forEach((i) => ctx.lineTo(px(c[i], 0), px(c[i], 1)))
        ctx.closePath()
        ctx.fillStyle = p === part ? (result ? gradient : '#5e99e7') : p.color
        ctx.fill()
        ctx.stroke()
      }
    }
  }, [parts, view])
  return (
    <div className="scenario-preview">
      <canvas ref={canvas} width={520} height={302} />
      {view.type === 'load' && (
        <div>
          {result ? (
            <>
              <span>
                {result.factor != null ? 'Strength ratio ' + result.factor.toFixed(2) + ' · ' : ''}
                {result.deflection.toFixed(2)} mm deflection
              </span>
              <small>Beam estimate</small>
            </>
          ) : (
            <span>Enter the member and load data to estimate deflection.</span>
          )}
        </div>
      )}
    </div>
  )
}
export function ViewTabs({ views, mode, changeMode, parts, manage }) {
  const [hover, setHover] = useState(null)
  const [menu, setMenu] = useState(null)
  const [cx, place] = useState(0)
  const delayed = useRef()
  useLayoutEffect(() => {
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return
      if (!e.target.closest?.('.scenario-menu') || e.key === 'Escape') setMenu(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      clearTimeout(delayed.current)
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])
  function popup(el, view) {
    const r = el.getBoundingClientRect()
    place(Math.max(153, Math.min(innerWidth - 153, r.x + r.width / 2)))
    clearTimeout(delayed.current)
    delayed.current = setTimeout(() => setHover(view), 260)
  }
  function leave() {
    clearTimeout(delayed.current)
    setHover(null)
  }
  return (
    <>
      <div className="scenario-strip">
        {views.map((view) => (
          <div key={view.id} className={'scenario-tab' + (mode === view.id ? ' chosen' : '')}>
            <button
              onClick={() => changeMode(view.id)}
              aria-pressed={mode === view.id}
              onPointerEnter={(e) => popup(e.currentTarget, view)}
              onPointerLeave={leave}
              onFocus={(e) => popup(e.currentTarget, view)}
              onBlur={leave}
              title={view.name}
            >
              {view.name}
            </button>
            {mode === view.id && (
              <Btn
                title="View actions"
                aria-expanded={menu?.id === view.id}
                onClick={(e) => {
                  leave()
                  setMenu(view)
                  place(
                    Math.min(innerWidth - 153, Math.max(153, e.currentTarget.getBoundingClientRect().left)),
                  )
                }}
              >
                <Ellipsis />
              </Btn>
            )}
          </div>
        ))}
      </div>
      {hover && !menu && (
        <div className="view-peek" style={{ left: cx }}>
          <Preview view={hover} parts={parts} />
        </div>
      )}
      {menu && (
        <div style={{ left: cx }} className="scenario-menu float-menu">
          {[
            ['rename', Pencil, 'Rename view'],
            ['duplicate', Copy, 'Duplicate view'],
            ['remove', Trash2, 'Remove view'],
          ].map(([kind, Icon, title]) => (
            <button
              key={kind}
              onClick={() => {
                setMenu(null)
                manage(kind, menu)
              }}
            >
              <Icon />
              {title}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
export function ViewDialog({ action, view, parts, close, commit }) {
  const [name, rename] = useState(view.name)
  const candidates = parts.filter((p) => section(p))
  const [member, pick] = useState(view.part || candidates[0]?.id || '')
  const load = view.type === 'load'
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="view-dialog-title"
        onSubmit={(e) => {
          e.preventDefault()
          commit({ ...view, name: name.trim(), ...(load ? { part: member } : {}) })
        }}
      >
        <div className="row">
          <h2 id="view-dialog-title">
            {action === 'rename'
              ? 'Rename view'
              : action === 'remove'
                ? 'Remove view?'
                : load
                  ? 'New load view'
                  : 'New view'}
          </h2>
          <Btn title="Close" type="button" onClick={close}>
            <X />
          </Btn>
        </div>
        {action === 'remove' ? (
          <p>Remove “{view.name}” from this project? Its geometry will stay unchanged.</p>
        ) : (
          <>
            <label>
              View name
              <input
                aria-label="View name"
                autoFocus
                maxLength={65}
                value={name}
                onChange={(e) => rename(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
            </label>
            {load &&
              action === 'new' &&
              (candidates.length ? (
                <label>
                  Member
                  <select value={member} onChange={(e) => pick(e.target.value)}>
                    {candidates.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>This estimate needs a straight horizontal rectangular member without cutouts.</p>
              ))}
            {load && action === 'new' && (
              <p>
                Check one member under a static center load. Assembly joints and impacts are outside this
                estimate.
              </p>
            )}
          </>
        )}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!name.trim() || (action === 'new' && load && !member)}>
            {action === 'remove' ? 'Remove' : action === 'rename' ? 'Save' : 'Create view'}
          </button>
        </footer>
      </form>
    </div>
  )
}
