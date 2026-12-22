// Timelines are normalized to [0,1]. Only the illustrated machining stage moves.
// Fabrication files always come from the evaluated model, not from playback.
import { isFurniture } from './wood/plan.js'
export const processes = {
  wood: { title: 'Woodworking', format: 'step' },
  lathe: { title: 'Lathe turning', duration: 22000, format: 'step' },
  bend: { title: 'Laser & press brake', duration: 24000, format: 'step' },
  print: { title: 'Filament printing', duration: 15800, format: '3mf' },
  mill: { title: 'CNC milling', duration: 17000, format: 'step' },
  resin: { title: 'Resin printing', duration: 32000, format: 'stl' },
  laser: { title: 'Laser cutting', duration: 18000, format: 'svg' },
}
// A centered revolution or a stack of concentric cylinders. Avoid offering
// turning for prismatic stock or for parts with off-axis holes.
export function canTurn(part) {
  if (part.meshOnly || !part.bounds) return false
  const [lo, hi] = part.bounds
  const d = hi[0] - lo[0]
  if (Math.abs(d - hi[1] + lo[1]) > Math.max(d * 0.001, 0.001)) return false
  const cx = (lo[0] + hi[0]) / 2,
    cy = (lo[1] + hi[1]) / 2
  const rings = part.surfaces?.filter((f) => f.type === 'cylinder') ?? []
  return (
    rings.length > 0 &&
    rings.every(
      (f) => Math.abs(f.axis[2]) > 0.99999 && Math.hypot(f.axisPoint[0] - cx, f.axisPoint[1] - cy) < 0.01,
    ) &&
    rings.some((f) => Math.abs(f.diameter - d) < Math.max(0.01, d * 0.001))
  )
}
export function methodsFor(parts, prepared) {
  const [part] = parts
  const dims = part.bounds[1].map((n, i) => n - part.bounds[0][i])
  const [a, b] = dims.toSorted((a, b) => a - b)
  const single = parts.length === 1
  return [
    'print',
    ...(isFurniture(parts) ? ['wood'] : []),
    ...(single && canTurn(part) ? ['lathe'] : []),
    ...(prepared ? ['bend'] : []),
    ...(single ? ['resin'] : []),
    ...(single && dims[2] < 0.4 * Math.min(...dims.slice(0, 2)) && !part.meshOnly ? ['mill'] : []),
    ...(single && a <= b * 0.28 ? ['laser'] : []),
  ]
}
export function suggestedProcess(doc, parts, prepared) {
  const allowed = methodsFor(parts, prepared)
  if (allowed.includes(doc.process)) return doc.process
  if (allowed.includes('wood')) return 'wood'
  if (prepared) return 'bend'
  const description = [doc.name, parts[0].name, parts[0].material].join(' ')
  for (const [id, pattern] of [
    ['lathe', /lathe|turning|knob|brass|shaft|spacer|bushing/i],
    ['laser', /laser|birch|plywood|desk sign/i],
    ['resin', /resin|\bsla\b|\bdlp\b/i],
    ['mill', /plate|panel|alumin|mill/i],
  ])
    if (allowed.includes(id) && pattern.test(description)) return id
  return 'print'
}
export function stagesFor(method, parts) {
  const name = parts[0].name.toLowerCase()
  if (method === 'lathe')
    return [
      {
        t: 0,
        title: 'Measure and mark',
        text: 'Compare the concentric profiles and overall diameter with the drawing.',
      },
      {
        t: 0.28,
        title: 'Turn the profile and bore',
        text: 'The tool shapes the rotating stock. The preview does not generate a toolpath.',
      },
      {
        t: 0.68,
        title: 'Deburr and polish',
        text: 'Check the edges, bore and final dimensions against the design.',
      },
    ]
  if (method === 'bend')
    return [
      {
        t: 0,
        title: 'Cut the flat blank and holes',
        text: 'The sheet starts flat. The laser follows the inside cutouts before it traces the perimeter.',
      },
      {
        t: 0.32,
        title: 'Bend it 90° in the press brake',
        text: 'The sheet folds along the bend line. The preview uses an approximate bend allowance.',
      },
      {
        t: 0.67,
        title: 'Check the angle',
        text: 'Compare the corner and mounting positions with the finished design.',
      },
    ]
  if (method === 'laser')
    return [
      {
        t: 0,
        title: 'Cut the ' + (name.includes('sign') ? 'sign' : 'outline') + ' with the laser',
        text: 'Trace the internal openings first, then follow the outer profile.',
      },
      {
        t: 0.4,
        title: 'Lift it out and clean up',
        text: 'Check that each cutout has separated and inspect the finished edges.',
      },
      {
        t: 0.72,
        title: name.includes('sign') ? 'Hang it' : 'Check the finished part',
        text: 'Check which way the part faces and where the mounting holes sit.',
      },
    ]
  if (method === 'resin')
    return [
      {
        t: 0,
        title: 'Print it in resin',
        text: 'The platform rises as the model takes shape, layer by layer.',
      },
      {
        t: 0.4,
        title: 'Free it and wash it',
        text: 'Use the resin manufacturer’s removal and washing instructions.',
      },
      { t: 0.625, title: 'Dry and cure it', text: 'Follow the material’s drying and curing instructions.' },
      {
        t: 0.798,
        title: 'Smooth the base',
        text: 'Inspect the base and check that the finished part sits as intended.',
      },
    ]
  if (method === 'mill') return [{ t: 0, title: 'Mill the ' + name }]
  return [
    { t: 0, title: 'Print ' + parts.length + ' part' + (parts.length === 1 ? '' : 's') },
    ...(parts.length > 1 ? [{ t: 0.946, title: 'Put it together' }] : []),
  ]
}
