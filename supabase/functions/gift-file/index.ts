// gift-file: the only thing that touches the private `gifts` bucket.
//
//   { action: 'urls',   key, gift_id }        -> short-lived signed URLs for that gift's files.
//        key = a guest's invite code (only once they've opened a gift addressed to them)
//              or the host PIN (any gift in that host's Christmas). The check lives in SQL: xm__files_for.
//   { action: 'upload', pin, gift_id, name }  -> a signed upload URL (host only)
//   { action: 'delete', pin, gift_id | file_id } -> removes the stored files, then the rows (host only)
//
// Deploy with JWT verification OFF: the browser calls it with the publishable key, which
// is not a JWT. Access is decided by the invite code / PIN in the body instead.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const BUCKET = 'gifts'
const TTL = 60 * 60 // one hour

// The server key, injected by Supabase (never in the repo or the browser). Newer
// projects may expose it as SUPABASE_SECRET_KEYS (JSON) instead of the legacy name.
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (raw) {
    try {
      const v = JSON.parse(raw)
      const first = Array.isArray(v) ? v[0] : Object.values(v)[0]
      if (typeof first === 'string') return first
    } catch { /* fall through */ }
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') ?? ''
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), {
  auth: { persistSession: false },
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// Each check also confirms the gift or file belongs to the PIN's own Christmas.
async function hostGift(pin: string, gift: string) {
  const { error } = await admin.rpc('xm__host_gift', { p_pin: pin ?? null, p_gift: gift })
  if (error) throw new HttpError(error.message === 'No such gift' ? 404 : 403, error.message)
}
async function hostFile(pin: string, file: string) {
  const { error } = await admin.rpc('xm__host_file', { p_pin: pin ?? null, p_file: file })
  if (error) throw new HttpError(error.message === 'No such file' ? 404 : 403, error.message)
}

const isUuid = (s: unknown) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

// Types safe to open in a browser tab. Anything else (HTML, SVG, ...) could run script on
// the Supabase domain if opened directly, so its "view" link is a download too.
const SAFE_VIEW = /^(image\/(png|jpe?g|gif|webp|avif|heic)|video\/|audio\/|application\/pdf$|text\/plain$)/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  try {
    const body = await req.json()
    const { action } = body

    if (action === 'urls') {
      if (!isUuid(body.gift_id)) throw new HttpError(400, 'Bad gift')
      const { data: files, error } = await admin.rpc('xm__files_for', { p_key: body.key ?? null, p_gift: body.gift_id })
      if (error) throw new HttpError(403, error.message)  // our own messages: "Unwrap it first" etc.
      const out = []
      for (const f of files ?? []) {
        const view = await admin.storage.from(BUCKET).createSignedUrl(f.path, TTL)
        const dl = await admin.storage.from(BUCKET).createSignedUrl(f.path, TTL, { download: f.name })
        if (view.error || dl.error) throw new HttpError(500, (view.error || dl.error)!.message)
        const url = SAFE_VIEW.test(f.mime ?? '') ? view.data.signedUrl : dl.data.signedUrl
        out.push({ id: f.id, name: f.name, mime: f.mime, size: f.size, kind: f.kind, url, download: dl.data.signedUrl })
      }
      return json({ files: out, expires_in: TTL })
    }

    if (action === 'upload') {
      if (!isUuid(body.gift_id)) throw new HttpError(400, 'Bad gift')
      await hostGift(body.pin, body.gift_id)
      const safe = String(body.name || 'file').normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'file'
      const path = `${body.gift_id}/${crypto.randomUUID()}/${safe}`
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path)
      if (error) throw new HttpError(500, error.message)
      return json({ path: data.path, token: data.token })
    }

    if (action === 'delete') {
      let q = admin.from('xm_files').select('id, path')
      if (isUuid(body.file_id)) { await hostFile(body.pin, body.file_id); q = q.eq('id', body.file_id) }
      else if (isUuid(body.gift_id)) { await hostGift(body.pin, body.gift_id); q = q.eq('gift_id', body.gift_id) }
      else throw new HttpError(400, 'Nothing to delete')
      const { data: files, error } = await q
      if (error) throw new HttpError(500, error.message)
      const paths = (files ?? []).map((f) => f.path)
      if (paths.length) {
        const rm = await admin.storage.from(BUCKET).remove(paths)
        if (rm.error) throw new HttpError(500, rm.error.message)
        await admin.from('xm_files').delete().in('id', files!.map((f) => f.id))
      }
      if (!isUuid(body.file_id) && isUuid(body.gift_id)) {
        const del = await admin.from('xm_gifts').delete().eq('id', body.gift_id)
        if (del.error) throw new HttpError(500, del.error.message)
      }
      return json({ removed: paths.length })
    }

    throw new HttpError(400, 'Unknown action')
  } catch (e) {
    // Our own 4xx messages are meant for people; anything else stays in the function logs.
    if (e instanceof HttpError && e.status < 500) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'Something went wrong. Try again.' }, 500)
  }
})
