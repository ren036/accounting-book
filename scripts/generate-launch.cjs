// Optional artwork step. Run with sharp available after changing public/icon.svg.
// Commit the PNGs so ordinary builds don't need a native image dependency.
const sharp = require('sharp')
const { mkdirSync } = require('node:fs')

const phones = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3],
  [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2],
  [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
]

async function generate() {
  mkdirSync('public/launch', { recursive: true })
  for (const [w, h, scale] of phones) {
    const size = 58 * scale
    const corners = Buffer.from(`<svg width="${size}" height="${size}"><rect width="100%" height="100%" rx="${13 * scale}"/></svg>`)
    const icon = await sharp('public/icon.svg').resize(size).ensureAlpha()
      .composite([{ input: corners, blend: 'dest-in' }]).png().toBuffer()
    const width = w * scale
    const height = h * scale
    await sharp({ create: { width, height, channels: 3, background: '#f9f3ea' } })
      .composite([{ input: icon, left: Math.round((width - size) / 2), top: height / 2 - 48 * scale }])
      .png({ palette: true, compressionLevel: 9 })
      .toFile(`public/launch/${w}x${h}@${scale}x.png`)
  }
}

generate()
