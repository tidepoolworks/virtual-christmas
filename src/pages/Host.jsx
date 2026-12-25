import { useCallback, useEffect, useRef, useState } from 'react'
import { fileUrls, giftFn, load, rpc, uploadFile } from '../lib/api.js'
import { hostPin, inviteCode } from '../lib/local.js'
import { WRAPS, WRAP_KEYS, presentImage } from '../lib/wraps.js'
import { fmtSize, fmtWhen, isoToPacific, pacificToIso } from '../lib/time.js'
import { GiftContent } from '../components/Reveal.jsx'

const guessKind = (f) => (/^image\//.test(f.type) ? 'picture' : 'real')

function useHostData(pin) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const reload = useCallback(async () => {
    if (!pin) return
    try {
      const d = await load(pin)
      if (d.role !== 'host') throw new Error('Wrong host PIN')
      setData(d)
      setError(null)
    } catch (e) {
      setError(e.message)
    }
  }, [pin])
  useEffect(() => {
    reload()
    const iv = setInterval(reload, 10000) // keeps "who opened what" fresh
    return () => clearInterval(iv)
  }, [reload])
  return { data, error, reload }
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const run = async (fn, ok) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      if (ok) setMsg({ ok: true, text: ok })
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }
  return { busy, msg, run, setMsg }
}

const Msg = ({ m }) => (m ? <p className={m.ok ? 'ok-msg' : 'err-msg'}>{m.text}</p> : null)

function Login({ onPin, error }) {
  const [v, setV] = useState('')
  return (
    <div className="host-login">
      <h1>🎅 Host HQ</h1>
      <form onSubmit={(e) => (e.preventDefault(), onPin(v.trim()))}>
        <input type="password" autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="Host PIN" />
        <button className="btn btn-gold">Enter</button>
      </form>
      <p className="host-login-hint">Your PIN opens your own Christmas.</p>
      {error && <p className="err-msg">{error}</p>}
      <a href="#/">← Back</a>
    </div>
  )
}

// ───────────────────────── Christmas settings ─────────────────────────
function Settings({ pin, s, reload, onPinChanged }) {
  const [f, setF] = useState(() => ({ ...s, unwrap_local: isoToPacific(s.unwrap_after) }))
  const [newPin, setNewPin] = useState('')
  const a = useAction()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = () =>
    a.run(async () => {
      await rpc('xm_host_update_settings', {
        p_pin: pin,
        p_patch: { title: f.title, message: f.message || null, public_url: f.public_url || null, unwrap_after: pacificToIso(f.unwrap_local) },
      })
      await reload()
    }, 'Saved')
  return (
    <section className="card">
      <h2>🎄 Your Christmas</h2>
      <label>Name<input value={f.title || ''} onChange={set('title')} /></label>
      <label>Message under the tree<input value={f.message || ''} onChange={set('message')} placeholder="Love you all! xo" /></label>
      <label>
        Unwrap after (Pacific time) <small>blank = open any time</small>
        <div className="row">
          <input type="datetime-local" value={f.unwrap_local || ''} onChange={set('unwrap_local')} />
          <button className="btn btn-small btn-ghost" onClick={() => setF({ ...f, unwrap_local: '' })}>Clear</button>
        </div>
      </label>
      <label>Public link <small>copied links point here</small><input value={f.public_url || ''} onChange={set('public_url')} placeholder="https://…vercel.app" /></label>
      <button className="btn btn-gold" disabled={a.busy} onClick={save}>Save</button>
      <Msg m={a.msg} />
      <hr />
      <label>Change host PIN<div className="row">
        <input type="password" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder="New PIN (8+ characters, a passphrase is best)" />
        <button className="btn btn-small" disabled={a.busy || newPin.length < 8}
          onClick={() => a.run(async () => { await rpc('xm_host_set_pin', { p_pin: pin, p_new_pin: newPin }); onPinChanged(newPin); setNewPin('') }, 'PIN changed')}>
          Change
        </button>
      </div></label>
    </section>
  )
}

// ───────────────────────── people ─────────────────────────
function People({ pin, people, baseUrl, reload }) {
  const [name, setName] = useState('')
  const [copied, setCopied] = useState(null)
  const a = useAction()
  const link = (p) => `${baseUrl}#/i/${p.invite_code}`
  const byId = Object.fromEntries(people.map((p) => [p.id, p]))
  const familyOf = (p) => people.filter((x) => x.family_id === p.id)
  const holders = people.filter((p) => !p.family_id)
  const text = (p) => {
    const fam = familyOf(p).map((x) => x.name)
    const who = fam.length ? [p.name, ...fam].slice(0, -1).join(', ') + ' & ' + [p.name, ...fam].at(-1) : p.name
    return `🎄 ${who}, there are presents under the tree for you! Open them here: ${link(p)}`
  }
  const setFamily = (p, family) =>
    a.run(async () => { await rpc('xm_host_set_family', { p_pin: pin, p_id: p.id, p_family: family || null }); await reload() })
  return (
    <section className="card">
      <h2>👪 People</h2>
      {people.map((p) => {
        const fam = familyOf(p)
        return (
          <div key={p.id} className={`person ${p.family_id ? 'person-member' : ''}`}>
            <div className="person-name">{p.name}</div>
            {p.family_id ? (
              <p className="person-family">Opens on {byId[p.family_id]?.name}'s tree</p>
            ) : (
              <>
                {fam.length > 0 && <p className="person-family">Family tree with {fam.map((x) => x.name).join(', ')}</p>}
                <code className="person-link">{link(p)}</code>
                <div className="row wrap">
                  <button className="btn btn-small" onClick={async () => { await navigator.clipboard.writeText(link(p)); setCopied(p.id); setTimeout(() => setCopied(null), 1500) }}>
                    {copied === p.id ? 'Copied!' : 'Copy'}
                  </button>
                  <a className="btn btn-small btn-ghost" href={`sms:?&body=${encodeURIComponent(text(p))}`}>Text</a>
                  <button className="btn btn-small btn-ghost" onClick={() => { inviteCode.set(p.invite_code); location.hash = '#/' ; location.reload() }}>View tree</button>
                  <button className="btn btn-small btn-ghost" disabled={a.busy}
                    onClick={() => confirm(`Give ${p.name} a new link? The old one stops working.`) && a.run(async () => { await rpc('xm_host_new_code', { p_pin: pin, p_id: p.id }); await reload() }, 'New link made')}>
                    New link
                  </button>
                </div>
              </>
            )}
            <div className="row wrap person-foot">
              {fam.length === 0 && (
                <label className="person-tree">Opens on
                  <select value={p.family_id || ''} disabled={a.busy} onChange={(e) => setFamily(p, e.target.value)}>
                    <option value="">their own link</option>
                    {holders.filter((h) => h.id !== p.id).map((h) => <option key={h.id} value={h.id}>{h.name}'s tree</option>)}
                  </select>
                </label>
              )}
              <button className="btn btn-small btn-danger" disabled={a.busy}
                onClick={() => confirm(`Remove ${p.name}? Their opens are forgotten and they're taken off any gift.`) && a.run(async () => { await rpc('xm_host_delete_person', { p_pin: pin, p_id: p.id }); await reload() })}>
                Remove
              </button>
            </div>
          </div>
        )
      })}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; a.run(async () => { await rpc('xm_host_save_person', { p_pin: pin, p_id: null, p_name: name }); setName(''); await reload() }) }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a person" />
        <button className="btn btn-small btn-gold" disabled={a.busy}>Add</button>
      </form>
      <p className="hint">Someone without a phone of their own? Set them to open on a family member's tree, and their presents show up there with their name on the tag.</p>
      <Msg m={a.msg} />
    </section>
  )
}

// ───────────────────────── gift editor ─────────────────────────
function GiftForm({ pin, people, gift, onDone }) {
  const [to, setTo] = useState(gift?.to_ids || [])
  const peopleNames = people.map((p) => p.name)
  const [from, setFrom] = useState((gift?.from_names || []).filter((n) => peopleNames.includes(n)))
  const [fromExtra, setFromExtra] = useState((gift?.from_names || []).filter((n) => !peopleNames.includes(n)).join(', '))
  const [wrap, setWrap] = useState(gift?.wrap || WRAP_KEYS[Math.floor(Math.random() * WRAP_KEYS.length)])
  const [size, setSize] = useState(gift?.size || 'medium')
  const [note, setNote] = useState(gift?.note || '')
  const [label, setLabel] = useState(gift?.label || '')
  const [surprise, setSurprise] = useState(gift?.surprise || '')
  const [picked, setPicked] = useState([]) // { file, kind, status }
  const fileRef = useRef(null)
  const a = useAction()
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  const addFiles = (list) => setPicked((p) => [...p, ...[...list].map((file) => ({ file, kind: guessKind(file), status: '' }))])
  const setKind = (i, kind) => setPicked((p) => p.map((x, j) => (j === i ? { ...x, kind } : x)))

  const save = () =>
    a.run(async () => {
      if (!to.length) throw new Error('Pick who it’s for')
      const tooBig = picked.find((x) => x.file.size > 50 * 1024 * 1024)
      if (tooBig) throw new Error(`${tooBig.file.name} is over 50 MB`)
      const from_names = [...from, ...fromExtra.split(',').map((s) => s.trim()).filter(Boolean)]
      const id = await rpc('xm_host_save_gift', {
        p_pin: pin, p_id: gift?.id || null,
        p_row: { to_ids: to, from_names, wrap, size, note: note || null, label: label || null, surprise: surprise || null },
      })
      for (let i = 0; i < picked.length; i++) {
        setPicked((p) => p.map((x, j) => (j === i ? { ...x, status: 'uploading…' } : x)))
        await uploadFile(pin, id, picked[i].file, picked[i].kind)
        setPicked((p) => p.map((x, j) => (j === i ? { ...x, status: '✓' } : x)))
      }
      onDone()
    })

  return (
    <div className="gift-form">
      <div className="field">
        <span className="field-label">To</span>
        <div className="chips">
          {people.map((p) => (
            <button key={p.id} className={`chip ${to.includes(p.id) ? 'on' : ''}`} onClick={() => toggle(to, setTo, p.id)}>{p.name}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">From</span>
        <div className="chips">
          {people.map((p) => (
            <button key={p.id} className={`chip ${from.includes(p.name) ? 'on' : ''}`} onClick={() => toggle(from, setFrom, p.name)}>{p.name}</button>
          ))}
        </div>
        <input value={fromExtra} onChange={(e) => setFromExtra(e.target.value)} placeholder="Anyone else? e.g. Santa, Grandma (comma-separated)" />
      </div>
      <div className="field">
        <span className="field-label">Wrapping</span>
        <div className="wraps">
          {WRAP_KEYS.map((k) => (
            <button key={k} className={`wrap-pick ${wrap === k ? 'on' : ''}`} onClick={() => setWrap(k)} title={WRAPS[k].name}>
              <img src={presentImage(k, 44, 36, 'pick' + k)} alt={WRAPS[k].name} />
            </button>
          ))}
        </div>
        <small>{WRAPS[wrap].name}</small>
      </div>
      <div className="field">
        <span className="field-label">Size</span>
        <div className="chips">
          {['small', 'medium', 'large'].map((s) => (
            <button key={s} className={`chip ${size === s ? 'on' : ''}`} onClick={() => setSize(s)}>{s}</button>
          ))}
        </div>
      </div>
      <label>Note on the tag <small>shown once it's opened</small>
        <textarea rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Merry Christmas! Can't wait to go together." />
      </label>
      <label>Private label <small>only you see this</small>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. concert tickets" />
      </label>

      <div className="field">
        <span className="field-label">Surprise when it's opened</span>
        <div className="chips">
          <button className={`chip ${!surprise ? 'on' : ''}`} onClick={() => setSurprise('')}>None</button>
          <button className={`chip ${surprise === 'cookies' ? 'on' : ''}`} onClick={() => setSurprise('cookies')}>🍪 Cookie avalanche</button>
        </div>
      </div>

      <div className="field">
        <span className="field-label">What's inside</span>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <button className="btn btn-small" onClick={() => fileRef.current.click()}>＋ Add files</button>
        <small> Photos, PDFs, videos, anything up to 50 MB.</small>
        {picked.map((x, i) => (
          <div key={i} className="pick-file">
            <div className="pick-name">{x.file.name} <small>{fmtSize(x.file.size)}</small> {x.status && <b>{x.status}</b>}</div>
            <div className="seg">
              <button className={x.kind === 'picture' ? 'on' : ''} onClick={() => setKind(i, 'picture')}>🖼️ Just a picture</button>
              <button className={x.kind === 'real' ? 'on' : ''} onClick={() => setKind(i, 'real')}>🎟️ The real thing</button>
              <button className={x.kind === 'surprise' ? 'on' : ''} onClick={() => setKind(i, 'surprise')}>✨ Pops out</button>
            </div>
            {!x.status && <button className="link-btn" onClick={() => setPicked((p) => p.filter((_, j) => j !== i))}>remove</button>}
          </div>
        ))}
        {picked.some((x) => x.kind === 'real') && (
          <p className="hint">"The real thing" gets a big Download button when it's opened, so they can save the ticket or certificate.</p>
        )}
        {picked.some((x) => x.kind === 'surprise') && (
          <p className="hint">"Pops out" bursts onto the screen the moment it's opened, after any cookie avalanche. A GIF with a see-through background looks best.</p>
        )}
      </div>

      <div className="row">
        <button className="btn btn-gold" disabled={a.busy} onClick={save}>{a.busy ? 'Saving…' : gift ? 'Save changes' : 'Put it under the tree'}</button>
        <button className="btn btn-ghost" disabled={a.busy} onClick={onDone}>Cancel</button>
      </div>
      <Msg m={a.msg} />
    </div>
  )
}

function GiftCard({ pin, gift, people, reload }) {
  const [editing, setEditing] = useState(false)
  const [preview, setPreview] = useState(null)
  const a = useAction()
  const name = (id) => people.find((p) => p.id === id)?.name || '(removed)'
  if (editing) return <div className="card"><GiftForm pin={pin} people={people} gift={gift} onDone={() => (setEditing(false), reload())} /></div>
  return (
    <div className="card gift-card">
      <div className="gift-head">
        <img src={presentImage(gift.wrap, 48, 40, gift.id)} alt="" />
        <div>
          <div><small>To</small> <b>{gift.to_ids.map(name).join(' & ') || '—'}</b></div>
          {gift.from_names.length > 0 && <div><small>From</small> {gift.from_names.join(' & ')}</div>}
          {gift.label && <div className="gift-label">{gift.label}</div>}
          {gift.surprise === 'cookies' && <div className="gift-label">🍪 Cookie avalanche</div>}
        </div>
      </div>
      {gift.note && <p className="tag-note small">“{gift.note}”</p>}
      <ul className="file-list">
        {gift.files.map((f) => (
          <li key={f.id}>
            <span>{f.name} <small>{fmtSize(f.size)}</small></span>
            <span className="seg tiny">
              {['picture', 'real', 'surprise'].map((k) => (
                <button key={k} className={f.kind === k ? 'on' : ''} disabled={a.busy}
                  onClick={() => a.run(async () => { await rpc('xm_host_set_file_kind', { p_pin: pin, p_file: f.id, p_kind: k }); await reload() })}>
                  {k === 'real' ? 'real thing' : k === 'surprise' ? 'pops out' : 'picture'}
                </button>
              ))}
            </span>
            <button className="link-btn" disabled={a.busy}
              onClick={() => confirm(`Delete ${f.name}?`) && a.run(async () => { await giftFn({ action: 'delete', pin, file_id: f.id }); await reload() })}>
              delete
            </button>
          </li>
        ))}
        {gift.files.length === 0 && <li><small>No files yet</small></li>}
      </ul>
      <div className="opens">
        {gift.to_ids.map((pid) => {
          const o = gift.opens.find((x) => x.person_id === pid)
          return (
            <div key={pid} className={`open-row ${o ? 'done' : ''}`}>
              {o ? '🎉' : '🎁'} {name(pid)}: {o ? `opened ${fmtWhen(o.opened_at)}` : 'not yet'}
              {o && (
                <button className="link-btn" disabled={a.busy}
                  onClick={() => confirm(`Re-wrap this for ${name(pid)}?`) && a.run(async () => { await rpc('xm_host_reset_open', { p_pin: pin, p_gift: gift.id, p_person: pid }); await reload() })}>
                  re-wrap
                </button>
              )}
            </div>
          )
        })}
      </div>
      <div className="row wrap">
        <button className="btn btn-small" onClick={() => setEditing(true)}>Edit / add files</button>
        <button className="btn btn-small btn-ghost" disabled={a.busy}
          onClick={() => a.run(async () => setPreview(preview ? null : await fileUrls(pin, gift.id)))}>
          {preview ? 'Hide' : 'Preview'}
        </button>
        <button className="btn btn-small btn-danger" disabled={a.busy}
          onClick={() => confirm('Delete this present and its files?') && a.run(async () => { await giftFn({ action: 'delete', pin, gift_id: gift.id }); await reload() })}>
          Delete
        </button>
      </div>
      {preview && <div className="preview">{preview.map((f) => <GiftContent key={f.id} f={f} />)}</div>}
      <Msg m={a.msg} />
    </div>
  )
}

function Activity({ gifts, people }) {
  const name = (id) => people.find((p) => p.id === id)?.name || '(removed)'
  const rows = gifts
    .flatMap((g) => g.opens.map((o) => ({ ...o, g })))
    .sort((a, b) => b.opened_at.localeCompare(a.opened_at))
  const total = gifts.reduce((n, g) => n + g.to_ids.length, 0)
  return (
    <section className="card">
      <h2>🎉 Who opened what</h2>
      <p>{rows.length} of {total} unwrapped</p>
      {rows.map((r) => (
        <div key={r.g.id + r.person_id} className="open-row done">
          <b>{name(r.person_id)}</b> opened {r.g.label || (r.g.from_names.length ? `the one from ${r.g.from_names.join(' & ')}` : 'a present')} · {fmtWhen(r.opened_at)}
        </div>
      ))}
    </section>
  )
}

export default function Host() {
  const [pin, setPin] = useState(hostPin.get())
  const { data, error, reload } = useHostData(pin)
  const [adding, setAdding] = useState(false)

  if (!pin || (error && !data)) return <Login error={pin ? error : null} onPin={(p) => (hostPin.set(p), setPin(p))} />
  if (!data) return <div className="host"><p>Loading…</p></div>

  const baseUrl = data.settings.public_url || location.origin + location.pathname
  return (
    <div className="host">
      <header className="host-head">
        <div>
          <h1>🎅 Host HQ</h1>
          <p className="host-sub">{data.settings.title}</p>
        </div>
        <div className="row">
          <button className="btn btn-small btn-ghost" onClick={reload}>↻ Refresh</button>
          <button className="btn btn-small btn-ghost" onClick={() => (hostPin.clear(), setPin(''))}>Lock</button>
        </div>
      </header>
      {error && <div className="card warn">{error}</div>}

      <Activity gifts={data.gifts} people={data.people} />

      <section>
        <div className="section-head">
          <h2>🎁 Presents</h2>
          {!adding && <button className="btn btn-gold btn-small" onClick={() => setAdding(true)}>＋ Add a present</button>}
        </div>
        {adding && <div className="card"><GiftForm pin={pin} people={data.people} onDone={() => (setAdding(false), reload())} /></div>}
        {data.gifts.map((g) => <GiftCard key={g.id} pin={pin} gift={g} people={data.people} reload={reload} />)}
        {data.gifts.length === 0 && !adding && <p className="empty">No presents yet.</p>}
      </section>

      <People pin={pin} people={data.people} baseUrl={baseUrl} reload={reload} />
      <Settings key={`${data.settings.id}-${data.settings.updated_at}`} pin={pin} s={data.settings} reload={reload} onPinChanged={(p) => (hostPin.set(p), setPin(p))} />
    </div>
  )
}
