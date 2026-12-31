import { renderer } from './render.ts'
import './style.css'
import { waterSound } from './audio.ts'
import { Course, slides, Rider, clamp, metres, kmh, laneColours, splashDuration, splashdown } from './rides.ts'
import { Vector2 } from 'three'
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height),
      long = Math.max(screen.width, screen.height),
      w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}
for (const name of ['gesturestart', 'gesturechange']) addEventListener(name, (e) => e.preventDefault())
const canvas = document.querySelector('canvas')!

const el = (id: string) => document.getElementById(id)!
const option = (id: string) => el(id) as HTMLInputElement
const app = el('app'),
  splash = el('splash'),
  overlay = el('overlay')
for (const svg of document.querySelectorAll('svg')) {
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
}
const courses = slides.map((s) => new Course(s))
const labels = ['Relaxing', 'Moderate', 'Fast', 'Extreme']
const aim = new Vector2(),
  look = new Vector2()
type Mode = 'menu' | 'ride' | 'pause' | 'finish' | 'settings'
let state: Mode = 'menu',
  ret: Mode = 'menu',
  selected = 0,
  rider = new Rider(),
  clock = 0
let audio: ReturnType<typeof waterSound> | undefined
const read = (key: string, fallback: boolean) => {
  try {
    return (localStorage.getItem('riptide-' + key) ?? String(fallback)) === 'true'
  } catch {
    return fallback
  }
}
const save = (key: string, v: boolean) => {
  try {
    localStorage.setItem('riptide-' + key, String(v))
  } catch {
    /* session only */
  }
}
let mute = read('mute', false)
function enableAudio() {
  if (mute || !window.AudioContext) return
  audio ??= waterSound()
  void audio.resume()
}
function soundLabel() {
  el('sound').classList.toggle('muted', mute)
  el('sound').setAttribute('aria-label', mute ? 'Enable sound' : 'Mute sound')
}
function changeMode(next: Mode) {
  const prev = state
  state = next
  app.dataset.state = state
  const settings = state === 'settings',
    finish = state === 'finish'
  overlay.hidden = state === 'menu' || state === 'ride'
  for (const part of ['header', '#picker', '#hud'])
    document.querySelector<HTMLElement>(part)!.inert = !overlay.hidden
  if (!overlay.hidden) {
    el('heading').textContent = settings ? 'Settings' : finish ? 'Splashdown!' : 'Paused'
    el('primary').textContent = settings ? 'Done' : finish ? 'Ride again' : 'Resume'
    el('options').hidden = !settings
    el('score').hidden = !finish
    el('restart').hidden = finish
    el('back').parentElement!.hidden = settings
    if (finish)
      el('score').innerHTML =
        `<div>Slide <b>${slides[selected].name}${slides[selected].feature === 'lanes' ? ' · Lane ' + (lane + 1) : ''}</b></div><div>Ride time <b>${rider.time.toFixed(2)} s</b></div><div>Top speed <b>${kmh(rider.peak)} km/h</b></div>`
    el('primary').focus()
  } else if (prev === 'settings') el('settings').focus()
  else if (state === 'menu') el('start').focus()
  else (document.activeElement as HTMLElement)?.blur()
  if (state !== 'ride') aim.set(0, 0)
}
let lane = 1
const cards = slides.map((s, i) => {
  const button = document.createElement('button')
  button.className = 'card'
  button.innerHTML = `<img alt="" src="${import.meta.env.BASE_URL}assets/img/slide${i}.webp"><span>${s.name}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>`
  el('slides').append(button)
  return button
})
async function init() {
  const view = await renderer(canvas)
  for (const key of ['detail', 'reduce', 'gauge']) {
    const input = option(key)
    input.checked = read(key, key !== 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches)
    const update = () => {
      if (key === 'detail') view.quality(input.checked)
      if (key === 'gauge') el('hud').hidden = !input.checked
    }
    input.onchange = () => {
      save(key, input.checked)
      update()
    }
    update()
  }
  const lanes = Array.from(el('lanes').querySelectorAll('button'))
  function pickLane(index: number) {
    lane = index
    lanes.forEach((b, i) => b.setAttribute('aria-pressed', String(i === lane)))
    view.lane(lane)
  }
  lanes.forEach((button, i) => {
    button.style.setProperty('--paint', laneColours[i])
    button.onclick = () => pickLane(i)
  })
  function choose(index: number) {
    selected = index
    const c = courses[index]
    rider = new Rider(c.slide)
    view.choose(c)
    el('lanes').hidden = c.slide.feature !== 'lanes'
    if (!el('lanes').hidden) pickLane(lane)
    el('name').textContent = c.slide.name
    el('level').textContent = labels[c.slide.level - 1]
    el('length').textContent = Math.round(metres(c.length)) + ' m'
    el('drop').textContent = Math.round(metres(c.drop)) + ' m'
    el('speed').textContent = kmh(c.peak) + ' km/h'
    Array.from(el('meter').children).forEach((b, i) => b.classList.toggle('lit', i < c.slide.level))
    cards.forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)))
  }
  cards.forEach(
    (b, i) =>
      (b.onclick = () => {
        if (selected !== i) choose(i)
      }),
  )
  function start() {
    rider = new Rider(slides[selected])
    aim.set(0, 0)
    look.set(0, 0)
    enableAudio()
    changeMode('ride')
  }
  function menu() {
    rider = new Rider(slides[selected])
    look.set(0, 0)
    changeMode('menu')
  }
  function resume() {
    if (state === 'settings') changeMode(ret)
    else if (state === 'finish') start()
    else if (state === 'pause') changeMode('ride')
  }
  function close() {
    if (state === 'finish') menu()
    else resume()
  }
  el('start').onclick = el('restart').onclick = start
  el('primary').onclick = resume
  el('back').onclick = menu
  el('close').onclick = close
  el('pause').onclick = () => changeMode('pause')
  el('settings').onclick = () => {
    ret = state
    changeMode('settings')
  }
  soundLabel()
  el('sound').onclick = () => {
    mute = !mute
    soundLabel()
    save('mute', mute)
    if (!mute) enableAudio()
  }
  el('full').hidden = !document.fullscreenEnabled
  el('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      el('full').hidden = true
    }
  }
  document.onfullscreenchange = () => {
    const full = !!document.fullscreenElement
    el('full').setAttribute('aria-label', full ? 'Exit fullscreen' : 'Enter fullscreen')
    el('full')
      .querySelector('path')!
      .setAttribute('d', full ? 'M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')
  }
  let dragX = 0,
    dragY = 0
  canvas.onpointerdown = (e) => {
    if (state !== 'ride' || !e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    dragX = e.clientX
    dragY = e.clientY
  }
  canvas.onpointermove = (e) => {
    if (state !== 'ride' || !canvas.hasPointerCapture(e.pointerId)) return
    aim.set(
      clamp(((e.clientX - dragX) / canvas.clientWidth) * 3, -1.6, 1.6),
      clamp(((dragY - e.clientY) / canvas.clientHeight) * 2, -1, 1),
    )
  }
  canvas.onpointercancel = canvas.onlostpointercapture = () => aim.set(0, 0)
  addEventListener('blur', () => aim.set(0, 0))
  document.onvisibilitychange = () => {
    if (document.hidden) {
      if (state === 'ride') changeMode('pause')
      if (ret === 'ride') ret = 'pause'
      audio?.update(false, 0, false, 0, 0)
    }
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
    if (e.code === 'KeyM') el('sound').click()
    if (e.code === 'Escape') {
      if (state === 'ride') changeMode('pause')
      else close()
    }
    if (state === 'menu' && !el('lanes').hidden && /^Digit[123]$/.test(e.code)) {
      pickLane(Number(e.code.slice(-1)) - 1)
    }
    if (state === 'menu' && ['ArrowLeft', 'ArrowRight'].includes(e.code)) {
      const i = (selected + (e.code === 'ArrowRight' ? 1 : -1) + slides.length) % slides.length
      choose(i)
      cards[i].focus()
    }
    if (
      e.code === 'Space' &&
      state !== 'settings' &&
      !(e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible') && state === 'menu')
    ) {
      e.preventDefault()
      if (state === 'ride') changeMode('pause')
      else if (state === 'menu') start()
      else resume()
    }
  })
  choose(0)
  let last = performance.now()
  let previousState: Mode | undefined
  let needsRedraw = true
  new ResizeObserver(() => {
    needsRedraw = true
  }).observe(canvas)
  el('options').addEventListener('change', () => {
    needsRedraw = true
  })
  function tick(now: number) {
    const moving = state === 'ride' || state === 'menu'
    if (previousState === state && !needsRedraw && (!moving || (state === 'menu' && now - last < 32))) {
      requestAnimationFrame(tick)
      return
    }
    const dt = previousState === state ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0
    previousState = state
    needsRedraw = false
    last = now
    const c = courses[selected],
      playing = state === 'ride'
    if (playing) {
      rider.advance(c, dt)
      el('countdown').hidden = rider.wait <= 0
      el('countdown').textContent = String(Math.ceil(rider.wait))
      if (rider.splash >= splashDuration) changeMode('finish')
      el('velocity').textContent = String(kmh(rider.speed))
      el('remaining').textContent = Math.max(0, Math.round(metres(c.length - rider.distance))) + ' m'
      el('track').firstElementChild!.setAttribute('style', `width:${clamp(rider.distance / c.length) * 100}%`)
    }
    if (state === 'menu' || playing) clock += dt
    look.lerp(aim, 1 - Math.exp(-dt * 10))
    const reduced = option('reduce').checked
    const dive = splashdown(rider.splash, rider.entrySpeed, reduced)
    view.draw(rider, clock, look, reduced, dive)
    audio?.update(
      !document.hidden && !mute && (playing || state === 'menu'),
      playing ? rider.speed : 0,
      c.covered(rider.distance),
      clock,
      rider.splash,
      dive.immersed,
      dive.impact,
    )
    requestAnimationFrame(tick)
  }
  tick(last)
  splash.classList.add('ready')
  splash.setAttribute('aria-hidden', 'true')
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(console.warn)
}
init().catch((e) => {
  splash.textContent = 'Riptide needs WebGL 2 and hardware acceleration. Check your browser settings and reload.'
  console.error(e)
})
