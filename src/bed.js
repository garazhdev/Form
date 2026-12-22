// Deterministic shelf packing. Keep assembly transforms in the project untouched.
export function arrange(parts, bed) {
  if (!Array.isArray(bed) || bed.length !== 2 || bed.some((n) => !Number.isFinite(n) || n < 20 || n > 3000))
    throw Error('Use a bed between 20 and 3000 mm.')
  const [w, d] = bed,
    margin = 3
  let x = margin,
    y = margin,
    row = 0,
    max = 0
  const targets = new Map()
  const extent = (p, i) => p.bounds[1][i] - p.bounds[0][i]
  for (const p of [...parts].sort((a, b) => extent(b, 1) - extent(a, 1))) {
    const a = extent(p, 0),
      b = extent(p, 1)
    if (x + a > w - margin) {
      x = margin
      y += row + margin
      row = 0
    }
    if (y + b > d - margin || x + a > w - margin)
      throw Error('This layout exceeds the bed. Choose a larger bed or export fewer parts.')
    targets.set(p.id, [x, y, 0])
    x += a + margin
    row = Math.max(row, b)
    max = Math.max(x, max)
  }
  const cx = max / 2,
    cy = (y + row + margin) / 2
  return parts.map((p) => {
    const [tx, ty] = targets.get(p.id)
    const delta = [tx - cx, ty - cy, 0].map((v, i) => v - p.bounds[0][i])
    const shift = (vs) => vs.map((v, i) => v + delta[i % 3])
    return {
      ...p,
      positions: shift(p.positions),
      edges: p.edges && shift(p.edges),
      bounds: p.bounds.map(shift),
    }
  })
}
