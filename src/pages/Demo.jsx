// Dev-only playground (#/demo): the scene and the rip with fake gifts, no server.
import { useState } from 'react'
import Tree, { Snow } from '../components/Tree.jsx'
import GiftOverlay from '../components/GiftOverlay.jsx'
import { presentImage, WRAP_KEYS } from '../lib/wraps.js'

const sample = () => {
  const c = document.createElement('canvas')
  c.width = 600; c.height = 400
  const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, 600, 400)
  g.addColorStop(0, '#ff9a8b'); g.addColorStop(1, '#5fa8d3')
  x.fillStyle = g; x.fillRect(0, 0, 600, 400)
  x.fillStyle = '#fff'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'
  x.fillText('A test gift!', 300, 215)
  return c.toDataURL()
}

const GIFTS = WRAP_KEYS.slice(0, 5).map((w, i) => ({
  id: 'demo-' + i, wrap: w, size: ['medium', 'small', 'large', 'medium', 'small'][i],
  to_names: ['Sam'], from_names: i % 2 ? ['Alex'] : ['Alex', 'Santa'], opened_at: null,
}))

export default function Demo() {
  const [picked, setPicked] = useState(null)
  return (
    <div className="scene">
      <Snow />
      <header className="scene-head"><h1>Demo Christmas</h1><p>Merry Christmas, Sam!</p></header>
      <div className="tree-wrap">
        <div className="tree-glow" />
        <Tree />
        <div className="under-tree">
          {GIFTS.map((g, i) => (
            <button key={g.id} className="present" style={{ '--tilt': `${((i * 53) % 11) - 5}deg` }}
              onClick={(e) => setPicked({ gift: g, origin: e.currentTarget.querySelector('.present-box').getBoundingClientRect() })}>
              <img src={presentImage(g.wrap, 66, 54, g.id)} alt="" style={{ width: 66 }} />
              <span className="present-box" style={{ width: 66, height: 54 }} />
              <span className="mini-tag">Sam</span>
            </button>
          ))}
        </div>
      </div>
      {picked && (
        <GiftOverlay key={picked.gift.id} gift={picked.gift} origin={picked.origin} lockedFor={0}
          open={async () => ({ opened_at: new Date().toISOString(), note: 'Merry Christmas! This is a demo note.' })}
          loadFiles={async () => {
            const u = sample()
            return [
              { id: 'a', name: 'photo.png', mime: 'image/png', size: 123456, kind: 'picture', url: u, download: u },
              { id: 'b', name: 'tickets.pdf', mime: 'application/pdf', size: 88000, kind: 'real', url: u, download: u },
            ]
          }}
          onClose={() => setPicked(null)} />
      )}
    </div>
  )
}
