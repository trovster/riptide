import * as T from 'three'
import { clamp, type Rider } from './rides.ts'

// A thin film on the lens. Pack surface normals, catchlight and coverage in
// a small screen-space texture for the refraction pass after bloom.
export function lens() {
  const map = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const count = 380
  const geom = new T.BufferGeometry()
  const coords = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const shape = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  geom.setAttribute('position', coords)
  geom.setAttribute('shape', shape)
  const shader = new T.ShaderMaterial({
    uniforms: { height: { value: 1 } },
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      attribute vec3 shape;
      uniform float height;
      varying vec3 form;
      void main(){
        form=shape;
        gl_Position=vec4(position.xy*2.-1.,0.,1.);
        gl_PointSize=max(1.,height*position.z);
      }`,
    fragmentShader: `
      varying vec3 form;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        d.x*=form.x*(1.+.11*sin(form.z+d.y*4.)-.15*d.y);
        float r=length(d);
        if(r>1.)discard;
        float spec=exp(-38.*dot(d+vec2(.33,.53),d+vec2(.33,.53)));
        float rim=smoothstep(.68,.94,r);
        float edge=rim*(.28+.5*max(0.,d.y));
        gl_FragColor=vec4(.5+.48*d*vec2(1.,-1.),min(1.,spec+edge),form.y*(1.-smoothstep(.82,1.,r)));
      }`,
  })
  const points = new T.Points(geom, shader)
  points.frustumCulled = false
  const drops = Array.from({ length: count }, () => ({ x: 0, y: 0, size: 0, age: 10, life: 1, drift: 0, seed: 0 }))
  let previous: Rider | undefined
  let last = 0,
    cursor = 0,
    budget = 0,
    hit = false,
    next = 0
  function draw(
    renderer: T.WebGLRenderer,
    camera: T.Camera,
    rider: Rider,
    bend: number,
    reduced: boolean,
    w: number,
    h: number,
    immersed: number,
  ) {
    const t = rider.time + rider.splash,
      rand = Math.random
    if (previous !== rider) {
      previous = rider
      last = 0
      for (const drop of drops) drop.age = 10
      next = 0.42
      hit = false
      budget = 0
    }
    const dt = Math.max(0, t - last)
    const enteringPool = rider.splash > 0 && last <= rider.time
    last = t
    const speed = clamp(rider.speed / 23)
    const spray = (x: number, y: number, n: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const drop = drops[cursor++ % count]
        drop.size = 0.004 + rand() ** 3 * 0.035
        drop.x = x + ((rand() + rand() - 1) * spread * h) / w
        drop.y = y + (rand() + rand() - 1) * spread
        drop.age = -rand() * 0.08
        drop.seed = rand() * 33
        drop.life = 0.48 + rand() * 1.44
        drop.drift = (rand() - 0.5) * 0.025
      }
    }
    // A sharp turn throws a cluster from the outside bank. Individual beads
    // stay on the glass after impact and heavier beads accelerate downward.
    if (t >= next && t > 0 && !rider.splash) {
      const left = Math.abs(bend) > 0.07 ? bend > 0 : rand() < 0.5
      spray(
        left ? 0.15 : 0.85,
        0.29 + rand() * 0.48,
        Math.ceil((10 + speed * 30 + Math.abs(bend) * 44) * (reduced ? 0.4 : 1)),
        0.34,
      )
      next = t + 0.58 + rand() * 0.62 + (1 - speed) * 0.58
    }
    budget += dt * speed * 13
    if (budget > 1) {
      spray(rand(), rand(), 1, 0.06)
      budget--
    }
    if (immersed > 0.5) {
      hit = true
      for (const drop of drops) drop.age = 10
    } else if (hit) {
      hit = false
      for (let i = 0; i < 8; i++) spray(rand(), rand(), reduced ? 6 : 18, 0.45)
    }
    if (enteringPool) {
      for (let i = 0; i < 9; i++) spray(rand(), rand(), reduced ? 8 : 26, 0.45)
    }
    map.setSize(Math.ceil(w * 0.6), Math.ceil(h * 0.6))
    shader.uniforms.height.value = map.height
    let i = 0
    for (const drop of drops) {
      drop.age += dt
      const { age, life, size, seed } = drop
      if (age < 0 || age > life) continue
      const fall = Math.max(0, age - 0.22) ** 2 * size * 4
      const stretch = 1 + 0.3 * Math.exp(-age * 11) + fall * 1.8
      const fade = clamp((life - age) * 3)
      coords.setXYZ(
        i,
        drop.x + fall * drop.drift + 0.001 * Math.sin(seed + fall * 47),
        drop.y - fall,
        size * stretch * clamp(age * 28) * (0.65 + 0.35 * fade),
      )
      shape.setXYZ(i, stretch, fade * (1 - immersed), seed)
      i++
    }
    geom.setDrawRange(0, i)
    if (i) {
      coords.needsUpdate = shape.needsUpdate = true
    }
    renderer.setRenderTarget(map)
    renderer.setClearColor(0, 0)
    renderer.render(points, camera)
    renderer.setClearColor(0, 1)
  }
  return { draw, map: map.texture }
}
