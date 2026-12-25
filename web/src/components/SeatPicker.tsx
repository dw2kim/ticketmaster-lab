import { useEffect, useState } from 'react'
import { ApiError, Concert, Ticket, cancel, confirm, getConcert, reserve, serverNow } from '../api'
import SecondBuyer from './SecondBuyer'

const POLL_MS = 2000

// A seat this tab holds or bought. The server only says "reserved" or "booked", not by whom,
// so the tab remembers its own (sessionStorage: a reload keeps them, a second tab starts empty).
type Mine = { ticketId: number; seat: string; bookingId: number; expiresAt: string; bought: boolean }

const loadMine = (key: string): Mine[] => JSON.parse(sessionStorage.getItem(key) ?? '[]')
const msLeft = (m: Mine) => Date.parse(m.expiresAt) - serverNow()
const dollars = (cents: number) => `$${cents / 100}`
const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)) // down: the Date header has whole seconds only
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const LABELS = {
  available: 'free',
  held: 'held by you',
  bought: 'yours',
  reserved: 'held by someone else',
  booked: 'sold',
}

export default function SeatPicker({ initial }: { initial: Concert }) {
  const key = `mine-${initial.id}`
  const [concert, setConcert] = useState(initial)
  const [mine, setMine] = useState(() => loadMine(key))
  const [busy, setBusy] = useState<number[]>([]) // ticket ids with a request in flight
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [, tick] = useState(0)

  useEffect(() => sessionStorage.setItem(key, JSON.stringify(mine)), [key, mine])

  // The seat map, again every 2 seconds, so you see what other buyers do.
  const refresh = () => getConcert(initial.id).then(setConcert, () => {}) // next poll tries again
  useEffect(() => {
    const timer = setInterval(() => !document.hidden && refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [])

  // Every second: redraw the countdowns, and let go of holds that ran out.
  useEffect(() => {
    const timer = setInterval(() => {
      tick((n) => n + 1)
      setMine((all) => (all.some(ranOut) ? all.filter((m) => !ranOut(m)) : all))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  async function withSeat(ticketId: number, action: () => Promise<void>) {
    setBusy((b) => [...b, ticketId])
    setMessage(null)
    try {
      await action()
    } finally {
      await refresh()
      setBusy((b) => b.filter((id) => id !== ticketId))
    }
  }

  const hold = (t: Ticket) =>
    withSeat(t.id, async () => {
      try {
        const { bookingId, expiresAt } = await reserve(initial.id, t.id)
        setMine((all) => [
          ...all.filter((m) => m.ticketId !== t.id),
          { ticketId: t.id, seat: t.seat, bookingId, expiresAt, bought: false },
        ])
      } catch (e) {
        const taken = e instanceof ApiError && e.status === 409
        setMessage({
          bad: true,
          text: taken
            ? `Too late: another buyer already has ${t.seat}. The database said no.`
            : `Could not hold ${t.seat}. Try again.`,
        })
      }
    })

  const letGo = (m: Mine) =>
    withSeat(m.ticketId, async () => {
      try {
        await cancel(m.bookingId)
        await refresh() // first the new seat map, then forget it: else it flashes as someone else's
        setMine((all) => all.filter((x) => x.bookingId !== m.bookingId))
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          // Already paid: the answer to an earlier Buy got lost.
          setMine((all) => all.map((x) => (x.bookingId === m.bookingId ? { ...x, bought: true } : x)))
          setMessage({ bad: false, text: `You already bought ${m.seat}.` })
        } else {
          setMessage({ bad: true, text: `Could not let go of ${m.seat}. Try again.` })
        }
      }
    })

  // Click a free seat: hold it. Click your held seat: let it go. Click a seat someone else holds:
  // ask the server anyway, so you see it say no. The second click of a
  // double-click (detail 2) does nothing, or it would undo the first.
  const clickSeat = (t: Ticket, clicks: number) => {
    if (clicks > 1) return
    const held = mine.find((m) => m.ticketId === t.id && !m.bought)
    if (held) letGo(held)
    else hold(t)
  }

  const buy = (m: Mine) =>
    withSeat(m.ticketId, async () => {
      try {
        await confirm(m.bookingId)
        setMine((all) => all.map((x) => (x.bookingId === m.bookingId ? { ...x, bought: true } : x)))
        setMessage({ bad: false, text: `${m.seat} is yours. Nobody else can buy it now.` })
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setMine((all) => all.filter((x) => x.bookingId !== m.bookingId))
          setMessage({ bad: true, text: `Your hold on ${m.seat} ran out before you paid.` })
        } else {
          // Paying twice is safe (same booking, same answer), so the button stays.
          setMessage({ bad: true, text: `No answer while paying for ${m.seat}. Press Buy again.` })
        }
      }
    })

  const stateOf = (t: Ticket): keyof typeof LABELS => {
    const own = mine.find((m) => m.ticketId === t.id)
    if (own) return own.bought ? 'bought' : 'held'
    return t.status
  }

  const when = new Date(concert.startsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const free = concert.tickets.filter((t) => stateOf(t) === 'available').length

  return (
    <section aria-labelledby="pick">
      <h2 id="pick">1. Take a seat</h2>
      <p>
        <b>{concert.performerName}</b>, {concert.name}. {when}. {free} of {concert.tickets.length} seats free.
      </p>
      <SecondBuyer eventId={concert.id} />

      <div className="hall">
        <div className="stage">Stage</div>
        <div className="seats">
          {concert.tickets.map((t) => {
            const state = stateOf(t)
            return (
              <button
                key={t.id}
                className={`seat ${state}`}
                disabled={state === 'booked' || state === 'bought' || busy.includes(t.id)}
                onClick={(e) => clickSeat(t, e.detail)}
                aria-label={`Seat ${t.seat}, ${dollars(t.priceCents)}, ${LABELS[state]}${state === 'held' ? ', click to let it go' : ''}`}
              >
                {t.seat}
              </button>
            )
          })}
        </div>
        <ul className="legend" aria-hidden="true">
          {Object.entries(LABELS).map(([state, label]) => (
            <li key={state}><span className={`dot ${state}`} />{label}</li>
          ))}
        </ul>
      </div>

      <div role="status">
        {message && <p className={`notice ${message.bad ? 'bad' : 'good'}`}>{message.text}</p>}
      </div>

      {mine.length === 0 ? (
        <p className="hint">Click a free seat to hold it for 10 minutes. Click it again to let it go.</p>
      ) : (
        <ul className="mine">
          {mine.map((m) => (
            <li key={m.bookingId}>
              <b>{m.seat}</b>
              {m.bought ? (
                <span>Bought</span>
              ) : (
                <>
                  <span>Held for you, <span className="time">{clock(msLeft(m))}</span> left</span>
                  <button className="buy" disabled={busy.includes(m.ticketId)} onClick={() => buy(m)}>
                    Buy
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="hint">
        <a href={location.pathname}>New concert</a>
      </p>
    </section>
  )
}

const ranOut = (m: Mine) => !m.bought && msLeft(m) <= 0
