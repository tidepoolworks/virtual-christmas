// Nothing is readable without a key: a guest's invite code or the host PIN. Every read
// is one call to xm_load; every write is a database function that checks the same key.
// Files only ever come back as short-lived signed URLs from the gift-file edge function.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js'

const url = SUPABASE_URL
const key = SUPABASE_KEY
export const configured = Boolean(url && key)
export const sb = configured ? createClient(url, key, { auth: { persistSession: false } }) : null

const clean = (m) => (m || 'Something went wrong').replace(/^.*?ERROR:\s*/, '')

export async function rpc(fn, args = {}) {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(clean(error.message))
  return data
}

export const load = (k) => rpc('xm_load', { p_key: k })

export async function giftFn(body) {
  const res = await fetch(`${url}/functions/v1/gift-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(clean(out.error || `Error ${res.status}`))
  return out
}

export const fileUrls = (k, giftId) => giftFn({ action: 'urls', key: k, gift_id: giftId }).then((r) => r.files)

// Host: upload one file to a gift through a signed upload URL, then record it.
export async function uploadFile(pin, giftId, file, kind = 'picture') {
  const { path, token } = await giftFn({ action: 'upload', pin, gift_id: giftId, name: file.name })
  const { error } = await sb.storage.from('gifts').uploadToSignedUrl(path, token, file, {
    contentType: file.type || 'application/octet-stream',
  })
  if (error) throw new Error(clean(error.message))
  return rpc('xm_host_add_file', {
    p_pin: pin, p_gift: giftId, p_path: path, p_name: file.name,
    p_mime: file.type || 'application/octet-stream', p_size: file.size, p_kind: kind,
  })
}
