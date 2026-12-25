import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import RipPresent from './RipPresent.jsx'
import Reveal from './Reveal.jsx'
import Surprise from './Surprise.jsx'
import { presentImage } from '../lib/wraps.js'
import { countdown } from '../lib/time.js'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function stageSize(size) {
  const base = Math.min(window.innerWidth * 0.74, 330, window.innerHeight * 0.42)
  if (size === 'small') return { w: Math.round(base * 0.78), h: Math.round(base * 0.7) }
  if (size === 'large') return { w: Math.round(base), h: Math.round(Math.min(base * 1.12, window.innerHeight * 0.46)) }
  return { w: Math.round(base), h: Math.round(base * 0.82) }
}

// A picked-up present: flies to the middle, its tag pops up, and then either goes back
// under the tree or gets ripped open. Opened presents come straight to the reveal.
//   open(gift)      -> marks it opened on the server, returns { note, files: meta }
//   loadFiles(gift) -> signed URLs for its files
export default function GiftOverlay({ gift, origin, lockedFor, open, loadFiles, onClose }) {
  const already = Boolean(gift.opened_at)
  const [phase, setPhase] = useState(already ? 'reveal' : 'fly') // fly -> grab -> rip -> reveal | back
  const [g, setG] = useState(gift)
  const [files, setFiles] = useState(null)
  const [err, setErr] = useState(null)
  const [surprising, setSurprising] = useState(false)
  const [reduced] = useState(reducedMotion)
  const { w, h } = stageSize(gift.size)
  const flyRef = useRef(null)
  const opening = useRef(null)
  const locked = lockedFor > 0

  // FLIP: start the present where it sat under the tree, then glide it to the middle
  useLayoutEffect(() => {
    if (already || !flyRef.current) return
    const el = flyRef.current
    const r = el.getBoundingClientRect()
    if (origin) {
      const sx = origin.width / r.width
      const dx = origin.left + origin.width / 2 - (r.left + r.width / 2)
      const dy = origin.top + origin.height / 2 - (r.top + r.height / 2)
      el.style.transition = 'none'
      el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx})`
      el.getBoundingClientRect()
    }
    el.style.transition = 'transform .45s cubic-bezier(.2,1.3,.4,1)'
    el.style.transform = 'none'
    const t = setTimeout(() => setPhase('grab'), 460)
    return () => clearTimeout(t)
  }, [already, origin])

  useEffect(() => {
    if (already) loadFiles(gift).then(setFiles, (e) => setErr(e.message))
  }, [already, gift, loadFiles])

  const putBack = () => {
    const el = flyRef.current
    setPhase('back')
    if (el && origin) {
      const r = el.getBoundingClientRect()
      const sx = origin.width / r.width
      const dx = origin.left + origin.width / 2 - (r.left + r.width / 2)
      const dy = origin.top + origin.height / 2 - (r.top + r.height / 2)
      el.style.transition = 'transform .38s cubic-bezier(.5,0,.75,0)'
      el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx})`
    }
    setTimeout(onClose, 380)
  }

  // first touch of the paper: record the open, and start fetching what's inside
  const onStart = () => {
    setPhase('rip')
    if (opening.current) return
    opening.current = open(gift)
      .then((r) => {
        setG((x) => ({ ...x, note: r.note, opened_at: r.opened_at, surprise: r.surprise }))
        return loadFiles(gift)
      })
      .then(setFiles)
      .catch((e) => setErr(e.message))
  }

  const onDone = () => { setPhase('reveal'); setSurprising(true) }
  // Opened before: the surprise plays again each time, which is half the fun.
  useEffect(() => { if (already) setSurprising(true) }, [already])
  const popups = files?.filter((f) => f.kind === 'surprise')
  const hasSurprise = g.surprise || popups?.length

  const from = gift.from_names?.length ? gift.from_names.join(' & ') : null
  const showTag = phase === 'fly' || phase === 'grab' || phase === 'back'

  return (
    <div className={`overlay ${phase === 'back' ? 'leaving' : ''}`}>
      {phase === 'reveal' ? (
        <div className="overlay-scroll">
          <Reveal gift={g} files={files} error={err} onBack={onClose}
            onReplay={hasSurprise ? () => setSurprising(true) : null} />
          {surprising && hasSurprise && (files || err) && (
            <Surprise effect={g.surprise} popups={popups || []} onFinish={() => setSurprising(false)} />
          )}
        </div>
      ) : (
        <div className="stage">
          <div className={`gift-tag ${showTag ? 'show' : 'hide'}`}>
            <div className="tag-hole" />
            <div className="tag-line"><small>To</small> {gift.to_names?.join(' & ')}</div>
            {from && <div className="tag-line"><small>From</small> {from}</div>}
          </div>

          <div className="stage-gift" style={{ width: w, height: h }}>
            {phase === 'fly' || phase === 'back' || locked ? (
              <img ref={flyRef} className="fly-img" src={presentImage(gift.wrap, w, h, gift.id)} alt="A wrapped present"
                style={{ width: w, marginTop: -Math.min(w, h) * 0.26 * 0.75 }} />
            ) : (
              <RipPresent wrap={gift.wrap} seed={gift.id} width={w} height={h} reduced={reduced} onStart={onStart} onDone={onDone} />
            )}
            {locked && <div className="lock-badge">🔒</div>}
          </div>

          <div className="stage-actions">
            {locked && (
              <p className="locked-msg">
                No peeking! Unwrapping opens in <b>{countdown(lockedFor)}</b>
              </p>
            )}
            {err && <div className="card warn">{err}</div>}
            {(phase === 'grab' || phase === 'fly') && (
              <button className="btn btn-ghost" onClick={putBack}>↩ Put it back</button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
