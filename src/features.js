import { Matrix4, Euler, Vector3, MathUtils } from 'three'
import { numbers } from './kernel/numbers.mjs'

// A displayed feature can correspond to several cutters (a pattern of holes).
// Match the evaluated cylindrical surfaces by radius, axis and location, never
// by a transient face index or a label containing model-specific words.
export function featureFaces(part, paths, params) {
  if (!part?.surfaces || !paths?.length) return []
  const num = numbers(params)
  const vec = (values) => (values || [0, 0, 0]).map(num)
  const position = (at, rotate) =>
    new Matrix4()
      .makeRotationFromEuler(new Euler(...vec(rotate).map(MathUtils.degToRad), 'ZYX'))
      .setPosition(...vec(at))
  const visit = (node, path, parent, include = false) => {
    const chosen = include || paths.includes(path)
    if (!chosen && !paths.some((p) => p.startsWith(path + '/'))) return
    const transform = parent.clone().multiply(position(node.at, node.rotate))
    if (node.op === 'cylinder' && chosen) {
      const axis = new Vector3(0, 0, 1).transformDirection(transform)
      const point = new Vector3().setFromMatrixPosition(transform)
      const diameter = num(node.diameter)
      for (const f of part.surfaces) {
        if (f.type !== 'cylinder' || Math.abs(f.diameter - diameter) > 1e-5) continue
        if (Math.abs(axis.dot(new Vector3(...f.axis))) < 0.999999) continue
        if (new Vector3(...f.axisPoint).sub(point).cross(axis).length() < 1e-5) faces.add(f)
      }
    }
    if (node.op === 'array') {
      const direction = new Vector3().setComponent('XYZ'.indexOf(node.axis ?? 'Z'), 1)
      for (let i = 0; i < num(node.count); i++) {
        const offset = node.step
          ? new Matrix4().makeTranslation(...vec(node.step).map((n) => n * i))
          : new Matrix4().makeRotationAxis(direction, MathUtils.degToRad(num(node.angle) * i))
        visit(node.children[0], path + '/children/0', transform.clone().multiply(offset), chosen)
      }
      return
    }
    if (node.op === 'mirror')
      transform.scale(new Vector3(...['X', 'Y', 'Z'].map((x) => (node.plane.includes(x) ? 1 : -1))))
    node.children?.forEach((child, i) => {
      if (!node.suppressed?.includes(i)) visit(child, path + '/children/' + i, transform, chosen)
    })
  }
  const faces = new Set()
  visit(part.shape, '', position(part.move, part.rotate))
  return [...faces].map((f) => ({ ...f, part: part.id }))
}
