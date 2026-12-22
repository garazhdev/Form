import { useRef, useLayoutEffect } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { group, add } from '../mill/machine.js'
import { metalKit } from '../mill/materials.js'
import { timber } from './tools/stock.js'
import { organize, contacts, X, Z } from './assembly/layout.js'
import { table, screw, bottle, screwdriver } from './assembly/tools.js'

const { smoothstep, clamp, lerp } = T.MathUtils
const vec = (...xyz) => new T.Vector3(...xyz)
function grain(item, i) {
  const mat = timber(i * 8.5, 1.02 + (i % 3) * 0.015)
  const swizzle = ['xyz', 'yxz', 'zxy'][item.axis]
  mat.vertexShader = mat.vertexShader
    .replace('v=position;', 'v=position.' + swizzle + '*.24;')
    .replace('abs(normal.x)', 'abs(normal.' + swizzle[0] + ')')
  mat.fragmentShader = mat.fragmentShader.replace('growth)-tight;', '.45+(growth-.45)*.52)-tight*.48;')
  return mat
}
function shadowTexture() {
  const n = 128,
    a = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = Math.abs(x / n - 0.5) * 2,
        v = Math.abs(y / n - 0.5) * 2
      a.set([20, 11, 4, Math.max(0, 1 - u ** 3) * Math.max(0, 1 - v ** 3) * 255], 4 * (y * n + x))
    }
  const t = new T.DataTexture(a, n, n)
  t.magFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
function mount(host, parts, steps) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;cursor:grab;touch-action:none'
  canvas.setAttribute('aria-label', 'Wood assembly preview. Drag to orbit and scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1000, 1000, 800, -800, 1, 23000)
  camera.up.set(0, 0, 1)
  renderer.setClearColor(0x0a0a0a)
  const { entries, size, w, d } = organize(parts, steps)
  const kit = metalKit(),
    shade = shadowTexture()
  table(scene, w, d)
  for (const [i, item] of entries.entries()) {
    item.obj = add(scene, item.geo, item.hardware ? kit.spun : grain(item, i))
    item.shadow = add(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ map: shade, transparent: true, opacity: 0.24, depthWrite: false }),
    )
  }
  const driver = screwdriver(scene),
    glue = bottle(scene)
  const jobs = steps.map((s, i) => {
    const joints = contacts(entries, s, i)
    const movers = entries.filter((e) => e.at === i)
    if (s.operation === 'glue' && joints.length) {
      // Place the receiver first and keep its mating surface exposed.
      const { board, other } = joints[0]
      movers.sort(
        (a, b) => Number(a === board) - Number(b === board) || Number(b === other) - Number(a === other),
      )
    }
    return { joints, movers, fasteners: [] }
  })
  let serial = 0
  for (const [i, s] of steps.entries()) {
    if (s.operation !== 'screw') continue
    const { joints, fasteners } = jobs[i]
    for (const j of joints.slice(0, 3)) {
      const bolt = screw(scene, kit)
      const thickness = Math.abs(j.board.dims.dot(j.normal))
      const depth = Math.abs(j.other.dims.dot(j.normal))
      bolt.scale.z = (thickness + Math.min(16, depth * 0.6)) / 45
      const start = vec(-w / 2 + 125 + (serial % 15) * 83, -d / 2 + 100 + Math.floor(serial / 15) * 18, 5)
      fasteners.push({ ...j, bolt, start, index: i })
      serial++
    }
  }
  const bead = group(scene)
  for (let i = -1; i <= 1; i++) add(bead, new T.SphereGeometry(4, 14, 8), kit.white, 0, i * 8, 0)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.3
  controls.maxZoom = 10
  controls.zoomToCursor = true
  const draw = () => renderer.render(scene, camera)
  let manual = false,
    W,
    H,
    idx = 0,
    progress = 0
  controls.addEventListener('start', () => {
    manual = true
  })
  controls.addEventListener('change', draw)
  const flipIndex = steps.findIndex((s) => s.operation === 'flip')

  const topBound = (i) =>
    Math.max(-size.z / 2, ...entries.filter((e) => e.at <= i).map((e) => e.bounds.max.z))
  function display(index, pct) {
    idx = clamp(index, 0, steps.length - 1)
    progress = clamp(pct, 0, 1)
    const step = steps[idx],
      { joints, movers, fasteners } = jobs[idx]
    const turn =
      step.operation === 'finish' || (flipIndex >= 0 && idx > flipIndex)
        ? 1
        : step.operation === 'flip'
          ? smoothstep(progress, 0.08, 0.9)
          : 0
    const inverse = new T.Quaternion().setFromAxisAngle(X, Math.PI * (1 - turn))
    const angle = Math.PI * turn
    const offset = (Math.abs(Math.cos(angle)) * size.z) / 2 + Math.sin(angle) * (size.y / 2 + 108)
    const previous = topBound(idx - 1)
    const raised =
      previous <= -size.z / 2 ? topBound(idx) : lerp(previous, topBound(idx), smoothstep(progress, 0, 0.18))
    const z = turn === 0 ? raised : offset
    const goal = (p) => p.clone().applyQuaternion(inverse).addScaledVector(Z, z)
    const gluing = step.operation === 'glue' && joints.length > 0
    const firstGlue = gluing && movers.length > 1
    const limit = step.operation === 'screw' && fasteners.length ? 0.46 : 0.95
    const extent = new T.Box3()
    for (const item of entries) {
      const current = movers.indexOf(item)
      let t = idx > item.at ? 1 : 0
      if (current >= 0) {
        const begin = gluing
          ? firstGlue && current === 0
            ? 0
            : 0.6
          : 0.03 + (current / Math.max(movers.length, 1)) * limit * 0.49
        const end = gluing ? (firstGlue && current === 0 ? 0.2 : 0.98) : begin + limit * 0.48
        t = smoothstep(progress, begin, end)
      }
      const { obj, initial, start, shadow } = item
      obj.position.lerpVectors(start, goal(item.goal), t)
      obj.position.z += Math.sin(t * Math.PI) * Math.min(565, 145 + size.z * 0.76)
      obj.quaternion.slerpQuaternions(initial, inverse, t)
      if (!item.hardware) {
        const emphasize =
          step.operation === 'layout' && progress < 0.78 ? 1 - smoothstep(progress, 0.55, 0.78) : 0
        obj.material.uniforms.shade.value = 1.02 + emphasize * 0.1
      }
      obj.updateMatrixWorld()
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox()
      extent.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld)
      const h = Math.max(0, extent.min.z)
      shadow.position.set(obj.position.x + 3, obj.position.y + 5, 0.48)
      shadow.scale.set(
        extent.max.x - extent.min.x + 52 + h * 0.4,
        extent.max.y - extent.min.y + 52 + h * 0.4,
        1,
      )
      shadow.material.opacity = 0.38 * Math.exp(-h / 141)
    }
    let close = 0,
      look = vec(0, 0, size.z * 0.2),
      focus = look
    glue.visible = driver.visible = bead.visible = false
    if (gluing) {
      const j = joints[0],
        a = smoothstep(progress, 0.16, 0.31),
        b = smoothstep(progress, 0.5, 0.64)
      const point = goal(j.mid),
        normal = j.normal.clone().applyQuaternion(inverse)
      const upright = normal.clone().addScaledVector(Z, 0.23).normalize()
      glue.visible = a > b
      glue.quaternion.setFromUnitVectors(Z, upright)
      glue.position.copy(point).addScaledVector(upright, (1 - a + b) * 200)
      bead.position.copy(point)
      bead.visible = progress > 0.29 && progress < 0.94
      if (Math.abs(normal.y) > 0.5) bead.rotation.x = Math.PI / 2
      else bead.rotation.x = 0
      bead.scale.setScalar(smoothstep(progress, 0.27, 0.5) * (1 - smoothstep(progress, 0.84, 0.94)))
      close = smoothstep(progress, 0.11, 0.3) - smoothstep(progress, 0.56, 0.79)
      focus = point.clone().addScaledVector(upright, 59)
    }
    for (const [i, job] of jobs.entries()) {
      for (const [j, f] of job.fasteners.entries()) {
        const lead = job.movers.length ? 0.46 : 0.03
        const time = (progress - lead) / (0.965 - lead)
        const pass = i < idx ? 1 : i > idx ? 0 : clamp(time * job.fasteners.length - j, 0, 1)
        const normal = f.normal.clone().applyQuaternion(inverse),
          point = goal(f.point)
        const fly = smoothstep(pass, 0, 0.34),
          drive = smoothstep(pass, 0.36, 0.88)
        const head = point.clone().addScaledVector(normal, f.bolt.scale.z * 42 * (1 - drive))
        f.bolt.position.lerpVectors(f.start, head, fly)
        f.bolt.position.z += Math.sin(fly * Math.PI) * 145
        f.bolt.quaternion
          .setFromUnitVectors(Z, X)
          .slerp(new T.Quaternion().setFromUnitVectors(Z, normal), fly)
        f.bolt.rotateZ(drive * Math.PI * 9)
        if (pass > 0 && pass < 1) {
          const engage = smoothstep(pass, 0.17, 0.35) - smoothstep(pass, 0.88, 1)
          driver.visible = engage > 0
          driver.position.copy(head).addScaledVector(normal, 1.8 * f.bolt.scale.z + (1 - engage) * 159)
          driver.quaternion.setFromUnitVectors(Z, normal)
          driver.rotateZ(drive * Math.PI * 9)
          if (j === 0) {
            close = smoothstep(pass, 0, 0.33) - smoothstep(pass, 0.72, 1)
            focus = point.clone().addScaledVector(normal, 91)
          }
        }
      }
    }
    if (!manual) {
      const finish = step.operation === 'finish' ? 1 : step.operation === 'flip' ? turn : 0
      const range = Math.max(w * 0.81 + d * 0.56, d * 0.82 + w * 0.37)
      const aspect = W / H
      const available = W > 870 ? 0.675 : W > 635 ? 0.74 : 1
      const wide = Math.max(0.72 * d + 0.48 * size.z, (range / (aspect * available)) * 1.015)
      const final = Math.max(1120, 1440 / (aspect * available))
      const span = lerp(lerp(wide, final, finish), Math.max(435, 705 / (aspect * available)), close)
      look.z = lerp(look.z, size.z * 0.53, finish)
      look.lerp(focus, close)
      camera.position.copy(look).add(vec(5800, -8150, 6260))
      controls.target.copy(look)
      camera.lookAt(look)
      camera.left = (-span * aspect) / 2
      camera.right = -camera.left
      camera.top = span / 2
      camera.bottom = -span / 2
      camera.setViewOffset(W, H, (W * (1 - available)) / 2, H * 0.064, W, H)
    }
    draw()
  }
  const resize = () => {
    W = host.clientWidth || 1
    H = host.clientHeight || 1
    renderer.setPixelRatio(Math.min(1.8, devicePixelRatio))
    renderer.setSize(W, H, false)
    manual = false
    display(idx, progress)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const resources = new Set([shade])
      scene.traverse((m) => {
        if (m.material) resources.add(m.material)
        if (m.geometry) resources.add(m.geometry)
      })
      resources.forEach((r) => r.dispose())
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function Assemble({ parts, steps, index = 0, progress = 0 }) {
  const host = useRef(),
    view = useRef()
  useLayoutEffect(() => {
    if (!steps?.length || !parts?.length) return
    const model = mount(host.current, parts, steps)
    view.current = model
    return () => {
      view.current = null
      model.dispose()
    }
  }, [parts, steps])
  useLayoutEffect(() => view.current?.display(index, progress), [parts, steps, index, progress])
  return <div className="wood-assembly" ref={host} style={{ position: 'absolute', inset: 0 }} />
}
