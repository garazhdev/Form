import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { response, section } from './beam.js'

// Interpolate the undeformed member coordinates before evaluating bending stress.
// This preserves the neutral axis even when the deflection is exaggerated.
function heatMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      origin: { value: new T.Vector3() },
      along: { value: new T.Vector3() },
      halfDepth: { value: 1 },
    },
    vertexShader: `
      attribute vec3 rest;
      uniform vec3 origin, along;
      uniform float halfDepth;
      varying vec2 beamPosition;
      varying float light;
      void main(){
        vec3 p = rest - origin;
        beamPosition = vec2(dot(p,along),p.z/halfDepth);
        light = .86 + .14 * abs(dot(normal,vec3(.29,.2,.94)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 beamPosition;
      varying float light;
      void main(){
        float t=clamp((1.-abs(beamPosition.x))*abs(beamPosition.y),0.,1.);
        vec3 c = mix(vec3(.033,.085,.32),vec3(.03,.4,.68),smoothstep(.0,.28,t));
        c = mix(c,vec3(.11,.58,.37),smoothstep(.23,.54,t));
        c = mix(c,vec3(1.,.8,.015),smoothstep(.48,.75,t));
        c = mix(c,vec3(1.,.045,.006),smoothstep(.68,.94,t));
        c = mix(c,vec3(.72,.01,.005),smoothstep(.94,1.,t));
        gl_FragColor = vec4(c*light,1.);
        #include <colorspace_fragment>
      }`,
  })
}
const vec = (...xyz) => new T.Vector3(...xyz)

export function createScene(canvas, parts, theme, choose, tags) {
  const dark = theme === 'dark'
  const scene = new T.Scene()
  scene.background = new T.Color(dark ? '#0a0a0a' : '#f5f6f7')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 1e7)
  camera.up.set(0, 0, 1)
  const controls = new OrbitControls(camera, canvas)
  controls.zoomToCursor = true
  controls.minZoom = 0.08
  controls.maxZoom = 100
  controls.rotateSpeed = 0.72
  controls.screenSpacePanning = true
  const ghost = new T.MeshBasicMaterial({
    color: dark ? 0xc2c5ca : 0x687487,
    transparent: true,
    opacity: dark ? 0.053 : 0.13,
    depthWrite: false,
  })
  const surface = new T.MeshStandardMaterial({ color: dark ? 0xa1b3ce : 0x7891ba, roughness: 0.75 })
  const heat = heatMaterial()
  scene.add(new T.HemisphereLight(0xffffff, 0x999999, 1.6))
  const sun = new T.DirectionalLight(0xfff9eb, 1.7)
  sun.position.set(5, -3, 9)
  scene.add(sun)
  const models = []
  const bounds = new T.Box3()
  const line = new T.LineBasicMaterial({
    color: dark ? 0xd5d7de : 0x374353,
    opacity: dark ? 0.135 : 0.3,
    transparent: true,
    depthWrite: false,
  })
  for (const p of parts) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(p.positions, 3))
    geo.setIndex(Array.from(p.indices))
    if (p.normals?.length === p.positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(p.normals, 3))
    else geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, ghost)
    const edges = p.edges?.length
      ? new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p.edges, 3))
      : new T.EdgesGeometry(geo, 28)
    const outlines = new T.LineSegments(edges, line)
    mesh.userData.part = p.id
    mesh.userData.available = !!section(p)
    models.push({ mesh, outlines })
    scene.add(mesh, outlines)
    bounds.expandByPoint(vec(...p.bounds[0]))
    bounds.expandByPoint(vec(...p.bounds[1]))
  }
  const center = bounds.getCenter(vec())
  const span = bounds.isEmpty() ? 1 : bounds.getSize(vec()).length() || 1
  const ground = new T.GridHelper(span * 4, 180, dark ? 0xd4895a : 0xc87e53, dark ? 0x524640 : 0xa7a7aa)
  ground.rotation.x = Math.PI / 2
  ground.position.z = bounds.isEmpty() ? 0 : bounds.min.z - 0.002
  ground.material.transparent = true
  ground.material.opacity = dark ? 0.13 : 0.15
  ground.material.depthWrite = false
  scene.add(ground)
  const flex = new T.Mesh(new T.BoxGeometry(), heat)
  flex.frustumCulled = false
  flex.visible = false
  scene.add(flex)
  let anchors = []
  function placeTags() {
    for (const [i, node] of [...tags.children].entries()) {
      if (!anchors[i]) continue
      const p = anchors[i].clone().project(camera)
      node.style.left = ((p.x + 1) * width) / 2 + 'px'
      node.style.top = ((1 - p.y) * height) / 2 + 'px'
    }
  }
  function bend(values, result, magnify) {
    flex.visible = !!result
    anchors = []
    if (!result) return
    const { axis, length, width: w, height: h, center: c } = active
    const g = new T.BoxGeometry(axis ? w : length, axis ? length : w, h, axis ? 1 : 120, axis ? 120 : 1, 2)
    g.translate(...c)
    const p = g.attributes.position
    g.setAttribute('rest', p.clone())
    const sag = result.deflection * magnify
    for (let i = 0; i < p.count; i++) {
      const x = p.getComponent(i, axis) - c[axis]
      p.setZ(i, p.getZ(i) - sag * response(x, values.span).displacement)
    }
    flex.geometry.dispose()
    flex.geometry = g
    const at = (along, z, side = 0) =>
      vec(...c)
        .addScaledVector(vec(0, 0, 1), z)
        .setComponent(axis, c[axis] + along)
        .setComponent(1 - axis, c[1 - axis] + side)
    anchors = [
      at(0, h / 2 - sag),
      at(-values.span / 2, -h / 2),
      at(values.span / 2, -h / 2),
      at(0, -h / 2 - sag),
    ]
  }
  let active,
    config,
    assembly = true,
    panel = true,
    width = 1,
    height = 1,
    frame
  function draw() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      renderer.render(scene, camera)
      placeTags()
    })
  }
  function size() {
    width = canvas.clientWidth || 1
    height = canvas.clientHeight || 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(width, height, false)
    const wide = width > 700
    const reserved = panel && wide ? 416 : 0
    const inset = parseFloat(getComputedStyle(canvas).getPropertyValue('--host-bottom')) || 0
    const below = Math.min(height * 0.77, inset + (panel && !wide ? Math.min(height * 0.53, 420) : 0))
    const scale =
      (active?.length || span) / Math.max(1, Math.min((width - reserved) * 0.94, (height - below) * 1.36))
    const horizontal = (width * scale) / 2,
      vertical = (height * scale) / 2
    camera.left = -horizontal + (reserved * scale) / 2
    camera.right = horizontal + (reserved * scale) / 2
    camera.top = vertical - (below * scale) / 2
    camera.bottom = -vertical - (below * scale) / 2
    camera.near = span * 0.001
    camera.far = span * 30
    camera.updateProjectionMatrix()
    draw()
  }
  function reset() {
    const offset = active?.axis === 1 ? vec(1, 0.72, 0.69) : vec(0.72, -1, 0.69)
    const target = active ? vec(...active.center) : center
    camera.position.copy(target).addScaledVector(offset.normalize(), span * 3)
    controls.target.copy(target)
    camera.zoom = 1
    controls.update()
    size()
  }
  function update(part, values, result, expanded, magnify) {
    const ready = !!result
    const changeAxis = config?.part !== values.part
    active = section(part)
    config = values
    if (panel !== expanded) {
      panel = expanded
      size()
    }
    for (const { mesh, outlines } of models) {
      const selected = mesh.userData.part === part?.id
      mesh.material = selected ? surface : ghost
      mesh.visible = selected ? !ready : assembly
      outlines.visible = mesh.visible
    }
    if (ready) {
      heat.uniforms.origin.value.set(...active.center)
      heat.uniforms.along.value.set(0, 0, 0).setComponent(active.axis, 2 / values.span)
      heat.uniforms.halfDepth.value = active.height / 2
    }
    bend(values, result, magnify)
    if (changeAxis) reset()
    draw()
  }
  const hit = new T.Raycaster()
  const targets = models.map((x) => x.mesh).filter((m) => m.userData.available)
  function pick(e) {
    const rect = canvas.getBoundingClientRect()
    hit.setFromCamera(
      { x: ((e.clientX - rect.left) / width) * 2 - 1, y: 1 - ((e.clientY - rect.top) / height) * 2 },
      camera,
    )
    return hit.intersectObjects(
      targets.filter((t) => t.visible),
      false,
    )[0]?.object.userData.part
  }
  let start
  const down = (e) => {
    start = e.button === 0 ? [e.clientX, e.clientY] : null
  }
  function up(e) {
    if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 4) {
      const id = pick(e)
      if (id && id !== config?.part) choose(id)
    }
    start = null
  }
  const move = (e) => {
    if (!e.buttons) canvas.style.cursor = pick(e) ? 'pointer' : 'grab'
  }
  const observer = new ResizeObserver(size)
  observer.observe(canvas)
  controls.addEventListener('change', draw)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('dblclick', reset)
  reset()
  function dispose() {
    observer.disconnect()
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('dblclick', reset)
    controls.removeEventListener('change', draw)
    controls.dispose()
    if (frame) cancelAnimationFrame(frame)
    const materials = new Set([ghost, surface, line, heat])
    scene.traverse((obj) => {
      obj.geometry?.dispose()
      if (obj.material) materials.add(obj.material)
    })
    for (const material of materials) material.dispose()
    renderer.dispose()
  }
  return {
    update,
    resize: size,
    reset,
    dispose,
    grid() {
      ground.visible = !ground.visible
      draw()
    },
    ghost() {
      assembly = !assembly
      for (const { mesh, outlines } of models) {
        if (mesh.userData.part !== config?.part) {
          mesh.visible = outlines.visible = assembly
        }
      }
      draw()
    },
  }
}
