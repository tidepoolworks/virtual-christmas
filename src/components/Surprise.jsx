import { useEffect, useRef, useState } from 'react'

// A present's surprise, played over the reveal:
//   1. 'cookies': an avalanche of cookies erupts from the middle of the screen,
//      bounces and piles up along the bottom.
//   2. Then any 'surprise' file (a GIF with a transparent background works best) bursts
//      onto the screen with a wobble. Tap anywhere to finish.

function drawCookie(ctx, r, seed) {
  // golden-brown disc, a darker rim, a few chocolate chips
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r)
  g.addColorStop(0, '#e8b46a')
  g.addColorStop(0.8, '#c98a3f')
  g.addColorStop(1, '#a96a2a')
  ctx.fillStyle = g
  ctx.beginPath()
  const bumps = 11
  for (let i = 0; i <= bumps; i++) {
    const a = (i / bumps) * Math.PI * 2
    const rr = r * (0.94 + 0.06 * Math.sin(seed * 7 + i * 2.3))
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#4a2a14'
  for (let i = 0; i < 6; i++) {
    const a = seed * 13 + i * 2.1
    const d = r * (0.2 + 0.55 * ((Math.sin(seed * 31 + i * 5.7) + 1) / 2))
    ctx.beginPath()
    ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.13, r * 0.1, a, 0, Math.PI * 2)
    ctx.fill()
  }
}

function CookieAvalanche({ onDone }) {
  const ref = useRef(null)
  // The parent re-renders every second (countdown clock); keep the latest callback in
  // a ref so a new function identity never restarts the animation.
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const c = ref.current
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const W = window.innerWidth, H = window.innerHeight
    c.width = W * dpr; c.height = H * dpr
    const ctx = c.getContext('2d')
    ctx.scale(dpr, dpr)

    // pre-render a few cookie sprites
    const sprites = [0, 1, 2, 3].map((s) => {
      const R = 40, cv = document.createElement('canvas')
      cv.width = cv.height = R * 2 * dpr
      const x = cv.getContext('2d')
      x.scale(dpr, dpr); x.translate(R, R); drawCookie(x, R - 2, s + 1)
      return cv
    })

    const N = Math.round(Math.min(160, W / 3))
    const parts = []
    const floor = H - 6
    let spawned = 0, t0 = performance.now(), last = t0, raf
    const spawn = () => {
      const r = 14 + Math.random() * 20
      parts.push({
        x: W / 2 + (Math.random() - 0.5) * 40, y: H * 0.42,
        vx: (Math.random() - 0.5) * 900, vy: -650 - Math.random() * 700,
        r, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 12,
        s: sprites[spawned % sprites.length], rest: false,
      })
      spawned++
    }
    if (navigator.vibrate) navigator.vibrate([30, 40, 30, 40, 60])

    const step = (now) => {
      const dt = Math.min(0.033, (now - last) / 1000); last = now
      const el = now - t0
      // pour for ~1.8s, faster at first
      const want = Math.min(N, Math.round(N * Math.min(1, el / 1800) ** 0.7))
      while (spawned < want) spawn()
      ctx.clearRect(0, 0, W, H)
      for (const p of parts) {
        if (!p.rest) {
          p.vy += 1900 * dt
          p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt
          if (p.x < p.r) { p.x = p.r; p.vx *= -0.6 }
          if (p.x > W - p.r) { p.x = W - p.r; p.vx *= -0.6 }
          if (p.y > floor - p.r) {
            p.y = floor - p.r; p.vy *= -0.35; p.vx *= 0.7; p.va *= 0.6
            if (Math.abs(p.vy) < 60) { p.rest = true; p.vy = 0 }
          }
        }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a)
        ctx.drawImage(p.s, -p.r, -p.r, p.r * 2, p.r * 2)
        ctx.restore()
      }
      if (el > 3400) { done.current(); return }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="surprise-canvas" />
}

export default function Surprise({ effect, popups, onFinish }) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [stage, setStage] = useState(effect === 'cookies' && !reduced ? 'cookies' : 'pop')
  const hasPop = popups?.length > 0
  const finish = useRef(onFinish)
  finish.current = onFinish

  useEffect(() => {
    if (stage === 'pop' && !hasPop) finish.current()
  }, [stage, hasPop])

  return (
    <div className="surprise" onClick={() => stage === 'pop' && finish.current()}>
      {stage === 'cookies' && <CookieAvalanche onDone={() => setStage('pop')} />}
      {stage === 'pop' && hasPop && (
        <div className="surprise-pop">
          {popups.map((f) =>
            /^video\//.test(f.mime || '')
              ? <video key={f.id} src={f.url} autoPlay muted loop playsInline />
              : <img key={f.id} src={f.url} alt="" />,
          )}
          <p className="surprise-tap">Tap to keep going</p>
        </div>
      )}
    </div>
  )
}
