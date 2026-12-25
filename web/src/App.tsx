import { useEffect, useState } from 'react'
import { ApiError, Concert, createConcert, getConcert } from './api'
import HowItWorks from './components/HowItWorks'
import RushPanel from './components/RushPanel'
import SeatPicker from './components/SeatPicker'

// The concert id lives in the address (?event=12). So a reload keeps your concert, and the same
// address in a second tab is a second buyer looking at the same seats.
async function openConcert(): Promise<Concert> {
  const id = Number(new URLSearchParams(location.search).get('event'))
  if (Number.isInteger(id) && id > 0) {
    try {
      return await getConcert(id)
    } catch (e) {
      // 404: an old link; demo concerts are deleted after a day. Start a new one.
      if (!(e instanceof ApiError && e.status === 404)) throw e
    }
  }
  const { eventId } = await createConcert()
  history.replaceState(null, '', `?event=${eventId}`)
  return getConcert(eventId)
}

// Started once per page load, outside React: in dev, StrictMode runs effects twice, and that
// would create two concerts.
const opening = openConcert()

export default function App() {
  const [concert, setConcert] = useState<Concert | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    opening.then(setConcert, () => setFailed(true))
  }, [])

  return (
    <main>
      <header>
        <h1>Two buyers, one seat</h1>
        <p>Ticketmaster in miniature. Try to buy the same seat twice.</p>
      </header>
      {failed && (
        <p className="notice bad" role="alert">
          The server did not answer.{' '}
          <button className="link" onClick={() => location.reload()}>Try again</button>
        </p>
      )}
      {!failed && !concert && <p className="notice">Setting up your own concert...</p>}
      {concert && <SeatPicker initial={concert} />}
      <RushPanel />
      <HowItWorks />
      <footer className="hint">
        A demo with made-up shows. No ticket is real and no artist is involved.{' '}
        <a href="https://github.com/dw2kim/ticketmaster-lab">Code on GitHub</a>
      </footer>
    </main>
  )
}
