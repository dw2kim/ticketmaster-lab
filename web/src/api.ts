// Thin wrappers around the API (docs/design/03-api.md, plus /demo for this page: ADR-0013).

export type SeatStatus = 'available' | 'reserved' | 'booked'
export type Ticket = { id: number; seat: string; priceCents: number; status: SeatStatus }
export type Concert = {
  id: number
  name: string
  venueName: string
  performerName: string
  startsAt: string
  tickets: Ticket[]
}
export type Hold = { bookingId: number; expiresAt: string }
export type Rush = {
  buyers: number
  seats: number
  sold: number
  soldOut: number
  soldTwice: number
  errors: number
  tookMs: number
}

// No login in this lab: the X-User-Id header names the buyer. Every browser tab gets its own
// random name, so a second tab is a second buyer.
const buyer = sessionStorage.getItem('buyer') ?? 'visitor-' + Math.random().toString(36).slice(2, 12)
sessionStorage.setItem('buyer', buyer)

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

// Holds end on the server's clock. A visitor's clock can be minutes off, so remember the
// difference (from the Date header) and count down with the server's time.
let clockOffsetMs = 0
export const serverNow = () => Date.now() + clockOffsetMs

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { 'X-User-Id': buyer, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const date = Date.parse(res.headers.get('Date') ?? '')
  if (!Number.isNaN(date)) clockOffsetMs = date - Date.now()
  if (!res.ok) {
    const error = await res.json().catch(() => null)
    throw new ApiError(res.status, error?.message || error?.error || res.statusText)
  }
  return res.json()
}

export const createConcert = () => call<{ eventId: number }>('POST', '/demo/events')
export const getConcert = (id: number) => call<Concert>('GET', `/events/${id}`)
export const reserve = (eventId: number, ticketId: number) =>
  call<Hold>('POST', '/bookings/reserve', { eventId, ticketIds: [ticketId] })
export const confirm = (bookingId: number) =>
  call<{ status: string }>('POST', `/bookings/${bookingId}/confirm`)
export const cancel = (bookingId: number) =>
  call<{ status: string }>('POST', `/bookings/${bookingId}/cancel`)
export const runRush = () => call<Rush>('POST', '/demo/rush')
