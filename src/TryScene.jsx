import React, { useLayoutEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Volume2, VolumeX, Orbit, MessagesSquare, MousePointer2 } from 'lucide-react'
import { V, workshop } from './try/workshop.js'
import { lens } from './try/lens.js'
import { model } from './try/model.js'
import './try-scene.css'

const clamp = T.MathUtils.clamp
const mix = T.MathUtils.lerp
function setup(canvas, hint, parts, setRotated, setAction) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  const scene = new T.Scene()
  const optics = lens(renderer)
  const camera = new T.PerspectiveCamera(34, 1, 0.5, 2400)
  camera.up.set(0, 0, 1)
  const kit = workshop(scene, renderer)
  const { test, lift, items, dims, center, scale } = model(scene, kit, parts)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 112
  controls.maxDistance = 790
  controls.maxPolarAngle = 1.44
  controls.minPolarAngle = 0.04
  controls.zoomToCursor = true
  controls.screenSpacePanning = false
  controls.enableDamping = true
  controls.dampingFactor = 0.16
  controls.rotateSpeed = 0.66
  controls.zoomSpeed = 0.74
  const ray = new T.Raycaster()
  const normal = V(0, 0, 1)
  const target = test?.pin || lift?.object
  let rotated = false,
    rotateMode = false,
    muted = false,
    dirty = true,
    dead = false
  let width = 0,
    height = 0,
    frame = 0,
    prev = 0,
    drag,
    animation,
    vel = 0,
    tilt = 0,
    hitAt = 0
  let audio
  const state = (s) => {
    canvas.dataset.state = s
    dirty = true
  }
  const changing = () => {
    dirty = true
  }
  const turning = () => {
    if (!rotated) {
      rotated = true
      setRotated(true)
    }
  }
  controls.addEventListener('change', changing)
  controls.addEventListener('start', turning)
  function resetView() {
    // Flush residual orbit momentum before setting the home transform.
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    const focus = test ? V(16, 5, test.top - 35) : V(0, 0, dims.z * 0.43)
    const d = (test ? 388 : 348) * Math.max(1, 1.13 / camera.aspect)
    camera.position.copy(focus).addScaledVector(V(0.4, -0.89, test ? 0.38 : 0.56).normalize(), d)
    controls.target.copy(focus)
    controls.update()
    rotated = false
    setRotated(false)
    dirty = true
  }
  function resize() {
    width = canvas.clientWidth || 1
    height = canvas.clientHeight || 1
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (!rotated) resetView()
    dirty = true
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function listen() {
    if (!muted && window.AudioContext) {
      audio ??= new AudioContext()
      if (audio.state === 'suspended') audio.resume().catch(() => {})
    }
  }
  function strike(power, wood) {
    if (!audio || muted || performance.now() - hitAt < 73) return
    hitAt = performance.now()
    for (const f of wood ? [174, 357, 846] : [617, 1580, 2523]) {
      const tone = audio.createOscillator(),
        env = audio.createGain(),
        t = audio.currentTime
      tone.frequency.value = f
      env.gain.setValueAtTime(0.025 * clamp(power, 0, 1), t)
      env.gain.exponentialRampToValueAtTime(0.0001, t + (wood ? 0.08 : 0.22))
      tone.connect(env).connect(audio.destination)
      tone.start(t)
      tone.stop(t + 0.23)
    }
  }
  function moved(e) {
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(
      { x: ((e.clientX - r.left) / width) * 2 - 1, y: 1 - ((e.clientY - r.top) / height) * 2 },
      camera,
    )
  }
  function hit(e) {
    if (!target || rotateMode) return false
    moved(e)
    if (test) return ray.intersectObject(target, true).length > 0
    return (
      ray.intersectObjects(
        items.map((i) => i.object),
        false,
      )[0]?.object === target
    )
  }
  function restart() {
    drag = null
    animation = null
    vel = tilt = 0
    controls.enabled = true
    if (test) {
      test.pin.rotation.set(0, 0, 0)
      test.pin.position.set(0, 0, test.top)
      test.hand.visible = false
      test.halo.visible = true
    }
    if (lift) lift.object.position.set(0, 0, 0)
    state(test ? 'inserted' : lift ? 'seated' : 'model')
    setAction(test ? 'Lift it out' : lift ? (/pin/i.test(lift.id) ? 'Lift it out' : 'Lift it off') : '')
  }
  restart()
  function begin(e) {
    if (drag || rotateMode || !target || e.button !== 0 || (e.currentTarget !== hint && !hit(e))) return
    listen()
    e.stopImmediatePropagation()
    controls.enabled = false
    e.currentTarget.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, from: target.position.clone(), id: e.pointerId, active: false }
    animation = null
    if (test) {
      test.hand.visible = true
      test.halo.visible = false
    }
    state('held')
    canvas.style.cursor = 'grabbing'
    hint.style.opacity = 0
  }
  function move(e) {
    if (!drag) {
      canvas.style.cursor = hit(e) ? 'grab' : rotateMode ? 'all-scroll' : 'default'
      return
    }
    if (e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (Math.hypot(dx, dy) < 4 && !drag.active) return
    drag.active = true
    const units =
      (2 * camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360)) / height
    if (!test) {
      target.position.z = clamp(drag.from.z - dy * units, 0, 100)
    } else {
      // First lift vertically along the shaft. Once clear, move in the
      // camera's horizontal frame, keeping the axis normal to the bore.
      const { length, top, r } = test
      const heading = camera.getWorldDirection(V()).setZ(0).normalize()
      const right = heading.clone().cross(normal)
      const pulling = Math.max(Math.abs(dx) * 1.65, -dy, Math.hypot(dx, dy) * 0.8) * units
      const dz = top + length + 6 - drag.from.z
      const travel = clamp(pulling / Math.max(1, dz), 0, 1)
      const dest = drag.from
        .clone()
        .addScaledVector(normal, Math.min(pulling, dz) + Math.max(0, -dy * units - 45) * 0.38)
      const horizontal = clamp((travel - 0.88) / 0.12, 0, 1)
      dest.addScaledVector(right, dx * units * horizontal)
      dest.addScaledVector(heading, clamp(-dy * units * 1.32, -99, 99) * horizontal)
      const far = dest.clone().setZ(0).clampLength(0, 145)
      const center = V(0, 0, top).project(camera)
      const rect = canvas.getBoundingClientRect(),
        aim = Math.hypot(
          ((center.x + 1) * width) / 2 + rect.left - e.clientX,
          ((1 - center.y) * height) / 2 + rect.top - e.clientY,
        )
      if (aim * units < r * 1.5) far.set(0, 0, 0)
      if (far.length() < r * 0.85) far.set(0, 0, 0)
      target.position.set(far.x, far.y, Math.min(dest.z, top + length + 70))
      tilt = mix(tilt, clamp((e.movementX || 0) * 0.009, -0.15, 0.15) * horizontal, 0.3)
    }
    dirty = true
  }
  function release(e) {
    if (!drag || drag.id !== e.pointerId) return
    const click = !drag.active
    drag = null
    controls.enabled = true
    canvas.style.cursor = 'default'
    if (click && e.type !== 'pointercancel') return clickLift()
    drop()
  }
  function clickLift() {
    if (rotateMode || drag) return
    listen()
    setAction('')
    if (!target) return
    const outside = test && Math.hypot(target.position.x, target.position.y) > test.r
    const right = camera.getWorldDirection(V()).setZ(0).normalize().cross(normal)
    if (test) {
      test.halo.visible = false
      test.hand.visible = true
    }
    const to =
      test && !outside
        ? right
            .multiplyScalar(98)
            .addScaledVector(camera.getWorldDirection(V()).setZ(0).normalize(), -67)
        : V()
    animation = { time: 0, from: target.position.clone(), to }
    state('held')
  }
  function drop() {
    vel = 0
    animation = null
    setAction('')
    if (test) {
      test.hand.visible = false
      test.halo.visible = false
    }
    state('falling')
  }
  function simulate(dt) {
    if (animation) {
      animation.time += dt
      const pct = animation.time / 0.8
      const { from, to } = animation
      const p = target.position
      const up = T.MathUtils.smoothstep(pct, 0, 0.47),
        across = T.MathUtils.smoothstep(pct, 0.46, 1)
      p.lerpVectors(from, to, across)
      p.z = mix(from.z, test ? test.top + test.length + 16 : 63, up)
      tilt = Math.sin(across * Math.PI) * 0.13
      if (pct >= 1) drop()
      dirty = true
    }
    if (canvas.dataset.state === 'falling') {
      const p = target.position
      let floor = 0,
        loose = false
      if (test) {
        const { w, d, length, top, r } = test
        loose = Math.hypot(p.x, p.y) > r * 0.55
        const over = Math.abs(p.x) < w / 2 + r && Math.abs(p.y) < d / 2 + r
        floor = loose ? length + (over ? top : 0) : top
      }
      // One constrained vertical degree of freedom in world millimeters.
      // The drag guide centers the shaft before the flange seats on the plate.
      vel -= 9810 * dt
      p.z += vel * dt
      if (p.z <= floor) {
        p.z = floor
        strike(-vel / 930, loose && floor === test.length)
        if (vel < -160) vel *= -0.17
        else {
          vel = 0
          state(test ? (loose ? 'loose' : 'inserted') : 'seated')
        }
      }
      dirty = true
    }
    if (test && dirty) {
      const { pin, hand, shadow, top, length } = test
      const p = pin.position
      if (!drag && !animation) tilt *= Math.exp(-dt * 23)
      const yaw = Math.atan2(camera.position.x - p.x, p.y - camera.position.y)
      pin.rotation.set(0, tilt, yaw, 'ZYX')
      hand.position.copy(p)
      hand.rotation.copy(pin.rotation)
      const over = Math.abs(p.x) <= test.w / 2 && Math.abs(p.y) <= test.d / 2
      shadow.position.set(p.x, p.y, over ? top + 0.07 : 0.07)
      shadow.material.opacity = 0.38 * Math.exp(-Math.max(0, p.z - (over ? top : length)) * 0.037)
      shadow.scale.setScalar(1 + Math.max(0, p.z - top) / 80)
    }
  }
  for (const element of [canvas, hint]) {
    element.addEventListener('pointerdown', begin, true)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', release)
    element.addEventListener('pointercancel', release)
  }
  function loop(now) {
    if (dead) return
    frame = requestAnimationFrame(loop)
    const dt = clamp((now - prev) / 1000, 0, 0.037)
    prev = now
    controls.update()
    if (target) simulate(dt)
    if (!dirty) return
    optics.draw(scene, camera, controls.target)
    if (target) {
      const world = test ? target.position.clone() : new T.Box3().setFromObject(target).getCenter(V())
      if (lift && /pin/i.test(lift.id)) world.z = new T.Box3().setFromObject(target).max.z
      const pos = world.project(camera)
      hint.style.left = (1 + pos.x) * 0.5 * width + 'px'
      hint.style.top = (1 - pos.y) * 0.5 * height + 'px'
      hint.style.opacity = drag || rotateMode ? 0 : 1
      hint.style.pointerEvents = rotateMode ? 'none' : ''
    }
    dirty = false
  }
  frame = requestAnimationFrame(loop)
  return {
    restart,
    resetView,
    clickLift,
    hasSound: Boolean(target),
    rotate(enabled) {
      rotateMode = enabled
      dirty = true
      if (test) test.halo.visible = !enabled && canvas.dataset.state === 'inserted'
    },
    sound(enabled) {
      muted = !enabled
    },
    pose(motion) {
      for (const item of items) {
        if (item === lift) continue
        const obj = item.object
        obj.quaternion.identity()
        obj.position.set(0, 0, test?.stand || 0)
        if (item.id === motion?.id) {
          const base = V(...motion.origin)
            .sub(center)
            .multiplyScalar(scale)
          obj.quaternion.setFromAxisAngle(
            V().setComponent(motion.axis, 1),
            T.MathUtils.degToRad(motion.degrees),
          )
          obj.position.sub(base).applyQuaternion(obj.quaternion).add(base)
        }
      }
      dirty = true
    },
    dispose() {
      dead = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      audio?.close().catch(() => {})
      for (const element of [canvas, hint]) {
        element.removeEventListener('pointerdown', begin, true)
        element.removeEventListener('pointermove', move)
        element.removeEventListener('pointerup', release)
        element.removeEventListener('pointercancel', release)
      }
      const resources = new Set()
      scene.traverse((obj) => {
        if (obj.geometry) resources.add(obj.geometry)
        if (obj.material) {
          resources.add(obj.material)
          if (obj.material.map) resources.add(obj.material.map)
        }
      })
      resources.forEach((r) => r.dispose())
      optics.dispose()
      kit.dispose()
      renderer.dispose()
    },
  }
}

export default function TryScene({ parts, onChangeRequest, motion }) {
  const canvas = useRef(),
    hint = useRef(),
    api = useRef()
  const [hasSound, setHasSound] = useState(false)
  const [rotated, setRotated] = useState(false),
    [rotate, setRotate] = useState(false),
    [sound, setSound] = useState(true),
    [action, setAction] = useState(''),
    [error, setError] = useState('')
  useLayoutEffect(() => {
    if (!parts.length) return
    try {
      setError('')
      api.current = setup(canvas.current, hint.current, parts, setRotated, setAction)
      setHasSound(api.current.hasSound)
    } catch (e) {
      setError(e.message)
      return
    }
    return () => {
      api.current.dispose()
      api.current = null
    }
  }, [parts])
  useLayoutEffect(() => api.current?.pose(motion), [motion, parts])
  useLayoutEffect(() => api.current?.rotate(rotate), [rotate, parts])
  useLayoutEffect(() => api.current?.sound(sound), [sound, parts])
  return (
    <div className="try-scene">
      <canvas
        ref={canvas}
        className="try-canvas"
        aria-label="Workbench. Drag to orbit and scroll to zoom."
      />
      <button
        ref={hint}
        hidden={!action}
        className="try-hint"
        onClick={(e) => {
          if (e.detail === 0) api.current?.clickLift()
        }}
      >
        <MousePointer2 />
        {action}
      </button>
      {error ? (
        <div role="alert">{error}</div>
      ) : (
        <>
          <div className="try-tools">
            {rotated && <button onClick={() => api.current?.resetView()}>Reset view</button>}
            <button
              aria-pressed={rotate}
              onClick={() => setRotate(!rotate)}
              title="Orbit even when dragging over a movable part"
            >
              <Orbit />
              Rotate
            </button>
          </div>
          <div className="try-dock">
            <button
              onClick={() => {
                setRotate(false)
                api.current?.restart()
                api.current?.resetView()
              }}
            >
              Restart
            </button>
            {hasSound && (
              <button
                onClick={() => setSound(!sound)}
                aria-label={sound ? 'Mute sound' : 'Enable sound'}
              >
                {sound ? <Volume2 /> : <VolumeX />}
              </button>
            )}
            {onChangeRequest && (
              <button onClick={() => onChangeRequest()}>
                <MessagesSquare />
                Change
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
