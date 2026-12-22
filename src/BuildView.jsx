import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Box,
  ListOrdered,
  Download,
  MessagesSquare,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Check,
  X,
} from 'lucide-react'
import MillScene from './MillScene.jsx'
import PrintScene from './PrintScene.jsx'
import BuildNotes from './BuildNotes.jsx'
import Viewport from './Viewport.jsx'
import BendScene, { prepareBend } from './BendScene.jsx'
import ResinScene from './ResinScene.jsx'
import LatheScene from './LatheScene.jsx'
import LaserScene from './LaserScene.jsx'
import { processes, methodsFor, stagesFor, suggestedProcess } from './processes.js'
import { size, fmt, Btn } from './Panel.jsx'
import './build-view.css'
import { woodPlan } from './wood/plan.js'
import { Workshop, WoodScene } from './wood/Workshop.jsx'

const Thumbnail = memo(function Thumbnail({ part }) {
  const el = useRef()
  useLayoutEffect(() => {
    const g = el.current.getContext('2d'),
      p = part.positions,
      t = part.indices
    const d = size(part),
      s = 87 / Math.max(d[0] * 0.8 + d[1] * 0.6, d[0] * 0.32 + d[1] * 0.45 + d[2] * 0.84, 1)
    const m = d.map((n, i) => part.bounds[0][i] + n * 0.5)
    const vertices = []
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] - m[0],
        y = p[i + 1] - m[1],
        z = p[i + 2] - m[2]
      vertices.push([
        52 + s * (x * 0.8 + y * 0.6),
        52 + s * (x * 0.32 - y * 0.45 - z * 0.84),
        x * 0.5 - y * 0.7 + z * 0.55,
      ])
    }
    g.clearRect(0, 0, 104, 104)
    const tris = []
    for (let i = 0; i < t.length; i += 3) {
      const a = vertices[t[i]],
        b = vertices[t[i + 1]],
        c = vertices[t[i + 2]]
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) continue
      tris.push([a[2] + b[2] + c[2], a, b, c, i])
    }
    for (const [, a, b, c, i] of tris.sort((x, y) => x[0] - y[0])) {
      const n = part.normals,
        idx = t[i] * 3
      const light = Math.round(139 + 68 * n[idx + 2] + 20 * n[idx])
      g.fillStyle = g.strokeStyle = 'rgb(' + light + ',' + light + ',' + (light + 5) + ')'
      g.lineWidth = 0.48
      g.beginPath()
      g.moveTo(...a)
      g.lineTo(...b)
      g.lineTo(...c)
      g.closePath()
      g.fill()
      g.stroke()
    }
  }, [part])
  return <canvas width="104" height="104" aria-hidden="true" ref={el} />
})

function soundEngine() {
  const context = new AudioContext(),
    out = context.createGain()
  out.gain.value = 0
  const oscillator = context.createOscillator(),
    secondary = context.createOscillator()
  oscillator.type = 'triangle'
  secondary.type = 'sine'
  oscillator.connect(out)
  secondary.connect(out)
  out.connect(context.destination)
  oscillator.start()
  secondary.start()
  context.resume()
  return {
    set(t, playing, mill) {
      const rate = mill ? (t < 0.22 ? 95 : t < 0.41 ? 158 : t < 0.67 ? 123 : 88) : 54
      const freq = rate * (1 + 0.08 * Math.sin(t * 242) + 0.03 * Math.cos(t * 383))
      oscillator.frequency.setTargetAtTime(freq, context.currentTime, 0.03)
      secondary.frequency.setTargetAtTime(2.04 * freq, context.currentTime, 0.04)
      out.gain.setTargetAtTime(playing && t < 0.895 ? 0.025 : 0, context.currentTime, 0.045)
    },
    close() {
      context.close()
    },
  }
}
function Playback({
  parts,
  prepared,
  method,
  start,
  steps,
  onStep,
  showingSteps,
  requestChange,
  plan,
  units,
}) {
  const [position, seek] = useState(0),
    [playing, play] = useState(true),
    [sound, mute] = useState(false)
  const track = useRef(null),
    audio = useRef(null),
    now = useRef(0)
  const duration = plan?.duration ?? processes[method].duration
  const progress = position,
    mill = method === 'mill'
  const index = steps.findLastIndex((step) => step.t <= position)
  const title = steps[index].title
  function jump(t) {
    now.current = Math.max(0, Math.min(t, 1))
    seek(now.current)
  }
  function toggle() {
    if (position >= 1) jump(0)
    play(!playing)
  }
  useEffect(() => {
    if (start) {
      jump(start.t)
      play(start.t < 1)
    }
  }, [start])
  useEffect(() => {
    onStep(index)
  }, [index])
  useEffect(() => {
    if (!playing) return
    let frame,
      last = performance.now()
    function render(time) {
      const t = Math.min(1, now.current + Math.max(0, Math.min(time - last, 120)) / duration)
      jump(t)
      last = time
      if (t < 1) frame = requestAnimationFrame(render)
      else play(false)
    }
    frame = requestAnimationFrame(render)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration])
  useEffect(() => () => audio.current?.close(), [])
  useEffect(() => {
    audio.current?.set(
      progress,
      playing &&
        sound &&
        (plan
          ? ['saw', 'curve', 'drill', 'route', 'screw'].includes(steps[index].operation)
          : method === 'lathe'
            ? index === 1
            : !index || method === 'print' || (method === 'bend' && index === 1)),
      mill || method === 'lathe',
    )
  }, [sound, playing, progress, mill, index, method])
  return (
    <>
      <div className="movie-scene">
        {plan ? (
          <WoodScene {...{ plan, parts, index, progress, units }} />
        ) : method === 'lathe' ? (
          <LatheScene part={parts[0]} progress={progress} />
        ) : method === 'bend' ? (
          progress < 0.32 ? (
            <LaserScene metal part={prepared.blank} progress={progress * 1.25} />
          ) : (
            <BendScene part={parts[0]} prepared={prepared} progress={progress} />
          )
        ) : method === 'resin' ? (
          <ResinScene parts={parts} progress={progress} />
        ) : method === 'laser' ? (
          <LaserScene part={parts[0]} progress={progress} />
        ) : mill ? (
          <MillScene part={parts[0]} progress={progress} />
        ) : (
          <PrintScene parts={parts} progress={progress} />
        )}
      </div>
      <div className="movie-fade" />
      <div className={'movie-controls' + (showingSteps ? ' with-panel' : '')}>
        <div className="movie-title">
          {index > 0 ? (
            <Btn
              title="Previous step"
              onClick={() => {
                jump(steps[index - 1].t)
                play(true)
              }}
            >
              <ChevronLeft />
            </Btn>
          ) : (
            <span />
          )}
          <div>
            {steps.length > 1 && (
              <small>
                Step {index + 1} of {steps.length}
              </small>
            )}
            <strong>{position === 1 ? 'Built' : title}</strong>
          </div>
          {position < 1 ? (
            <Btn
              title="Next step"
              onClick={() => {
                jump(steps[index + 1]?.t ?? 1)
                play(!!steps[index + 1])
              }}
            >
              <ChevronRight />
            </Btn>
          ) : (
            <span />
          )}
        </div>
        <div className="timeline">
          <Btn title={position >= 1 ? 'Replay' : playing ? 'Pause' : 'Play'} onClick={toggle}>
            {position >= 1 ? (
              <RotateCcw />
            ) : playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </Btn>
          <div className="track">
            <input
              ref={track}
              aria-label="Build progress"
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(position * 1000)}
              onChange={(e) => {
                play(false)
                jump(+e.target.value / 1000)
              }}
              style={{ '--progress': position * 100 + '%' }}
            />
            {steps.slice(1).map((s, i) => (
              <span key={i} className="step-marker" style={{ left: s.t * 100 + '%' }} />
            ))}
          </div>
          <Btn
            title={sound ? 'Mute sound' : 'Enable sound'}
            onClick={() => {
              if (!audio.current) audio.current = soundEngine()
              mute(!sound)
            }}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </Btn>
          <i />
          <button onClick={requestChange}>
            <MessagesSquare />
            Change
          </button>
        </div>
      </div>
    </>
  )
}

export default function BuildView({
  parts,
  doc,
  theme,
  exportAs,
  requestChange,
  bed,
  setBed,
  arrangement,
  bottomInset,
  method,
  setMethod,
  units,
}) {
  const [tab, switchTab] = useState('steps'),
    [start, go] = useState(null),
    [step, setStep] = useState(0)
  const [info, expand] = useState(false),
    [scope, choose] = useState([])
  const prepared = useMemo(() => {
    if (parts.length !== 1 || parts[0].meshOnly) return null
    return prepareBend(parts[0])
  }, [parts])
  const choices = methodsFor(parts, prepared)
  if (!choices.includes(method)) method = suggestedProcess(doc, parts, prepared)
  const plan = useMemo(() => (method === 'wood' ? woodPlan(doc, parts) : null), [doc, parts, method])
  const stages = plan?.stages ?? stagesFor(method, parts)
  const print = method === 'print',
    multi = parts.length > 1
  const label = parts[0].name.replace(/^./, (c) => c.toLowerCase()).split(' and ')[0]
  const format = processes[method].format
  function chooseTab(t) {
    switchTab(tab === t ? '' : t)
    if (t === 'parts' && print && !bed) setBed([220, 220])
    expand(false)
  }
  function changeMethod(e) {
    const id = e.target.value
    setMethod(id)
    setBed(id === 'print' ? [220, 220] : null)
    setStep(0)
    go(null)
    choose([])
    switchTab('steps')
  }
  const picker = (
    <label className="method-picker">
      Process
      <select aria-label="Process" value={method} onChange={changeMethod}>
        {choices.map((id) => (
          <option key={id} value={id}>
            {processes[id].title}
          </option>
        ))}
      </select>
    </label>
  )
  const partTitle = multi ? 'Make the ' + label + ' and ' + (parts.length - 1) + ' more' : 'Make the ' + label
  return (
    <div className="build-view">
      {tab === 'parts' ? (
        <Viewport
          mode="build"
          parts={arrangement.parts}
          bed={bed}
          selection={scope}
          onSelect={choose}
          bottomInset={bottomInset}
          theme={theme}
          panel
        />
      ) : (
        <Playback
          key={method}
          {...{ parts, method, start, requestChange, prepared, plan, units }}
          steps={stages}
          showingSteps={!!tab}
          onStep={setStep}
        />
      )}
      <div className="build-tabs">
        <button aria-pressed={tab === 'steps'} onClick={() => chooseTab('steps')}>
          <ListOrdered />
          Steps
        </button>
        <button aria-pressed={tab === 'parts'} onClick={() => chooseTab('parts')}>
          <Box />
          Parts
        </button>
      </div>
      {tab && (
        <div className="mode-popover plan" key={tab}>
          {tab === 'steps' && plan ? (
            <Workshop {...{ plan, doc, parts, step, go, picker, exportAs, Thumbnail }} />
          ) : tab === 'steps' ? (
            <>
              <BuildNotes {...{ method, parts, picker }} canSwitch={choices.length > 1} />
              <div className={'plan-item' + (!step || !multi ? ' current' : '')}>
                <div className="plan-main">
                  <div className="part-thumb">
                    <Thumbnail part={parts[0]} />
                    {step > 0 && <Check />}
                  </div>
                  <div>
                    <button className="plan-name" onClick={() => go({ t: 0 })}>
                      <span title={partTitle}>{partTitle}</span>
                      <small>
                        {multi ? '1 step' : stages.length + ' step' + (stages.length === 1 ? '' : 's')}
                      </small>
                    </button>
                    <div className="file-actions">
                      <button
                        className="plan-save"
                        title={method === 'laser' ? 'Midplane profile in millimeters' : ''}
                        onClick={() => exportAs(format, [], print ? bed || [220, 220] : null)}
                      >
                        Download {format.toUpperCase()}
                      </button>
                      <button className="link" onClick={() => chooseTab('parts')}>
                        {print ? 'How to print' : 'Part details'}
                      </button>
                    </div>
                  </div>
                </div>
                {stages.map(({ title, t, text }, i) =>
                  multi && i === 1 ? null : (
                    <button
                      key={i}
                      className="plan-step"
                      aria-current={step === i ? 'step' : undefined}
                      onClick={() => go({ t })}
                    >
                      <span>{i + 1}</span>
                      <div>
                        <strong>{title}</strong>
                        {step === i && text && <p>{text}</p>}
                        {multi && <p>{parts.map((p) => p.name).join(', ')}</p>}
                      </div>
                    </button>
                  ),
                )}
              </div>
              {multi && (
                <div className={'plan-item' + (step ? ' current' : '')}>
                  <div className="plan-main">
                    <div className="part-thumb">
                      <Thumbnail part={parts.at(-1)} />
                    </div>
                    <div>
                      <button className="plan-name" onClick={() => go({ t: 0.946 })}>
                        Put it together
                      </button>
                      <button
                        className="ask-steps"
                        onClick={doc.steps?.length ? () => expand(!info) : requestChange}
                      >
                        <MessagesSquare />
                        {doc.steps?.length ? (info ? 'Hide steps' : 'View steps') : 'Ask Codex for steps'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {info && (
                <ol>
                  {doc.steps?.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              )}
              <p className="plan-disclaimer">Illustration only. Review the design before use.</p>
            </>
          ) : (
            <>
              <div className="print-list">
                <div className="row">
                  <b>
                    {parts.length} {multi ? 'parts' : 'part'}
                  </b>
                  <Btn title="Close" onClick={() => switchTab('steps')}>
                    <X />
                  </Btn>
                </div>
                {choices.length > 1 && picker}
                {print && (
                  <label>
                    Print bed
                    <select
                      aria-label="Print bed"
                      value={bed?.[0] ?? 0}
                      onChange={(e) => setBed(+e.target.value ? [+e.target.value, +e.target.value] : null)}
                    >
                      <option value={0}>Keep assembled</option>
                      {[180, 220, 250, 256, 300, 350, 420].map((n) => (
                        <option key={n} value={n}>
                          {n} × {n} mm
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {arrangement.error && <p role="alert">{arrangement.error}</p>}
                <button
                  className="plan-save wide"
                  disabled={!!arrangement.error && scope.length === 0}
                  onClick={() => exportAs(format, scope, print ? bed : null)}
                >
                  <Download />
                  Download {format.toUpperCase()}
                </button>
                <p>{scope.length ? 'Exporting selection' : 'Exporting all parts'}</p>
                {parts.map((p) => (
                  <button
                    key={p.id}
                    className="print-row"
                    aria-pressed={scope.includes(p.id)}
                    onClick={() =>
                      choose(scope.includes(p.id) ? scope.filter((k) => k !== p.id) : [...scope, p.id])
                    }
                  >
                    <Thumbnail part={p} />
                    <div>
                      {p.name}
                      <small>{size(p).map(fmt).join(' × ')} mm</small>
                    </div>
                    {scope.includes(p.id) && <Check />}
                  </button>
                ))}
                <details>
                  <summary>Build notes</summary>
                  {doc.reviewNeeded && (
                    <p role="alert">
                      The model changed after these notes were written. Review the dimensions and steps before
                      use.
                    </p>
                  )}
                  <ol>
                    {doc.steps?.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                  <p>
                    {method === 'laser'
                      ? 'SVG is the midplane outline at true size, without tool compensation.'
                      : 'Review the exported part in your fabrication software. The animation is illustrative.'}
                  </p>
                </details>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
