import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
const ui = 'public/assets/ui/'
const svg = readFileSync('brand/logo.svg', 'utf8')
copyFileSync('brand/logo.svg', ui + 'logo.svg')
writeFileSync(
  'brand/mark.svg',
  svg
    .replace('0 0 64 52', '-8 -14 80 80')
    .replace('height="52"', 'height="64"')
    .replace('<path', '<rect x="-8" y="-14" width="80" height="80" fill="#052337"/><path'),
)
for (const [file, size] of Object.entries({
  'favicon-32': 32,
  'apple-touch-icon': 180,
  'icon-192': 192,
  'icon-512': 512,
})) {
  execFileSync('rsvg-convert', ['-w', String(size), '-o', ui + file + '.png', 'brand/mark.svg'])
}
execFileSync('magick', ['png:-', '-quality', '98', ui + 'logo.webp'], {
  input: execFileSync('rsvg-convert', ['-w', '640', 'brand/logo.svg']),
})

// Use the first ride's selection art on the social card.
const font = 'node_modules/@fontsource/barlow/files/barlow-latin-900-italic.woff'
const body = 'node_modules/@fontsource/outfit/files/outfit-latin-600-normal.woff'
execFileSync('magick', [
  'public/assets/img/slide0.webp',
  '-resize',
  '1200x630^',
  '-gravity',
  'center',
  '-extent',
  '1200x630',
  '(',
  '-size',
  '1200x630',
  'gradient:#05233700-#001a32fa',
  ')',
  '-composite',
  '(',
  ui + 'logo.webp',
  '-resize',
  '144',
  ')',
  '-gravity',
  'northwest',
  '-geometry',
  '+68+342',
  '-composite',
  '-font',
  font,
  '-fill',
  'white',
  '-pointsize',
  '142',
  '-annotate',
  '+226+350',
  'RIPTIDE',
  '-font',
  body,
  '-pointsize',
  '44',
  '-annotate',
  '+70+482',
  'Ride eight waterslides above a tropical lagoon.',
  '-quality',
  '88',
  'public/assets/img/og-image.jpg',
])
