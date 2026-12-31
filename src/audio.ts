// Decorrelation between the two channels gives the spray some width.
// Two filtered bands follow speed and the changing acoustics of the flume.
export function waterSound() {
  const context = new AudioContext()
  const buffer = context.createBuffer(2, context.sampleRate * 4, context.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const master = context.createGain()
  master.gain.value = 0
  const surface = context.createBiquadFilter()
  surface.type = 'lowpass'
  surface.frequency.value = 18000
  master.connect(surface).connect(context.destination)
  const band = (frequency: number, gain: number) => {
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    const level = context.createGain()
    level.gain.value = gain
    source.connect(filter).connect(level).connect(master)
    return filter
  }
  const spray = band(1750, 0.32),
    rumble = band(150, 1.1)
  // A short, bright slap over the lower rush of water at pool entry.
  const slap = context.createGain()
  slap.gain.value = 0
  const sprayFilter = context.createBiquadFilter()
  sprayFilter.type = 'bandpass'
  sprayFilter.frequency.value = 3200
  source.connect(sprayFilter).connect(slap).connect(surface)
  source.start()
  return {
    resume: () => context.resume(),
    update(active: boolean, speed: number, inside: boolean, t: number, splash: number, immersed = 0, impact = 0) {
      const now = context.currentTime
      slap.gain.setTargetAtTime(active ? impact * 0.78 * Math.exp(-splash * 9) : 0, now, 0.009)
      const rush = Math.sin(t * 4.7) * 0.09 + Math.sin(t * 2.3) * 0.11 + 1
      surface.frequency.setTargetAtTime(18000 * Math.pow(0.018, immersed), now, 0.038)
      const surge = splash ? Math.exp(-splash * 3) + 0.52 * immersed + 0.42 * Math.sin(immersed * Math.PI) : 0
      master.gain.setTargetAtTime(active ? (0.32 + speed * 0.016) * rush + surge : 0, now, 0.08)
      rumble.frequency.setTargetAtTime((inside ? 225 : 115) + speed * 8 + surge * 350, now, 0.13)
      spray.frequency.setTargetAtTime((inside ? 860 : 1950) + speed * 40 * rush, now, 0.12)
    },
  }
}
