// Small localStorage helpers (wrapped: storage can be blocked or wiped).
const mem = {}
function get(k, fallback = '') {
  try {
    const v = localStorage.getItem(k)
    return v == null ? fallback : JSON.parse(v)
  } catch {
    return k in mem ? mem[k] : fallback
  }
}
function set(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    mem[k] = v
  }
}
const slot = (k) => ({ get: () => get(k, ''), set: (v) => set(k, v), clear: () => set(k, '') })

// The guest's personal invite code, captured from their link (#/i/<code>).
export const inviteCode = slot('xm_invite')
export const hostPin = slot('xm_host_pin')

// A personal link stores its code, then tidies the address bar.
export function captureInviteFromUrl() {
  const m = location.hash.match(/^#\/i\/([a-z0-9]{6,20})/i)
  if (!m) return false
  inviteCode.set(m[1].toLowerCase())
  history.replaceState(null, '', location.pathname + location.search + '#/')
  return true
}
