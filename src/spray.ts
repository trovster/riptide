import * as T from 'three'
import { Course, Rider, clamp, type splashdown } from './rides.ts'

// A curved sheet of water pushed up by the rider. Its centre stays lower
// than the two wings, which curl outwards and break into foam at the tips.
function bowWave(waves: T.Texture) {
  const material = new T.ShaderMaterial({
    uniforms: { waves: { value: waves }, age: { value: 0 }, strength: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      uniform float age, strength;
      uniform sampler2D waves;
      varying vec2 st;
      void main(){
        float a=(uv.x-.5)*3.4, h=uv.y;
        st=vec2(a,h);
        float lift=age*(5.6*strength-4.905*age);
        float wing=smoothstep(.02,.83,abs(a));
        vec4 chop=texture2D(waves,vec2(a*.88,h*.25-age*.64));
        float crest=.60+.71*wing+.42*(chop.b-.5)+.10*sin(27.*a+4.*h)+.06*sin(53.*a);
        float y=h*lift*crest-.04;
        float radius=.77+age*1.8+.32*pow(h,4.)+.1*chop.r;
        vec3 p=vec3(sin(a)*radius,y,-cos(a)*radius-.34);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D waves;
      uniform float age, strength;
      void main(){
        vec2 q=st*vec2(1.23,.56)-vec2(0.,age*1.83);
        vec4 swell=texture2D(waves,q);
        vec4 froth=texture2D(waves,q*3.7+swell.rg*.13);
        vec4 mist=texture2D(waves,q*9.6+froth.bg*.08);
        float holes=.55*froth.b+.35*swell.b+.27*mist.a;
        float foam=smoothstep(.34,.8,holes+st.y*.36+froth.a*.32);
        vec3 water=mix(vec3(.025,.48,.73),vec3(.36,.92,.98),swell.g);
        vec3 colour=mix(water,vec3(.91,1.,1.04),foam)+.27*mist.a+.15*froth.r;
        float edge=smoothstep(.0,.23,1.-st.y+.64*(holes-.56));
        gl_FragColor=vec4(colour,edge*(.48+.43*foam)*smoothstep(0.,.38,strength));
      }`,
  })
  material.forceSinglePass = true
  const crest = new T.Mesh(new T.PlaneGeometry(1, 1, 160, 20), material)
  crest.frustumCulled = false
  crest.renderOrder = 109
  return crest
}

// Ballistic spray from both lips of the water sheet. Travel along the curve
// with the rider so the particle budget stays independent of track length.
export function createSpray(waves: T.Texture) {
  const crest = bowWave(waves)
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
  function update(
    c: Course,
    rider: Rider,
    time: number,
    height: number,
    dive: ReturnType<typeof splashdown>,
    reduced: boolean,
  ) {
    const { immersed, impact } = dive
    mat.uniforms.px.value = height
    const { radius } = c.slide
    const d = rider.distance,
      speed = clamp(rider.speed / 24),
      splash = rider.splash
    crest.visible = impact > 0
    if (crest.visible) {
      const origin = c.point(d)
      const strength = impact * (reduced ? 0.75 : 1)
      crest.position.set(origin.x + points.position.x, 0, origin.z)
      crest.material.uniforms.age.value = splash
      crest.material.uniforms.strength.value = strength
      // Launch a single fan of drops in the moving bow wave's frame.
      // Stagger emission so the tips keep shedding spray as the sheet rises.
      const total = Math.floor(capacity * strength)
      let alive = 0
      for (let i = 0; i < total; i++) {
        const seed = particles[i]
        const age = splash - seed.phase * 0.18
        if (age <= 0) continue
        const a = (seed.at - 0.5) * 3.4
        const out = Math.sin(a)
        const lift = (3.3 + 4.8 * seed.x + 2.7 * Math.abs(out)) * strength
        const y = age * (lift - 4.905 * age)
        if (y <= 0) continue
        const reach = 0.66 + seed.threshold * 0.49 + age * 2.6 * seed.speed
        xyz.setXYZ(alive++, origin.x + out * reach, y, origin.z - 0.34 - Math.cos(a) * reach)
      }
      geom.setDrawRange(0, alive)
      xyz.needsUpdate = true
      return
    }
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
    if (splash) {
      geom.setDrawRange(0, 0)
      return
    }
    const frames = Array.from({ length: 64 }, (_, j) => c.waterFrame(d + (j / 63) * 8))
    const total = Math.round(count * clamp(0.47 + 0.61 * speed))
    // Reserve the second batch for the breaking crest on the outside
    // wall. Each emitter uses its own location, not the camera's turn.
    const breaking = frames.some((f) => f.spray > 0.02)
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
      const lift = 4.905 * age * (1 - age) * seed.life ** 2 * (1.13 + speed * 1.84 + kick * (plume ? 2.6 : 1.1))
      const x = side * radius * (0.654 - seed.x * age * (0.22 + speed * 0.38 + kick * 0.34))
      const y = lift - 0.725 * radius + kick * 0.1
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
  return { points, crest, update }
}
