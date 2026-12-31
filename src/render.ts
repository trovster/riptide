import * as T from 'three'
import { Course, Rider, blend, clamp, type splashdown } from './rides.ts'
import { landscape } from './geometry.ts'
import { lens } from './lens.ts'
import { createSpray } from './spray.ts'
import { ripples } from './texture.ts'
import { sky, vertex } from './shaders.ts'

const V = T.Vector3
const sun = new V(-0.75, 0.36, -0.65).normalize()
const passVertex = `varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`
export async function renderer(canvas: HTMLCanvasElement) {
  const engine = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' })
  engine.debug.onShaderError = (gl, program, v, f) => {
    throw Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(v), gl.getShaderInfoLog(f)].join(' '))
  }
  const camera = new T.PerspectiveCamera(64, 1, 0.04, 600)
  const scene = new T.Scene(),
    reflectedCamera = camera.clone()
  const loader = new T.TextureLoader().setPath(import.meta.env.BASE_URL + 'assets/img/')
  const [coast, ...palms] = await Promise.all(
    ['coast', 'palm0', 'palm1'].map((s) => loader.loadAsync(s + '.webp')),
  )
  coast.wrapS = T.MirroredRepeatWrapping
  const waves = ripples(),
    spray = createSpray(waves),
    drops = lens()
  const shadow = new T.WebGLRenderTarget(2048, 2048, { depthTexture: new T.DepthTexture(2048, 2048) })
  const reflected = new T.WebGLRenderTarget(600, 360)
  const hdr = engine.extensions.has('EXT_color_buffer_float')
  const sceneRT = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
  })
  const glow = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipMapLinearFilter,
  })
  const u = {
    coast: { value: coast },
    striped: { value: 0 },
    lanes: { value: 0 },
    blackout: { value: 0 },
    passages: { value: Array.from({ length: 4 }, () => new T.Vector2()) },
    waves: { value: waves },
    sun: { value: sun },
    mirror: { value: 0 },
    quality: { value: 1 },
    tint: { value: new T.Color() },
    radius: { value: 1 },
    clock: { value: 0 },
    rush: { value: 0 },
    reflected: { value: reflected.texture },
    reflectionVP: { value: new T.Matrix4() },
    sunVP: { value: new T.Matrix4() },
    depths: { value: shadow.depthTexture },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(400, 48, 30),
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: sky,
      uniforms: u,
      side: T.BackSide,
      depthWrite: false,
    }),
  )
  dome.renderOrder = 100
  const post = {
    beads: { value: drops.map },
    depth: { value: sceneRT.depthTexture },
    toPrevious: { value: new T.Matrix4() },
    shutter: { value: 0 },
    frame: { value: sceneRT.texture },
    light: { value: glow.texture },
    splash: { value: 0 },
    clock: u.clock,
    waves: u.waves,
    exposure: { value: 1 },
    ambient: { value: 1 },
  }
  const quad = new T.PlaneGeometry(2, 2)
  const pass = (code: string) =>
    new T.Mesh(
      quad,
      new T.ShaderMaterial({
        uniforms: post,
        vertexShader: passVertex,
        depthTest: false,
        depthWrite: false,
        fragmentShader:
          `varying vec2 st;
    uniform sampler2D frame, light, waves, beads, depth;
    uniform mat4 toPrevious;
    uniform float shutter;
    uniform float clock,splash,exposure,ambient;
    void main(){` +
          code +
          '}',
      }),
    )
  const extract = pass(`
    vec3 c=texture2D(frame,st).rgb;
    gl_FragColor=vec4(max(c-.8,0.)*smoothstep(.73,1.14,dot(c,vec3(.25,.57,.18))),1.);
  `)
  const combine = pass(`
    vec2 p=st-.5;
    vec4 w=texture2D(waves,st*.68-vec2(0.,clock*.3));
    vec4 bead=texture2D(beads,st);
    vec2 lensNormal=bead.xy*2.-1.;
    vec2 uv=st+(w.rg-.5)*splash*.21-lensNormal*bead.a*.047;
    uv=clamp(uv,.001,.999);
    vec3 c=texture2D(frame,uv).rgb;
    if(shutter>0.){
      // Reproject each visible point to the last frame. The near walls
      // streak past while the distant landing area remains in focus.
      float z=texture2D(depth,uv).x;
      vec4 prev=toPrevious*vec4(vec3(uv,z)*2.-1.,1.);
      vec2 motion=(prev.xy/max(prev.w,.001)*.5+.5-uv)*shutter;
      motion*=min(1.,.095/max(.001,length(motion)))*smoothstep(.065,.43,length(p));
      // Stagger samples across adjacent pixels to avoid evenly spaced
      // copies of small, bright spray particles in the exposure.
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      vec3 accum=vec3(0.);
      for(int i=0;i<24;i++){
        accum+=texture2D(frame,uv+motion*((float(i)+jitter)/24.)).rgb;
      }
      c=accum/24.;
    }
    c+=textureLod(light,uv,1.5).rgb*.6+textureLod(light,uv,3.5).rgb*.65+textureLod(light,uv,5.5).rgb*.49;
    c=mix(c,vec3(.65,.94,1.)+w.a*.38,splash*(.61+w.b*.39));
    c=mix(c,c*(.89-.22*lensNormal.y)+vec3(.77,.93,1.)*bead.b*.96*ambient,bead.a);
    c*=exposure*(1.04-.31*dot(p,p));
    gl_FragColor=vec4(c,1.);
  `)
  extract.frustumCulled = combine.frustumCulled = false
  let course: Course,
    layout: ReturnType<typeof landscape>,
    laneOffset = 0
  const depth = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide })
  const leafDepths = palms.map(
    (map) => new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide, map, alphaTest: 0.45 }),
  )
  function choose(c: Course) {
    course = c
    scene.remove(dome, spray.points, spray.crest)
    for (const m of scene.children as T.Mesh<T.BufferGeometry, T.Material>[]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    scene.clear()
    u.tint.value.set(c.slide.colour).convertLinearToSRGB()
    u.radius.value = c.slide.radius

    u.lanes.value = +(c.slide.feature === 'lanes')
    u.striped.value = +(c.slide.feature === 'bowl')
    u.blackout.value = +(c.slide.feature === 'blackout')
    if (u.blackout.value) c.slide.tunnels.forEach(([a, b], i) => u.passages.value[i].set(a, b))
    layout = landscape(scene, c, u, palms)
    laneOffset = 0
    const centre = c.point(c.length * 0.5)
    centre.x = 0
    const sunCam = new T.OrthographicCamera(-96, 96, 92, -92, 0.1, 360)
    sunCam.position.copy(centre).addScaledVector(sun, 175)
    sunCam.lookAt(centre)
    sunCam.updateMatrixWorld()
    u.sunVP.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse)
    // The flume and trees are static. Bake their depth once per slide.
    const originals = scene.children.map((obj) => {
      const m = obj as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>,
        mat = m.material
      m.visible = obj.castShadow
      m.material = mat.map ? leafDepths[palms.findIndex((p) => p === mat.map)] : depth
      return mat
    })
    engine.setRenderTarget(shadow)
    engine.render(scene, sunCam)
    scene.children.forEach((obj, i) => {
      ;(obj as T.Mesh).material = originals[i]
      obj.visible = true
    })
    scene.add(dome, spray.points, spray.crest)
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    const scale = Math.min(devicePixelRatio, Math.sqrt((u.quality.value ? 2500000 : 850000) / (w * h)))
    engine.setSize(Math.round(w * scale), Math.round(h * scale), false)
    const width = canvas.width,
      height = canvas.height
    sceneRT.setSize(width, height)
    glow.setSize(Math.ceil(width / 3), Math.ceil(height / 3))
    const k = u.quality.value ? 0.46 : 0.29
    reflected.setSize(Math.ceil(width * k), Math.ceil(height * k))
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  let lastRider: Rider | undefined,
    previousTime = 0
  const lastVP = new T.Matrix4()
  function draw(
    rider: Rider,
    clock: number,
    look: T.Vector2,
    reduced: boolean,
    dive: ReturnType<typeof splashdown>,
  ) {
    const d = rider.distance,
      { p, normal, forward, right } = course.frame(d)
    const rad = course.slide.radius,
      launch = blend(clamp(d / 4))
    const preview = 1 - launch
    const { waters: water, doors } = layout
    const { feature } = course.slide
    const capsule = feature === 'capsule'
    const lanes = feature === 'lanes'
    const bowl = course.bowl
    const circling = bowl ? blend(clamp((d - bowl.start) / 5)) * blend(clamp((bowl.end - d) / 5)) : 0
    const dark =
      feature === 'blackout'
        ? course.slide.tunnels.reduce(
            (a, [from, to], i) =>
              Math.min(a, 1 - (i === 0 ? 0.925 : 0.67) * blend(clamp(Math.min(d - from, to - d) / 2))),
            1,
          )
        : 1
    post.ambient.value = dark
    const steep = course.slide.level === 4
    const turn = course.frame(d + 2).forward.dot(right)
    const portrait = clamp((1.4 - camera.aspect) * 1.3)
    const eye = capsule
      ? launch * (0.69 - rad * 0.78)
      : preview * (0.22 + portrait * 0.24 + (steep ? 0.64 : lanes ? 1.32 : 0)) - launch * (rad * 0.78 - 0.69)
    const bob = reduced ? 0 : Math.sin(clock * 3.2) * 0.011 + Math.sin(clock * 6.7) * 0.004
    const bank = rider.bank(rad, reduced)
    camera.position
      .copy(p)
      .addScaledVector(normal, eye + bob + bank.lift + dive.height - 0.69)
      .addScaledVector(right, bank.side)
    camera.position.x += laneOffset
    if (capsule) {
      const open = blend(clamp((0.22 - rider.wait) / 0.22))
      doors.forEach((door, i) => {
        door.position.x = (i ? 1 : -1) * open * rad
        door.visible = open < 1
      })
      camera.position.y += preview * 1.63
    }
    const tilt = capsule
      ? -preview * 0.33 + launch * 0.082
      : preview * (steep ? 0.62 : (lanes ? 0.46 : 0.135) + portrait * 0.19) + launch * 0.082 + 0.19 * circling
    const yaw = preview * (course.slide.level === 2 && !feature ? -0.265 * (1 - portrait) : 0.015)
    camera.up.copy(normal)
    const gaze = forward
      .clone()
      .lerp(course.frame(d + 1.9 * launch).forward, 0.45)
      .addScaledVector(normal, -tilt + look.y + dive.pitch)
      .addScaledVector(right, yaw + look.x - bank.side * 0.14 + 0.36 * circling)
    camera.lookAt(camera.position.clone().add(gaze))
    camera.rotateZ(bank.roll)
    camera.fov = 67 + portrait * 15 + (reduced ? 0 : launch * clamp(rider.speed / 22) * 13)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const dt = clock - previousTime
    const blur = steep && !reduced && !rider.splash && rider === lastRider && dt > 0
    // Use a short, frame-rate independent exposure, peaking at 1/50 s.
    post.shutter.value = blur ? (blend(clamp((rider.speed - 8) / 22)) * 0.02) / dt : 0
    post.toPrevious.value.copy(lastVP).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    lastVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    lastRider = rider
    previousTime = clock
    u.clock.value = clock
    u.rush.value = clamp(rider.speed / 24)
    // Mirror the eye, gaze and camera up about the current water tangent plane.
    dome.position.copy(camera.position)
    // Below water the pool shader handles total internal reflection.
    // Don't build a mirrored frustum as the eye passes through the plane.
    if (!rider.splash || camera.position.y > 0.035) {
      const { normal: waterNormal } = course.waterFrame(d)
      const planePoint = p.clone().addScaledVector(waterNormal, -rad * 0.78)
      const eyeDist = camera.position.clone().sub(planePoint).dot(waterNormal)
      reflectedCamera.copy(camera)
      reflectedCamera.position.addScaledVector(waterNormal, -2 * eyeDist)
      const target = camera.getWorldDirection(new V()).reflect(waterNormal).add(reflectedCamera.position)
      reflectedCamera.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(waterNormal)
      reflectedCamera.lookAt(target)
      reflectedCamera.updateMatrixWorld()
      u.reflectionVP.value.multiplyMatrices(reflectedCamera.projectionMatrix, reflectedCamera.matrixWorldInverse)
      // Oblique near plane clips away the underside of the flume.
      const clip = new T.Plane()
        .setFromNormalAndCoplanarPoint(waterNormal, planePoint)
        .applyMatrix4(reflectedCamera.matrixWorldInverse)
      const v = new T.Vector4(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant)
      const m = reflectedCamera.projectionMatrix.elements
      const q = new T.Vector4(
        (Math.sign(v.x) + m[8]) / m[0],
        (Math.sign(v.y) + m[9]) / m[5],
        -1,
        (1 + m[10]) / m[14],
      )
      v.multiplyScalar(2 / v.dot(q))
      m[2] = v.x
      m[6] = v.y
      m[10] = v.z + 1
      m[14] = v.w
      water.forEach((w) => (w.visible = false))
      spray.points.visible = spray.crest.visible = false
      u.mirror.value = 1
      engine.setRenderTarget(reflected)
      engine.render(scene, reflectedCamera)
      u.mirror.value = 0
    }
    spray.points.visible = !rider.wait
    spray.points.position.x = laneOffset
    spray.points.material.uniforms.ambient.value = dark
    spray.update(course, rider, clock, canvas.height, dive, reduced)
    water.forEach((w) => (w.visible = true))
    engine.setRenderTarget(sceneRT)
    engine.render(scene, camera)
    // Short wash at each waterline crossing leaves the dive itself clear.
    const wash = rider.splash ? Math.exp(-((dive.height / 0.19) ** 2)) : 0
    post.splash.value = wash * (reduced ? 0.32 : rider.splash < 1 ? 0.85 : 0.48)
    engine.setRenderTarget(glow)
    engine.render(extract, camera)
    drops.draw(engine, camera, rider, turn, reduced, canvas.width, canvas.height, dive.immersed)
    engine.setRenderTarget(null)
    engine.render(combine, camera)
  }
  return {
    choose,
    lane: (i: number) => {
      laneOffset = (i - 1) * layout.pitch
    },
    draw,
    quality: (high: boolean) => {
      u.quality.value = +high
      resize()
    },
  }
}
