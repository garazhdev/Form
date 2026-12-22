// Small CPU rasterizer for visual inspection from a headless MCP client.
// Meshes are already in assembly space. Camera depth increases toward the eye.
import { crc32 } from 'node:zlib'
import { zlibSync } from 'fflate'

function chunk(type, payload = Buffer.alloc(0)) {
  const out = Buffer.alloc(12 + payload.length)
  out.writeUInt32BE(payload.length)
  out.write(type, 4)
  out.set(payload, 8)
  out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
  return out
}

function png(width, height, rows) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height, 4)
  header.set([8, 6], 8) // 8-bit RGBA. Each scanline starts with filter type 0.
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(rows, { level: 4 })),
    chunk('IEND'),
  ])
}

const basis = {
  iso: [
    [1, 1, 0],
    [-1, 1, 2],
    [1, -1, 1],
  ],
  front: [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ],
  right: [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ],
  top: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  bottom: [
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
  ],
}
const unit = (v) => v.map((x) => x / Math.hypot(...v))
const rgb = (color) => {
  const value = Number.parseInt((color || '#5083a4').slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}
const dot = (axis, p, i) => axis[0] * p[i] + axis[1] * p[i + 1] + axis[2] * p[i + 2]

export function render(parts, width = 640, height = 480, background = null, view = 'iso') {
  if (!parts.length) throw Error('Add at least one solid before rendering.')
  if (![width, height].every((x) => Number.isInteger(x) && x > 0 && x <= 2048) || width * height > 2_000_000)
    throw Error('Invalid preview dimensions.')
  if (!Object.hasOwn(basis, view)) throw Error('Unknown preview orientation.')
  const [right, up, eye] = basis[view].map(unit)
  const w = width * 2,
    h = height * 2
  let left = Infinity,
    top = -Infinity,
    bottom = Infinity,
    end = -Infinity
  for (const { positions: p } of parts) {
    for (let i = 0; i < p.length; i += 3) {
      const x = dot(right, p, i),
        y = dot(up, p, i)
      left = Math.min(left, x)
      end = Math.max(end, x)
      top = Math.max(top, y)
      bottom = Math.min(bottom, y)
    }
  }
  const scale = 0.88 * Math.min(w / (end - left), h / (top - bottom))
  if (!Number.isFinite(scale) || scale <= 0) throw Error('No visible geometry.')
  const dx = (w - (left + end) * scale - 1) / 2
  const dy = (h + (top + bottom) * scale - 1) / 2
  const depth = new Float64Array(w * h).fill(-Infinity)
  const buffer = new Uint8ClampedArray(w * h * 3)
  let budget = 90_000_000
  function project(p) {
    const xyz = new Float64Array(p.length)
    for (let i = 0; i < p.length; i += 3) {
      xyz[i] = dx + dot(right, p, i) * scale
      xyz[i + 1] = dy - dot(up, p, i) * scale
      xyz[i + 2] = dot(eye, p, i) * scale
    }
    return xyz
  }
  for (const part of parts) {
    const p = project(part.positions),
      tri = part.indices
    const tint = rgb(part.color),
      n = part.normals
    const light = new Float32Array(p.length / 3)
    for (let i = 0; i < p.length; i += 3) {
      if (!n?.length) {
        light[i / 3] = 1
        continue
      }
      const x = dot(right, n, i),
        y = dot(up, n, i),
        z = dot(eye, n, i)
      const key = Math.max(0, -0.52 * x + 0.65 * y + 0.55 * z)
      const rim = Math.max(0, 0.83 * x + 0.46 * y - 0.27 * z)
      light[i / 3] = 0.63 + 0.48 * key + 0.26 * rim + 0.08 * y
    }
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3,
        b = tri[t + 1] * 3,
        c = tri[t + 2] * 3
      const x0 = p[a],
        y0 = p[a + 1],
        z0 = p[a + 2]
      const bx = p[b] - x0,
        by = p[b + 1] - y0,
        cx = p[c] - x0,
        cy = p[c + 1] - y0
      const det = bx * cy - by * cx
      if (Math.abs(det) < 1e-8) continue
      const x1 = Math.max(0, Math.ceil(Math.min(x0, p[b], p[c])))
      const x2 = Math.min(w - 1, Math.floor(Math.max(x0, p[b], p[c])))
      const y1 = Math.max(0, Math.ceil(Math.min(y0, p[b + 1], p[c + 1])))
      const y2 = Math.min(h - 1, Math.floor(Math.max(y0, p[b + 1], p[c + 1])))
      budget -= (x2 - x1 + 1) * (y2 - y1 + 1)
      if (budget < 0) throw Error('Preview too complex. Select fewer parts.')
      for (let y = y1; y <= y2; y++)
        for (let x = x1; x <= x2; x++) {
          const u = ((x - x0) * cy - (y - y0) * cx) / det
          const v = ((y - y0) * bx - (x - x0) * by) / det
          if (u < -1e-8 || v < -1e-8 || u + v > 1.00000001) continue
          const j = y * w + x,
            z = z0 + u * (p[b + 2] - z0) + v * (p[c + 2] - z0)
          if (depth[j] >= z) continue
          depth[j] = z
          const power = (1 - u - v) * light[a / 3] + u * light[b / 3] + v * light[c / 3]
          const reflection = 5 + Math.max(0, power - 0.9) * 50
          for (let k = 0; k < 3; k++) buffer[3 * j + k] = tint[k] * power + reflection
        }
    }
  }
  // Trace the kernel's edges only after all depth tests, so hidden details
  // do not bleed through a foreground component.
  const lines = new Uint8Array(w * h)
  for (const part of parts) {
    if (!part.edges) continue
    const p = project(part.edges)
    for (let i = 0; i < p.length; i += 6) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2]
      const vx = p[i + 3] - x,
        vy = p[i + 4] - y,
        vz = p[i + 5] - z
      const steps = Math.max(1, Math.ceil(Math.hypot(vx, vy) * 1.4))
      budget -= steps
      if (budget < 0) throw Error('Too many edges. Select fewer parts.')
      for (let k = 0; k <= steps; k++) {
        const t = k / steps,
          j = Math.round(y + vy * t) * w + Math.round(x + vx * t)
        if (z + vz * t + 1.5 >= depth[j]) lines[j] = 1
      }
    }
  }
  // 2x2 sample resolve with shallow contact shading at depth discontinuities.
  const bg = background ? rgb(background) : [0, 0, 0]
  const rows = Buffer.alloc((width * 4 + 1) * height)
  const offsets = [0, 1, w, w + 1],
    neighbours = [1, -1, w, -w]
  let out = 0
  for (let y = 0; y < h; y += 2) {
    out++
    for (let x = 0; x < w; x += 2) {
      let r = 0,
        g = 0,
        b = 0,
        alpha = 0
      for (const offset of offsets) {
        const j = y * w + x + offset,
          d = depth[j]
        if (d === -Infinity) {
          if (background) {
            r += bg[0]
            g += bg[1]
            b += bg[2]
            alpha++
          }
          continue
        }
        let shade = lines[j] ? 0.61 : 1
        for (const k of neighbours) {
          if (depth[j + k] === -Infinity) shade *= 0.82
          if (depth[j + 3 * k] > d + 6) shade *= 0.87
        }
        r += buffer[j * 3] * shade
        g += buffer[j * 3 + 1] * shade
        b += buffer[j * 3 + 2] * shade
        alpha++
      }
      if (alpha) {
        rows[out] = Math.round(r / alpha)
        rows[out + 1] = Math.round(g / alpha)
        rows[out + 2] = Math.round(b / alpha)
        rows[out + 3] = Math.round((255 * alpha) / 4)
      }
      out += 4
    }
  }
  return png(width, height, rows)
}
