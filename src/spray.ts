import * as T from 'three'
import { Course, Rider, clamp } from './rides.ts'

// Ballistic spray from both lips of the water sheet. Travel along the curve
// with the rider so the particle budget stays independent of track length.
export function createSpray() {
  const count = 2350,
    extra = 2900,
    capacity = count + extra,
    geom = new T.BufferGeometry()
  const xyz = new T.BufferAttribute(new Float32Array(3 * capacity), 3).setUsage(T.DynamicDrawUsage)
  geom.setAttribute('position', xyz)
  const radii = new T.BufferAttribute(new Float32Array(capacity), 1)
  geom.setAttribute('radius', radii)
  const particles = Array.from({ length: capacity }, (_, i) => {
    const a = Math.random(),
      b = Math.random()
    radii.setX(i, 0.0025 + a * a * 0.018)
    return {
      threshold: Math.random(),
      x: Math.random(),
      at: Math.random(),
      phase: Math.random(),
      life: 0.118 + 0.345 * b,
      speed: 0.8 + Math.random() * 0.4,
    }
  })
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ambient: { value: 1 }, px: { value: 1 } },
    vertexShader: `attribute float radius;
    uniform float px;
    varying float strength;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      float size=px*radius/max(.01,-p.z);
      strength=smoothstep(.3,1.5,size)*smoothstep(.1,.55,-p.z);
      gl_PointSize=clamp(size,1.,22.);
    }`,
    fragmentShader: `varying float strength; uniform float ambient;
    void main(){
      vec2 d=gl_PointCoord-.5;
      float r=length(d);
      float rim=smoothstep(.24,.42,r);
      float glint=1.-smoothstep(.05,.27,length(d+vec2(.16)));
      gl_FragColor=vec4((vec3(.69,.91,1.)+glint+rim*.19)*ambient,strength*(1.-smoothstep(.38,.5,r))*(.36+.54*rim+.5*glint));
    }`,
  })
  const points = new T.Points(geom, mat)
  points.frustumCulled = false
  points.renderOrder = 110
  function update(c: Course, rider: Rider, time: number, height: number, immersed: number) {
    mat.uniforms.px.value = height
    const { radius } = c.slide
    const d = rider.distance,
      speed = clamp(rider.speed / 24),
      splash = rider.splash
    const surge = splash > 0 ? Math.exp(-splash * 2.7) : 0
    if (immersed > 0.5) {
      // A cloud of entrained air rises through the entry wake. Each bubble
      // has its own buoyancy, lateral wobble and lifetime at the surface.
      const origin = c.point(d)
      let alive = 0
      for (let i = 0; i < count; i++) {
        const seed = particles[i]
        const age = splash - 0.23 - seed.phase * 0.56
        const y = -0.12 - seed.life * 4.85 + age * (0.47 + seed.speed * 0.48)
        if (age < 0 || y > 0) continue
        xyz.setXYZ(
          alive++,
          origin.x + (seed.x - 0.5) * 5 + Math.sin(seed.x * 179 + age * 6) * 0.08,
          y,
          origin.z - seed.at * 6.5 + age * 0.8,
        )
      }
      geom.setDrawRange(0, alive)
      xyz.needsUpdate = true
      return
    }
    const frames = Array.from({ length: 64 }, (_, j) => c.waterFrame(d + (j / 63) * 8))
    const total = Math.round(count * clamp(0.47 + 0.61 * speed + surge) * (1 - clamp(splash * 1.7)))
    // Reserve the second batch for the breaking crest on the outside
    // wall. Each emitter uses its own location, not the camera's turn.
    const breaking = !splash && frames.some((f) => f.spray > 0.02)
    let alive = 0
    for (let i = 0; i < total + (breaking ? extra : 0); i++) {
      const plume = i >= total
      const seed = particles[plume ? count + i - total : i]
      const age = (time / seed.life + seed.phase) % 1
      const offset = ((seed.at + time * 0.29 * seed.speed) % 1) * 63
      const j = Math.floor(offset),
        f = frames[j],
        g = frames[j + 1],
        t = offset - j
      const angle = f.angle + (g.angle - f.angle) * t
      const intensity = (f.spray + (g.spray - f.spray) * t) * clamp(Math.abs(angle) * 3)
      if (plume && seed.threshold >= intensity) continue
      const side = plume ? Math.sign(angle) : i % 2 ? 1 : -1
      const kick = angle * side > 0 ? intensity : 0
      const lift =
        4.905 * age * (1 - age) * seed.life ** 2 * (1.13 + speed * 1.84 + surge * 7 + kick * (plume ? 2.6 : 1.1))
      const x = side * radius * (0.654 - seed.x * age * (0.22 + speed * 0.38 + surge * 0.69 + kick * 0.34))
      const y = lift - 0.725 * radius - 0.14 * clamp(splash - 0.4) + kick * 0.1
      for (let k = 0; k < 3; k++) {
        xyz.array[alive * 3 + k] =
          f.p.getComponent(k) * (1 - t) +
          g.p.getComponent(k) * t +
          f.right.getComponent(k) * x +
          f.normal.getComponent(k) * y
      }
      alive++
    }
    geom.setDrawRange(0, alive)
    xyz.needsUpdate = true
  }
  return { points, update }
}
