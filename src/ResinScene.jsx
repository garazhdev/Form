import React, { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { add, group, tray } from './mill/machine.js'
import { metalKit } from './mill/materials.js'
import { apparatus } from './resin/printer.js'

const mix = T.MathUtils.lerp
const interval = (t, a, b) => T.MathUtils.smoothstep(t, a, b)

function model(parent, parts, plane) {
  const object = group(parent),
    bounds = new T.Box3()
  const material = new T.MeshStandardMaterial({
    color: 0xe7dcc6,
    roughness: 0.56,
    metalness: 0,
    clippingPlanes: [plane],
  })
  for (const part of parts) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(part.positions, 3))
    geo.setIndex(Array.from(part.indices))
    if (part.normals?.length === part.positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(part.normals, 3))
    else geo.computeVertexNormals()
    geo.computeBoundingBox()
    bounds.union(geo.boundingBox)
    add(object, geo, material)
  }
  // One frame and uniform scale for the entire assembly, including gaps.
  const center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3())
  const scale = Math.min(45 / Math.max(0.001, size.x, size.y), 89 / Math.max(0.001, size.z))
  for (const mesh of object.children)
    mesh.geometry.translate(-center.x, -center.y, -center.z).scale(scale, scale, scale)
  size.multiplyScalar(scale)
  return { object, size, material }
}

function lightRig(scene) {
  scene.add(new T.HemisphereLight(0xfffcf6, 0xcfcacf, 2.05))
  const key = new T.DirectionalLight(0xfffef9, 1.52)
  key.position.set(6, -2, 9)
  const rim = new T.DirectionalLight(0xfff8e6, 1.38)
  rim.position.set(-6, 3, 4)
  scene.add(key, rim)
}

function footprint(parent, size) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { amount: { value: 0 } },
    vertexShader: `varying vec2 p;
      void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;uniform float amount;
      void main(){gl_FragColor=vec4(.08,.115,.138,amount*(1.-smoothstep(.22,.5,length(p))));}`,
  })
  add(parent, new T.PlaneGeometry(Math.max(size.x * 1.31, 15), Math.max(size.y * 1.31, 15)), mat, 0, 0, 0.08)
  return mat
}

function mount(host, parts) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x0b0b0b)
  renderer.localClippingEnabled = true
  const canvas = renderer.domElement
  canvas.setAttribute(
    'aria-label',
    'Resin printing preview. Drag to orbit, right-drag to pan, scroll to zoom.',
  )
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    touchAction: 'none',
    cursor: 'grab',
  })
  host.append(canvas)
  const scene = new T.Scene(),
    world = group(scene),
    station = group(world)
  const metals = metalKit(),
    printer = apparatus(world, metals)
  const plane = new T.Plane(new T.Vector3(0, 0, 1), 0)
  const { object, size, material } = model(world, parts, plane)
  const H = size.z
  tray(station, metals, Math.max(27, size.x - 10), Math.max(27, size.y - 10))
  const shade = footprint(station, size)
  lightRig(scene)
  const camera = new T.OrthographicCamera(-135, 135, 95, -95, 0.1, 1500)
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
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function display(t, force = false) {
    // Text-only stages hold a single pose. The controls still redraw on input.
    const resting = t >= 0.4 && t <= 0.91
    if (!force && resting && phase >= 0.4 && phase <= 0.91) {
      phase = t
      return
    }
    phase = t
    const printed = T.MathUtils.clamp((t - 0.012) / 0.318, 0, 1)
    const cycles = printed * 18,
      u = cycles % 1
    const expose = interval(u, 0.025, 0.22) * (1 - interval(u, 0.43, 0.62))
    const peel = interval(u, 0.53, 0.77) * (1 - interval(u, 0.77, 1))
    const lift = interval(t, 0.33, 0.354)
    const unmount = interval(t, 0.354, 0.38)
    const upright = interval(t, 0.36, 0.4)
    const transfer = interval(t, 0.91, 0.969)
    const airborne = interval(t, 0.91, 0.932) - interval(t, 0.949, 0.98)
    const follow = interval(t, 0.927, 0.991)
    const settle = interval(t, 0.952, 0.991)
    const stageZ = 0.38 + H * printed + peel * 1.22 + lift * 11.8
    printer.root.visible = t < 0.38
    printer.root.position.x = -221 * unmount
    printer.shield.position.z = unmount * 155
    printer.paint(printed, stageZ + 25 * unmount, reduced.matches ? 0 : expose * 0.85)
    const trayX = mix(116, 90, upright),
      trayY = mix(2, 20, upright)
    station.position.set(trayX, trayY, 0)
    object.rotation.x = Math.PI * (1 - upright)
    object.position.set(
      trayX * transfer,
      trayY * transfer,
      mix(stageZ - H / 2, H / 2 + 0.12, upright) + airborne * 15 + Math.sin(upright * Math.PI) * 14,
    )
    // The active surface is the top of the vat. Clip below it so the
    // inverted part grows without changing the original mesh or its scale.
    const targetZ = mix(34, H / 2, upright)
    world.position.set(-trayX * follow, -trayY * follow, -targetZ)
    plane.constant = t < 0.33 ? targetZ : 1000
    material.roughness = mix(0.39, 0.59, upright)
    shade.uniforms.amount.value = interval(t, 0.949, 0.981) * 0.45
    const panel = width > 900 ? 0.343 : width > 650 ? 0.384 : 0.5
    const aspect = width / height
    const printingSpan = Math.max(193, 268 / aspect)
    const uprightSpan = Math.max(110 + H * 0.9, (180 + H * 0.9) / aspect)
    const passing = interval(t, 0.91, 0.95) - interval(t, 0.95, 0.996)
    const span = mix(printingSpan, uprightSpan, upright) * (1 + 0.19 * passing - 0.158 * settle)
    const cx = width * panel
    const baseY = mix(0.644, 0.435, upright) + settle * 0.003
    const cy = height * baseY - ((1 - upright) * targetZ * 0.866 * height) / span
    camera.left = (-span * aspect) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height)
    draw()
  }
  function resize() {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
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
      const geometries = new Set(),
        materials = new Set(Object.values(metals))
      scene.traverse((node) => {
        if (node.geometry) geometries.add(node.geometry)
        if (node.material) materials.add(node.material)
      })
      for (const item of [...geometries, ...materials]) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function ResinScene({ parts, progress = 0 }) {
  const host = useRef(),
    app = useRef()
  useLayoutEffect(() => {
    const current = mount(host.current, parts)
    app.current = current
    return () => {
      current.dispose()
      app.current = null
    }
  }, [parts])
  useLayoutEffect(() => app.current?.display(progress), [parts, progress])
  return (
    <div
      className="resin-scene"
      ref={host}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#0b0b0b' }}
    />
  )
}
