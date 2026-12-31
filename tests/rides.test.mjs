import test from 'node:test'
import assert from 'node:assert/strict'
import { slides, Course, Rider, splashDuration, splashdown } from '../src/rides.ts'
import { Vector3 } from 'three'
const routes = slides.map((s) => new Course(s))
function run(c, fps) {
  const r = new Rider()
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
      assert.ok(start > 0 && start < stop && stop < c.length)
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
  const ranked = routes.slice().sort((a, b) => a.slide.level - b.slide.level)
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i].peak > ranked[i - 1].peak)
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
