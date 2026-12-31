import test from 'node:test'
import assert from 'node:assert/strict'
import { slides, Course, Rider, metres, kmh, countdown, splashDuration, splashdown } from '../src/rides.ts'
import { Vector3 } from 'three'
const routes = slides.map((s) => new Course(s))
function run(c, fps) {
  const r = new Rider(c.slide)
  while (r.splash < splashDuration && r.time < 75) r.advance(c, 1 / fps)
  return r
}
for (const c of routes) {
  test(c.slide.name + ' has a continuous downhill track and a level exit', () => {
    let last = c.point(0)
    for (let i = 0.2; i < c.length; i += 0.2) {
      const { p, normal, forward, right } = c.frame(i)
      assert.ok(p.distanceTo(last) > 0.198 && p.distanceTo(last) < 0.201)
      assert.ok(p.y <= last.y)
      assert.ok(Math.abs(normal.dot(forward)) < 1e-6)
      assert.ok(Math.abs(right.length() - 1) < 1e-6)
      last = p
    }
    assert.ok(c.frame(c.length).forward.distanceTo(new Vector3(0, 0, -1)) < 0.001)
    assert.ok(Math.abs(c.point(c.length).y - 0.78 * c.slide.radius) < 0.001)
    for (const [start, stop] of c.slide.tunnels) {
      assert.ok(start >= 0 && start < stop && stop < c.length)
      assert.equal(c.covered(start - 0.1), false)
      assert.equal(c.covered(start + 0.1), true)
      assert.equal(c.covered(stop), false)
    }
  })
  test(c.slide.name + ' matches the advertised speed and stops in the pool', () => {
    const slow = run(c, 24),
      fast = run(c, 144)
    for (const r of [slow, fast]) {
      assert.ok(r.distance > c.length && r.distance < c.length + 32)
      assert.ok(r.speed < 0.6)
      assert.ok(Math.abs(r.peak - c.peak) < 0.03)
    }
    assert.ok(Math.abs(slow.time - fast.time) < 0.025)
  })
}
test('intensity rises with top speed', () => {
  for (const a of routes)
    for (const b of routes) {
      if (a.slide.level < b.slide.level) assert.ok(kmh(a.peak) < kmh(b.peak))
    }
})
for (const c of routes) {
  test(c.slide.name + ' dives once and clears the water before results', () => {
    const r = run(c, 60)
    assert.ok(r.entrySpeed > 0)
    for (const reduced of [true, false]) {
      let submerged = 0,
        crossings = 0,
        above = true,
        lastWet = 0
      for (let i = 0; i <= splashDuration * 60; i++) {
        const { height, immersed } = splashdown(i / 60, r.entrySpeed, reduced)
        assert.ok(height > -2.5 && height <= 0.69)
        if (above !== height > 0) crossings++
        above = height > 0
        if (immersed === 1) submerged++
        if (immersed > 0) lastWet = i / 60
      }
      assert.equal(crossings, 2)
      assert.ok(submerged > 60)
      assert.ok(splashDuration - lastWet > 1)
      assert.ok(splashdown(splashDuration, r.entrySpeed, reduced).height > 0.3)
    }
  })
}
test('the camera climbs the outside wall and rebounds through centre after each Tidal Twist bend', () => {
  const course = routes[0]
  const r = new Rider()
  const bends = [
    [14, 24, -1],
    [41, 60, 1],
    [79, 102, -1],
    [118, 145, 1],
    [168, 185, -1],
  ]
  for (const [crest, rebound, sign] of bends) {
    while (r.distance < crest) r.advance(course, 1 / 60)
    const { side, lift, roll } = r.bank(course.slide.radius, false)
    assert.ok(side * sign > 0.52 && lift > 0.14 && roll * sign > 0.25)
    assert.deepEqual(r.bank(course.slide.radius, true), { side: 0, lift: 0, roll: 0 })
    while (r.distance < rebound) r.advance(course, 1 / 60)
    const opposite = r.bank(course.slide.radius, false)
    assert.ok(opposite.side * sign < -0.025 && Math.abs(opposite.side) < Math.abs(side) * 0.5)
  }
})
test('banking stays inside the flume and resets on splashdown, including on slower frames', () => {
  for (const course of routes) {
    const r = new Rider(course.slide)
    while (r.splash < 1) {
      r.advance(course, 1 / 24)
      const { side, lift } = r.bank(course.slide.radius, false)
      assert.ok(Math.abs(side) < course.slide.radius * 0.61 && lift >= 0)
      if (course.slide.level === 4) assert.equal(side, 0)
    }
    assert.equal(Math.abs(r.bank(course.slide.radius, false).side), 0)
  }
})

test('water piles up on the outside of successive twists and sloshes back past level', () => {
  const course = routes[0]
  for (const [crest, exit, side] of [
    [14, 24, -1],
    [42, 60, 1],
    [79, 101, -1],
    [119, 143, 1],
    [166, 184, -1],
  ]) {
    const flow = course.waterAt(crest)
    assert.ok(flow.angle * side > 0.32)
    assert.ok(course.waterAt(exit).angle * side < -0.04)
  }
  assert.ok(course.waterAt(42).spray > course.waterAt(166).spray * 2)
  assert.equal(course.waterAt(0).spray, 0)
})
test('water stays in the flume, levels out in the pool and remains flat through a straight drop', () => {
  for (const course of routes) {
    const r = course.slide.radius
    for (let d = 0; d < course.length; d += 0.33) {
      const { right, normal, angle, spray } = course.waterFrame(d)
      assert.ok(Math.abs(right.dot(normal)) < 1e-6)
      assert.ok(Math.abs(angle) + Math.acos(0.78) < 1.43)
      for (const sign of [-1, 1]) {
        const lip = normal
          .clone()
          .multiplyScalar(-0.78 * r)
          .addScaledVector(right, sign * r * Math.sqrt(1 - 0.78 ** 2))
        assert.ok(Math.abs(lip.length() - r) < 1e-6)
      }
      if (course.slide.level === 4) assert.ok(angle === 0 && spray === 0)
    }
    assert.deepEqual(course.waterAt(course.length + 2), { angle: 0, spray: 0 })
  }
})

test('the original rides keep their timing and scale distances and speeds together', () => {
  for (const [i, seconds, peak] of [
    [0, 17.85, 34],
    [1, 8.54, 58],
    [2, 4.93, 75],
    [3, 37.21, 11],
  ]) {
    const r = run(routes[i], 60)
    assert.ok(Math.abs(r.time - seconds) < 0.01)
    assert.equal(kmh(r.peak), peak)
    assert.equal(kmh(r.peak), Math.round(metres(r.peak) * 3.6))
  }
})
const feature = (name) => routes.find((c) => c.slide.feature === name)
test('a capsule holds the rider still, then drops straight down', () => {
  const c = feature('capsule'),
    r = new Rider(c.slide)
  r.advance(c, countdown - 0.1)
  assert.deepEqual([r.distance, r.speed, r.time], [0, 0, 0])
  r.advance(c, 1.1)
  assert.ok(Math.abs(r.time - 1) < 0.0001 && r.speed > 9)
  assert.deepEqual(c.frame(r.distance).forward.toArray(), [0, -1, 0])
  assert.ok(c.covered(0))
})
test('three straight drops have level stretches between and after them', () => {
  const c = feature('lanes')
  let down = false,
    dips = 0
  for (let d = 0; d < c.length; d += 0.25) {
    const f = c.frame(d)
    assert.equal(f.p.x, 0)
    if (!down && f.forward.y < -0.5) {
      down = true
      dips++
    }
    if (f.forward.y === 0) down = false
  }
  assert.equal(dips, 3)
  assert.ok(!down)
})
test('Whirlpool spirals inwards to the central drain', () => {
  const course = feature('bowl'),
    { centre, start, end } = course.bowl
  let radius = 10
  for (let d = start; d < end; d += 0.2) {
    const p = course.point(d)
    const r = Math.hypot(p.x - centre.x, p.z - centre.z)
    assert.ok(r <= radius + 0.001)
    radius = r
  }
  assert.ok(radius < 0.2)
})
test('Black Hole has four separate passages with daylight in between', () => {
  const c = feature('blackout')
  assert.equal(c.slide.tunnels.length, 4)
  c.slide.tunnels.forEach(([start, end], i) => {
    if (i) assert.ok(start - c.slide.tunnels[i - 1][1] > 8)
    assert.ok(end - start > 30)
  })
})

test('Whirlpool clears the inlet on the return lap, including the outside bank', () => {
  const c = feature('bowl')
  const { start, end } = c.bowl
  const radius = c.slide.radius
  const inlet = []
  for (let d = start; d >= start - 14; d -= 0.2) inlet.push(c.point(d))
  for (const reduced of [false, true]) {
    const rider = new Rider(c.slide)
    while (rider.distance < end) {
      rider.advance(c, 1 / 60)
      if (rider.distance < start + 18) continue
      const { p, normal, right } = c.frame(rider.distance)
      const { side, lift } = rider.bank(radius, reduced)
      const eye = p.addScaledVector(normal, 0.69 - radius * 0.78 + lift).addScaledVector(right, side)
      for (const centre of inlet) {
        assert.ok(eye.distanceTo(centre) > radius + 0.5, 'inlet too close at ' + rider.distance)
      }
    }
  }
})

test('the entry splash scales with speed and never repeats on resurfacing', () => {
  for (const reduced of [false, true]) {
    const slow = splashdown(0.15, 4, reduced)
    const fast = splashdown(0.15, 32, reduced)
    assert.ok(slow.impact > 0 && fast.impact > slow.impact)
    for (const course of routes) {
      const { entrySpeed } = run(course, 60)
      assert.equal(splashdown(0, entrySpeed, reduced).impact, 0)
      let bursts = 0
      let active = false
      for (let t = 1 / 60; t < splashDuration; t += 1 / 60) {
        const { impact, immersed } = splashdown(t, entrySpeed, reduced)
        if (impact > 0 && !active) bursts++
        active = impact > 0
        if (immersed === 1 || t > 0.5) assert.equal(impact, 0)
      }
      assert.equal(bursts, 1)
    }
  }
})
