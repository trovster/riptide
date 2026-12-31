import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Course, up, laneColours, clamp, blend } from './rides.ts'
import * as gl from './shaders.ts'

type Uniforms = Record<string, T.IUniform>
const V = T.Vector3

class Surface {
  positions: number[] = []
  normals: number[] = []
  uv: number[] = []
  extra: number[] = []
  angles: number[] = []
  indices: number[] = []
  add(p: T.Vector3, n: T.Vector3, u: number, v: number, extra: number[], angle = 0) {
    this.angles.push(angle)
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
      ['flowAngle', this.angles, 1],
      [name, this.extra, size],
    ] as const)
      geo.setAttribute(attr, new T.Float32BufferAttribute(arr, n))
    geo.setIndex(this.indices)
    return geo
  }
}
export function landscape(scene: T.Scene, course: Course, u: Uniforms, palms: T.Texture[]) {
  const { radius: r, tunnels, feature } = course.slide
  const lanes = feature === 'lanes'
  const arc = lanes ? 1.16 : 1.43
  const pitch = 2 * r * Math.sin(arc) + 0.15
  const bowl = course.bowl
  const shell = new Surface(),
    river = new Surface(),
    pool = new Surface()
  const metal: T.BufferGeometry[] = [],
    white: T.BufferGeometry[] = [],
    orange: T.BufferGeometry[] = []
  const frame = (d: number) => course.frame(d)
  const channel = (from: number, to: number, closed: boolean) => {
    if (to <= from) return
    const rows = Math.ceil((to - from) * 5)
    let f = frame(from),
      angle = 0
    shell.strip(closed ? 112 : 56, rows, (v, t) => {
      const d = from + t * (to - from)
      if (v === 0) {
        f = frame(d)
        angle = course.waterAt(d).angle
      }
      const a = -arc + v * (closed ? 2 * Math.PI : 2 * arc)
      const n = f.normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.right, -Math.sin(a))
      const p = f.p.clone().addScaledVector(n, -r)
      shell.add(p, n, a, d, [+closed], angle)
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
  const startAt = feature === 'capsule' ? 0 : -3
  let last = startAt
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
  if (bowl) {
    channel(last, bowl.start, false)
    channel(bowl.end, bowl.end + 16, true)
    channel(bowl.end + 16, course.length, false)
  } else channel(last, course.length, false)
  let f = course.waterFrame(0)
  const waterStrip = (from: number, to: number) =>
    river.strip(32, Math.ceil((to - from) * 6), (v, t) => {
      const d = from + t * (to - from),
        x = (v - 0.5) * r * 1.32
      if (!v) f = course.waterFrame(d)
      const p = f.p
        .clone()
        .addScaledVector(f.right, x)
        .addScaledVector(f.normal, -0.78 * r + 0.031 * Math.pow(2 * v - 1, 4))
      river.add(p, f.normal, x, d, f.right.toArray(), f.angle)
    })
  if (bowl) {
    waterStrip(startAt, bowl.start)
    waterStrip(bowl.end, course.length)
  } else waterStrip(startAt, course.length)
  const end = course.point(course.length)
  pool.strip(50, 92, (v, t) => {
    const x = (v - 0.5) * 17,
      z = t * 34 - 1
    pool.add(new V(end.x + x, 0, end.z - z), up, x, z, [1, 0, 0])
  })
  function mesh<M extends T.Material>(geo: T.BufferGeometry, mat: M, shadow = true) {
    const m = new T.Mesh(geo, mat)
    scene.add(m)
    m.castShadow = shadow
    return m
  }
  const plastic = mesh(
    shell.geometry('enclosed', 1),
    new T.ShaderMaterial({
      vertexShader: gl.shellVertex,
      fragmentShader: gl.plastic,
      uniforms: u,
      side: T.DoubleSide,
    }),
  )
  const waters = [river, pool].map((surface, i) =>
    mesh(
      surface.geometry('rightAxis', 3),
      new T.ShaderMaterial({
        vertexShader: gl.waterVertex,
        fragmentShader: gl.water,
        uniforms: { ...u, pool: { value: i } },
        side: T.DoubleSide,
      }),
      false,
    ),
  )
  // Share both geometries between lanes. Only the lateral origin and resin differ.
  if (lanes)
    for (const sign of [-1, 1]) {
      for (const original of [plastic, waters[0]]) {
        const material = new T.ShaderMaterial({
          vertexShader: original.material.vertexShader,
          fragmentShader: original.material.fragmentShader,
          side: T.DoubleSide,
          uniforms: {
            ...original.material.uniforms,
            tint: { value: new T.Color(laneColours[sign + 1]).convertLinearToSRGB() },
          },
        })
        const copy = mesh(original.geometry, material, original.castShadow)
        copy.position.x = sign * pitch
        if (original === waters[0]) waters.push(copy)
      }
      for (const rail of white.slice(0, 2)) white.push(rail.clone().translate(sign * pitch, 0, 0))
    }
  if (bowl) {
    // Wet, dished panels wrap continuously around a flared central throat.
    const dish = new Surface()
    const profile = (x: number) =>
      0.026 * x * x - 1.58 - 0.43 * Math.max(0, 3 - x) ** 2 + 0.25 * Math.max(0, x - 10) ** 2
    dish.strip(192, 96, (v, t) => {
      const a = v * Math.PI * 2,
        x = 1.48 + t * 10.92
      const slope = (profile(x + 0.01) - profile(x - 0.01)) / 0.02
      const radial = new V(Math.cos(a), 0, Math.sin(a))
      const p = bowl.centre.clone().addScaledVector(radial, x)
      p.y += profile(x)
      // Sink the rim at the entry chute.
      p.y -=
        3.25 *
        blend(clamp((x - 10) / 2.4)) *
        blend(clamp((a - Math.PI) / -0.38)) *
        blend(clamp((a - Math.PI + 1.19) / 0.37))
      dish.add(p, up.clone().addScaledVector(radial, -slope).normalize(), a, x, [0])
    })
    // Join the horizontal drain mouth to the inclined flume.
    const throat = frame(bowl.end)
    dish.strip(192, 8, (v, t) => {
      const a = v * Math.PI * 2
      const radial = new V(Math.cos(a), 0, Math.sin(a))
      const rim = bowl.centre.clone().addScaledVector(radial, 1.48)
      rim.y += profile(1.48)
      const axis = throat.right.clone().multiplyScalar(Math.cos(a)).addScaledVector(throat.normal, -Math.sin(a))
      const target = throat.p.clone().addScaledVector(axis, r)
      dish.add(rim.lerp(target, t), radial.negate(), a, 1.48 - t, [0])
    })
    mesh(
      dish.geometry('enclosed', 1),
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: gl.vertex,
        fragmentShader: gl.funnel,
        side: T.DoubleSide,
      }),
    )
    const lip = []
    for (let i = 0; i < 192; i++) {
      lip.push(new V().fromArray(dish.positions, 3 * (96 * 193 + i)))
    }
    white.push(new T.TubeGeometry(new T.CatmullRomCurve3(lip), 192, 0.105, 10, true))
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5,
        h = bowl.centre.y + profile(10) + 4.8
      if (j === 0 || j === 5) continue
      metal.push(
        new T.CylinderGeometry(0.22, 0.32, h, 12).translate(
          bowl.centre.x + 10 * Math.cos(a),
          h / 2 - 5,
          bowl.centre.z + 10 * Math.sin(a),
        ),
      )
    }
  }
  const doors: T.Mesh[] = []
  if (feature === 'capsule') {
    const y = course.point(0).y
    // Clear cylindrical cabin with steel stanchions, luminous seals and a
    // pair of retracting half-discs flush with the top of the drop shaft.
    const glass = new T.MeshBasicMaterial({
      color: 0x76dbef,
      transparent: true,
      opacity: 0.22,
      side: T.DoubleSide,
      depthWrite: false,
    })
    mesh(new T.CylinderGeometry(r, r, 3, 80, 1, true).translate(0, y + 1.5, 0), glass, false)
    for (const h of [0, 0.24, 2.5, 3]) {
      metal.push(new T.TorusGeometry(r, 0.068, 12, 96).rotateX(Math.PI / 2).translate(0, y + h, 0))
    }
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) * Math.PI) / 5,
        x = Math.cos(a),
        z = Math.sin(a)
      white.push(new T.CylinderGeometry(0.052, 0.052, 3, 10).translate(r * x, y + 1.5, r * z))
      mesh(
        new T.CylinderGeometry(0.021, 0.021, 2.3, 8).translate((r - 0.052) * x, y + 1.38, (r - 0.052) * z),
        new T.MeshBasicMaterial({ color: 0xabffff }),
        false,
      )
    }
    for (const sign of [-1, 1]) {
      const geo = new T.CylinderGeometry(r - 0.04, r - 0.04, 0.1, 60, 1, false, sign < 0 ? Math.PI : 0, Math.PI)
      geo.translate(sign * 0.004, y - 0.05, 0)
      doors.push(
        mesh(geo, new T.ShaderMaterial({ uniforms: u, vertexShader: gl.vertex, fragmentShader: gl.hatch }), false),
      )
    }
  }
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
    const { p, normal } = frame(d)
    if ((feature === 'capsule' && normal.y < 0.45) || (bowl && d >= bowl.start - 4 && d <= bowl.end)) continue
    const h = p.y - (r + 0.19 * Math.sqrt(1 - normal.y ** 2)) / normal.y + 5
    if (lanes) metal.push(new T.BoxGeometry(pitch * 2 + 0.35, 0.26, 0.26).translate(p.x, h - 5.1, p.z))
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
        new T.SphereGeometry(0.12, 8, 6).translate(end.x + sign * (lanes ? 5.2 : 3.2), 0, end.z - j * 0.78),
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
    if (bowl && Math.hypot(x - bowl.centre.x, z - bowl.centre.z) < 14 + h * 0.375) return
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
  return { waters, doors, pitch }
}
