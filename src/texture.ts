import * as T from 'three'

// Periodic height field. Store its slopes, height and a folded cellular pattern
// in separate channels so caustics and small capillary waves can travel independently.
export function ripples() {
  let seed = 742
  const rand = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296
  const n = 512,
    data = new Uint8Array(n * n * 4),
    field = new Float32Array(n * n)
  const ix = (x: number, y: number, s = n) => ((x + s) % s) + ((y + s) % s) * s
  const mix = (a: number, b: number, x: number) => a + (b - a) * x * x * (3 - 2 * x)
  for (let s = 4; s <= 256; s *= 2) {
    const grid = Float32Array.from({ length: s * s }, rand)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x * s) / n,
          v = (y * s) / n,
          i = Math.floor(u),
          j = Math.floor(v)
        const a = mix(grid[ix(i, j, s)], grid[ix(i + 1, j, s)], u - i)
        const b = mix(grid[ix(i, j + 1, s)], grid[ix(i + 1, j + 1, s)], u - i)
        field[ix(x, y)] += (mix(a, b, v - j) - 0.5) * (4 / s) ** 0.81
      }
  }
  const s = 9,
    dx = Array.from({ length: s * s }, rand),
    dy = Array.from({ length: s * s }, rand)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = ix(x, y),
        v = field[i]
      const u = (x * s) / n + 0.38 * v,
        w = (y * s) / n + 0.4 * field[ix(x + 125, y + 128)]
      let first = 10,
        second = 10
      for (let a = Math.floor(u) - 1; a <= Math.floor(u) + 1; a++)
        for (let b = Math.floor(w) - 1; b <= Math.floor(w) + 1; b++) {
          const k = ix(a, b, s),
            d = (u - a - dx[k]) ** 2 + (w - b - dy[k]) ** 2
          if (d < first) {
            second = first
            first = d
          } else second = Math.min(d, second)
        }
      const byte = (a: number) => Math.min(255, Math.max(0, 128 + a))
      data[i * 4] = byte((field[ix(x + 1, y)] - field[ix(x - 1, y)]) * 1560)
      data[i * 4 + 1] = byte((field[ix(x, y + 1)] - field[ix(x, y - 1)]) * 1560)
      data[i * 4 + 2] = byte(v * 180)
      data[i * 4 + 3] = 255 * Math.exp(-15 * (Math.sqrt(second) - Math.sqrt(first)))
    }
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipMapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
