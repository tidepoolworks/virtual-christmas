const TZ = 'America/Los_Angeles'

// "2026-12-25T07:00" read as Pacific wall time -> ISO string.
export function pacificToIso(local) {
  if (!local) return null
  const asUtc = new Date(local + ':00Z')
  const wall = new Date(asUtc.toLocaleString('en-US', { timeZone: TZ }) + ' UTC')
  return new Date(asUtc.getTime() + (asUtc.getTime() - wall.getTime())).toISOString()
}

// ISO -> "2026-12-25T07:00" in Pacific, for a datetime-local input.
export function isoToPacific(iso) {
  if (!iso) return ''
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export const fmtWhen = (iso) =>
  iso ? new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' PT' : ''

export function countdown(ms) {
  if (ms <= 0) return '0s'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m ${sec}s` : `${m}m ${sec}s`
}

export const fmtSize = (b) => (b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`)
