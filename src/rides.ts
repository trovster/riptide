import { Vector3 } from 'three'

export interface Slide {
  name: string
  feature?: 'blackout' | 'bowl' | 'lanes' | 'capsule'
  level: number
  colour: string
  radius: number
  drag: number
  // Horizontal station, compass bearing in degrees and downhill gradient.
  profile: [number, number, number][]
  tunnels: [number, number][]
}
export const slides: Slide[] = [
  {
    name: 'Tidal Twist',
    level: 2,
    colour: '#00cddb',
    radius: 1.65,
    drag: 0.009,
    profile: [
      [0, 0, 0.1],
      [4, 0, 0.12],
      [19, 67, 0.18],
      [30, 72, 0.25],
      [54, -54, 0.12],
      [68, -57, 0.09],
      [94, 76, 0.28],
      [105, 75, 0.23],
      [135, -48, 0.14],
      [153, -42, 0.29],
      [176, 0, 0.15],
      [185, 0, 0],
    ],
    tunnels: [
      [5, 24],
      [47, 64],
      [78, 100],
      [122, 143],
      [161, 175],
    ],
  },
  {
    name: 'Flash Flood',
    level: 3,
    colour: '#ff4626',
    radius: 1.45,
    drag: 0.003,
    profile: [
      [0, 0, 0.11],
      [9, 0, 0.63],
      [36, 0, 0.7],
      [50, 0, 0.12],
      [66, 10, 0.06],
      [92, -15, 0.52],
      [115, 0, 0.26],
      [127, 0, 0],
    ],
    tunnels: [
      [26, 47],
      [74, 92],
    ],
  },
  {
    name: 'Free Fall',
    level: 4,
    colour: '#ffab05',
    radius: 1.4,
    drag: 0.002,
    profile: [
      [0, 0, 0.14],
      [3, 0, 0.32],
      [10, 0, 2.45],
      [24, 0, 2.45],
      [36, 0, 0.14],
      [46, 0, 0],
    ],
    tunnels: [],
  },
  {
    name: 'Lagoon Drift',
    level: 1,
    colour: '#48df83',
    radius: 2.1,
    drag: 0.023,
    profile: [
      [0, 0, 0.035],
      [15, -54, 0.08],
      [28, -55, 0.04],
      [55, 61, 0.03],
      [74, 71, 0.07],
      [100, -42, 0.04],
      [114, -36, 0.06],
      [142, 33, 0.03],
      [162, 0, 0],
    ],
    tunnels: [],
  },
  {
    name: 'Black Hole',
    feature: 'blackout',
    level: 2,
    colour: '#4832dc',
    radius: 1.6,
    drag: 0.009,
    profile: [
      [0, 0, 0.13],
      [6, 0, 0.22],
      [28, 78, 0.18],
      [48, 32, 0.09],
      [74, -70, 0.24],
      [90, -70, 0.09],
      [122, 64, 0.21],
      [140, 70, 0.14],
      [171, -65, 0.23],
      [190, -62, 0.14],
      [216, 0, 0.15],
      [226, 0, 0],
    ],
    tunnels: [
      [4, 43],
      [56, 101],
      [114, 158],
      [170, 216],
    ],
  },
  {
    name: 'Whirlpool',
    feature: 'bowl',
    level: 2,
    colour: '#006bea',
    radius: 1.7,
    drag: 0.01,
    profile: [
      [0, 0, 0.09],
      [6, 0, 0.16],
      [26, 85, 0.19],
      [40, 85, 0.13],
      [79, -85, 0.17],
      [94, -85, 0.14],
      [135, 84, 0.19],
      [150, 84, 0.12],
      [187, -53, 0.16],
      [210, 0, 0.13],
      [218, 0, 0.04],
    ],
    tunnels: [],
  },
  {
    name: 'Triple Dip',
    feature: 'lanes',
    level: 3,
    colour: '#ffbc09',
    radius: 1.4,
    drag: 0.006,
    profile: [
      [0, 0, 0],
      [3, 0, 0],
      [11, 0, 0.85],
      [19, 0, 0.85],
      [27, 0, 0],
      [39, 0, 0],
      [47, 0, 0.85],
      [55, 0, 0.85],
      [63, 0, 0],
      [75, 0, 0],
      [83, 0, 0.85],
      [91, 0, 0.85],
      [99, 0, 0],
      [113, 0, 0],
    ],
    tunnels: [],
  },
  {
    name: 'Trapdoor',
    feature: 'capsule',
    level: 4,
    colour: '#03aace',
    radius: 1.28,
    drag: 0.002,
    profile: [
      [0, 0, 0.08],
      [12, 0, 0.08],
      [25, 0, 0],
    ],
    tunnels: [[0, 50]],
  },
]

// A single scale for the course dimensions, progress and speedometer.
// The simulation, including its gravity, drag and camera, stays in world units.
export const metres = (units: number) => units * 0.65
export const kmh = (speed: number) => Math.round(metres(speed) * 3.6)
export const laneColours = ['#ff2783', '#ffbd00', '#0971ff']
export const countdown = 3
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(v, lo))
export const blend = (t: number) => t * t * (3 - 2 * t)
export const up = new Vector3(0, 1, 0)
export class Course {
  slide: Slide
  length = 0
  drop = 0
  peak = 0
  bowl?: { centre: Vector3; start: number; end: number }
  private path: Vector3[] = []
  private samples: number[] = []
  private flow: { angle: number; spray: number }[] = []
  private static spacing = 0.2

  constructor(slide: Slide) {
    this.slide = slide
    const p = new Vector3()
    const steps = slide.profile.at(-1)![0] * 10
    this.path.push(p.clone())
    this.samples.push(0)
    // An exactly vertical shaft followed by a circular pull-out. The usual
    // horizontal profile resumes just before the straight run to the pool.
    if (slide.feature === 'capsule') {
      for (let j = 1; j <= 420; j++) this.append(p.set(0, -j / 10, 0))
      for (let j = 1; j <= 250; j++) {
        const a = ((Math.PI / 2 - Math.atan(0.08)) * j) / 250
        this.append(p.set(0, -42 - 16 * Math.sin(a), 16 * (Math.cos(a) - 1)))
      }
    }
    let i = 0
    for (let j = 0; j < steps; j++) {
      const d = (j + 0.5) / 10
      if (d > slide.profile[i + 1][0]) i++
      const [start, a, g] = slide.profile[i],
        [end, b, h] = slide.profile[i + 1]
      const t = blend((d - start) / (end - start))
      const yaw = ((a + (b - a) * t) * Math.PI) / 180
      p.add(new Vector3(Math.sin(yaw), -g - (h - g) * t, -Math.cos(yaw)).multiplyScalar(0.1))
      this.append(p)
    }
    if (slide.feature === 'bowl') {
      const centre = p.clone().add(new Vector3(10, -2.6, 0))
      const start = this.length
      // A tangential entry, then tighten the spiral and unwind the heading
      // into the central drain. The exit runs beneath the far side of the bowl.
      for (let j = 1; j <= 1400; j++) {
        const t = j / 1400
        // Pull inward before the first lap crosses the inlet. Leave room
        // for the rider banking outwards as well as the incoming flume.
        // The extra inset and its derivative vanish at both ends.
        const r = 10 * (1 - t * t) - 50 * (t * (1 - t)) ** 2
        const a = Math.PI * 3.5 * (1 - (1 - t) ** 2)
        p.set(-r * Math.cos(a), 0.026 * r * r - 0.25 * Math.max(0, 3 - r) ** 2, -r * Math.sin(a)).add(centre)
        this.append(p)
      }
      this.bowl = { centre, start, end: this.length }
      for (let j = 0; j < 350; j++) {
        const t = (j + 0.5) / 10
        p.z -= 0.1
        p.y -= 0.15 * (1 - blend(clamp(t / 9))) + 0.012 * (1 - blend(clamp(t / 28)))
        this.append(p)
      }
    }
    this.drop = -p.y
    if (this.bowl) this.bowl.centre.y += this.drop + slide.radius * 0.78
    for (const point of this.path) point.y += this.drop + slide.radius * 0.78
    this.computeFlow()
  }
  private append(p: Vector3) {
    this.length += p.distanceTo(this.path.at(-1)!)
    this.path.push(p.clone())
    this.samples.push(this.length)
  }
  // Follow a parcel of water down the course. Lateral acceleration loads
  // the outside wall. Inertia carries the sheet across the trough on exit.
  private computeFlow() {
    const ride = new Rider(this.slide)
    const ds = Course.spacing
    let angle = 0,
      rate = 0
    for (let i = 0; i <= Math.ceil(this.length / ds); i++) {
      const d = i * ds
      while (ride.distance < d && ride.distance < this.length) ride.advance(this, 1 / 120)
      const k = this.curvature(d)
      const speed = ride.speed
      const target = -0.45 * Math.tanh(k * speed * (1.1 + 0.058 * speed))
      // Integrate in metres so the crest stays with its own bend even
      // when the rider looks ahead, stops or turns off camera motion.
      const frequency = 0.47
      rate += ((target - angle) * frequency ** 2 - 0.57 * frequency * rate) * ds
      angle += rate * ds
      const fade = blend(clamp((this.length - d) / 6))
      const spray = clamp(Math.abs(k) * 8.8) * clamp(speed / 9)
      this.flow.push({ angle: clamp(angle, -0.52, 0.52) * fade, spray: spray * fade })
    }
    this.peak = ride.peak
  }
  waterAt(distance: number) {
    const f = clamp(distance / Course.spacing, 0, this.flow.length - 1)
    const i = Math.min(this.flow.length - 2, Math.floor(f))
    const a = this.flow[i],
      b = this.flow[i + 1]
    return { angle: a.angle + (b.angle - a.angle) * (f - i), spray: a.spray + (b.spray - a.spray) * (f - i) }
  }
  curvature(distance: number) {
    const { right, p } = this.frame(distance)
    return this.point(distance + 1)
      .add(this.point(distance - 1))
      .addScaledVector(p, -2)
      .dot(right)
  }
  point(distance: number) {
    let lo = 0,
      hi = this.samples.length - 1
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1
      if (distance < this.samples[k]) hi = k
      else lo = k
    }
    return this.path[lo]
      .clone()
      .lerp(this.path[hi], (distance - this.samples[lo]) / (this.samples[hi] - this.samples[lo]))
  }
  frame(d: number) {
    const forward = this.point(d + 0.1)
      .sub(this.point(d - 0.1))
      .normalize()
    const right = forward.clone().cross(up)
    if (right.lengthSq() < 1e-12) right.set(1, 0, 0)
    else right.normalize()
    return { p: this.point(d), forward, right, normal: right.clone().cross(forward) }
  }
  // Rotate the water chord about the slide axis. Its width and the
  // cross-sectional area of water stay constant even at maximum bank.
  waterFrame(d: number) {
    const { p, normal, right } = this.frame(d)
    const { angle, spray } = this.waterAt(d)
    const cs = Math.cos(angle),
      sn = Math.sin(angle)
    return {
      p,
      angle,
      spray,
      right: right.clone().multiplyScalar(cs).addScaledVector(normal, sn),
      normal: normal.multiplyScalar(cs).addScaledVector(right, -sn),
    }
  }
  covered(d: number) {
    if (this.bowl && d >= this.bowl.end && d < this.bowl.end + 16) return true
    return this.slide.tunnels.some(([a, b]) => d >= a && d < b)
  }
}

export class Rider {
  distance = 0
  speed: number
  wait: number
  constructor(slide?: Slide) {
    this.wait = slide?.feature === 'capsule' ? countdown : 0
    this.speed = this.wait ? 0 : 2.8
  }
  peak = 0
  time = 0
  splash = 0
  entrySpeed = 0
  swing = 0
  swingSpeed = 0
  // A damped pendulum driven by lateral acceleration. Resolve heading in
  // the horizontal plane so a change of pitch alone never kicks sideways.
  private rock(course: Course, h: number) {
    const curvature = course.curvature(this.distance)
    const target = -0.78 * Math.tanh(curvature * this.speed * (0.88 + 0.052 * this.speed))
    const frequency = clamp(0.52 * this.speed, 2.2, 6.2)
    this.swingSpeed += ((target - this.swing) * frequency ** 2 - 0.76 * frequency * this.swingSpeed) * h
    this.swing += this.swingSpeed * h
  }
  // Follow the rounded cross-section up each wall, then roll back across
  // the trough. Bound the angle to keep the eye clear of the shell.
  bank(radius: number, reduced: boolean) {
    const angle = reduced
      ? 0
      : clamp(this.swing, -0.95, 0.95) * blend(clamp(this.distance / 4)) * (1 - blend(clamp(this.splash / 0.55)))
    const arm = radius * 0.72
    return { side: Math.sin(angle) * arm, lift: (1 - Math.cos(angle)) * arm, roll: angle * 0.58 }
  }
  advance(course: Course, dt: number) {
    const waiting = Math.min(dt, this.wait)
    this.wait -= waiting
    dt -= waiting
    // Resolve gravity along the flume, pump flow at low speed and quadratic drag.
    while (dt > 0) {
      const h = Math.min(dt, 1 / 120)
      if (this.distance >= course.length) {
        if (!this.splash) this.entrySpeed = this.speed
        this.splash += h
        this.speed *= Math.exp(-2.25 * h)
      } else {
        const slope = -course.frame(this.distance).forward.y
        const drive = Math.max(0, 3.9 - this.speed)
        this.speed += (9.81 * slope + drive - course.slide.drag * this.speed * this.speed) * h
        this.peak = Math.max(this.peak, this.speed)
        this.time += h
      }
      this.rock(course, h)
      this.distance += this.speed * h
      dt -= h
    }
  }
}

// Pool height is measured from the surface. Use the recorded entry speed
// throughout the dive, even as the rider brakes to a stop horizontally.
export const splashDuration = 4.1
export function splashdown(t: number, entrySpeed: number, reduced = false) {
  const ease = (from: number, to: number) => blend(clamp((t - from) / (to - from)))
  const depth = reduced ? 0.58 : 0.74 + 0.63 * clamp(entrySpeed / 32)
  const descent = ease(0, 0.83)
  const rise = ease(1.03, 2.84)
  const height =
    0.69 - (0.69 + depth) * descent + (depth + 0.52) * rise - 0.17 * ease(2.84, 3.42) + 0.055 * ease(3.42, 4.02)
  const pitch = reduced ? 0 : -0.29 * ease(0, 0.42) + 0.79 * ease(0.42, 1.84) - 0.5 * ease(2.1, 3.14)
  const immersed = blend(clamp((0.08 - height) / 0.16))
  // The bow wave builds while the rider is still above the surface. Fade
  // it out on the first crossing, before the underwater bubbles take over.
  const impact = t > 0 && t < 0.5 ? (0.55 + 0.45 * clamp(entrySpeed / 32)) * (1 - immersed) : 0
  return { height, pitch, immersed, impact }
}
