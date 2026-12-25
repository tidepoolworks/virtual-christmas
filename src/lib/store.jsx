import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { load } from './api.js'
import { inviteCode } from './local.js'

const EMPTY = { role: null, me: null, settings: null, gifts: [], people: [], now: null }
const Ctx = createContext(null)

// Guest data, keyed by the invite code from their personal link.
export function GuestProvider({ children }) {
  const [state, setState] = useState({ ...EMPTY, loading: true, error: null, noKey: !inviteCode.get() })
  const busy = useRef(false)
  const skew = useRef(0) // server clock minus phone clock, so countdowns don't trust the phone

  const reload = useCallback(async () => {
    const k = inviteCode.get()
    if (!k) return setState({ ...EMPTY, loading: false, error: null, noKey: true })
    if (busy.current) return
    busy.current = true
    try {
      const data = await load(k)
      if (data.now) skew.current = new Date(data.now).getTime() - Date.now()
      setState({ ...EMPTY, ...data, loading: false, error: null, noKey: false })
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message || String(e) }))
    } finally {
      busy.current = false
    }
  }, [])

  useEffect(() => {
    reload()
    const onVis = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [reload])

  // Optimistically mark a gift opened (after xm_open succeeds).
  const markOpened = useCallback((id, patch) => {
    setState((s) => ({ ...s, gifts: s.gifts.map((g) => (g.id === id ? { ...g, ...patch } : g)) }))
  }, [])

  const value = useMemo(
    () => ({ ...state, reload, markOpened, code: inviteCode.get(), serverNow: () => Date.now() + skew.current }),
    [state, reload, markOpened],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useGuest = () => useContext(Ctx)

export function useTick(ms = 1000) {
  const [, tick] = useState(0)
  useEffect(() => {
    const iv = setInterval(() => tick((x) => x + 1), ms)
    return () => clearInterval(iv)
  }, [ms])
}
