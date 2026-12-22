import React, { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { box, group, add } from './mill/machine.js'
import { metalKit, finish as surface } from './mill/materials.js'
import { cutter } from './laser/machine.js'
import { flatten, tracks, plywood } from './laser/paths.js'

const { lerp, smoothstep } = T.MathUtils

function mount(host, part, metal) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-label', 'Laser cutting preview. Drag to orbit and scroll to zoom.')
  host.append(canvas)
  renderer.setClearColor(0x0a0a0a)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-250, 250, 180, -180, 0.1, 2400)
  camera.up.set(0, 0, 1)
  const world = group(scene)
  const { geo, dims } = flatten(part)
  const { x: w, y: d, z: h } = dims
  const machine = cutter(world, h, metal)
  const material = metal ? surface(0xbabcc1, 'brush', 0.38) : plywood(0.96)
  const cut = tracks(machine.root, geo, dims, material, metal)
  const work = add(world, geo, material, 0, 0, h / 2)
  const tray = group(world, 297, 34, -28)
  const mat = metalKit()
  const width = w + 50,
    depth = metal ? d + 45 : 60
  box(tray, mat.wood, width, depth, 8, 0, 0, -4, 0.6)
  box(tray, mat.mat, width - 22, depth - 26, 1, 0, 0, 0.5, 0.5)
  for (const sign of [-1, 1]) {
    box(tray, mat.steel, width - 31, 0.38, 0.07, 0, (sign * (depth - 35)) / 2, 1.05)
    box(tray, mat.steel, 0.38, depth - 35, 0.07, (sign * (width - 31)) / 2, 0, 1.05)
  }
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.35
  controls.maxZoom = 7
  controls.zoomToCursor = true
  const draw = () => renderer.render(scene, camera)
  let manual = false,
    progress = 0,
    W = 1,
    H = 1
  controls.addEventListener('change', draw)
  controls.addEventListener('start', () => {
    manual = true
  })
  function display(t) {
    progress = t
    const finish = metal ? 0 : smoothstep(t, 0.94, 1),
      lift = metal ? 0 : smoothstep(t, 0.94, 0.966) - smoothstep(t, 0.974, 0.999)
    const zoom = smoothstep(t, 0.055, 0.196)
    const [x, y, on] = cut((t - 0.012) / 0.364)
    machine.update(x, y, on, t)
    machine.root.visible = metal ? t <= 0.4 : t < 0.4
    work.visible = !machine.root.visible
    work.rotation.x = (-Math.PI / 2) * finish
    work.position.set(
      tray.position.x * finish,
      tray.position.y * finish,
      lerp(h / 2, tray.position.z + 1 + d / 2, finish) + lift * 27,
    )
    if (!manual) {
      const aspect = W / H
      const span = lerp(
        lerp(Math.max(433, 575 / aspect), Math.max(347, 464 / aspect), zoom),
        Math.max(308, 351 / aspect),
        finish,
      )
      const offset = (W > 890 ? Math.min(213, W * 0.166) : W > 660 ? W * 0.14 : 0) * (1 - 0.45 * finish)
      camera.left = (-span * aspect) / 2
      camera.right = -camera.left
      camera.top = span / 2
      camera.bottom = -span / 2
      camera.setViewOffset(W, H, offset, H * 0.039, W, H)
      const focus = new T.Vector3(
        tray.position.x * finish,
        tray.position.y * finish,
        lerp(6, tray.position.z + d / 2, finish),
      )
      camera.position.copy(focus).add(new T.Vector3(580, -815, 570))
      camera.lookAt(focus)
      controls.target.copy(focus)
    }
    draw()
  }
  const resize = () => {
    W = host.clientWidth || 1
    H = host.clientHeight || 1
    renderer.setPixelRatio(Math.min(1.75, devicePixelRatio))
    renderer.setSize(W, H, false)
    manual = false
    display(progress)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const resources = new Set()
      scene.traverse((m) => {
        if (m.material) resources.add(m.material)
        if (m.geometry) resources.add(m.geometry)
        if (m.isInstancedMesh) m.dispose()
      })
      resources.forEach((r) => r.dispose())
      renderer.dispose()
      canvas.remove()
    },
  }
}
export default function LaserScene({ part, progress, metal = false }) {
  const host = useRef(),
    api = useRef()
  useLayoutEffect(() => {
    const view = mount(host.current, part, metal)
    api.current = view
    return () => {
      view.dispose()
      api.current = null
    }
  }, [part, metal])
  useLayoutEffect(() => api.current?.display(progress), [part, progress, metal])
  return <div className="laser-scene" style={{ position: 'absolute', inset: 0 }} ref={host} />
}
