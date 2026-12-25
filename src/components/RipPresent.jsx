import { useEffect, useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import { paintBow, paintPattern, paintRibbon } from '../lib/wraps.js'

// Tear the paper off with a finger.
//
// The paper lives on an offscreen canvas (`paper`). As the finger drags, each bit of
// movement cuts a jagged quad out of it: the pixels are first copied onto the strip
// being torn, then erased from the paper. The strip is drawn lifted (offset + shadow)
// while the finger holds it, and flies off with the finger's velocity, flipping to show
// the white back, when the finger lets go, pulls past the edge, or the strip gets long.
// Once enough of the paper is gone, whatever is left bursts off in chunks with confetti.

const TEAR_DONE = 0.46 // fraction of paper removed before the rest bursts
const STEP = 7 // px of finger travel per cut
const buzz = (p) => {
  try { navigator.vibrate?.(p) } catch { /* not supported */ }
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w))
  c.height = Math.max(1, Math.ceil(h))
  return c
}

export default function RipPresent({ wrap, seed, width, height, reduced, onStart, onDone }) {
  const boxRef = useRef(null)
  const canvasRef = useRef(null)
  const [started, setStarted] = useState(false)
  const [fade, setFade] = useState(false)
  const st = useRef(null)
  const doneRef = useRef(onDone)
  doneRef.current = onDone
  const startRef = useRef(onStart)
  startRef.current = onStart

  // reduced motion: a still image of the wrapped present
  const [stillUrl, setStillUrl] = useState(null)

  useEffect(() => {
    const dpr = Math.min(2.5, window.devicePixelRatio || 1)
    const bw = width
    const bh = height
    // ── paint the sheet of paper (in box px * dpr)
    const paper = makeCanvas(bw * dpr, bh * dpr)
    const pctx = paper.getContext('2d')
    pctx.scale(dpr, dpr)
    paintPattern(pctx, bw, bh, wrap, Math.max(22, Math.min(bw, bh) / 7), seed)
    paintRibbon(pctx, bw, bh, wrap, Math.max(16, bw * 0.12))
    paintBow(pctx, bw / 2, bh / 2 - Math.min(bw, bh) * 0.02, Math.min(bw, bh) * 0.2, wrap)
    // folded-paper creases along the edges
    pctx.strokeStyle = 'rgba(0,0,0,.18)'
    pctx.lineWidth = 2
    pctx.strokeRect(4, 4, bw - 8, bh - 8)
    pctx.setTransform(1, 0, 0, 1, 0, 0)

    if (reduced) {
      setStillUrl(paper.toDataURL())
      return
    }

    // torn edges live on their own layer so they never end up on a strip
    const rimC = makeCanvas(paper.width, paper.height)
    const rctx = rimC.getContext('2d')
    const view = makeCanvas(paper.width, paper.height)
    const vctx = view.getContext('2d')
    const compose = () => {
      vctx.globalCompositeOperation = 'copy'
      vctx.drawImage(paper, 0, 0)
      vctx.globalCompositeOperation = 'source-atop'
      vctx.drawImage(rimC, 0, 0)
      vctx.globalCompositeOperation = 'source-over'
    }
    compose()

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const s = {
      dpr, bw, bh, paper, pctx,
      rect: { x: 0, y: 0, w: bw, h: bh },
      strip: null, // the strip under the finger
      flying: [], // detached strips and burst chunks
      last: null, // last cut point (box px)
      vel: { x: 0, y: 0, t: 0 },
      torn: 0,
      lastCheck: 0,
      burst: false,
      raf: 0,
      ptr: null,
      tears: 0,
    }
    st.current = s

    const resize = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = w + 'px'
      canvas.style.height = h + 'px'
      const r = boxRef.current.getBoundingClientRect()
      s.rect = { x: r.left, y: r.top, w: r.width, h: r.height }
    }
    resize()
    window.addEventListener('resize', resize)
    // the box animates into place; keep tracking it for the first moments
    const settle = setInterval(resize, 120)
    const settleStop = setTimeout(() => clearInterval(settle), 1400)

    // ── tearing geometry
    const toBox = (cx, cy) => ({ x: ((cx - s.rect.x) / s.rect.w) * bw, y: ((cy - s.rect.y) / s.rect.h) * bh })
    const inside = (p, slack = 0) => p.x > -slack && p.y > -slack && p.x < bw + slack && p.y < bh + slack

    function newStrip(at) {
      const c = makeCanvas(bw * dpr, bh * dpr)
      const sctx = c.getContext('2d')
      s.strip = {
        c, sctx,
        half: 15 + Math.random() * 11, // half-width of the strip
        len: 0,
        maxLen: 170 + Math.random() * 150,
        minX: at.x, minY: at.y, maxX: at.x, maxY: at.y,
        prevL: null, prevR: null,
      }
      s.tears++
      buzz(14)
    }

    function cut(a, b) {
      const st_ = s.strip
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1
      const nx = -dy / d
      const ny = dx / d
      const jag = () => (Math.random() - 0.5) * 7
      const w1 = st_.half * (0.8 + Math.random() * 0.4)
      const L1 = st_.prevL || { x: a.x + nx * st_.half + jag(), y: a.y + ny * st_.half + jag() }
      const R1 = st_.prevR || { x: a.x - nx * st_.half + jag(), y: a.y - ny * st_.half + jag() }
      const L2 = { x: b.x + nx * w1 + jag(), y: b.y + ny * w1 + jag() }
      const R2 = { x: b.x - nx * w1 + jag(), y: b.y - ny * w1 + jag() }
      // a ragged cap where the strip starts
      const quad = st_.prevL
        ? [L1, L2, R2, R1]
        : [L1, L2, R2, R1, { x: a.x - dx / d * 6 + jag(), y: a.y - dy / d * 6 + jag() }]
      st_.prevL = L2
      st_.prevR = R2
      const path = new Path2D()
      // grow it a hair so neighbouring quads don't leave seams
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2
      quad.forEach((p, i) => {
        const x = (cx + (p.x - cx) * 1.04) * dpr
        const y = (cy + (p.y - cy) * 1.04) * dpr
        i ? path.lineTo(x, y) : path.moveTo(x, y)
      })
      path.closePath()
      // copy what's there onto the strip, then tear it out of the paper
      st_.sctx.save()
      st_.sctx.clip(path)
      st_.sctx.drawImage(paper, 0, 0)
      st_.sctx.restore()
      // the paper left behind gets a white, fibrous torn edge (the back of the paper)
      const rim = new Path2D()
      quad.forEach((p, i) => {
        const x = (cx + (p.x - cx) * 1.22 + jag() * 0.6) * dpr
        const y = (cy + (p.y - cy) * 1.22 + jag() * 0.6) * dpr
        i ? rim.lineTo(x, y) : rim.moveTo(x, y)
      })
      rim.closePath()
      rctx.fillStyle = '#fbf7ef'
      rctx.fill(rim)
      pctx.save()
      pctx.globalCompositeOperation = 'destination-out'
      pctx.fill(path)
      pctx.restore()
      compose()
      for (const p of quad) {
        st_.minX = Math.min(st_.minX, p.x); st_.minY = Math.min(st_.minY, p.y)
        st_.maxX = Math.max(st_.maxX, p.x); st_.maxY = Math.max(st_.maxY, p.y)
      }
      st_.len += d
    }

    function detach(vx, vy) {
      const st_ = s.strip
      s.strip = null
      if (!st_ || st_.len < 4) return
      // crop to the strip's bounds; make the white back for when it flips over
      const pad = 4
      const x0 = Math.max(0, Math.floor((st_.minX - pad) * dpr))
      const y0 = Math.max(0, Math.floor((st_.minY - pad) * dpr))
      const x1 = Math.min(st_.c.width, Math.ceil((st_.maxX + pad) * dpr))
      const y1 = Math.min(st_.c.height, Math.ceil((st_.maxY + pad) * dpr))
      if (x1 <= x0 || y1 <= y0) return
      const front = makeCanvas(x1 - x0, y1 - y0)
      front.getContext('2d').drawImage(st_.c, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0)
      launch(front, x0 / dpr, y0 / dpr, vx, vy, 1)
    }

    function launch(front, bx, by, vx, vy, lift) {
      const back = makeCanvas(front.width, front.height)
      const bctx = back.getContext('2d')
      bctx.drawImage(front, 0, 0)
      bctx.globalCompositeOperation = 'source-in'
      bctx.fillStyle = '#f3eee6'
      bctx.fillRect(0, 0, back.width, back.height)
      const w = front.width / dpr
      const h = front.height / dpr
      s.flying.push({
        front, back, w, h,
        x: bx + w / 2, y: by + h / 2, // center, box px
        vx: Math.max(-40, Math.min(40, vx)), vy: Math.max(-40, Math.min(40, vy)) - 2 * lift,
        rot: 0, vr: (Math.random() - 0.5) * 0.18,
        flip: 0, vf: 0.08 + Math.random() * 0.12,
        t: 0,
      })
    }

    function measure() {
      const n = 40
      const t = makeCanvas(n, n)
      const tctx = t.getContext('2d', { willReadFrequently: true })
      tctx.drawImage(paper, 0, 0, n, n)
      const d = tctx.getImageData(0, 0, n, n).data
      let gone = 0
      for (let i = 3; i < d.length; i += 4) if (d[i] < 60) gone++
      return gone / (n * n)
    }

    function burst() {
      if (s.burst) return
      s.burst = true
      if (s.strip) detach(s.vel.x, s.vel.y)
      // break what's left into ragged chunks that fly outward
      const cols = 4
      const rows = 4
      const cw = bw / cols
      const ch = bh / rows
      const pts = []
      for (let j = 0; j <= rows; j++) {
        pts.push([])
        for (let i = 0; i <= cols; i++) {
          const edge = i === 0 || j === 0 || i === cols || j === rows
          pts[j].push({ x: i * cw + (edge ? 0 : (Math.random() - 0.5) * cw * 0.5), y: j * ch + (edge ? 0 : (Math.random() - 0.5) * ch * 0.5) })
        }
      }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const q = [pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]]
          const x0 = Math.min(...q.map((p) => p.x)), y0 = Math.min(...q.map((p) => p.y))
          const x1 = Math.max(...q.map((p) => p.x)), y1 = Math.max(...q.map((p) => p.y))
          const c = makeCanvas((x1 - x0) * dpr, (y1 - y0) * dpr)
          const cctx = c.getContext('2d')
          cctx.beginPath()
          q.forEach((p, k) => (k ? cctx.lineTo((p.x - x0) * dpr, (p.y - y0) * dpr) : cctx.moveTo((p.x - x0) * dpr, (p.y - y0) * dpr)))
          cctx.closePath()
          cctx.clip()
          cctx.drawImage(view, -x0 * dpr, -y0 * dpr)
          const mx = (x0 + x1) / 2 - bw / 2
          const my = (y0 + y1) / 2 - bh / 2
          const m = Math.hypot(mx, my) || 1
          const sp = 9 + Math.random() * 9
          launch(c, x0, y0, (mx / m) * sp + (Math.random() - 0.5) * 4, (my / m) * sp - 8 - Math.random() * 6, 0)
        }
      pctx.clearRect(0, 0, paper.width, paper.height)
      compose()
      buzz([30, 40, 70])
      const cx = (s.rect.x + s.rect.w / 2) / window.innerWidth
      const cy = (s.rect.y + s.rect.h / 2) / window.innerHeight
      const colors = ['#d7263d', '#f2c14e', '#1f6b3a', '#ffffff', '#5fa8d3']
      confetti({ particleCount: 140, spread: 100, startVelocity: 42, origin: { x: cx, y: cy }, colors, disableForReducedMotion: true, zIndex: 60 })
      setTimeout(() => confetti({ particleCount: 60, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors, zIndex: 60 }), 180)
      setTimeout(() => confetti({ particleCount: 60, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors, zIndex: 60 }), 260)
      setTimeout(() => doneRef.current?.(), 650)
    }
    s.burstNow = burst

    // ── pointer handling
    const onDown = (e) => {
      if (s.burst || s.ptr != null) return
      const p = toBox(e.clientX, e.clientY)
      if (!inside(p, 14)) return
      e.preventDefault()
      try { canvas.setPointerCapture(e.pointerId) } catch { /* synthetic pointer */ }
      s.ptr = e.pointerId
      s.last = { x: Math.max(0, Math.min(bw, p.x)), y: Math.max(0, Math.min(bh, p.y)) }
      s.vel = { x: 0, y: 0, t: performance.now() }
      setStarted(true)
      startRef.current?.()
    }
    const onMove = (e) => {
      if (e.pointerId !== s.ptr || s.burst) return
      e.preventDefault()
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]
      for (const ev of evs.length ? evs : [e]) {
        const p = toBox(ev.clientX, ev.clientY)
        const now = performance.now()
        const dt = Math.max(1, now - s.vel.t)
        // finger velocity in px per frame (16ms), smoothed
        s.vel.x = s.vel.x * 0.6 + (((p.x - s.last.x) / dt) * 16) * 0.4
        s.vel.y = s.vel.y * 0.6 + (((p.y - s.last.y) / dt) * 16) * 0.4
        s.vel.t = now
        // pulled clear of the present: the strip rips off and goes with the fling
        if (!inside(p, 26)) {
          if (s.strip) detach(s.vel.x, s.vel.y)
          s.last = p
          continue
        }
        let d = Math.hypot(p.x - s.last.x, p.y - s.last.y)
        while (d >= STEP) {
          const k = STEP / d
          const nxt = { x: s.last.x + (p.x - s.last.x) * k, y: s.last.y + (p.y - s.last.y) * k }
          if (!s.strip) newStrip(s.last)
          cut(s.last, nxt)
          s.last = nxt
          if (s.strip.len > s.strip.maxLen) detach(s.vel.x * 0.6, s.vel.y * 0.6)
          d = Math.hypot(p.x - s.last.x, p.y - s.last.y)
        }
      }
      const now = performance.now()
      if (now - s.lastCheck > 120) {
        s.lastCheck = now
        s.torn = measure()
        if (s.torn >= TEAR_DONE) burst()
      }
    }
    const onUp = (e) => {
      if (e.pointerId !== s.ptr) return
      s.ptr = null
      if (s.strip) detach(s.vel.x, s.vel.y)
      if (!s.burst) {
        s.torn = measure()
        if (s.torn >= TEAR_DONE) burst()
      }
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)

    // ── render loop
    const frame = () => {
      const { rect } = s
      const k = rect.w / bw
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.save()
      ctx.translate(rect.x, rect.y)
      ctx.scale(k, k)
      // the paper still on the box
      ctx.drawImage(view, 0, 0, bw, bh)
      // the strip under the finger, lifted off the box
      if (s.strip) {
        const lx = Math.max(-6, Math.min(6, s.vel.x * 0.5))
        const ly = Math.max(-6, Math.min(6, s.vel.y * 0.5)) - 3
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,.35)'
        ctx.shadowBlur = 10
        ctx.shadowOffsetY = 5
        ctx.drawImage(s.strip.c, lx, ly, bw, bh)
        ctx.restore()
      }
      // strips and chunks in flight
      s.flying = s.flying.filter((f) => f.t < 160 && rect.y + f.y * k < window.innerHeight + 200)
      for (const f of s.flying) {
        f.t++
        f.vy += 0.55
        f.vx *= 0.985
        f.x += f.vx
        f.y += f.vy
        f.rot += f.vr
        f.flip += f.vf
        const c = Math.cos(f.flip)
        ctx.save()
        ctx.translate(f.x, f.y)
        ctx.rotate(f.rot)
        ctx.scale(1, Math.abs(c) < 0.06 ? 0.06 : Math.abs(c))
        ctx.shadowColor = 'rgba(0,0,0,.25)'
        ctx.shadowBlur = 6
        ctx.shadowOffsetY = 3
        ctx.drawImage(c >= 0 ? f.front : f.back, -f.w / 2, -f.h / 2, f.w, f.h)
        ctx.restore()
      }
      ctx.restore()
      s.raf = requestAnimationFrame(frame)
    }
    s.raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(s.raf)
      clearInterval(settle)
      clearTimeout(settleStop)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
    }
  }, [wrap, seed, width, height, reduced])

  const tapUnwrap = () => {
    if (fade) return
    setFade(true)
    onStart?.()
    setTimeout(() => onDone?.(), 450)
  }

  return (
    <>
      <div ref={boxRef} className="rip-box" style={{ width, height }}>
        <div className="rip-inside">
          <span>✨</span>
        </div>
        {reduced && stillUrl && (
          <img className={`rip-still ${fade ? 'gone' : ''}`} src={stillUrl} alt="A wrapped present" onClick={tapUnwrap} />
        )}
      </div>
      {!reduced && <canvas ref={canvasRef} className="rip-canvas" />}
      {!reduced && !started && (
        <div className="rip-hint" style={{ pointerEvents: 'none', top: `calc(50% + ${height / 2 + 14}px)` }}>
          <span className="finger">👆</span>
          Rip it open with your finger
        </div>
      )}
      {reduced && !fade && (
        <button className="btn btn-gold rip-tap" onClick={tapUnwrap}>Tap to unwrap</button>
      )}
    </>
  )
}
