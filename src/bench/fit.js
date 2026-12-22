// Keep staged furniture, props and the mannequin in real millimeters.
export function benchFit(doc, parts) {
  if (!parts.length) return null
  if (doc.scene !== 'bench' && !/\bbench\b|shoe rack|entryway seat/i.test(doc.name)) return null
  const low = [0, 1, 2].map((i) => Math.min(...parts.map((p) => p.bounds[0][i])))
  const high = [0, 1, 2].map((i) => Math.max(...parts.map((p) => p.bounds[1][i])))
  const [width, depth, h] = high.map((n, i) => n - low[i])
  if (width < 580 || width > 3000 || depth < 190 || depth > 950 || h < 230 || h > 1800) return null
  const rows = parts
    .map((p) => {
      const [lo, hi] = p.bounds
      return { part: p, w: hi[0] - lo[0], d: hi[1] - lo[1], t: hi[2] - lo[2], z: hi[2] - low[2] }
    })
    .filter((row) => row.w > width * 0.48 && row.d > 28 && row.t < 100)
  const seat = rows.filter((r) => r.z > 270 && r.z <= 660).sort((a, b) => b.z - a.z)[0]
  const seatZ = seat?.z ?? h
  if (seatZ > 660 || seatZ < 270) return null
  const shelves = rows.filter((r) => r.z > 60 && r.z < seatZ - 124 && (!seat || r !== seat))
  const shelf =
    shelves.find((r) => /shelf|rack|shoe/i.test(r.part.name)) ||
    shelves.filter((r) => r.d > 60).sort((a, b) => b.z - a.z)[0]
  const center = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]]
  return {
    center,
    width,
    depth,
    seatZ,
    seatId: seat?.part.id,
    shelfZ: shelf?.z ?? 0,
    shelfId: shelf?.part.id,
  }
}
