import * as T from 'three'
import { add, box, group } from '../mill/machine.js'
import { finish } from '../mill/materials.js'

function cylinder(parent, material, x, y, z, r, h, sides = 32) {
  const mesh = add(parent, new T.CylinderGeometry(r, r, h, sides), material, x, y, z)
  mesh.rotation.x = Math.PI / 2
  return mesh
}

function handwheel(parent, material, x, y, z, radius) {
  cylinder(parent, material, x, y, z, radius * 0.88, 2.25)
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4
    cylinder(
      parent,
      material,
      x + radius * 0.8 * Math.cos(a),
      y + radius * 0.8 * Math.sin(a),
      z,
      radius * 0.24,
      2.35,
      12,
    )
  }
}

function rail(parent, m) {
  const steel = finish(0xe2e4e7, 'turned', 0.84)
  box(parent, m.dark, 21, 9, 139, 0, 40, 64, 0.6)
  box(parent, m.iron, 20, 2, 1.8, 0, 35.3, 132, 0.2)
  for (const sign of [-1, 1]) {
    box(parent, steel, 2.85, 1.7, 135, sign * 7.25, 35.25, 62.85, 0.25)
    for (let i = 0; i < 16; i++) {
      const bore = cylinder(parent, m.black, sign * 7.25, 34.31, 3.2 + i * 8.2, 0.58, 0.32, 10)
      bore.rotation.x = 0
    }
  }
  const screw = group(parent, 0, 31.9, -4)
  cylinder(screw, m.spun, 0, 0, 66, 1.11, 132)
  const nodes = []
  for (let i = 0; i <= 1152; i++) {
    const theta = (i * Math.PI) / 8
    nodes.push(new T.Vector3(Math.cos(theta) * 1.26, Math.sin(theta) * 1.26, 1 + (i / 1152) * 129))
  }
  add(screw, new T.TubeGeometry(new T.CatmullRomCurve3(nodes), 1152, 0.21, 6, false), steel)
  cylinder(parent, m.gold, 0, 31.9, -2, 2.15, 3)
  cylinder(parent, m.iron, 0, 31.9, 127, 2.4, 2)
  return screw
}

function guide(parent, m) {
  const head = group(parent)
  box(head, m.dark, 21.5, 6.3, 13, 0, 31.3, 13, 0.7)
  cylinder(head, m.gold, 0, 31.9, 19.9, 2.34, 1.1)
  for (const x of [-7.85, 7.85])
    for (const z of [9.1, 16.9]) {
      cylinder(head, m.steel, x, 28.1, z, 0.78, 0.5, 12).rotation.x = 0
      cylinder(head, m.black, x, 27.82, z, 0.42, 0.27, 6).rotation.x = 0
    }
  const glass = new T.MeshPhongMaterial({
    color: 0xdfe9f2,
    opacity: 0.28,
    transparent: true,
    depthWrite: false,
    shininess: 65,
    specular: 0xfff3ff,
    side: T.DoubleSide,
  })
  add(head, new T.PlaneGeometry(51.4, 51.4), glass, 0, 0, 1)
  for (const s of [-1, 1]) {
    box(head, m.steel, 52.8, 1, 1.65, 0, s * 26, 0.84, 0.14)
    box(head, m.steel, 1, 51.8, 1.65, s * 26, 0, 0.84, 0.14)
  }
  box(head, m.steel, 12.9, 9.1, 1.18, 0, 0, 1.65, 0.25)
  box(head, m.dark, 7.8, 6.95, 5.2, 0, 0, 4.82, 0.25)
  for (const x of [-5.12, 5.12])
    for (const y of [-3.3, 3.3]) cylinder(head, m.black, x, y, 2.38, 0.55, 0.44, 8)
  const arm = new T.Shape()
  arm.moveTo(-3.6, 7.1).lineTo(28.7, 8.7).lineTo(28.7, 17.8).lineTo(-3.6, 10.3).closePath()
  const bracket = new T.ExtrudeGeometry(arm, { depth: 6, bevelEnabled: false })
  bracket.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  add(head, bracket, m.white, -3)
  cylinder(head, m.black, 0, 0, 11.62, 1.53, 1.6)
  handwheel(head, m.dark, 0, 0, 13.55, 3.37)
  return head
}

function base(parent, m) {
  const casework = finish(0x303239, 'paint', 0.14)
  const satin = finish(0x969799, 'brush', 0.21)
  box(parent, casework, 89, 93, 20, 0, 5, -15.1, 1.75)
  box(parent, satin, 87.6, 91.3, 1.1, 0, 5, -5.1, 0.32)
  box(parent, m.black, 83, 86, 1.6, 0, 5, -24.98, 0.4)
  box(parent, m.black, 23.7, 0.85, 11.8, 0, -41.7, -15.21, 0.38)
  const blue = new T.MeshBasicMaterial({ color: 0x92cffc })
  const green = new T.MeshBasicMaterial({ color: 0x42e082 })
  for (const [i, w] of [9.1, 6.8, 8.3].entries())
    box(parent, blue, w, 0.1, 0.27, w / 2 - 9, -42.17, -12.45 - i * 1.24)
  box(parent, m.iron, 17.8, 0.12, 0.58, 0, -42.17, -17.75)
  const bar = box(parent, green, 17.8, 0.16, 0.58, 0, -42.25, -17.75)
  cylinder(parent, m.steel, 34, -41.65, -16.6, 2, 0.7).rotation.x = 0
  cylinder(parent, blue, 34, -42.1, -16.6, 1.47, 0.42).rotation.x = 0
  for (let i = 0; i < 16; i++) box(parent, m.black, 0.61, 1.08, 10, 44.33, -12 + i * 2.31, -15.25, 0.2)
  for (const s of [-1, 1]) {
    box(parent, m.dark, 67.9, 2.3, 6.3, 0, 32.85 * s, -1.88, 0.28)
    box(parent, m.dark, 2.3, 64, 6.3, 32.85 * s, 0, -1.88, 0.28)
    box(parent, m.dark, 8.9, 11.4, 1.92, s * 37, 0, -3.53, 0.6)
    handwheel(parent, finish(0xc22737), 37 * s, 0, -1.1, 2.86)
    for (let i = -2; i <= 2; i++) {
      cylinder(parent, m.steel, i * 12.2, 32.85 * s, 1.3, 0.57, 0.24, 10)
      cylinder(parent, m.black, i * 12.2, 32.85 * s, 1.44, 0.33, 0.1, 6)
    }
  }
  return bar
}

// The partially open hood keeps the build visible from the default camera.
function hood(root, m) {
  const panel = group(root)
  const amber = (color) =>
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.94,
      side: T.DoubleSide,
      depthWrite: false,
    })
  add(panel, new T.PlaneGeometry(88, 132), amber(0x8b4121), 0, 50.6, 61).rotation.x = Math.PI / 2
  const side = new T.PlaneGeometry(92, 132).rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  add(panel, side, amber(0x9e470c), -44, 4.65, 61)
  for (const [x, y] of [
    [-44, -41],
    [-44, 50.6],
    [44, 50.6],
  ]) {
    box(panel, m.dark, 1.3, 1.3, 132.4, x, y, 61, 0.3)
  }
  box(panel, m.dark, 89.6, 1.4, 1.4, 0, 50.6, 127, 0.3)
  box(panel, m.dark, 1.4, 92.7, 1.4, -44, 4.65, 127, 0.3)
  return panel
}

export function apparatus(parent, m) {
  const root = group(parent)
  const bar = base(root, m),
    shield = hood(root, m),
    screw = rail(root, m),
    platform = guide(root, m)
  const liquid = new T.ShaderMaterial({
    uniforms: { light: { value: 0 }, cycle: { value: 0 } },
    vertexShader: `varying vec2 q;
    void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 q;
    uniform float light;
    uniform float cycle;
    void main(){
      vec3 cream=vec3(.79,.73,.664);
      vec3 exposure=vec3(.92,.776,.937);
      float edge=max(abs(q.x),abs(q.y));
      float waves=cos(length(q)*.88-cycle)*.012*(1.-smoothstep(9.,30.,length(q)));
      float reflectance=.025*sin(q.x*.112-q.y*.041)+.013*cos(q.y*.18);
      vec3 color=mix(cream,exposure,light*(1.-smoothstep(25.,31.,edge)));
      gl_FragColor=vec4(color+reflectance+waves-.14*smoothstep(28.,32.,edge),1.);
    }`,
  })
  add(root, new T.PlaneGeometry(64, 64), liquid)
  return {
    root,
    platform,
    shield,
    paint(t, z, exposure) {
      platform.position.z = z
      screw.rotation.z = (2 * Math.PI * z) / 1.79
      liquid.uniforms.light.value = exposure
      liquid.uniforms.cycle.value = t * 164
      bar.scale.x = Math.max(0.01, t)
      bar.position.x = 8.9 * (bar.scale.x - 1)
    },
  }
}
