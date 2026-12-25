import { useEffect, useState } from 'react'
import { useGuest } from './lib/store.jsx'
import { configured } from './lib/api.js'
import Guest, { PrivateInvite } from './pages/Guest.jsx'
import Host from './pages/Host.jsx'
import { Snow } from './components/Tree.jsx'
import { lazy, Suspense } from 'react'
const Demo = import.meta.env.DEV ? lazy(() => import('./pages/Demo.jsx')) : null

const parse = () => location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] || ''

function useRoute() {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const f = () => (setRoute(parse()), scrollTo(0, 0))
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return route
}

export default function App() {
  const route = useRoute()
  const g = useGuest()
  if (Demo && route === 'demo') return <Suspense fallback={null}><Demo /></Suspense>
  if (!configured) return <PrivateInvite error="Not connected to the server yet." />
  if (route === 'host') return <Host />
  if (g.noKey || (g.error && !g.settings)) return <PrivateInvite error={g.noKey ? null : g.error} />
  if (g.loading && !g.settings) return <div className="scene"><Snow /></div>
  return <Guest />
}
