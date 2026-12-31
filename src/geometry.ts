import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Course, up } from './rides.ts'
import * as gl from './shaders.ts'

type Uniforms = Record<string, T.IUniform>
const V = T.Vector3
const arc = 1.43
class Surface {
  positions: number[] = []
  normals: number[] = []
  uv: number[] = []
  extra: number[] = []
  indices: number[] = []
  add(p: T.Vector3, n: T.Vector3, u: number, v: number, extra: number[]) {
    this.positions.push(p.x, p.y, p.z)
    this.normals.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.extra.push(...extra)
  }
  strip(cols: number, rows: number, sample: (u: number, v: number) => void) {
    const base = this.positions.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const k = base + j * (cols + 1) + i
        sample(i / cols, j / rows)
        if (i && j) this.indices.push(k - cols - 2, k - 1, k, k - cols - 2, k, k - cols - 1)
      }
  }
  geometry(name: string, size: number) {
    const geo = new T.BufferGeometry()
    for (const [attr, arr, n] of [
      ['position', this.positions, 3],
      ['normal', this.normals, 3],
      ['uv', this.uv, 2],
      [name, this.extra, size],
    ] as const)
      geo.setAttribute(attr, new T.Float32BufferAttribute(arr, n))
    geo.setIndex(this.indices)
    return geo
  }
}
export function landscape(scene: T.Scene, course: Course, u: Uniforms, palms: T.Texture[]) {
  const { radius: r, tunnels } = course.slide
  const shell = new Surface(),
    river = new Surface(),
    pool = new Surface()
  const metal: T.BufferGeometry[] = [],
    white: T.BufferGeometry[] = [],
    orange: T.BufferGeometry[] = []
  const frame = (d: number) => course.frame(d)
  const channel = (from: number, to: number, closed: boolean) => {
    const rows = Math.ceil((to - from) * 5)
    let f = frame(from)
    shell.strip(closed ? 112 : 56, rows, (v, t) => {
      const d = from + t * (to - from)
      if (v === 0) f = frame(d)
      const a = -arc + v * (closed ? 2 * Math.PI : 2 * arc)
      const n = f.normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.right, -Math.sin(a))
      const p = f.p.clone().addScaledVector(n, -r)
      shell.add(p, n, a, d, [+closed])
    })
    if (!closed)
      for (const side of [-1, 1]) {
        const pts = []
        for (let i = 0; i <= rows; i++) {
          const { p, right, normal } = frame(from + ((to - from) * i) / rows)
          pts.push(p.addScaledVector(right, side * r * Math.sin(arc)).addScaledVector(normal, -r * Math.cos(arc)))
        }
        white.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts), rows, 0.069, 10, false))
      }
  }
  let last = -3
  for (const [start, stop] of tunnels) {
    channel(last, start, false)
    channel(start, stop, true)
    last = stop
    for (const d of [start, stop]) {
      const { p, forward, right, normal } = frame(d)
      const mat = new T.Matrix4().makeBasis(right, normal, forward.clone().negate()).setPosition(p)
      white.push(new T.TorusGeometry(r + 0.072, 0.105, 18, 128).applyMatrix4(mat))
      metal.push(new T.TorusGeometry(r + 0.183, 0.023, 8, 128).applyMatrix4(mat))
      for (let i = 0; i < 32; i++) {
        const a = (i * Math.PI) / 16
        metal.push(
          new T.CylinderGeometry(0.027, 0.027, 0.055, 6)
            .rotateX(Math.PI / 2)
            .translate((r + 0.075) * Math.sin(a), (r + 0.075) * Math.cos(a), d === start ? 0.093 : -0.093)
            .applyMatrix4(mat),
        )
      }
    }
  }
  channel(last, course.length, false)
  let f = frame(0)
  river.strip(32, Math.ceil(course.length * 6), (v, t) => {
    const d = -3 + t * (course.length + 3),
      x = (v - 0.5) * r * 1.32
    if (!v) f = frame(d)
    const p = f.p
      .clone()
      .addScaledVector(f.right, x)
      .addScaledVector(f.normal, -0.78 * r + 0.031 * Math.pow(2 * v - 1, 4))
    river.add(p, f.normal, x, d, f.right.toArray())
  })
  const end = course.point(course.length)
  pool.strip(50, 92, (v, t) => {
    const x = (v - 0.5) * 17,
      z = t * 34 - 1
    pool.add(new V(end.x + x, 0, end.z - z), up, x, z, [1, 0, 0])
  })
  function mesh(geo: T.BufferGeometry, mat: T.Material, shadow = true) {
    const m = new T.Mesh(geo, mat)
    scene.add(m)
    m.castShadow = shadow
    return m
  }
  mesh(
    shell.geometry('enclosed', 1),
    new T.ShaderMaterial({
      vertexShader:
        'attribute float enclosed; varying float roof;\n' + gl.vertex.replace('st=uv;', 'st=uv; roof=enclosed;'),
      fragmentShader: gl.plastic,
      uniforms: u,
      side: T.DoubleSide,
    }),
  )
  const waters = [river, pool].map((surface, i) =>
    mesh(
      surface.geometry('rightAxis', 3),
      new T.ShaderMaterial({
        vertexShader:
          'uniform float clock, pool, radius, rush, bend; attribute vec3 rightAxis; varying vec3 side;\n' +
          gl.waterVertex.replace('st=uv;', 'st=uv; side=rightAxis;'),
        fragmentShader: gl.water,
        uniforms: { ...u, pool: { value: i } },
        side: T.DoubleSide,
      }),
      false,
    ),
  )
  // Open-topped basin, with its rim just below the deck. Its top face is
  // discarded by the material so the moving water remains the only surface.
  mesh(
    new T.BoxGeometry(16.94, 2.6, 33.94).translate(end.x, -1.22, end.z - 16),
    new T.ShaderMaterial({
      vertexShader: gl.vertex,
      fragmentShader: gl.basin,
      uniforms: { ...u, poolOrigin: { value: end } },
      side: T.BackSide,
    }),
    false,
  )
  // Pillars, pool terrace, shade umbrellas and safety floats.
  for (let d = 4; d < course.length - 4; d += 9) {
    // On a slope, the underside is further below the centreline than the radius, and lower still at the pillar's downhill edge.
    const { p, normal } = frame(d),
      h = p.y - (r + 0.19 * Math.sqrt(1 - normal.y ** 2)) / normal.y + 5
    metal.push(new T.CylinderGeometry(0.19, 0.29, h, 12).translate(p.x, h / 2 - 5, p.z))
  }
  function terrace(x: number, z: number, w: number, l: number) {
    white.push(new T.BoxGeometry(w, 0.8, l).translate(end.x + x, -0.19, end.z - z))
  }
  terrace(0, 36, 31, 6)
  for (const sign of [-1, 1]) {
    terrace(sign * 12, 16, 7, 34)
    for (let j = 0; j < 5; j++) {
      const x = end.x + sign * 11,
        z = end.z - 4 - j * 6
      metal.push(new T.CylinderGeometry(0.04, 0.05, 3, 8).translate(x, 1.5, z))
      for (let k = 0; k < 12; k++) {
        const wedge = new T.ConeGeometry(2.1, 0.8, 1, 1, true, (k * Math.PI) / 6, Math.PI / 6)
        ;(k % 2 ? white : orange).push(wedge.translate(x, 2.85, z))
      }
      white.push(new T.BoxGeometry(1, 0.16, 2.4).translate(x - sign * 1.6, 0.54, z))
    }
    for (let j = 0; j < 42; j++)
      (j % 4 < 2 ? white : orange).push(
        new T.SphereGeometry(0.12, 8, 6).translate(end.x + sign * 3.2, 0, end.z - j * 0.78),
      )
  }
  for (const [geos, colour] of [
    [white, 0xf4f7f6],
    [metal, 0x7892a8],
    [orange, 0xff4c13],
  ] as const) {
    const mat = new T.ShaderMaterial({
      uniforms: { ...u, paint: { value: new T.Color(colour).convertLinearToSRGB() } },
      vertexShader: gl.vertex,
      fragmentShader: gl.solid,
      side: T.DoubleSide,
    })
    mesh(mergeGeometries(geos), mat)
    geos.forEach((g) => g.dispose())
  }
  let tree = 0
  function palm(x: number, y: number, z: number, h: number) {
    for (let d = 0; d < course.length; d += 0.8) {
      const p = course.point(d)
      if (p.y > y + h + 2 || p.y < y - 2) continue
      if (Math.abs(p.z - z) < r + h * 0.103 && Math.abs(p.x - x) < r + h * 0.375) return
    }
    const map = palms[tree++ % 2]
    const material = new T.MeshBasicMaterial({ map, side: T.DoubleSide, alphaTest: 0.42 })
    const m = mesh(new T.PlaneGeometry(h * 0.75, h), material)
    m.position.set(x, y + h * 0.5, z)
    m.rotation.y = Math.sin(tree * 18) * 0.27
    if (tree % 3 === 0) m.scale.x = -1
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 24; j++) {
      const h = 12 + Math.sin(j * 711 + side) * 4
      const station = -j * 6.5
      const point = course.point(Math.min(course.length, (j * 6.5 * course.length) / -end.z))
      const x = point.x + side * (13 + Math.cos(j * 81) * 1.4)
      if (station > end.z + 6) palm(x, -1, station, h)
    }
    for (let j = 0; j < 6; j++) palm(end.x + side * (5 + j * 3), 0.15, end.z - 36, 8 + Math.sin(j * 415) * 3)
  }
  // Raised planters at the launch platform, framing the view down the slide.
  palm(7.3, course.drop - 8, -5.9, 11.6)
  palm(10.8, course.drop - 10, -7.8, 15)
  palm(-10.1, course.drop - 9.5, -6, 12.6)
  return waters
}
