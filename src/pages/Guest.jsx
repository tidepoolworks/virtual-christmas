import { useCallback, useState } from 'react'
import { useGuest, useTick } from '../lib/store.jsx'
import { fileUrls, rpc } from '../lib/api.js'
import { presentImage } from '../lib/wraps.js'
import { countdown } from '../lib/time.js'
import Tree, { Snow } from '../components/Tree.jsx'
import GiftOverlay from '../components/GiftOverlay.jsx'

const DIMS = { small: [52, 42], medium: [66, 54], large: [80, 70] }

function Present({ gift, i, onPick }) {
  const [w, h] = DIMS[gift.size] || DIMS.medium
  const tilt = ((i * 53) % 11) - 5
  const label = gift.to_names?.join(' & ')
  return (
    <button className="present" style={{ '--tilt': `${tilt}deg`, animationDelay: `${i * 0.07}s` }}
      onClick={(e) => onPick(gift, e.currentTarget.querySelector('.present-box').getBoundingClientRect())}
      aria-label={`Present for ${label}`}>
      <img src={presentImage(gift.wrap, w, h, gift.id)} alt="" style={{ width: w }} />
      <span className="present-box" style={{ width: w, height: h }} />
      <span className="mini-tag">{label}</span>
    </button>
  )
}

function Opened({ gift, onPick }) {
  return (
    <button className="opened" onClick={(e) => onPick(gift, e.currentTarget.getBoundingClientRect())}>
      <span className="opened-box" style={{ '--c': `url(${presentImage(gift.wrap, 40, 16, gift.id + 'lid')})` }}>🎁</span>
      <span className="opened-from">{gift.from_names?.length ? `from ${gift.from_names.join(' & ')}` : 'opened'}</span>
    </button>
  )
}

export default function Guest() {
  const g = useGuest()
  useTick(1000)
  const [picked, setPicked] = useState(null)

  const unlockAt = g.settings?.unwrap_after ? new Date(g.settings.unwrap_after).getTime() : 0
  const lockedFor = unlockAt ? Math.max(0, unlockAt - g.serverNow()) : 0

  const open = useCallback(async (gift) => {
    const r = await rpc('xm_open', { p_code: g.code, p_gift: gift.id })
    g.markOpened(gift.id, { opened_at: r.opened_at, note: r.note, files: r.files })
    return r
  }, [g])
  const loadFiles = useCallback((gift) => fileUrls(g.code, gift.id), [g.code])

  const wrapped = g.gifts.filter((x) => !x.opened_at)
  const opened = g.gifts.filter((x) => x.opened_at).sort((a, b) => a.opened_at.localeCompare(b.opened_at))
  const fam = g.family?.length ? g.family : g.me?.name ? [g.me.name] : []
  const name = fam.length > 1 ? fam.slice(0, -1).join(', ') + ' & ' + fam.at(-1) : fam[0]

  return (
    <div className="scene">
      <Snow />
      <header className="scene-head">
        <h1>{g.settings?.title || 'Merry Christmas'}</h1>
        {name && <p>Merry Christmas, {name}!</p>}
        {g.settings?.message && <p className="scene-msg">{g.settings.message}</p>}
      </header>

      {lockedFor > 0 && (
        <div className="countdown">
          🔒 Presents unlock in <b>{countdown(lockedFor)}</b>
        </div>
      )}

      <div className="tree-wrap">
        <div className="tree-glow" />
        <Tree />
        <div className="under-tree">
          {wrapped.map((gift, i) => <Present key={gift.id} gift={gift} i={i} onPick={(x, r) => setPicked({ gift: x, origin: r })} />)}
        </div>
      </div>

      {g.gifts.length === 0 && !g.loading && <p className="scene-empty">Santa's still wrapping… check back soon.</p>}
      {wrapped.length > 0 && !picked && (
        <p className="scene-hint">{lockedFor > 0 ? 'Tap a present to read its tag' : `Tap a present to pick it up · ${wrapped.length} to open`}</p>
      )}
      {wrapped.length === 0 && opened.length > 0 && <p className="scene-hint">All unwrapped! Merry Christmas 🎄</p>}

      {opened.length > 0 && (
        <section className="opened-shelf">
          <h2>Opened</h2>
          <div className="opened-row">
            {opened.map((gift) => <Opened key={gift.id} gift={gift} onPick={(x, r) => setPicked({ gift: x, origin: r })} />)}
          </div>
        </section>
      )}

      {g.error && (
        <div className="card warn floating">
          {g.error} <button className="btn btn-small" onClick={g.reload}>Try again</button>
        </div>
      )}

      {picked && (
        <GiftOverlay
          key={picked.gift.id}
          gift={picked.gift}
          origin={picked.origin}
          lockedFor={lockedFor}
          open={open}
          loadFiles={loadFiles}
          onClose={() => setPicked(null)}
        />
      )}
    </div>
  )
}

export function PrivateInvite({ error }) {
  return (
    <div className="scene private">
      <Snow />
      <div className="private-card">
        <div className="private-icon">🎁</div>
        <h1>This invite is personal</h1>
        <p>{error || 'Your presents are waiting under a tree just for you. Open the link that was texted to you to see them.'}</p>
      </div>
      <a className="host-link" href="#/host">Host</a>
    </div>
  )
}
