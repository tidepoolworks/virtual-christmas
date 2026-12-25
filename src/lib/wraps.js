// Wrapping paper, painted on canvas. The same painter draws the little presents under
// the tree and the big sheet you tear on the rip screen, so they always match.

export const WRAPS = {
  red:    { name: 'Red & gold stripes', bg: '#b3122e', ribbon: '#f2c14e', bow: '#f2c14e' },
  green:  { name: 'Green plaid',        bg: '#1f6b3a', ribbon: '#d7263d', bow: '#d7263d' },
  blue:   { name: 'Snowflakes',         bg: '#1b3a6b', ribbon: '#e8eef7', bow: '#e8eef7' },
  gold:   { name: 'Gold polka dots',    bg: '#d9a520', ribbon: '#b3122e', bow: '#b3122e' },
  candy:  { name: 'Candy cane',         bg: '#fbf7f2', ribbon: '#1f6b3a', bow: '#1f6b3a' },
  kraft:  { name: 'Kraft & twine',      bg: '#b88a5a', ribbon: '#f4efe6', bow: '#c8102e' },
  stars:  { name: 'Starry night',       bg: '#3b1f5c', ribbon: '#f2c14e', bow: '#f2c14e' },
  silver: { name: 'Silver & blue',      bg: '#c9d1da', ribbon: '#2c5aa0', bow: '#2c5aa0' },
}
export const WRAP_KEYS = Object.keys(WRAPS)
export const wrapOf = (k) => WRAPS[k] || WRAPS.red

function rng(seed) {
  let s = 0
  for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

function snowflake(ctx, x, y, r) {
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3)
    ctx.moveTo(0, 0)
    ctx.lineTo(0, r)
    ctx.moveTo(0, r * 0.55)
    ctx.lineTo(r * 0.25, r * 0.75)
    ctx.moveTo(0, r * 0.55)
    ctx.lineTo(-r * 0.25, r * 0.75)
  }
  ctx.stroke()
  ctx.restore()
}

function star(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rr = i % 2 ? r * 0.45 : r
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

// Paint the paper pattern (no ribbon) over the whole w x h area. `u` is the motif unit.
export function paintPattern(ctx, w, h, key, u = 28, seed = key) {
  const W = wrapOf(key)
  const r = rng(seed)
  ctx.save()
  ctx.fillStyle = W.bg
  ctx.fillRect(0, 0, w, h)
  switch (key) {
    case 'red': {
      ctx.strokeStyle = 'rgba(242,193,78,.85)'
      ctx.lineWidth = u * 0.22
      for (let x = -h; x < w + h; x += u * 1.1) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(255,255,255,.25)'
      ctx.lineWidth = u * 0.06
      for (let x = -h + u * 0.4; x < w + h; x += u * 1.1) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke()
      }
      break
    }
    case 'green': {
      const s = u * 1.6
      ctx.fillStyle = 'rgba(10,40,20,.45)'
      for (let x = 0; x < w; x += s) ctx.fillRect(x, 0, s * 0.4, h)
      for (let y = 0; y < h; y += s) ctx.fillRect(0, y, w, s * 0.4)
      ctx.fillStyle = 'rgba(215,38,61,.55)'
      for (let x = s * 0.7; x < w; x += s) ctx.fillRect(x, 0, s * 0.08, h)
      for (let y = s * 0.7; y < h; y += s) ctx.fillRect(0, y, w, s * 0.08)
      ctx.fillStyle = 'rgba(242,193,78,.4)'
      for (let x = s * 0.2; x < w; x += s) ctx.fillRect(x, 0, s * 0.03, h)
      for (let y = s * 0.2; y < h; y += s) ctx.fillRect(0, y, w, s * 0.03)
      break
    }
    case 'blue': {
      ctx.strokeStyle = 'rgba(255,255,255,.85)'
      ctx.lineWidth = Math.max(1, u * 0.05)
      ctx.lineCap = 'round'
      for (let y = u * 0.6; y < h + u; y += u * 1.3)
        for (let x = ((y / (u * 1.3)) % 2) * u * 0.65 + u * 0.4; x < w + u; x += u * 1.3)
          snowflake(ctx, x + (r() - 0.5) * u * 0.3, y + (r() - 0.5) * u * 0.3, u * (0.22 + r() * 0.16))
      break
    }
    case 'gold': {
      ctx.fillStyle = 'rgba(255,255,255,.9)'
      for (let y = u * 0.5; y < h + u; y += u)
        for (let x = ((Math.round(y / u) % 2) * u) / 2 + u * 0.25; x < w + u; x += u) {
          ctx.beginPath(); ctx.arc(x, y, u * 0.14, 0, 7); ctx.fill()
        }
      break
    }
    case 'candy': {
      ctx.strokeStyle = '#c8102e'
      ctx.lineWidth = u * 0.35
      for (let x = -h; x < w + h; x += u) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(31,107,58,.6)'
      ctx.lineWidth = u * 0.07
      for (let x = -h + u * 0.5; x < w + h; x += u) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke()
      }
      break
    }
    case 'kraft': {
      for (let i = 0; i < (w * h) / 60; i++) {
        ctx.fillStyle = `rgba(${r() > 0.5 ? '60,35,15' : '255,240,220'},${0.05 + r() * 0.08})`
        ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2)
      }
      ctx.fillStyle = 'rgba(200,16,46,.8)'
      for (let y = u * 0.7; y < h + u; y += u * 1.4)
        for (let x = ((Math.round(y / (u * 1.4)) % 2) * u * 1.4) / 2 + u * 0.5; x < w + u; x += u * 1.4) star(ctx, x, y, u * 0.16)
      break
    }
    case 'stars': {
      ctx.fillStyle = 'rgba(242,193,78,.95)'
      for (let i = 0; i < (w * h) / (u * u * 0.9); i++) star(ctx, r() * w, r() * h, u * (0.08 + r() * 0.16))
      ctx.fillStyle = 'rgba(255,255,255,.7)'
      for (let i = 0; i < (w * h) / (u * u * 0.4); i++) { ctx.beginPath(); ctx.arc(r() * w, r() * h, 0.6 + r(), 0, 7); ctx.fill() }
      break
    }
    case 'silver': {
      const g = ctx.createLinearGradient(0, 0, w, h)
      g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.35)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = 'rgba(44,90,160,.75)'
      for (let y = u * 0.5; y < h + u; y += u * 0.9)
        for (let x = ((Math.round(y / (u * 0.9)) % 2) * u) / 2 + u * 0.25; x < w + u; x += u) {
          ctx.beginPath(); ctx.arc(x, y, u * 0.09, 0, 7); ctx.fill()
        }
      break
    }
  }
  // a little paper sheen
  const sheen = ctx.createLinearGradient(0, 0, w * 0.6, h)
  sheen.addColorStop(0, 'rgba(255,255,255,.14)')
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
  sheen.addColorStop(1, 'rgba(0,0,0,.12)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

export function paintRibbon(ctx, w, h, key, band) {
  const W = wrapOf(key)
  ctx.save()
  ctx.fillStyle = W.ribbon
  ctx.fillRect(w / 2 - band / 2, 0, band, h)
  ctx.fillRect(0, h / 2 - band / 2, w, band)
  ctx.fillStyle = 'rgba(0,0,0,.12)'
  ctx.fillRect(w / 2 + band * 0.3, 0, band * 0.2, h)
  ctx.fillRect(0, h / 2 + band * 0.3, w, band * 0.2)
  ctx.fillStyle = 'rgba(255,255,255,.25)'
  ctx.fillRect(w / 2 - band / 2, 0, band * 0.15, h)
  ctx.fillRect(0, h / 2 - band / 2, w, band * 0.15)
  ctx.restore()
}

export function paintBow(ctx, cx, cy, s, key) {
  const color = wrapOf(key).bow
  ctx.save()
  ctx.translate(cx, cy)
  ctx.fillStyle = color
  ctx.strokeStyle = 'rgba(0,0,0,.22)'
  ctx.lineWidth = Math.max(1, s * 0.04)
  // tails
  for (const d of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(d * s * 0.55, s * 0.95)
    ctx.lineTo(d * s * 0.3, s * 0.85)
    ctx.lineTo(d * s * 0.2, s * 1.0)
    ctx.closePath()
    ctx.fill(); ctx.stroke()
  }
  // loops
  for (const d of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(d * s * 0.4, -s * 0.75, d * s * 1.15, -s * 0.45, d * s * 0.95, 0.05 * s)
    ctx.bezierCurveTo(d * s * 0.8, s * 0.4, d * s * 0.3, s * 0.2, 0, 0)
    ctx.fill(); ctx.stroke()
    ctx.fillStyle = 'rgba(0,0,0,.16)'
    ctx.beginPath()
    ctx.ellipse(d * s * 0.5, -s * 0.12, s * 0.2, s * 0.1, d * -0.5, 0, 7)
    ctx.fill()
    ctx.fillStyle = color
  }
  ctx.beginPath()
  ctx.ellipse(0, 0, s * 0.2, s * 0.17, 0, 0, 7)
  ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,.3)'
  ctx.beginPath(); ctx.ellipse(-s * 0.05, -s * 0.05, s * 0.07, s * 0.05, 0, 0, 7); ctx.fill()
  ctx.restore()
}

// A finished little present as an image URL, cached, for the scene under the tree.
const cache = new Map()
export function presentImage(key, w, h, seed) {
  const id = `${key}|${w}|${h}|${seed}`
  if (cache.has(id)) return cache.get(id)
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const bowS = Math.min(w, h) * 0.26
  const top = bowS * 0.75
  const c = document.createElement('canvas')
  c.width = w * dpr
  c.height = (h + top) * dpr
  const ctx = c.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.save()
  ctx.translate(0, top)
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, 3)
  ctx.clip()
  paintPattern(ctx, w, h, key, Math.max(10, Math.min(w, h) / 4.2), seed)
  paintRibbon(ctx, w, h, key, Math.max(5, w * 0.13))
  // lid line + shading
  ctx.fillStyle = 'rgba(0,0,0,.18)'
  ctx.fillRect(0, h * 0.24, w, 2)
  const sh = ctx.createLinearGradient(0, 0, w, 0)
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.25)')
  ctx.fillStyle = sh
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
  paintBow(ctx, w / 2, top + 2, bowS, key)
  const url = c.toDataURL()
  cache.set(id, url)
  return url
}
