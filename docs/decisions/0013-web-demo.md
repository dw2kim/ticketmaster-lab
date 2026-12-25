# ADR-0013: A web demo where every visitor gets their own concert

- **Status:** accepted
- **Date:** 2026-12-24
- **Step:** none (showcase, after step 10)

## Context

The lab is an API only. We want one public page that shows the invariant (a ticket is sold at
most once) to people who will not run `curl` or k6. The seed concert has 20 seats and nothing
puts them back on sale, so after 20 purchases the demo would be over for everybody.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| One shared concert, reset every few minutes | Visitors may meet each other | A timer; a reset can wipe a seat somebody is holding; one visitor can buy all seats |
| **A new concert per visitor** | No reset; always 20 free seats; the date is always a month away | Two endpoints outside the design; old concerts must be deleted |

For the rush (200 buyers, 20 seats): send 200 requests from the browser, or run the buyers
inside the app. In the app, a visitor sends one request and the network does not blur the result.

## Decision

- `POST /demo/events` makes a concert with 20 seats. Its id is in the page address, so a second
  tab with the same address is a second buyer. Deleted after a day (hourly job). At most 5,000
  at a time, then 429: the endpoint is public, and a loop must not fill the disk.
- The name is picked at random from `src/main/resources/demo/concerts.txt` (30 well-known
  tours). The page says the shows are made up.
- `POST /demo/rush` makes a concert and runs 200 virtual threads through the normal reserve and
  confirm code. One rush at a time. `sold` is counted in Postgres afterwards; `soldTwice` is
  buyers told "yes" minus seats sold. On a laptop: 20 sold, 180 refused, 0 sold twice, in
  about 50 ms (3 runs).
- `event.rename-enabled=false` (`EVENT_RENAME_ENABLED=false`) removes `PUT /events/{id}` on a
  public server.
- The page leaves out search and the waiting room: one idea, one page.

## Consequences

- Easier: anybody can see the idea in a minute, on a phone too.
- Harder: demo concerts also show up in `GET /events/search` until they are deleted.
- The 200 buyers share one app and 10 database connections. This shows the rule holds, not how
  much load the system takes; that is what `load/` is for.
