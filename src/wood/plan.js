// A preview plan describes what is shown. Dimensions and export geometry always
// come from the evaluated project. No arbitrary scripts run in an operation.
const fabrication = new Set(['measure', 'saw', 'route', 'drill', 'curve', 'glue'])
const assemblyOps = new Set(['layout', 'place', 'glue', 'screw', 'flip', 'finish'])
const wood = /wood|birch|maple|pine|oak|walnut|cedar|beech|mahogany|cherry|timber|bamboo|poplar|lumber/i
export function isFurniture(parts) {
  return (
    parts.length > 1 &&
    !parts.some((p) => p.meshOnly) &&
    (parts.filter((p) => wood.test(p.material || '')).length >= Math.ceil(parts.length / 2) ||
      parts.some((p) => /seat (slat|board|rail)|shelf (slat|cleat)|table leg/i.test(p.name)))
  )
}
const size = (p) => p.bounds[1].map((n, i) => n - p.bounds[0][i]).sort((a, b) => b - a)
const keyOf = (p) =>
  p.name
    .replace(/^(left|right|front|back|rear|side|upper|lower)\s+/gi, '')
    .replace(/\s*(?:#?\d+|[A-Z])$/, '')
    .trim() || p.name
function role(p) {
  const label = p.name.toLowerCase()
  if (/screw|bolt|washer|rubber|nut\b|pad\b|bracket|fastener|dowel/.test(label)) return 'hardware'
  if (/shelf|shoe/.test(label))
    return /cleat|support/.test(label) ? 'cleat' : /tie|brace/.test(label) ? 'tie' : 'shelf'
  if (/apron|rail|cross|stretcher|brace/.test(label)) return 'rail'
  if (/end panel|side panel|leg|upright|support|side wall/.test(label)) return 'end'
  if (/seat|top|plank|slat/.test(label)) return 'seat'
  return 'other'
}
const ops = {
  measure: ['Measure and mark', 3.3],
  saw: ['Cut to length', 4.3],
  drill: ['Drill the holes', 4.8],
  curve: ['Shape the lower edge', 4.1],
  route: ['Ease the edges', 5.8],
  glue: ['Join matching boards', 4.7],
  place: ['Position the pieces', 4.5],
  screw: ['Fasten the pieces', 5.3],
  layout: ['Lay out the components', 3],
  flip: ['Turn it upright', 3.3],
  finish: ['Inspect the assembly', 3.6],
}
function inferred(parts) {
  const bySize = new Map()
  for (const part of parts) {
    const name = keyOf(part),
      kind = role(part)
    const key = JSON.stringify([
      name.toLowerCase(),
      kind,
      part.material,
      ...size(part).map((n) => n.toFixed(2)),
    ])
    if (!bySize.has(key)) bySize.set(key, { name, kind, ids: [], part })
    bySize.get(key).ids.push(part.id)
  }
  const groups = []
  for (const group of bySize.values()) {
    const { kind, part } = group
    if (kind === 'hardware') continue
    const d = size(part)
    const operations = []
    if (kind === 'end' && d[1] > 230 && d[2] < 42) operations.push('glue')
    if (!['tie', 'shelf'].includes(kind)) operations.push('measure')
    operations.push('saw')
    if (kind === 'end' && part.shape.op === 'extrude' && part.shape.points.length > 6)
      operations.push('curve')
    if (
      ['cleat', 'rail', 'tie', 'end'].includes(kind) ||
      part.surfaces?.some((s) => s.diameter && s.diameter < 18)
    )
      operations.push('drill')
    if (['end', 'seat'].includes(kind)) operations.push('route')
    groups.push({
      ...group,
      steps: operations.map((operation) => ({
        operation,
        title:
          operation === 'saw'
            ? 'Cut the ' + group.name.toLowerCase() + (group.ids.length > 1 ? 's' : '')
            : ops[operation][0],
        text:
          operation === 'drill'
            ? 'The preview shows approximate pilot holes. Check the fastener and joint layout before drilling.'
            : undefined,
      })),
    })
  }
  const assembly = []
  const add = (operation, title, kinds, text) => {
    const ids = parts.filter((p) => kinds.includes(role(p))).map((p) => p.id)
    if (ids.length || !kinds.length) assembly.push({ operation, title, ids, text })
  }
  add(
    'layout',
    'Lay out the components',
    [],
    'Match each board to the measured parts list. Confirm joint details and hardware separately.',
  )
  add('glue', 'Join the frame rails', ['rail'])
  add(
    'screw',
    'Fit the ends to the frame',
    ['end'],
    'Check where the fasteners go and allow for material movement. The preview only shows approximate positions.',
  )
  add('place', 'Line up the seat boards', ['seat'])
  add('screw', 'Secure the seat', ['seat'])
  add('screw', 'Fit the shelf supports', ['cleat'])
  add('place', 'Arrange the lower shelf', ['shelf', 'tie'])
  add('screw', 'Attach the shelf', ['shelf'])
  add('place', 'Fit remaining pieces', ['other', 'hardware'])
  add('flip', 'Turn the assembly upright', [])
  add(
    'finish',
    'Inspect the finished assembly',
    [],
    'Check the joinery, clearances and stability before use. The preview cannot verify them.',
  )
  return { groups, assembly }
}
function authored(doc, parts) {
  const plan = doc.workshop
  if (!plan || doc.reviewNeeded) return null
  const byId = new Map(parts.map((p) => [p.id, p]))
  const idsOK = (ids) => Array.isArray(ids) && ids.length <= 64 && ids.every((id) => byId.has(id))
  const valid = (s, ops) =>
    s &&
    ops.has(s.operation) &&
    typeof s.title === 'string' &&
    s.title.length > 0 &&
    s.title.length <= 120 &&
    (s.text == null || (typeof s.text === 'string' && s.text.length <= 900))
  if (
    !Array.isArray(plan.groups) ||
    !plan.groups.length ||
    plan.groups.length > 64 ||
    !plan.groups.every(
      (g) =>
        g &&
        idsOK(g.ids) &&
        g.ids.length &&
        typeof g.name === 'string' &&
        g.name.length <= 100 &&
        Array.isArray(g.steps) &&
        g.steps.length > 0 &&
        g.steps.length <= 20 &&
        g.steps.every((s) => valid(s, fabrication)),
    )
  )
    return null
  if (
    !Array.isArray(plan.assembly) ||
    plan.assembly.length > 80 ||
    !plan.assembly.length ||
    !plan.assembly.every((s) => valid(s, assemblyOps) && idsOK(s.ids))
  )
    return null
  return { groups: plan.groups.map((g) => ({ ...g, part: byId.get(g.ids[0]) })), assembly: plan.assembly }
}
export function woodPlan(doc, parts) {
  const manual = authored(doc, parts)
  const { groups, assembly } = manual || inferred(parts)
  const stages = []
  let time = 0
  const bundles = []
  function bundle(name, ids, part, entries, assemble = false) {
    const items = []
    for (const [n, s] of entries.entries()) {
      const sec = ops[s.operation][1]
      const stage = {
        ...s,
        part,
        ids: s.ids ?? ids,
        assembly: assemble ? n : null,
        index: stages.length,
        start: time,
      }
      time += sec
      stages.push(stage)
      items.push(stage)
    }
    bundles.push({ name, ids, part, items, assemble })
  }
  for (const g of groups) bundle(g.name, g.ids, g.part, g.steps)
  bundle(
    'Put it together',
    parts.map((p) => p.id),
    parts[0],
    assembly,
    true,
  )
  stages.forEach((s, i) => {
    s.t = s.start / time
    s.end = (stages[i + 1]?.start ?? time) / time
  })
  return {
    stages,
    bundles,
    assembly,
    duration: time * 1000,
    automatic: !manual,
    changed: !!doc.reviewNeeded || (!!doc.workshop && !manual),
  }
}
