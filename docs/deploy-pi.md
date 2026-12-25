# Run on a Raspberry Pi

The app, Postgres and Redis on a Raspberry Pi at home, from `deploy/pi/compose.yaml`. It runs
next to [chatgpt-lab](https://github.com/dw2kim/chatgpt-lab), with its own database and Redis,
and never sleeps.

The path to it: browser -> Vercel (the page, `web/`) -> Cloudflare Tunnel -> the Pi. The Pi opens
no port to the internet; `cloudflared` (in chatgpt-lab's compose file) dials out.

## Deploy (Terminal 2, on the laptop, repo root)

The image is built on the laptop (an Apple silicon Mac builds for the Pi's CPU type, arm64).
Set `PI` to your own user and address. chatgpt-lab must be running on the Pi first: the two
share its network, so one Cloudflare Tunnel can serve both.

```bash
PI=user@pi-address
```

```bash
docker build -t ticketmaster-lab .
```

```bash
docker save ticketmaster-lab | gzip -1 | ssh "$PI" docker load
```

First time only: make the folder and a random database password, which stays on the Pi:

```bash
ssh "$PI" 'mkdir -p ~/labs/ticketmaster-lab && cd ~/labs/ticketmaster-lab && [ -f .env ] || (umask 077; echo "DB_PASSWORD=$(openssl rand -hex 24)" > ~/labs/ticketmaster-lab/.env)'
```

```bash
scp deploy/pi/compose.yaml "${PI}:labs/ticketmaster-lab/"
```

```bash
ssh "$PI" 'cd ~/labs/ticketmaster-lab && docker compose up -d'
```

A new version: build, copy, and `up -d` again. The data stays.

## Check it

```bash
ssh "$PI" curl -s localhost:8081/actuator/health
```

Expected, about 10 seconds after the start: `{"groups":["liveness","readiness"],"status":"UP"}`.

```bash
ssh "$PI" curl -s -X POST localhost:8081/demo/rush
```

Expected: `"sold":20,"soldOut":180,"soldTwice":0`.

## Make it public (once)

1. Cloudflare dashboard, tunnel `pi-labs`, Routes, Add route, Published application: subdomain
   `ticketmaster-api`, domain `daewonstudio.com`, service URL `http://ticketmaster:8080`.
2. Vercel: import this repo with root directory `web`. `web/vercel.json` sends `/demo`, `/events`
   and `/bookings` to that address, so the page and the API look like one origin.

```bash
curl -s https://ticketmaster-api.daewonstudio.com/actuator/health
```

Expected: `{"groups":["liveness","readiness"],"status":"UP"}`.

## Measured (Pi 5, 2026-12-24)

| What | Result |
| --- | --- |
| App start | 9 s |
| 200 buyers, 20 seats (`/demo/rush`), 5 runs | 20 sold, 180 refused, 0 sold twice every time; 143-397 ms |
| Memory after the runs | app 208 MB, Postgres 61 MB, Redis 6 MB |

## Good to know

- `EVENT_RENAME_ENABLED=false`: `PUT /events/{id}` answers 405, so visitors cannot rename events.
- The app's service is called `ticketmaster`, not `app`. chatgpt-lab's app is called `app` on the
  shared network; two with the same name would get each other's visitors.
- At most 5,000 demo concerts at a time (then 429), and no waiting-room endpoints, so a script
  cannot fill the disk or Redis with them. There is no rate limit per visitor.
- No backups. Demo data only; demo concerts are deleted after a day.
- To stop: `docker compose down` in `~/labs/ticketmaster-lab`. `down -v` also deletes the data.
