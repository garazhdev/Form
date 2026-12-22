import React, { useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import Controls, { renderCubes } from './ViewControls.jsx'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import './viewport.css'

const V = (...xyz) => new THREE.Vector3(...xyz)
const xyz = ['X', 'Y', 'Z']
const home = [0.567, -0.824, 0.57]
const viewHome = (up) => (up === 'Y' ? [home[0], home[2], -home[1]] : home)
const clamp = THREE.MathUtils.clamp
const factor = (units) => (units === 'imperial' ? 25.4 : 1)
const distanceLabel = (v, units) => mm(v / factor(units)) + (units === 'imperial' ? ' in' : ' mm')
const extent = (box) => Math.max(box.getSize(V()).length(), 0.001)
const center = (box) => box.getCenter(V())
const equal = (a, b) => a?.length === b?.length && a.every((v, i) => v === b[i])
const mm = (n) => Number(n.toFixed(3)).toString()
const fov = 32
const tangent = Math.tan(THREE.MathUtils.degToRad(fov / 2))
const defaults = {
  style: 'Technical',
  color: 'Part colors',
  edges: true,
  up: 'Z',
  section: false,
  pinned: true,
  scale: true,
  grid: 'auto',
  shadows: true,
  projection: 'Orthographic',
  tool: 'Select',
  axis: 0,
  cut: 50,
  reverse: false,
}

// Build a small pick target only for full, inward-facing circular openings.
// Partial rounds and external bosses are not holes. Keep a true sampled rim
// point for the agent, never an invented point in the middle of empty space.
function openings({ positions, normals, indices, surfaces = [] }) {
  if (!normals?.length) return []
  const result = []
  for (const f of surfaces) {
    if (f.type !== 'cylinder' || !f.axisPoint || !f.axis || !f.count) continue
    const origin = V(...f.axisPoint),
      axis = V(...f.axis)
    const first = indices[f.start] * 3
    if (V().fromArray(positions, first).sub(origin).dot(V().fromArray(normals, first)) >= 0) continue
    const vertices = new Set(indices.slice(f.start, f.start + f.count))
    const points = [...vertices].map((i) => V().fromArray(positions, 3 * i))
    const depths = points.map((p) => p.dot(axis))
    const range = depths.reduce(([a, b], t) => [Math.min(t, a), Math.max(t, b)], [Infinity, -Infinity])
    for (const depth of range) {
      const ring = points.filter((p, i) => Math.abs(depths[i] - depth) < Math.max(f.diameter * 1e-5, 1e-5))
      if (ring.length < 10) continue
      const center = origin.clone().addScaledVector(axis, depth - origin.dot(axis))
      const x = ring[0].clone().sub(center).normalize(),
        y = V().crossVectors(axis, x)
      const theta = (p) => {
        const radial = p.clone().sub(center)
        return Math.atan2(radial.dot(y), radial.dot(x))
      }
      ring.sort((a, b) => theta(a) - theta(b))
      if (ring.some((p, i) => p.distanceTo(ring[(i + 1) % ring.length]) > f.diameter * 0.33)) continue
      result.push({
        surface: f,
        ring,
        center,
        plane: new THREE.Plane().setFromNormalAndCoplanarPoint(axis, center),
      })
    }
  }
  return result
}

// In a closed solid the front and back faces cancel in the stencil, except
// where the clipping plane removed one of them. Fill only those cut surfaces.
function sectionCap() {
  const cap = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.ShaderMaterial({
      stencilWrite: true,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilRef: 0,
      stencilWriteMask: 0,
      vertexShader: `void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        void main(){
          float stripe = abs(mod(gl_FragCoord.x + gl_FragCoord.y, 10.) - 5.);
          vec3 ink = mix(vec3(.008),vec3(.478,.495,.534),smoothstep(.05,1.15,stripe));
          gl_FragColor = vec4(ink,1.);
          #include <colorspace_fragment>
        }`,
    }),
  )
  cap.renderOrder = -1
  return cap
}

function stencilFaces(geo, plane) {
  return [THREE.BackSide, THREE.FrontSide].map((side, i) => {
    const stencil = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        side,
        colorWrite: false,
        depthWrite: false,
        depthTest: false,
        clippingPlanes: [plane],
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: i ? THREE.DecrementWrapStencilOp : THREE.IncrementWrapStencilOp,
      }),
    )
    stencil.renderOrder = -3 + i
    return stencil
  })
}

function solid(part, plane) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3))
  geo.setIndex(Array.from(part.indices))
  if (part.normals?.length === part.positions.length)
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(part.normals, 3))
  else geo.computeVertexNormals()
  geo.computeBoundingBox()
  const box = geo.boundingBox.clone(),
    pivot = center(box)
  // Place the manipulator at the part centre even when vertices are world coordinates.
  const root = new THREE.Group()
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      roughness: 0.54,
      metalness: 0.08,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      clipShadows: true,
    }),
  )
  mesh.position.copy(pivot).negate()
  mesh.castShadow = mesh.receiveShadow = true
  const curves = part.edges?.length
    ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(part.edges, 3))
    : new THREE.EdgesGeometry(geo, 25)
  const edges = new THREE.LineSegments(
    curves,
    new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }),
  )
  edges.position.copy(mesh.position)
  edges.renderOrder = 2
  root.position.copy(pivot)
  const ghost = new THREE.LineSegments(
    curves,
    new THREE.LineBasicMaterial({ color: 0xaaaaaa, transparent: true, opacity: 0.18, depthWrite: false }),
  )
  ghost.position.copy(mesh.position)
  root.add(mesh, edges, ghost)
  root.name = part.id
  const stencil = stencilFaces(geo, plane)
  mesh.add(...stencil)
  return { root, mesh, edges, box, pivot, part, stencil, ghost }
}

// Compute line coverage in screen pixels. Off-axis rows disappear as they become too dense.
function workplane() {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        ink: { value: new THREE.Color() },
        spacing: { value: 10 },
        opacity: { value: 0.3 },
        yUp: { value: false },
        axisTint: { value: new THREE.Color() },
        bed: { value: new THREE.Vector2() },
        focus: { value: new THREE.Vector2() },
        radius: { value: 150 },
      },
      vertexShader: `
      varying vec2 p;
      uniform bool yUp;
      void main(){
        vec4 world = modelMatrix * vec4(position,1.);
        p=yUp?world.xz:world.xy;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
      fragmentShader: `
      uniform vec3 ink,axisTint;
      uniform float spacing, opacity, radius;
      uniform vec2 focus, bed;
      varying vec2 p;
      float grid(vec2 uv){
        vec2 w=max(fwidth(uv),vec2(1e-6));
        vec2 dist=abs(fract(uv-.5)-.5)/w;
        vec2 coverage=(1.-smoothstep(vec2(0.),vec2(.94),dist))*(1.-smoothstep(vec2(.16),vec2(.45),w));
        return max(coverage.x,coverage.y);
      }
      void main(){
        vec2 pixels=max(fwidth(p),vec2(1e-6));
        float intensity=max(.058*grid(p/(spacing*.2)),grid(p/spacing));
        float fade=1.-smoothstep(radius*.23,radius,length(p-focus));
        vec2 a=1.-smoothstep(vec2(0.),vec2(.85),abs(p)/pixels);
        a=max(a,grid(p/spacing)*(1.-smoothstep(vec2(2.),vec2(3.5),abs(p)/pixels)));
        vec3 c=mix(ink,mix(axisTint,vec3(.76,.26,.17),a.y),max(a.x,a.y));
        float alpha=max(intensity*opacity,max(a.x,a.y)*.52)*fade;
        if(bed.x>0.){
          vec2 q=(abs(p)-bed*.5)/pixels;
          float d=max(q.x,q.y);
          c=mix(ink,vec3(.06,.28,.75),.3);
          alpha=(.09+intensity*opacity+.57*(1.-smoothstep(.2,1.5,abs(d))))*(1.-smoothstep(0.,1.,d));
        }
        gl_FragColor = vec4(c,alpha);
        #include <colorspace_fragment>
      }`,
    }),
  )
}

function free(object) {
  object.traverse((child) => {
    child.geometry?.dispose()
    child.material?.dispose()
  })
  object.removeFromParent()
}

function mount(element, setReadout, setTip, setFailure, setClip) {
  const canvas = element.querySelector('canvas')
  const scale = element.querySelector('.vp-scale')
  const probe = element.querySelector('.vp-inset')
  let environment,
    clipBox,
    cutAt,
    spacing = 10
  const hiddenPlane = new THREE.Plane()
  let ruler = element.querySelector('.vp-distance')
  let backdrop
  const scene = new THREE.Scene()
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    stencil: true,
    alpha: false,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.localClippingEnabled = true
  const sky = new THREE.HemisphereLight(0xf7fbff, 0xc5ccdc, 1.52)
  sky.position.set(0, 0, 1)
  const key = new THREE.DirectionalLight(0xfffbf6, 2.38)
  key.castShadow = true
  key.shadow.mapSize.set(1536, 1536)
  key.shadow.radius = 4
  key.shadow.bias = -0.00035
  const rim = new THREE.DirectionalLight(0xdceaff, 1.55)
  rim.position.set(2, 3, 1)
  const front = new THREE.DirectionalLight(0xffffff, 0.65)
  front.position.set(2, -2, 0.25)
  const floor = workplane()
  const cap = sectionCap()
  scene.add(cap)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.ShadowMaterial({
      opacity: 0.19,
      depthWrite: false,
      color: 0x010101,
    }),
  )
  shadow.receiveShadow = true
  shadow.renderOrder = 1
  scene.add(sky, key, key.target, rim, front, floor, shadow)
  const iso = new THREE.OrthographicCamera(),
    perspective = new THREE.PerspectiveCamera(fov)
  for (const cam of [iso, perspective]) {
    cam.up.set(0, 0, 1)
    cam.position.set(...home).multiplyScalar(100)
  }
  let camera = iso,
    w = 1,
    h = 1,
    fitOffset = 0,
    rightOffset = 0,
    raf = 0,
    disposed = false,
    autoFit = true
  let items = [],
    props = {},
    cfg = defaults,
    hover,
    click,
    points = [],
    dragStart
  const world = new THREE.Box3(),
    clipPlane = new THREE.Plane()
  const cast = new THREE.Raycaster()
  const move = new TransformControls(camera, canvas)
  move.enabled = false
  move.size = 0.78
  scene.add(move.getHelper())
  function controls() {
    const orbit = new OrbitControls(camera, canvas)
    orbit.zoomToCursor = true
    orbit.screenSpacePanning = true
    orbit.mouseButtons.MIDDLE = THREE.MOUSE.PAN
    orbit.rotateSpeed = 0.75
    orbit.zoomSpeed = 1.15
    let navigating = false
    orbit.addEventListener('change', () => {
      if (navigating) autoFit = false
      request()
    })
    orbit.addEventListener('start', () => {
      navigating = true
      setHover(null)
    })
    orbit.addEventListener('end', () => {
      navigating = false
    })
    return orbit
  }
  let orbit = controls()
  move.addEventListener('change', request)
  move.addEventListener('dragging-changed', (e) => {
    orbit.enabled = !e.value
  })
  move.addEventListener('mouseDown', () => {
    dragStart = move.object.position.clone()
    click = null
    setHover(null)
  })
  move.addEventListener('objectChange', () => {
    renderer.shadowMap.needsUpdate = true
    const d = move.object.position.clone().sub(dragStart).toArray().map(mm)
    setReadout(d.map((value, i) => xyz[i] + ' ' + value).join('   ') + ' mm')
  })
  move.addEventListener('mouseUp', () => {
    if (!dragStart || !move.object) return
    const delta = move.object.position.clone().sub(dragStart)
    move.object.position.copy(dragStart)
    dragStart = null
    setReadout('')
    renderer.shadowMap.needsUpdate = true
    if (delta.length() > 0.0005)
      props.onMove(
        move.object.name,
        delta.toArray().map((v) => Number(mm(v))),
      )
  })

  function request() {
    if (!disposed && !raf) raf = requestAnimationFrame(paint)
  }
  function visibleBounds(ids) {
    const box = new THREE.Box3()
    for (const i of items) {
      if (i.root.visible && (!ids?.length || ids.includes(i.part.id))) {
        i.mesh.updateWorldMatrix(true, false)
        box.union(i.box.clone().applyMatrix4(i.mesh.matrixWorld))
      }
    }
    if (props.bed && !ids?.length) {
      const [x, y] = props.bed
      box.expandByPoint(V(-x / 2, -y / 2, 0))
      box.expandByPoint(V(x / 2, y / 2, 0))
    }
    return box.isEmpty() ? world.clone() : box
  }
  function projection() {
    iso.left = -w / 2
    iso.right = w / 2
    iso.top = h / 2
    iso.bottom = -h / 2
    perspective.aspect = w / h
    if (fitOffset || rightOffset || camera.view?.enabled)
      camera.setViewOffset(w, h, rightOffset, fitOffset, w, h)
    else camera.updateProjectionMatrix()
  }
  function insets() {
    rightOffset = Math.min(w * 0.62, probe.offsetWidth) / 2
    const lift = props.mode === 'build' ? 0 : Math.min(54, h * 0.075)
    fitOffset = Math.min(h * 0.65, (props.bottomInset || 0) + lift) / 2
  }
  function fit(dir, ids) {
    const box = visibleBounds(ids)
    const focus = center(box)
    const away = dir ? V(...dir).normalize() : camera.position.clone().sub(orbit.target).normalize()
    const right = V().crossVectors(camera.up, away).normalize()
    const up = V().crossVectors(away, right)
    const half = box.getSize(V()).multiplyScalar(0.5)
    // Frame the object in the unobstructed height while drawing the grid
    // behind the floating composer. Preserve the orbit pivot on the part.
    insets()
    const visibleHeight = h - fitOffset * 2,
      visibleWidth = w - rightOffset * 2
    const coverage = Math.min(0.796, Math.max(0.55, 1 - 128 / visibleHeight))
    let distance = 0
    // Project all eight corners. Include each corner's depth for perspective.
    for (const x of [-half.x, half.x])
      for (const y of [-half.y, half.y])
        for (const z of [-half.z, half.z]) {
          const corner = V(x, y, z)
          const span =
            h * Math.max(Math.abs(right.dot(corner)) / visibleWidth, Math.abs(up.dot(corner)) / visibleHeight)
          const depth = camera === iso ? 0 : away.dot(corner)
          distance = Math.max(distance, span / (tangent * coverage) + depth)
        }
    distance = Math.max(distance, extent(box) * 0.08)
    if (camera === iso) iso.zoom = h / (2 * distance * tangent)
    orbit.target.copy(focus)
    camera.position.copy(focus).addScaledVector(away, camera === iso ? extent(world) * 3 : distance)
    projection()
    orbit.update()
    autoFit = !ids?.length
    request()
  }
  function project(next) {
    if (camera === next) return
    const away = camera.position.clone().sub(orbit.target)
    if (next === iso) iso.zoom = h / (2 * away.length() * tangent)
    away.setLength(next === iso ? extent(world) * 3 : h / (2 * iso.zoom * tangent))
    camera = next
    camera.position.copy(orbit.target).add(away)
    orbit.object = camera
    move.camera = camera
    projection()
    orbit.update()
    request()
  }

  function overlays() {
    if (!ruler?.isConnected) {
      ruler = element.querySelector('.vp-distance')
      if (!ruler) return
    }
    renderCubes(element, camera.quaternion.clone().invert())
    const projectPoint = (p) => {
      const v = p.clone().project(camera)
      return [(v.x + 1) * w * 0.5, (1 - v.y) * h * 0.5]
    }
    if (cfg.section && clipBox) {
      const outline = element.querySelector('.vp-cut-guide')
      if (outline) {
        const [a, b] = [0, 1, 2].filter((i) => i !== cfg.axis)
        const box = clipBox.clone().expandByScalar(extent(clipBox) * 0.012)
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([i, j]) => {
          return projectPoint(
            V()
              .setComponent(cfg.axis, cutAt)
              .setComponent(a, (i ? box.max : box.min).getComponent(a))
              .setComponent(b, (j ? box.max : box.min).getComponent(b)),
          )
        })
        outline.querySelector('polygon').setAttribute('points', corners.map((p) => p.join(',')).join(' '))
        const handle = element.querySelector('.vp-cut-handle')
        if (handle) {
          const [x, y] = corners.sort((p, q) => p[1] - q[1])[0]
          const pivot = center(clipBox).setComponent(cfg.axis, cutAt),
            q = projectPoint(pivot),
            r = projectPoint(pivot.clone().addScaledVector(clipPlane.normal, -extent(clipBox) * 0.03))
          handle.style.left = clamp(x, 75, w - 2 * rightOffset - 78) + 'px'
          handle.style.top = clamp(y + 12, 80, h - 2 * fitOffset - 70) + 'px'
          handle.querySelector('svg').style.transform =
            'rotate(' + Math.atan2(r[1] - q[1], r[0] - q[0]) + 'rad)'
        }
      }
    }
    const p = points.map((point) => point.clone().project(camera))
    ruler.style.display = p.length && p.every((q) => Math.abs(q.z) <= 1) ? 'block' : 'none'
    for (const [i, q] of p.entries()) {
      const x = (q.x + 1) * w * 0.5,
        y = (1 - q.y) * h * 0.5
      const dot = ruler.querySelectorAll('circle')[i],
        line = ruler.querySelector('line')
      dot.setAttribute('cx', x)
      dot.setAttribute('cy', y)
      line.setAttribute('x' + (i + 1), x)
      line.setAttribute('y' + (i + 1), y)
    }
    ruler.querySelector('line').style.display = ruler.querySelectorAll('circle')[1].style.display =
      p.length === 2 ? '' : 'none'
  }
  function paint() {
    raf = 0
    if (disposed || renderer.getContext().isContextLost()) return
    const size = extent(world),
      distance = camera.position.distanceTo(orbit.target)
    const span = camera === iso ? h / iso.zoom : 2 * distance * tangent
    camera.near = camera === iso ? 0.0001 * size : Math.max(size * 0.000001, distance * 0.0008)
    camera.far = Math.max(
      distance + size * 10,
      camera.position.distanceTo(center(world)) + size * 12,
      span * 8,
    )
    projection()
    const unit = (span * 42) / h
    const power = Math.pow(10, Math.floor(Math.log10(unit)))
    const step = [1, 2, 5, 10].find((v) => v * power >= unit) * power
    const u = floor.material.uniforms
    scale.hidden = !cfg.scale || camera !== iso || !items.length || props.mode === 'build'
    if (!scale.hidden) {
      const label = distanceLabel(step, props.units)
      if (scale.textContent !== label) scale.textContent = label
      scale.style.width = step * iso.zoom + 'px'
    }
    const yUp = u.yUp.value
    u.focus.value.set(orbit.target.x, yUp ? orbit.target.z : orbit.target.y)
    u.radius.value = span * Math.max((w - rightOffset * 2) / h, 1) * 0.745
    spacing = step
    u.spacing.value = Number(cfg.grid) || step
    if (props.bed) {
      floor.position.set(0, 0, floor.position.z)
      floor.scale.set(props.bed[0] * 1.1, props.bed[1] * 1.1, 1)
    } else {
      if (yUp) floor.position.set(orbit.target.x, floor.position.y, orbit.target.z)
      else floor.position.set(orbit.target.x, orbit.target.y, floor.position.z)
      floor.scale.setScalar(u.radius.value * 2.1)
    }
    renderer.render(scene, camera)
    overlays()
  }
  function resize() {
    const width = element.clientWidth,
      height = element.clientHeight
    if (!(width && height)) return
    w = width
    h = height
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    insets()
    projection()
    if (autoFit && !world.isEmpty()) fit()
    request()
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(element)
  resizeObserver.observe(probe)
  resize()
  function styleItems() {
    const standard = cfg.color === 'Standard' && props.mode !== 'build',
      realistic = cfg.color === 'Realistic',
      wire = cfg.style === 'Wireframe',
      xray = cfg.style === 'X-ray'
    for (const i of items) {
      const selected = props.selection.includes(i.part.id),
        hot = (hover === i && cfg.tool === 'Select') || props.hoveredPart === i.part.id
      const mat = i.mesh.material
      i.mesh.receiveShadow = realistic || !standard
      const faces = (props.highlights?.length ? props.highlights : [props.surface]).filter(
        (f) => f?.part === i.part.id,
      )
      mat.color.set(standard ? '#a7a9b1' : i.part.color || '#8cacc4')
      if (selected && !faces.length && props.feature == null) mat.color.lerp(new THREE.Color('#3889fa'), 0.74)
      else if (hot && !faces.length) mat.color.lerp(new THREE.Color('#5195e2'), 0.53)
      const signature = faces.length
        ? mat.color.getHex() + ':' + faces.map((f) => f.start + '-' + f.count).join(',')
        : ''
      if (signature !== i.highlight) {
        i.highlight = signature
        if (faces.length) {
          const geo = i.mesh.geometry
          if (!geo.getAttribute('color'))
            geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(i.part.positions.length), 3))
          const colors = geo.getAttribute('color')
          for (let n = 0; n < colors.count; n++) colors.setXYZ(n, mat.color.r, mat.color.g, mat.color.b)
          for (const face of faces)
            for (let k = face.start; k < face.start + face.count; k++)
              colors.setXYZ(i.part.indices[k], 0.065, 0.315, 0.98)
          colors.needsUpdate = true
        }
        mat.vertexColors = !!faces.length
        mat.needsUpdate = true
      }
      if (faces.length) mat.color.set(0xffffff)
      mat.metalness = realistic ? (i.part.finish === 'metal' ? 0.74 : 0.17) : 0.045
      mat.roughness = realistic
        ? i.part.finish === 'metal'
          ? 0.28
          : i.part.finish === 'matte'
            ? 0.92
            : 0.48
        : 0.77
      mat.envMapIntensity = realistic ? 0.38 : 0.69
      mat.emissive.set(0)
      if (mat.transparent !== xray) {
        mat.transparent = xray
        mat.needsUpdate = true
      }
      mat.depthWrite = !xray
      mat.wireframe = wire
      mat.opacity = xray ? (selected ? 0.42 : 0.2) : 1
      mat.polygonOffset = !wire
      i.edges.visible = cfg.edges || selected || hot
      i.edges.material.color.set(
        selected && !faces.length ? 0x185699 : hot ? 0x2c6099 : xray ? 0xe7ebf1 : 0x06080b,
      )
      i.edges.material.opacity = selected || hot ? 0.57 : xray ? 0.24 : 0.69
      i.edges.material.depthTest = !xray
    }
    request()
  }
  function setHover(item) {
    if (hover === item) return
    hover = item
    if (!item) setTip(null)
    canvas.style.cursor = ['Measure', 'Section'].includes(cfg.tool) ? 'crosshair' : item ? 'pointer' : 'grab'
    styleItems()
  }
  function throughHole() {
    let best = Infinity,
      hit
    for (const item of items) {
      if (!item.root.visible) continue
      for (const opening of (item.openings ??= openings(item.part))) {
        const { plane, center, surface, ring } = opening
        const q = cast.ray.intersectPlane(plane, V())
        if (!q || q.distanceTo(center) > surface.diameter * 0.5) continue
        const distance = q.distanceTo(cast.ray.origin)
        if (distance >= best) continue
        best = distance
        const point = ring.reduce((a, b) => (a.distanceToSquared(q) < b.distanceToSquared(q) ? a : b))
        hit = { item, point, faceIndex: surface.start / 3 }
      }
    }
    return hit
  }
  function pick(event) {
    const rect = canvas.getBoundingClientRect()
    cast.setFromCamera(
      {
        x: (2 * (event.clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (event.clientY - rect.top)) / rect.height,
      },
      camera,
    )
    const hits = cast.intersectObjects(
      items.filter((i) => i.root.visible).map((i) => i.mesh),
      false,
    )
    const hit = hits.find(
      (v) => !cfg.section || cfg.tool === 'Section' || clipPlane.distanceToPoint(v.point) >= 0,
    )
    if (!hit) {
      if (cfg.tool === 'Select' && !cfg.section && !props.explode && props.mode === 'design')
        return throughHole()
      return
    }
    hit.item = items.find((i) => i.mesh === hit.object)
    return hit
  }
  function down(e) {
    click = e.button === 0 && e.isPrimary && !move.dragging ? [e.clientX, e.clientY] : null
    if (!e.isPrimary) click = null
    setHover(null)
  }
  function pointer(e) {
    if (props.mode === 'build' && !props.onSelect) return
    if (click && Math.hypot(click[0] - e.clientX, click[1] - e.clientY) > 4) click = null
    if (e.buttons || move.dragging || (move.enabled && move.axis)) return setHover(null)
    const hit = pick(e)
    setHover(hit?.item)
    if (hit && cfg.tool === 'Select' && !props.selection.length)
      setTip({
        name: hit.item.part.name,
        x: Math.max(8, Math.min(e.offsetX + 14, w - 164)),
        y: Math.max(6, e.offsetY - 38),
      })
  }
  function up(e) {
    if (props.mode === 'build' && !props.onSelect) return
    if (!click || Math.hypot(click[0] - e.clientX, click[1] - e.clientY) > 4) return
    click = null
    const hit = pick(e)
    if (cfg.tool === 'Section') {
      if (hit) props.placeCut(hit.point.getComponent(cfg.axis))
      return
    }
    if (cfg.tool === 'Measure') {
      if (!hit) return
      if (points.length === 2) points = []
      const p = hit.point
      if (e.shiftKey) {
        const { a, b, c } = hit.face
        const vertices = [a, b, c].map((v) =>
          V()
            .fromBufferAttribute(hit.object.geometry.attributes.position, v)
            .applyMatrix4(hit.object.matrixWorld),
        )
        p.copy(vertices.sort((x, y) => x.distanceToSquared(p) - y.distanceToSquared(p))[0])
      }
      points.push(p)
      setReadout(
        points.length === 2
          ? '≈ ' + distanceLabel(points[0].distanceTo(points[1]), props.units) + '  ·  Mesh distance'
          : 'Pick a second point',
      )
      request()
      return
    }
    const id = hit?.item.part.id,
      chosen = props.selection
    if (e.shiftKey && id)
      props.onSelect(chosen.includes(id) ? chosen.filter((i) => i !== id) : [...chosen, id])
    else {
      const face =
        hit &&
        !props.explode &&
        props.mode === 'design' &&
        hit.item.part.surfaces?.find(
          (f) => hit.faceIndex * 3 >= f.start && hit.faceIndex * 3 < f.start + f.count,
        )
      props.onSelect(
        id ? [id] : [],
        face ? { ...face, part: id, meshPoint: hit.point.toArray().map((v) => +v.toFixed(4)) } : null,
      )
    }
  }
  function cancel() {
    click = null
    if (move.dragging) {
      move.reset()
      move.pointerUp(null)
    }
  }
  const listeners = {
    pointerdown: down,
    pointermove: pointer,
    pointerup: up,
    pointerleave: () => setHover(null),
    pointercancel: cancel,
    webglcontextlost: (e) => {
      e.preventDefault()
      setFailure('Graphics context lost. Waiting for the GPU…')
    },
    webglcontextrestored: () => {
      setFailure('')
      renderer.shadowMap.needsUpdate = true
      request()
    },
  }
  for (const [name, fn] of Object.entries(listeners)) canvas.addEventListener(name, fn)

  function update(next, settings) {
    const change =
      !props.parts ||
      next.parts.length !== items.length ||
      items.some(
        (i, n) =>
          i.part.id !== next.parts[n].id ||
          i.part.positions !== next.parts[n].positions ||
          i.part.indices !== next.parts[n].indices,
      )
    const first = !items.length,
      bedChange = !equal(next.bed || [], props.bed || [])
    const insetChange =
      next.bottomInset !== props.bottomInset || next.panel !== props.panel || next.mode !== props.mode
    const poseChange =
      props.motion?.degrees !== next.motion?.degrees ||
      props.motion?.axis !== next.motion?.axis ||
      props.motion?.id !== next.motion?.id ||
      !equal(props.motion?.origin || [], next.motion?.origin || [])
    const arrangement =
      change ||
      poseChange ||
      next.explode !== props.explode ||
      !equal(next.hidden, props.hidden || []) ||
      bedChange
    const clipChange =
      cfg.section !== settings.section ||
      cfg.tool !== settings.tool ||
      cfg.reverse !== settings.reverse ||
      cfg.cut !== settings.cut ||
      cfg.axis !== settings.axis
    const resetRuler = arrangement || clipChange
    const redraw =
      arrangement ||
      insetChange ||
      clipChange ||
      cfg !== settings ||
      next.theme !== props.theme ||
      next.backdrop !== props.backdrop ||
      next.hoveredPart !== props.hoveredPart ||
      next.units !== props.units ||
      next.surface !== props.surface ||
      next.feature !== props.feature ||
      next.highlights !== props.highlights ||
      !equal(next.selection, props.selection || []) ||
      items.some((i, n) => i.part.color !== next.parts[n]?.color)
    const upChange = cfg.up !== settings.up
    props = next
    cfg = settings
    if (!redraw) return
    if (insetChange) insets()
    if (upChange) {
      orbit.dispose()
      for (const cam of [iso, perspective]) cam.up.set(0, cfg.up === 'Y' ? 1 : 0, cfg.up === 'Z' ? 1 : 0)
      orbit = controls()
    }
    if (!resetRuler && cfg.tool === 'Measure' && points.length === 2)
      setReadout('≈ ' + distanceLabel(points[0].distanceTo(points[1]), props.units) + '  ·  Mesh distance')
    if (resetRuler) {
      cancel()
      points = []
      setReadout('')
      setHover(null)
      canvas.style.cursor = ['Measure', 'Section'].includes(cfg.tool) ? 'crosshair' : 'grab'
    }
    if (change) {
      move.detach()
      for (const i of items) free(i.root)
      items = props.parts.map((part) => solid(part, clipPlane))
      world.makeEmpty()
      for (const i of items) {
        scene.add(i.root)
        world.union(i.box)
      }
      if (world.isEmpty()) world.set(V(-50, -50, 0), V(50, 50, 20))
    }
    const size = extent(world)
    const mid = center(world)
    orbit.minDistance = size * 0.0005
    orbit.maxDistance = size * 150
    orbit.minZoom = h / (size * 150)
    orbit.maxZoom = h / (size * 0.0005)
    for (const [n, i] of items.entries()) {
      i.part = props.parts[n]
      i.root.visible = !props.hidden.includes(i.part.id)
      if (!arrangement) continue
      const away = i.pivot.clone().sub(mid)
      if (away.length() < size * 0.00001) away.set(0, 0, 0)
      else away.normalize()
      // Movable previews stay separate from the committed world-space mesh.
      i.root.quaternion.identity()
      i.root.position.copy(i.pivot)
      if (props.motion?.id === i.part.id) {
        const { axis, origin, degrees } = props.motion
        const base = V(...origin)
        i.root.quaternion.setFromAxisAngle(V().setComponent(axis, 1), THREE.MathUtils.degToRad(degrees))
        i.root.position.sub(base).applyQuaternion(i.root.quaternion).add(base)
      }
      i.root.position.addScaledVector(away, props.explode * size * 0.45)
    }
    const box = visibleBounds(),
      focus = center(box),
      span = extent(box)
    const low = box.min.getComponent(cfg.axis),
      high = box.max.getComponent(cfg.axis)
    const cutoff = low + ((high - low) * cfg.cut) / 100
    clipBox = box
    cutAt = cutoff
    const cutting = cfg.section
    cap.visible = cutting && cfg.style !== 'Wireframe'
    if (cutting) {
      const sign = cfg.reverse ? -1 : 1
      clipPlane.normal.set(0, 0, 0).setComponent(cfg.axis, -sign)
      clipPlane.constant = sign * cutoff
      cap.position.copy(focus).setComponent(cfg.axis, cutoff)
      cap.quaternion.setFromUnitVectors(V(0, 0, 1), clipPlane.normal.clone().negate())
      cap.scale.setScalar(span * 1.01)
      hiddenPlane.copy(clipPlane).negate()
      setClip((prev) => (prev.low === low && prev.high === high ? prev : { low, high }))
    }
    for (const i of items) {
      i.ghost.visible = cutting && cfg.tool === 'Section'
      if (i.ghost.visible && !i.ghost.material.clippingPlanes) {
        i.ghost.material.clippingPlanes = [hiddenPlane]
        i.ghost.material.needsUpdate = true
      }
      for (const face of i.stencil) face.visible = cap.visible
      for (const material of [i.mesh.material, i.edges.material]) {
        if (!!material.clippingPlanes?.length !== cutting) {
          material.clippingPlanes = cutting ? [clipPlane] : null
          material.needsUpdate = true
        }
      }
    }
    const active =
      cfg.tool === 'Move' &&
      !props.motion &&
      props.selection.length === 1 &&
      items.find((i) => i.root.visible && props.selection[0] === i.part.id)
    move.enabled = !!active
    if (active) move.attach(active.root)
    else move.detach()
    const realistic = cfg.color === 'Realistic'
    if (realistic && !environment) {
      const studio = new RoomEnvironment(),
        gen = new THREE.PMREMGenerator(renderer)
      environment = gen.fromScene(studio, 0.05)
      studio.dispose()
      gen.dispose()
    }
    scene.environment = realistic ? environment.texture : null
    sky.intensity = realistic ? 0.84 : 1.52
    key.intensity = realistic ? 1.82 : 2.38
    const dark = props.theme !== 'light'
    // CSS color-mix and host colors may use spaces Three.js cannot parse.
    if (!scene.background || backdrop !== props.backdrop) {
      backdrop = props.backdrop
      const swatch = document.createElement('canvas')
      swatch.width = swatch.height = 1
      const ctx = swatch.getContext('2d')
      ctx.fillStyle = backdrop
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      scene.background = new THREE.Color((r << 16) | (g << 8) | b)
    }
    floor.visible = !!props.bed || (!!items.length && cfg.grid !== 'off')
    const u = floor.material.uniforms
    u.ink.value.set(dark ? 0x939393 : 0x63728a)
    u.axisTint.value.set(0x68a78c)
    u.opacity.value = props.bed ? 0.35 : dark ? 0.16 : 0.22
    u.bed.value.set(...(props.bed || [0, 0]))
    const yUp = (u.yUp.value = cfg.up === 'Y' && !props.bed)
    const heightAxis = yUp ? 1 : 2
    floor.rotation.x = shadow.rotation.x = yUp ? -Math.PI / 2 : 0
    floor.position.setComponent(
      heightAxis,
      (props.bed ? 0 : box.min.getComponent(heightAxis)) - span * 0.0005,
    )
    shadow.position
      .copy(focus)
      .setComponent(heightAxis, floor.position.getComponent(heightAxis) + span * 0.0001)
    shadow.scale.setScalar(span * 4)
    shadow.visible = cfg.shadows && cfg.style !== 'Wireframe' && cfg.style !== 'X-ray'
    shadow.material.opacity = dark ? 0.23 : 0.17
    key.castShadow = shadow.visible
    key.position.copy(focus).addScaledVector(V(-0.62, -1.88, 1.48), span)
    key.target.position.copy(focus)
    Object.assign(key.shadow.camera, {
      left: -span * 0.8,
      right: span * 0.8,
      top: span * 0.8,
      bottom: -span * 0.8,
      near: span * 0.01,
      far: span * 5,
    })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = span * 0.00065
    renderer.shadowMap.needsUpdate = true
    project(cfg.projection === 'Perspective' ? perspective : iso)
    if (first || bedChange || upChange) fit(viewHome(cfg.up))
    else if (autoFit && (insetChange || (arrangement && !poseChange && !change))) fit()
    styleItems()
  }

  return {
    update,
    fit,
    cancel,
    home() {
      fit(viewHome(cfg.up))
    },
    redraw: request,
    spacing() {
      return spacing
    },
    save() {
      return {
        position: camera.position.toArray(),
        target: orbit.target.toArray(),
        projection: cfg.projection,
        up: cfg.up,
        zoom: camera.zoom,
      }
    },
    recall(view) {
      project(view.projection === 'Perspective' ? perspective : iso)
      camera.position.fromArray(view.position)
      orbit.target.fromArray(view.target)
      camera.zoom = view.zoom
      autoFit = false
      orbit.update()
      request()
    },
    cutDrag() {
      if (!clipBox) return
      const p = center(clipBox),
        q = p.clone()
      q.setComponent(cfg.axis, clipBox.max.getComponent(cfg.axis))
      p.setComponent(cfg.axis, clipBox.min.getComponent(cfg.axis))
      const d = q.project(camera).sub(p.project(camera))
      return [d.x * w * 0.5, -d.y * h * 0.5]
    },
    // Reuse the current WebGL context for previews. Do not export user geometry or alter the camera.
    sample() {
      const box = visibleBounds(),
        focus = center(box),
        size = extent(box)
      const preview = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.001, size * 10)
      preview.up.set(0, 0, 1)
      preview.position.copy(focus).addScaledVector(V(...home), size * 2)
      preview.lookAt(focus)
      const crop = Math.min(canvas.width, canvas.height * 1.28)
      preview.right = (size * 0.445 * canvas.width) / crop
      preview.top = (size * 0.445 * canvas.height) / crop
      preview.left = -preview.right
      preview.bottom = -preview.top
      preview.updateProjectionMatrix()
      const target = document.createElement('canvas')
      target.width = 308
      target.height = 240
      const temp = new THREE.Scene()
      temp.background = new THREE.Color(props.theme === 'light' ? 0xe6e6e6 : 0x3c3c3c)
      temp.add(sky.clone(), front.clone(), rim.clone())
      const light = key.clone()
      light.castShadow = false
      temp.add(light)
      const material = new THREE.MeshStandardMaterial({
        color: 0xa7a9b1,
        roughness: 0.77,
        side: THREE.DoubleSide,
      })
      const line = new THREE.LineBasicMaterial({ color: 0x1f2329, transparent: true, opacity: 0.65 })
      const curves = new THREE.Group()
      temp.add(curves)
      for (const i of items)
        if (i.root.visible) {
          const mesh = new THREE.Mesh(i.mesh.geometry, material)
          mesh.applyMatrix4(i.mesh.matrixWorld)
          temp.add(mesh)
          const edge = new THREE.LineSegments(i.edges.geometry, line)
          edge.applyMatrix4(i.mesh.matrixWorld)
          curves.add(edge)
        }
      const result = [false, true].map((transparent) => {
        curves.visible = !transparent
        material.transparent = transparent
        material.opacity = transparent ? 0.14 : 1
        material.depthWrite = !transparent
        material.needsUpdate = true
        renderer.render(temp, preview)
        const ch = (crop * 240) / 308
        target
          .getContext('2d')
          .drawImage(canvas, (canvas.width - crop) / 2, (canvas.height - ch) / 2, crop, ch, 0, 0, 308, 240)
        return target.toDataURL()
      })
      material.dispose()
      line.dispose()
      request()
      return result
    },
    capture() {
      move.getHelper().visible = false
      renderer.render(scene, camera)
      canvas.toBlob((blob) => {
        if (blob && !disposed) props.onCapture(blob)
      }, 'image/png')
      move.getHelper().visible = move.enabled
      request()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      for (const [name, fn] of Object.entries(listeners)) canvas.removeEventListener(name, fn)
      orbit.dispose()
      move.detach()
      move.getHelper().removeFromParent()
      move.dispose()
      environment?.dispose()
      key.shadow.dispose()
      free(scene)
      renderer.dispose()
      // A real project switch detaches its canvas. A React development remount reuses it.
      queueMicrotask(() => {
        if (!canvas.isConnected) renderer.forceContextLoss()
      })
    },
  }
}

export default function Viewport({
  bottomInset = 0,
  parts = [],
  selection = [],
  hidden = [],
  explode = 0,
  mode = 'design',
  motion = null,
  panel = false,
  theme = 'dark',
  units = 'engineering',
  ...args
}) {
  const root = useRef(null),
    engine = useRef(null)
  const [config, setConfig] = useState(defaults)
  const [readout, setReadout] = useState(''),
    [tip, setTip] = useState(null)
  const [failure, setFailure] = useState(''),
    [clip, setClip] = useState({ low: 0, high: 1 })
  const edit = (patch) => setConfig((c) => ({ ...c, ...patch }))
  const pose = mode === 'check' ? motion : null
  const movable = !!args.onMove && !explode && mode !== 'build' && !pose
  const editor = mode !== 'build'
  const { low, high } = clip
  const placeCut = (v) => edit({ cut: clamp((100 * (v - low)) / (high - low || 1), 0, 100) })
  useLayoutEffect(() => {
    try {
      engine.current = mount(root.current, setReadout, setTip, setFailure, setClip)
      return () => {
        engine.current.dispose()
        engine.current = null
      }
    } catch (err) {
      console.error('3D viewport initialization failed', err)
      setFailure('WebGL 2 is unavailable. Enable hardware acceleration and reopen Form.')
    }
  }, [])
  useLayoutEffect(() => {
    if ((!movable && config.tool === 'Move') || (explode && config.tool === 'Measure'))
      edit({ tool: 'Select' })
    if (!editor && (config.tool !== 'Select' || config.section || config.up !== 'Z'))
      edit({ tool: 'Select', section: false, up: 'Z' })
    engine.current?.update(
      {
        ...args,
        backdrop: getComputedStyle(root.current).backgroundColor,
        bottomInset,
        parts,
        selection,
        hidden,
        mode,
        motion: pose,
        explode,
        theme,
        units,
        panel,
        placeCut,
      },
      config,
    )
  })
  return (
    <div
      ref={root}
      className={'vp-stage ' + (theme === 'light' ? 'vp-light' : '') + (panel ? ' vp-panel' : '')}
      style={{ '--vp-safe': 'max(' + bottomInset + 'px,var(--host-bottom,0px))' }}
    >
      <span className="vp-inset" />
      <canvas
        data-testid="viewport"
        data-highlight-count={args.highlights?.length || 0}
        aria-label="3D model. Drag to orbit, right-drag to pan, scroll to zoom."
      />
      <div className="vp-scale" aria-label="Orthographic scale" hidden />
      <svg className="vp-distance">
        <line />
        <circle r="4" />
        <circle r="4" />
      </svg>
      {failure ? (
        <div className="vp-error" role="alert">
          {failure}
        </div>
      ) : (
        editor &&
        parts.length > 0 && (
          <>
            {tip && (
              <div className="vp-tip" style={{ left: tip.x, top: tip.y }}>
                {tip.name}
              </div>
            )}
            <Controls
              {...args}
              {...{
                engine,
                parts,
                selection,
                hidden,
                explode,
                panel,
                units,
                mode,
                movable,
                config,
                edit,
                readout,
                clip,
                placeCut,
              }}
            />
          </>
        )
      )}
    </div>
  )
}
