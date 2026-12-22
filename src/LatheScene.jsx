import React, { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { add, group, tray } from './mill/machine.js'
import { metalKit } from './mill/materials.js'
import { profile, brass } from './lathe/profile.js'
import { machine } from './lathe/machine.js'
import { measuring } from './lathe/measure.js'

const { smoothstep: S, lerp } = T.MathUtils

function mount(host, part) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x0b0b0b)
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-label', 'Turning preview. Drag to orbit, right-drag to pan, scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene(),
    world = group(scene),
    station = group(world)
  const mat = metalKit(),
    info = profile(part)
  const { geo, R, H } = info
  const work = add(world, geo, brass())
  tray(station, mat, 2 * R - 8, 2 * R - 8)
  const shadow = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { amount: { value: 0 } },
    vertexShader: `varying vec2 pt;
      void main(){pt=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 pt;uniform float amount;
      void main(){gl_FragColor=vec4(.12,.14,.12,amount*(1.-smoothstep(.1,.5,length(pt))));}`,
  })
  add(station, new T.PlaneGeometry(2.17 * R, 2.17 * R), shadow, 0, 0, 0.11)
  const mark = measuring(world, mat, info)
  const lathe = machine(world, mat, info)
  const camera = new T.OrthographicCamera(-120, 120, 85, -85, 0.1, 1700)
  camera.up.set(0, 0, 1)
  camera.position.set(315, -450, 316)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.35
  controls.maxZoom = 8
  controls.zoomToCursor = true
  controls.update()
  const draw = () => renderer.render(scene, camera)
  controls.addEventListener('change', draw)
  let width = 1,
    height = 1,
    phase = 0
  function display(t, force = false) {
    if (!force && t >= 0.68 && t <= 0.91 && phase >= 0.68 && phase <= 0.91) return
    phase = t
    const start = S(t, 0.25, 0.297),
      end = S(t, 0.647, 0.68),
      turn = start - end
    const transfer = S(t, 0.91, 0.977),
      carry = S(t, 0.91, 0.934) - S(t, 0.949, 0.991)
    const follow = S(t, 0.924, 0.999)
    mark(t)
    lathe.root.visible = t >= 0.28 && t < 0.674
    lathe.root.position.x = -232 * (1 - S(t, 0.28, 0.308) + S(t, 0.64, 0.674))
    work.rotation.y = -Math.PI + (Math.PI / 2) * (start + end)
    work.rotation.z = lathe.root.visible ? -lathe.update(t) : 0
    work.material.uniforms.polish.value = 1 - turn
    const trayX = 95 + turn * 164,
      trayY = 21
    station.position.set(trayX, trayY, -H / 2 - 0.15)
    shadow.uniforms.amount.value = 0.45 * S(t, 0.968, 0.991)
    work.position.set(trayX * transfer, trayY * transfer, carry * 16)
    world.position.set(-trayX * follow, -trayY * follow, 0)
    const aspect = width / height
    const span = Math.max(
      124 + turn * 25 + end * 20 + 15 * follow,
      (173 + turn * 36 + end * 21 + 24 * follow) / aspect,
    )
    const cx = lerp(width > 890 ? 0.343 : width > 650 ? 0.38 : 0.5, 0.46, follow)
    const cy = 0.48 - 0.079 * start + 0.022 * follow
    camera.left = (-span * aspect) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.setViewOffset(width, height, width * (0.5 - cx), height * (0.5 - cy), width, height)
    draw()
  }
  function resize() {
    width = host.clientWidth || 1
    height = host.clientHeight || 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(width, height, false)
    display(phase, true)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const items = new Set(Object.values(mat))
      scene.traverse((node) => {
        if (node.geometry) items.add(node.geometry)
        if (node.material) items.add(node.material)
        if (node.isSprite) items.add(node.material.map)
        if (node.isInstancedMesh) items.add(node)
      })
      for (const item of items) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function LatheScene({ part, progress = 0 }) {
  const host = useRef(),
    app = useRef()
  useLayoutEffect(() => {
    const current = mount(host.current, part)
    app.current = current
    return () => {
      current.dispose()
      app.current = null
    }
  }, [part.positions, part.indices])
  useLayoutEffect(() => app.current?.display(progress), [progress, part.positions, part.indices])
  return <div className="lathe-scene" ref={host} style={{ position: 'absolute', inset: 0 }} />
}
