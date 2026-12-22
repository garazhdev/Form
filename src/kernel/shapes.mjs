import * as cad from 'replicad'
import { numbers } from './numbers.mjs'

const zero = [0, 0, 0]
const axes = ['X', 'Y', 'Z']
const common = ['op', 'name', 'label', 'at', 'rotate']
const fields = new Map(
  Object.entries({
    box: ['size', 'radius'],
    sphere: ['diameter'],
    cylinder: ['diameter', 'height'],
    cone: ['diameter', 'topDiameter', 'height'],
    step: ['base64'],
    revolve: ['points'],
    extrude: ['points', 'height', 'twist'],
    fillet: ['radius', 'axis', 'children'],
    chamfer: ['radius', 'axis', 'children'],
    cut: ['children', 'suppressed'],
    fuse: ['children', 'suppressed'],
    intersect: ['children', 'suppressed'],
    mirror: ['plane', 'children'],
    array: ['count', 'angle', 'axis', 'step', 'children'],
  }),
)

function polygon(points) {
  if (points.at(-1).every((n, i) => n === points[0][i])) points = points.slice(0, -1)
  if (points.length < 3) throw Error('A polygon requires at least three distinct points')
  const pen = cad.draw(points[0])
  for (const p of points.slice(1)) pen.lineTo(p)
  return pen.close()
}

// Replicad's rounded rectangles start by drawing a bottom edge. At the
// radius limit that edge can vanish. Orient slots horizontally first.
function box(x, y, z, r) {
  if (r < 0 || 2 * r > Math.min(x, y))
    throw Error('Corner radius must be between zero and half the shorter side')
  if (!r) return cad.makeBox([-x / 2, -y / 2, -z / 2], [x / 2, y / 2, z / 2])
  if (2 * r === x && x === y) return cad.makeCylinder(r, z, [0, 0, -z / 2])
  if (2 * r === x) return box(y, x, z, r).rotate(90, zero, 'Z')
  return cad
    .drawRoundedRectangle(x, y, r)
    .sketchOnPlane('XY', -z / 2)
    .extrude(z)
}

export function compiler(params) {
  const num = numbers(params)
  let count = 0
  function positive(value, name) {
    const x = num(value)
    if (x < 0.001 || x > 100000) throw Error(name + ' must be 0.001–100000 mm')
    return x
  }
  function vector(values, n = 3) {
    if (!Array.isArray(values) || values.length !== n)
      throw Error('Expected an array of ' + n + ' coordinates')
    return values.map(num)
  }
  function transform(shape, rotate = zero, at = zero) {
    for (const [i, angle] of vector(rotate).entries())
      if (angle % 360) shape = shape.rotate(angle % 360, zero, axes[i])
    const translation = vector(at)
    return translation.some(Boolean) ? shape.translate(translation) : shape
  }

  async function build(node, depth = 0) {
    if (!node || typeof node !== 'object' || ++count > 320 || depth > 32)
      throw Error('Expected a shape within 320 nodes and depth 32')
    let shape
    const { op, children } = node
    if (!fields.has(op)) throw Error('Unknown shape operation ' + op)
    for (const key of Object.keys(node)) {
      if (!common.includes(key) && !fields.get(op).includes(key))
        throw Error('Unknown ' + op + ' field ' + key)
      if (['name', 'label'].includes(key) && (typeof node[key] !== 'string' || node[key].length > 160))
        throw Error('Feature labels must be text up to 160 characters')
    }
    switch (op) {
      case 'box': {
        const [x, y, z] = vector(node.size).map((v) => positive(v, 'Box side'))
        const r = num(node.radius ?? 0)
        shape = box(x, y, z, r)
        break
      }
      case 'sphere':
        shape = cad.makeSphere(positive(node.diameter, 'Diameter') / 2)
        break
      case 'cylinder': {
        const h = positive(node.height, 'Height')
        shape = cad.makeCylinder(positive(node.diameter, 'Diameter') / 2, h, [0, 0, -h / 2])
        break
      }
      case 'cone': {
        const r = positive(node.diameter, 'Diameter') / 2
        const h = positive(node.height, 'Height') / 2
        const t = num(node.topDiameter ?? 0) / 2
        if (t < 0) throw Error('Negative top diameter')
        const points = [
          [0, -h],
          [r, -h],
          [t, h],
        ]
        if (t) points.push([0, h])
        shape = polygon(points).sketchOnPlane('XZ').revolve('Z')
        break
      }
      case 'revolve':
      case 'extrude': {
        if (!Array.isArray(node.points) || node.points.length < 3 || node.points.length > 256)
          throw Error('A polygon requires 3–256 points')
        const points = node.points.map((p) => vector(p, 2))
        if (op === 'revolve') {
          if (points.some(([r]) => r < 0)) throw Error('Revolution radii must be nonnegative')
          shape = polygon(points).sketchOnPlane('XZ').revolve('Z')
        } else {
          const h = positive(node.height, 'Height')
          const twistAngle = num(node.twist ?? 0)
          if (Math.abs(twistAngle) > 720) throw Error('Maximum twist is 720 degrees')
          shape = polygon(points)
            .sketchOnPlane('XY')
            .extrude(h, { twistAngle })
            .translateZ(-h / 2)
        }
        break
      }
      case 'step': {
        if (typeof node.base64 !== 'string' || node.base64.length > 11184812)
          throw Error('STEP input must be base64 up to 8 MiB decoded')
        const data = Buffer.from(node.base64, 'base64')
        if (
          data.length > 8388608 ||
          !data.subarray(0, 128).toString().trimStart().startsWith('ISO-10303-21;')
        )
          throw Error('Expected a STEP Part 21 file up to 8 MiB')
        shape = await cad.importSTEP(new Blob([data]))
        break
      }
      case 'mirror': {
        if (!Array.isArray(children) || children.length !== 1) throw Error('Mirror requires one child')
        if (!['XY', 'YZ', 'XZ'].includes(node.plane)) throw Error('Mirror plane must be XY, YZ or XZ')
        shape = (await build(children[0], depth + 1)).mirror(node.plane, zero)
        break
      }
      case 'array': {
        if (!Array.isArray(children) || children.length !== 1) throw Error('Array requires one child')
        const copies = num(node.count)
        if (!Number.isInteger(copies) || copies < 1 || copies > 64)
          throw Error('Array count must be an integer from 1 to 64')
        const linear = node.step !== undefined
        const step = linear ? vector(node.step) : null
        const angle = linear ? 0 : num(node.angle)
        if (
          linear
            ? node.axis !== undefined || node.angle !== undefined || !step.some(Boolean)
            : !axes.includes(node.axis) || !(angle % 360)
        )
          throw Error('Use a nonzero linear step or a rotation axis and nonzero angle')
        const before = count
        const seed = await build(children[0], depth + 1)
        count += (count - before) * (copies - 1)
        if (count > 320) throw Error('Array expands beyond 320 nodes')
        shape = seed
        for (let i = 1; i < copies; i++) {
          const copy = linear
            ? seed.clone().translate(step.map((delta) => i * delta))
            : seed.clone().rotate(i * angle, zero, node.axis)
          shape = shape.fuse(copy)
        }
        break
      }
      case 'fillet':
      case 'chamfer': {
        if (!Array.isArray(children) || children.length !== 1) throw Error(op + ' requires one child')
        const axis = node.axis
        if (axis !== undefined && !axes.includes(axis)) throw Error('Axis must be X, Y or Z')
        const base = await build(children[0], depth + 1)
        shape = base[op](positive(node.radius, 'Radius'), axis ? (e) => e.inDirection(axis) : undefined)
        break
      }
      case 'cut':
      case 'fuse':
      case 'intersect': {
        if (!Array.isArray(children) || children.length < 2)
          throw Error(op + ' requires at least two children')
        shape = await build(children[0], depth + 1)
        const skip = node.suppressed ?? []
        if (!Array.isArray(skip) || skip.some((i) => !Number.isInteger(i) || i < 1 || i >= children.length))
          throw Error('Suppression requires valid operand indices above zero')
        for (const [i, other] of children.entries()) {
          if (!i) continue
          const tool = await build(other, depth + 1)
          if (!skip.includes(i)) shape = shape[op](tool)
        }
        break
      }
    }
    if (!cad.isShape3D(shape) || !shape.solids.length) throw Error(op + ' produced no solid')
    return transform(shape, node.rotate, node.at)
  }
  return async (part) => transform(await build(part.shape), part.rotate, part.move)
}
