import { useState } from 'react'

// The first thing to do on the page: open the same concert as another person. The new tab gets
// its own random buyer name (api.ts), because noopener gives it an empty sessionStorage.
const isSecond = new URLSearchParams(location.search).has('second')

export default function SecondBuyer({ eventId }: { eventId: number }) {
  const [opened, setOpened] = useState(false)

  if (isSecond) {
    return (
      <p className="notice">
        <b>You are the second buyer here.</b> Go for a seat the first tab is holding.
      </p>
    )
  }
  return (
    <div className={opened ? 'versus calm' : 'versus'}>
      <div className="race" aria-hidden="true">
        <span className="who left">You</span>
        <span className="prize">A7</span>
        <span className="who right">Also you</span>
      </div>
      <a
        className="cta"
        href={`?event=${eventId}&second`}
        target="_blank"
        rel="noopener"
        onClick={() => setOpened(true)}
      >
        Open this concert in a second tab
      </a>
      <p>{opened ? 'Now go for the same seat in both tabs.' : 'You are a different buyer there. Go for the same seat.'}</p>
    </div>
  )
}
