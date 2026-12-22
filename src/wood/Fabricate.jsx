import React, { useRef, useLayoutEffect } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { add, group } from '../mill/machine.js'
import { metalKit } from '../mill/materials.js'
import { board, timber, bench, debris } from './tools/stock.js'
import { circular, drilling, tracing } from './tools/cutters.js'
import { marking, joining } from './tools/layout.js'

const { smoothstep: S } = T.MathUtils

function mount(host, part, op, units) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x0b0b0b)
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-label', 'Woodworking preview. Drag to orbit, right-drag to pan, scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene(),
    world = group(scene),
    m = metalKit(),
    stock = board(part)
  const { w, d, h } = stock
  const saw = op === 'saw',
    glue = op === 'glue',
    measure = op === 'measure'
  const material = timber()
  const body = add(world, stock.geo, material)
  const station = group(world)
  if (!glue && !measure) {
    bench(station, m, stock, saw)
    const shade = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 q;void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;void main(){float d=max(abs(q.x),abs(q.y));gl_FragColor=vec4(.12,.075,.04,.46*(1.-smoothstep(.31,.5,d)));}`,
    })
    add(station, new T.PlaneGeometry(w + 13, d + 11), shade, 0.5, 1, -h / 2 - 0.09)
  }
  const tool = measure
    ? marking(world, m, stock, units)
    : glue
      ? joining(station, m, stock)
      : saw
        ? circular(world, m, stock)
        : op === 'drill'
          ? drilling(world, m, stock)
          : tracing(world, m, stock, op === 'curve')
  const scatter = tool.pose ? debris(world, stock, tool.pose, op) : null
  const camera = new T.OrthographicCamera(-240, 240, 180, -180, 0.1, 2200)
  camera.up.set(0, 0, 1)
  camera.position.set(315, -450, 316)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.35
  controls.maxZoom = 9
  controls.zoomToCursor = true
  controls.update()
  const draw = () => renderer.render(scene, camera)
  controls.addEventListener('change', draw)
  let width = 1,
    height = 1,
    phase = 0,
    manual = false
  controls.addEventListener('start', () => (manual = true))
  function display(t) {
    phase = t
    const point = tool.pose?.(t)
    tool.update(t, point)
    scatter?.(t)
    if (point)
      material.uniforms.shadow.value.set(
        point.x,
        point.y,
        19,
        0.26 * (1 - S(point.z - h / 2, 2, 24)) * (1 - S(t, 0.94, 0.99)),
      )
    body.visible = !glue || t >= 0.99
    if (glue) station.visible = t < 0.99
    const aspect = width / height
    const zoom = op === 'drill' ? S(t, 0.015, 0.143) - S(t, 0.865, 0.995) : 0
    const span = Math.max(
      152 + d * 0.57 + h * 0.46,
      (w * 0.83 + d * 0.58 + (saw ? 36 : 24)) / (width > 890 ? 0.617 : 0.78),
    )
    const baseSpan = Math.max(130 + d * 0.44 + h * 0.51, span / aspect)
    const size = baseSpan * (1 - 0.26 * zoom)
    if (!manual)
      world.position.set((saw ? 11 : 0) - (point?.x ?? 0) * zoom * 0.62, -(point?.y ?? 0) * zoom * 0.48, 0)
    const cx = width > 890 ? 0.343 : width > 650 ? 0.388 : 0.5
    camera.left = (-size * aspect) / 2
    camera.right = -camera.left
    camera.top = size / 2
    camera.bottom = -size / 2
    camera.setViewOffset(width, height, width * (0.5 - cx), height * (measure ? 0.044 : 0.025), width, height)
    draw()
  }
  function resize() {
    width = host.clientWidth || 1
    height = host.clientHeight || 1
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1))
    renderer.setSize(width, height, false)
    display(phase)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const resources = new Set(Object.values(m))
      scene.traverse((node) => {
        if (node.geometry) resources.add(node.geometry)
        if (node.material) resources.add(node.material)
        if (node.isSprite) resources.add(node.material.map)
        if (node.isInstancedMesh) resources.add(node)
      })
      for (const item of resources) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function Fabricate({ part, operation, progress = 0, units = 'mm' }) {
  const host = useRef(),
    api = useRef()
  useLayoutEffect(() => {
    const scene = mount(host.current, part, operation, units)
    api.current = scene
    return () => {
      scene.dispose()
      api.current = null
    }
  }, [part.positions, part.indices, operation, units])
  useLayoutEffect(
    () => api.current?.display(progress),
    [part.positions, part.indices, operation, progress, units],
  )
  return (
    <div
      className="wood-fabrication"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
      ref={host}
    />
  )
}
