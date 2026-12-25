import { fmtSize } from '../lib/time.js'

const isImage = (m) => /^image\//.test(m || '')
const isPdf = (m, n) => m === 'application/pdf' || /\.pdf$/i.test(n || '')
const isVideo = (m) => /^video\//.test(m || '')
const isAudio = (m) => /^audio\//.test(m || '')

function icon(f) {
  if (isPdf(f.mime, f.name)) return '📄'
  if (isImage(f.mime)) return '🖼️'
  if (isVideo(f.mime)) return '🎬'
  if (isAudio(f.mime)) return '🎵'
  if (/zip|compressed/.test(f.mime || '')) return '🗜️'
  return '🎟️'
}

// The download buttons. `big` for the real thing: the one action that matters.
function Actions({ f, big }) {
  return (
    <div className={`file-actions ${big ? 'big' : ''}`}>
      <a className={`btn ${big ? 'btn-gold btn-lg' : 'btn-ghost'}`} href={f.download} download={f.name}>
        ⬇ Download{big ? ' it' : ''}
      </a>
      <a className="btn btn-ghost" href={f.url} target="_blank" rel="noopener noreferrer">Open</a>
    </div>
  )
}

function FileCard({ f }) {
  return (
    <div className="file-card">
      <div className="file-icon">{icon(f)}</div>
      <div className="file-meta">
        <b>{f.name}</b>
        <span>{fmtSize(f.size)}</span>
      </div>
    </div>
  )
}

export function GiftContent({ f }) {
  if (f.kind === 'real') {
    // The actual ticket / certificate: lead with saving it.
    return (
      <div className="reveal-item real">
        <div className="real-badge">This is the real thing. Save it!</div>
        {isImage(f.mime) && <img className="reveal-img small" src={f.url} alt={f.name} />}
        <FileCard f={f} />
        <Actions f={f} big />
      </div>
    )
  }
  if (isImage(f.mime))
    return (
      <div className="reveal-item">
        <img className="reveal-img" src={f.url} alt={f.name} />
        <p className="save-hint">Press and hold the picture to save it</p>
      </div>
    )
  if (isVideo(f.mime))
    return (
      <div className="reveal-item">
        <video className="reveal-img" src={f.url} controls playsInline autoPlay muted />
      </div>
    )
  if (isAudio(f.mime))
    return (
      <div className="reveal-item">
        <FileCard f={f} />
        <audio src={f.url} controls style={{ width: '100%' }} />
      </div>
    )
  return (
    <div className="reveal-item">
      <FileCard f={f} />
      <Actions f={f} />
    </div>
  )
}

export default function Reveal({ gift, files, error, onBack, onReplay }) {
  const shown = files?.filter((f) => f.kind !== 'surprise')
  const from = gift.from_names?.length ? gift.from_names.join(' & ') : null
  return (
    <div className="reveal">
      <div className="reveal-tag">
        <div className="tag-hole" />
        <div className="tag-line"><small>To</small> {gift.to_names?.join(' & ')}</div>
        {from && <div className="tag-line"><small>From</small> {from}</div>}
        {gift.note && <p className="tag-note">{gift.note}</p>}
      </div>
      {error && <div className="card warn">{error}</div>}
      {!files && !error && <div className="loading-gift">Unboxing…</div>}
      {shown && shown.length === 0 && !gift.note && !onReplay && <p className="empty">Nothing inside but love. 💝</p>}
      {shown?.map((f) => <GiftContent key={f.id} f={f} />)}
      {onReplay && <button className="btn btn-ghost" onClick={onReplay}>🍪 Do the surprise again</button>}
      <button className="btn btn-ghost back-btn" onClick={onBack}>🎄 Back to the tree</button>
    </div>
  )
}
