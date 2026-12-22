import { BufferGeometry, Float32BufferAttribute } from 'three'
import { pathsAt } from './printer/layers.js'

// Export a true-size midplane outline, without inferring kerf or machine settings.
export function outlineSvg(part) {
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(part.positions, 3))
  geo.setIndex(part.indices)
  const [lo, hi] = part.bounds,
    dims = hi.map((n, i) => n - lo[i])
  const axis = dims.indexOf(Math.min(...dims))
  if (axis === 0) geo.rotateY(-Math.PI / 2)
  if (axis === 1) geo.rotateX(Math.PI / 2)
  geo.center()
  geo.computeBoundingBox()
  const width = geo.boundingBox.max.x * 2,
    height = geo.boundingBox.max.y * 2
  const { ordered } = pathsAt(geo, 0)
  geo.dispose()
  if (!ordered.length) throw Error('No midplane contour. Select a flat part.')
  const coord = (p) => (p.x + width / 2).toFixed(5) + ' ' + (height / 2 - p.y).toFixed(5)
  let path = '',
    origin,
    last
  for (const { a, b } of ordered) {
    if (last !== a.key) {
      if (origin) throw Error('Open contour at the midplane.')
      origin = a.key
      path += 'M' + coord(a)
    }
    if (b.key === origin) {
      path += 'Z'
      origin = null
      last = null
    } else {
      path += 'L' + coord(b)
      last = b.key
    }
  }
  if (origin) throw Error('Incomplete midplane contour.')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    'mm" height="' +
    height +
    'mm" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '"><title>Midplane outline, mm</title><path d="' +
    path +
    '" stroke="#111" fill="none" stroke-width="0.06"/></svg>'
  )
}
