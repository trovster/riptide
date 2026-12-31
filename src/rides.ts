import { Vector3 } from 'three'

export interface Slide {
  name: string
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
]

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(v, lo))
export const blend = (t: number) => t * t * (3 - 2 * t)
export const up = new Vector3(0, 1, 0)
export class Course {
  slide: Slide
  length = 0
  drop = 0
  peak = 0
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
    let i = 0
    for (let j = 0; j < steps; j++) {
      const d = (j + 0.5) / 10
      if (d > slide.profile[i + 1][0]) i++
      const [start, a, g] = slide.profile[i],
        [end, b, h] = slide.profile[i + 1]
      const t = blend((d - start) / (end - start))
      const yaw = ((a + (b - a) * t) * Math.PI) / 180
      p.add(new Vector3(Math.sin(yaw), -g - (h - g) * t, -Math.cos(yaw)).multiplyScalar(0.1))
      this.length += p.distanceTo(this.path.at(-1)!)
      this.path.push(p.clone())
      this.samples.push(this.length)
    }
    this.drop = -p.y
    for (const point of this.path) point.y += this.drop + slide.radius * 0.78
    this.computeFlow()
  }
  // Follow a parcel of water down the course. Lateral acceleration loads
  // the outside wall. Inertia carries the sheet across the trough on exit.
  private computeFlow() {
    const ride = new Rider()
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
    const right = forward.clone().cross(up).normalize()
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
    return this.slide.tunnels.some(([a, b]) => d >= a && d < b)
  }
}

export class Rider {
  distance = 0
  speed = 2.8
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
  return { height, pitch, immersed }
}
