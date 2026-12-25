import { useState } from 'react'

// The first thing to do on the page: open the same concert as another person. The new tab gets
// its own random buyer name (api.ts), because noopener gives it an empty sessionStorage.
const isSecond = new URLSearchParams(location.search).has('second')

export default function SecondBuyer({ eventId }: { eventId: number }) {
  // Remembered per concert, so a reload does not bring the big button back.
  const key = `opened-${eventId}`
  const [opened, setOpened] = useState(() => sessionStorage.getItem(key) !== null)

  if (isSecond) {
    return (
      <p className="notice">
        <b>You are the second buyer here.</b> Go for a seat the first tab is holding.
      </p>
    )
  }

  const secondTab = { href: `?event=${eventId}&second`, target: '_blank', rel: 'noopener' }
  if (opened) {
    return (
      <p className="notice">
        <b>You are the first buyer here.</b> Go for the same seat in both tabs.{' '}
        <a {...secondTab}>Open the second tab again</a>
      </p>
    )
  }

  const hide = () => {
    sessionStorage.setItem(key, '1')
    setTimeout(() => setOpened(true)) // after the click is done: the browser still has to follow the link
  }
  return (
    <div className="versus">
      <div className="race" aria-hidden="true">
        <span className="who left">You</span>
        <span className="prize">A7</span>
        <span className="who right">Also you</span>
      </div>
      <a className="cta" {...secondTab} onClick={hide}>Open this concert in a second tab</a>
      <p>You are a different buyer there. Go for the same seat.</p>
    </div>
  )
}
