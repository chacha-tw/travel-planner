// Dependency-free PNG generator: solid background + white suitcase glyph.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const BG = [0x0f, 0x76, 0x6e]
const FG = [0xff, 0xff, 0xff]

function crc32(buf) {
  let c, crc = ~0
  for (const b of buf) {
    c = (crc ^ b) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return ~crc >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, scale) {
  // scale: glyph size relative to canvas (smaller for maskable safe zone)
  const raw = Buffer.alloc((size * 3 + 1) * size)
  const u = size * scale
  const cx = size / 2, cy = size / 2
  const inBody = (x, y) => Math.abs(x - cx) < u * 0.4 && y > cy - u * 0.22 && y < cy + u * 0.32
  const inHandle = (x, y) => {
    const dx = Math.abs(x - cx), dy = cy - u * 0.22 - y
    return dx < u * 0.17 && dy > 0 && dy < u * 0.16 && !(dx < u * 0.1 && dy < u * 0.1)
  }
  const inStrap = (x, y) => Math.abs(x - cx) < u * 0.4 && Math.abs(y - (cy + u * 0.05)) < u * 0.02
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      let c = BG
      if ((inBody(x, y) || inHandle(x, y)) && !inStrap(x, y)) c = FG
      raw.set(c, y * (size * 3 + 1) + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}
writeFileSync('public/icons/icon-192.png', png(192, 0.8))
writeFileSync('public/icons/icon-512.png', png(512, 0.8))
writeFileSync('public/icons/maskable-512.png', png(512, 0.6))
