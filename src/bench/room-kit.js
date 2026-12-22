import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
export const v = (...xyz) => new T.Vector3(...xyz)
export const mat = (color, props = {}) => new T.MeshStandardMaterial({ color, roughness: 0.75, ...props })
export function place(parent, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z)
  parent.add(object)
  return object
}
export const group = (parent, ...xyz) => place(parent, new T.Group(), ...xyz)
export function mesh(parent, geometry, material, ...xyz) {
  const m = place(parent, new T.Mesh(geometry, material), ...xyz)
  m.castShadow = m.receiveShadow = true
  return m
}
export function box(parent, material, x, y, z, w, d, h, r = 0) {
  return mesh(
    parent,
    r ? new RoundedBoxGeometry(w, d, h, 2, r) : new T.BoxGeometry(w, d, h),
    material,
    x,
    y,
    z,
  )
}
export function cylinder(parent, material, x, y, z, r, h, top = r) {
  return mesh(parent, new T.CylinderGeometry(top, r, h, 48).rotateX(Math.PI / 2), material, x, y, z)
}
export function thread(parent, material, points, radius, closed = false) {
  const line = new T.CatmullRomCurve3(
    points.map((p) => v(...p)),
    closed,
  )
  return mesh(parent, new T.TubeGeometry(line, Math.max(8, points.length * 4), radius, 6, closed), material)
}
export function texture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
export function random(seed = 819) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}
export function fabric(color) {
  const m = mat(color, { roughness: 0.91 })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      `
     #include <color_fragment>
     float fleck=fract(sin(dot(gl_FragCoord.xy,vec2(13.13,73.13)))*43761.1);
     diffuseColor.rgb*=.91+.18*fleck;
   `,
    )
  }
  return m
}
