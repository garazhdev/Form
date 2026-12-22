// Units throughout are N, mm and MPa (N/mm²). Coordinates are measured from
// the center of the member. The two supports are equally far from its center.
const positive = (n) => Number.isFinite(n) && n > 0

function aligned(rotation) {
  return (
    !rotation ||
    (Array.isArray(rotation) &&
      rotation.length === 3 &&
      rotation.every((v) => Number.isFinite(v) && v % 90 === 0))
  )
}

export function section(part) {
  // A rectangular bounding box alone does not describe a cross section.
  if (
    !part ||
    part.meshOnly ||
    part.shape?.op !== 'box' ||
    (part.shape.radius ?? 0) !== 0 ||
    !aligned(part.shape.rotate) ||
    !aligned(part.rotate) ||
    (part.solids !== undefined && part.solids !== 1)
  )
    return null
  const b = part.bounds
  if (
    !Array.isArray(b) ||
    b.length !== 2 ||
    !b.every((row) => Array.isArray(row) && row.length === 3 && row.every(Number.isFinite))
  )
    return null
  const dims = b[1].map((n, i) => n - b[0][i])
  if (!dims.every(positive)) return null
  const axis = dims[0] > dims[1] ? 0 : 1
  const length = dims[axis],
    width = dims[1 - axis],
    height = dims[2]
  if (length <= width || length <= height) return null
  const volume = length * width * height
  if (
    !positive(volume) ||
    (part.volume !== undefined && (!positive(part.volume) || Math.abs(part.volume / volume - 1) > 1e-4))
  )
    return null
  return { axis, length, width, height, center: b[1].map((n, i) => (n + b[0][i]) / 2) }
}

// AISC Beam Diagrams and Formulas, p. 3-132, case 7.
// https://people.duke.edu/~hpgavin/egr201/CourseNotes/BeamAnalysisTables-AISC.pdf#page=7
export function estimate(part, view) {
  const beam = section(part)
  if (!beam || !view || view.part !== part.id || (view.type && view.type !== 'load')) return null
  const { span, load, modulus, strength } = view
  if (
    ![span, load, modulus].every(positive) ||
    span > beam.length ||
    (strength !== undefined && !positive(strength))
  )
    return null
  const inertia = (beam.width * beam.height ** 3) / 12
  const stress = (((load * span) / 4) * (beam.height / 2)) / inertia
  const deflection = (load * span ** 3) / (48 * modulus * inertia)
  if (![inertia, stress, deflection].every(positive)) return null
  if (strength === undefined) return { stress, deflection }
  const factor = strength / stress
  return positive(factor) ? { stress, deflection, factor } : null
}

// Relative moment and displacement along the supported length. Bending
// stress varies linearly through the depth and vanishes at the neutral axis.
export function response(offset, span) {
  const t = 0.5 - Math.abs(offset) / span
  return { moment: Math.max(0, 2 * t), displacement: t < 0 ? 3 * t : t * (3 - 4 * t * t) }
}
