import { useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX, Orbit, MessagesSquare, MousePointer2, Hand } from 'lucide-react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createRoom, woodMaterial } from './room.js'
import { backpack, shoe } from './props.js'
import { createPerson } from './person.js'
import './entry.css'

const V = (...v) => new T.Vector3(...v)
function mount(canvas, hint, parts, fit, onRotated, onPacked, bottom) {
  const { width, depth, seatZ, shelfZ, center } = fit
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 4, 16000)
  camera.up.set(0, 0, 1)
  const room = createRoom(scene, renderer)
  const human = createPerson()
  scene.add(human.root)
  for (const part of parts) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(part.positions, 3))
    geo.setIndex(part.indices)
    if (part.normals?.length === part.positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(part.normals, 3))
    else geo.computeVertexNormals()
    geo.translate(...center.map((x) => -x))
    const d = part.bounds[1].map((x, i) => x - part.bounds[0][i])
    const mat = /screw|bolt|metal|steel|brass|nail/i.test([part.name, part.material].join(' '))
      ? new T.MeshStandardMaterial({ color: part.color, metalness: 0.45 })
      : woodMaterial(part.color, 'XYZ'[d.indexOf(Math.max(...d))])
    const item = new T.Mesh(geo, mat)
    item.castShadow = item.receiveShadow = true
    scene.add(item)
  }
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 350
  controls.maxDistance = 4900
  controls.maxPolarAngle = Math.PI * 0.499
  controls.zoomToCursor = true
  const ray = new T.Raycaster(),
    cursor = new T.Vector2(),
    plane = new T.Plane()
  let dragging = null,
    rotate = false,
    sound = false,
    audio,
    paused = false,
    sequence = 'home',
    elapsed = 0,
    last = performance.now(),
    lastBeat = -1
  let frame = 0,
    disposed = false,
    lower = bottom,
    widthPx = 0,
    heightPx = 0,
    dirty = true
  const moving = []
  const shelf = shelfZ > 0
  const bag = backpack()
  const props = []
  const reach = width * 0.5
  function register(obj, rest, target, type) {
    const entry = { obj, rest, target, type, packed: false }
    obj.position.copy(rest)
    obj.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = true
        m.userData.prop = entry
      }
    })
    scene.add(obj)
    props.push(entry)
  }
  function place() {
    const side = sequence === 'end' ? -1 : 1
    for (const [i, e] of props.entries()) {
      const hand = i === 0 ? -1 : 1
      if (e.type === 'shoe') {
        e.rest.set(side * width * 0.28 + hand * 60, -depth / 2 - 182 + 16 * hand, 0.1)
        e.target.set(side * width * 0.19 + hand * 55, -8, shelfZ + 1)
      } else if (e.type === 'bag') {
        e.rest.set(side * (reach - 172), 0, seatZ + 1)
        e.target.set(side * (reach + 205), -100, 0)
      } else e.rest.set(-side * width * 0.28 + (i === 2 ? -54 : 54), -8, shelfZ + 1)
      e.obj.position.copy(e.rest)
      e.obj.rotation.z = e.type === 'bag' ? side * -0.16 : e.type === 'shoe' ? -0.22 : 0.07
      e.packed = false
    }
    onPacked(false)
  }
  for (const side of [-1, 1]) register(shoe(0xa54931, side), V(), V(), 'shoe')
  if (width > 770 && shelf) for (const side of [-1, 1]) register(shoe(0x21384b, side), V(), V(), 'stored')
  register(bag, V(), V(), 'bag')
  function audioTick(v = 1) {
    if (!sound || !audio) return
    const o = audio.createOscillator(),
      g = audio.createGain()
    o.frequency.value = 127
    o.frequency.exponentialRampToValueAtTime(52, audio.currentTime + 0.11)
    g.gain.value = 0.065 * v
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.145)
    o.connect(g)
    g.connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.15)
  }
  function resetView() {
    const far = Math.max(2580, width * 1.78) * (sequence === 'end' ? 1.23 : 1)
    const k = sequence === 'end' ? 1 : -1
    controls.target.set(0, -15, seatZ + 38)
    camera.position.set(k * far * 0.31, -far, 930 + (sequence === 'end' ? 180 : 0))
    controls.update()
    onRotated(false)
    dirty = true
  }
  function restart(s = sequence) {
    sequence = s
    elapsed = 0
    lastBeat = -1
    paused = false
    dragging = null
    controls.enabled = true
    moving.length = 0
    place()
    resetView()
    dirty = true
  }
  function schedule(prop, dest, packed, duration = 0.6) {
    const i = moving.findIndex((m) => m.prop === prop)
    if (i !== -1) moving.splice(i, 1)
    prop.packed = packed
    moving.push({
      prop,
      at: performance.now(),
      from: prop.obj.position.clone(),
      to: dest.clone(),
      duration,
      yaw: prop.obj.rotation.z,
    })
    onPacked(props.slice(0, 2).every((p) => p.packed))
    dirty = true
  }
  function tuck() {
    for (const e of props.slice(0, 2)) if (!e.packed) schedule(e, e.target, true)
  }
  function resize() {
    widthPx = canvas.clientWidth
    heightPx = canvas.clientHeight
    if (!widthPx || !heightPx) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
    renderer.setSize(widthPx, heightPx, false)
    camera.fov = Math.max(37, Math.min(69, 43 / (widthPx / heightPx)))
    camera.setViewOffset(widthPx, heightPx, 0, Math.min(heightPx * 0.22, lower * 0.38), widthPx, heightPx)
    dirty = true
  }
  function project(p) {
    const q = p.clone().project(camera)
    return { x: ((q.x + 1) * widthPx) / 2, y: ((1 - q.y) * heightPx) / 2 }
  }
  function pointer(e) {
    const box = canvas.getBoundingClientRect()
    cursor.set((2 * (e.clientX - box.left)) / box.width - 1, 1 - (2 * (e.clientY - box.top)) / box.height)
    ray.setFromCamera(cursor, camera)
    return ray
      .intersectObjects(
        props.map((p) => p.obj),
        true,
      )
      .find((q) => q.object.userData.prop)
  }
  function down(e) {
    if (rotate || e.button !== 0) return
    const hit = pointer(e)
    if (!hit) return
    e.stopImmediatePropagation()
    e.preventDefault()
    controls.enabled = false
    canvas.setPointerCapture(e.pointerId)
    const entry = hit.object.userData.prop
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(V()), hit.point)
    dragging = { entry, start: [e.clientX, e.clientY], delta: entry.obj.position.clone().sub(hit.point) }
    hint.hidden = true
    canvas.style.cursor = 'grabbing'
    const idx = moving.findIndex((m) => m.prop === entry)
    if (idx !== -1) moving.splice(idx, 1)
  }
  function move(e) {
    if (!dragging) {
      if (!e.buttons) canvas.style.cursor = !rotate && pointer(e) ? 'grab' : 'default'
      return
    }
    e.stopImmediatePropagation()
    pointer(e)
    const p = ray.ray.intersectPlane(plane, V())
    if (!p) return
    p.add(dragging.delta)
    p.z = Math.max(0.1, p.z)
    p.y = Math.min(270, p.y)
    dragging.entry.obj.position.copy(p)
    dirty = true
  }
  function up(e) {
    if (!dragging) return
    e.stopImmediatePropagation()
    const { entry, start } = dragging
    dragging = null
    controls.enabled = true
    canvas.style.cursor = 'grab'
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    if (e.type === 'pointercancel') {
      schedule(entry, entry.packed ? entry.target : entry.rest, entry.packed)
      return
    }
    const click = Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 5
    if (entry.type === 'stored') {
      schedule(entry, entry.rest, false)
      return
    }
    const target = project(entry.target.clone().add(V(0, 0, 55)))
    const center = project(V(0, 0, shelfZ + 45))
    const local = canvas.getBoundingClientRect()
    const x = e.clientX - local.left,
      y = e.clientY - local.top
    const near =
      (Math.abs(y - center.y) < heightPx * 0.14 && Math.abs(x - center.x) < widthPx * 0.27) ||
      Math.hypot(x - target.x, y - target.y) < heightPx * 0.13
    const packed = click
      ? !entry.packed
      : entry.type === 'bag'
        ? entry.obj.position.z < seatZ * 0.66 || Math.abs(entry.obj.position.x) > reach
        : near
    schedule(entry, packed ? entry.target : entry.rest, packed, click ? 0.72 : 0.35)
  }
  function update(t) {
    if (disposed) return
    frame = requestAnimationFrame(update)
    const dt = Math.max(0, Math.min(0.07, (t - last) / 1000))
    last = t
    if (!paused && elapsed < 10) {
      elapsed = Math.min(10, elapsed + dt)
      const beat = Math.floor(elapsed * 2.1)
      if (beat !== lastBeat && elapsed < 3.5) {
        audioTick(0.35)
        lastBeat = beat
      }
      dirty = true
    }
    if (!dirty && !moving.length) return
    dirty = false
    human.pose({
      time: elapsed,
      seatX: sequence === 'end' ? Math.max(0, reach - 173) : -Math.min(width * 0.1, 105),
      seatY: -depth * 0.14,
      seatZ,
      walkFrom: [-1370, -660],
    })
    for (let i = moving.length - 1; i >= 0; i--) {
      const m = moving[i],
        p = T.MathUtils.clamp((t - m.at) / (m.duration * 1000), 0, 1)
      m.prop.obj.position.lerpVectors(m.from, m.to, p * p * (3 - 2 * p))
      m.prop.obj.position.z += Math.sin(Math.PI * p) * 58
      m.prop.obj.rotation.z = T.MathUtils.lerp(m.yaw, m.prop.packed ? 0 : -0.17, p)
      if (p === 1) {
        moving.splice(i, 1)
        audioTick(0.8)
      }
    }
    renderer.render(scene, camera)
    const first = props.slice(0, 2).find((p) => !p.packed)
    const q = project((first || props[0]).obj.position.clone().add(V(0, 0, 110)))
    hint.hidden =
      !!dragging || !!moving.length || !first || q.x < 0 || q.x > widthPx || q.y < 0 || q.y > heightPx - lower
    hint.style.left = T.MathUtils.clamp(q.x, 99, widthPx - 99) + 'px'
    hint.style.top = Math.max(60, q.y - 14) + 'px'
  }
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up }
  for (const [name, fn] of Object.entries(events)) canvas.addEventListener(name, fn, true)
  controls.addEventListener('start', () => onRotated(true))
  controls.addEventListener('change', () => {
    dirty = true
  })
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  restart()
  frame = requestAnimationFrame(update)
  return {
    restart,
    resetView,
    tuck,
    rotate: (b) => {
      rotate = b
    },
    pause: (b) => {
      paused = b
    },
    sound: (b) => {
      if (b && !audio) audio = new AudioContext()
      sound = b
    },
    inset: (v) => {
      lower = v
      resize()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      controls.dispose()
      observer.disconnect()
      for (const [name, fn] of Object.entries(events)) canvas.removeEventListener(name, fn, true)
      const resources = new Set()
      scene.traverse((n) => {
        if (n.geometry) resources.add(n.geometry)
        if (n.material)
          for (const m of [n.material].flat()) {
            resources.add(m)
            if (m.map) resources.add(m.map)
          }
      })
      resources.forEach((x) => x.dispose())
      room?.dispose?.()
      audio?.close()
      renderer.dispose()
    },
  }
}
export default function Entryway({ parts, fit, bottomInset, onChangeRequest }) {
  const canvas = useRef(),
    api = useRef(),
    hint = useRef()
  const [rotated, rotateView] = useState(false),
    [rotate, turn] = useState(false),
    [mode, choose] = useState('home'),
    [paused, pause] = useState(false),
    [packed, pack] = useState(false),
    [sound, enable] = useState(false)
  useLayoutEffect(() => {
    api.current = mount(canvas.current, hint.current, parts, fit, rotateView, pack, bottomInset)
    return () => api.current?.dispose()
  }, [parts, fit])
  useLayoutEffect(() => api.current?.inset(bottomInset), [bottomInset])
  function restart(next) {
    choose(next)
    turn(false)
    pause(false)
    api.current.rotate(false)
    api.current.restart(next)
  }
  return (
    <div className="try-scene entryway">
      <canvas ref={canvas} className="try-canvas" aria-label="Entryway bench" data-packed={packed} />
      <button className="try-hint" ref={hint} onClick={() => api.current?.tuck()}>
        <MousePointer2 />
        Tuck the shoes away
      </button>
      <div className="try-tools">
        {rotated && <button onClick={() => api.current.resetView()}>Reset view</button>}
        <button
          aria-pressed={rotate}
          onClick={() => {
            turn(!rotate)
            api.current.rotate(!rotate)
          }}
        >
          <Orbit />
          Rotate
        </button>
      </div>
      <div className="try-dock">
        <button aria-pressed={mode === 'home'} onClick={() => restart('home')}>
          Come home
        </button>
        <button aria-pressed={mode === 'end'} onClick={() => restart('end')}>
          Sit at the end
        </button>
        <button
          aria-label={paused ? 'Play' : 'Pause'}
          onClick={() => {
            pause(!paused)
            api.current.pause(!paused)
          }}
        >
          {paused ? <Play /> : <Pause />}
        </button>
        <button onClick={() => restart(mode)}>Restart</button>
        <button
          aria-label={sound ? 'Mute sound' : 'Enable sound'}
          onClick={() => {
            enable(!sound)
            api.current.sound(!sound)
          }}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button onClick={onChangeRequest}>
          <MessagesSquare />
          Change
        </button>
      </div>
    </div>
  )
}
