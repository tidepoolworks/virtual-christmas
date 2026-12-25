// The decorated tree, as one SVG. Lights twinkle on staggered CSS delays.
const LIGHT_COLORS = ['#ff4d4d', '#ffd23f', '#5fd3ff', '#7dff7a', '#ff8cf0', '#ffffff']

const tiers = [
  { top: 22, bottom: 92, half: 46 },
  { top: 62, bottom: 150, half: 66 },
  { top: 110, bottom: 212, half: 88 },
]

// lights strung along a drooping garland on each tier
const garlands = tiers.map((t, ti) => {
  const y0 = t.top + (t.bottom - t.top) * 0.55
  const pts = []
  const n = 6 + ti * 2
  for (let i = 0; i <= n; i++) {
    const f = i / n
    const halfAt = t.half * ((y0 + 14 - t.top) / (t.bottom - t.top))
    const x = 100 - halfAt + f * halfAt * 2
    const y = y0 + Math.sin(f * Math.PI) * 14 + (f - 0.5) * 10
    pts.push({ x, y })
  }
  return pts
})

const ornaments = [
  [86, 78, '#d7263d'], [114, 70, '#f2c14e'], [72, 128, '#5fa8d3'], [124, 120, '#d7263d'],
  [100, 108, '#f2c14e'], [60, 188, '#f2c14e'], [96, 178, '#d7263d'], [138, 182, '#5fa8d3'], [118, 198, '#c9d1da'],
]

export default function Tree() {
  let li = 0
  return (
    <svg className="tree" viewBox="0 0 200 250" aria-hidden="true">
      <defs>
        <linearGradient id="leaf" x1="0" x2="1">
          <stop offset="0" stopColor="#1e7a43" />
          <stop offset="0.55" stopColor="#14592f" />
          <stop offset="1" stopColor="#0c3d20" />
        </linearGradient>
        <radialGradient id="glow">
          <stop offset="0" stopColor="#fff6c2" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffd23f" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="90" y="206" width="20" height="30" rx="2" fill="#5b3a1f" />
      <rect x="90" y="206" width="7" height="30" fill="#6e4726" />
      {tiers.map((t, i) => (
        <path
          key={i}
          d={`M100 ${t.top} Q ${100 - t.half * 0.45} ${(t.top + t.bottom) / 2} ${100 - t.half} ${t.bottom}
              Q 100 ${t.bottom + 10} ${100 + t.half} ${t.bottom} Q ${100 + t.half * 0.45} ${(t.top + t.bottom) / 2} 100 ${t.top}Z`}
          fill="url(#leaf)"
        />
      ))}
      {garlands.map((pts, gi) => (
        <g key={gi}>
          <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#f2c14e" strokeOpacity=".55" strokeWidth="1.3" />
          {pts.map((p, i) => {
            const c = LIGHT_COLORS[li++ % LIGHT_COLORS.length]
            return (
              <circle key={i} className="light" cx={p.x} cy={p.y + 2.5} r="2.6" fill={c}
                style={{ color: c, animationDelay: `${((li * 0.37) % 2).toFixed(2)}s`, animationDuration: `${1.4 + (li % 4) * 0.35}s` }} />
            )
          })}
        </g>
      ))}
      {ornaments.map(([x, y, c], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="5" fill={c} />
          <circle cx={x - 1.6} cy={y - 1.6} r="1.4" fill="#fff" opacity=".7" />
        </g>
      ))}
      <circle cx="100" cy="20" r="18" fill="url(#glow)" className="star-glow" />
      <path d="M100 6 l4.2 9 9.8 1.2 -7.2 6.6 2 9.7 -8.8 -4.9 -8.8 4.9 2 -9.7 -7.2 -6.6 9.8 -1.2z" fill="#ffd23f" stroke="#fff3b0" strokeWidth=".8" />
    </svg>
  )
}

export function Snow({ count = 40 }) {
  return (
    <div className="snow" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const size = 2 + ((i * 7) % 5)
        return (
          <i key={i} style={{
            left: `${(i * 37) % 100}%`,
            width: size, height: size,
            animationDuration: `${7 + ((i * 13) % 9)}s`,
            animationDelay: `-${(i * 1.7) % 12}s`,
            opacity: 0.5 + ((i * 3) % 5) / 10,
          }} />
        )
      })}
    </div>
  )
}
