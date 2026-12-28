# Outbox Pulse

A full-stack email job scheduler and dashboard built with TypeScript, Express, PostgreSQL, BullMQ (Redis), Elasticsearch and React.

It schedules email batches as delayed Redis jobs (no cron), enforces per-sender hourly limits, sends Slack alerts when a limit is hit, and restores missing jobs after a restart.

- **Live app:** https://outbox-pulse-scheduler.vercel.app/
- **Demo video:** https://drive.google.com/file/d/1gck7ND_wLdQ-Av70BjuYmTaedmx06L7D/view

## How it works

### Scheduling
`POST /api/dispatches/schedule` validates and de-duplicates the recipient list. For each recipient it saves a row in PostgreSQL (`SCHEDULED`), adds a BullMQ job delayed until the send time, and indexes the row in Elasticsearch. The spacing value staggers send times within a batch.

### Statuses
| Status | Meaning |
|---|---|
| `SCHEDULED` | Waiting for its send time |
| `DEFERRED` | Moved to a later hour by the rate limit |
| `SENT` | Accepted by the SMTP server |
| `FAILED` | All attempts failed, or the sender no longer exists |

### Idempotency
Each row has a unique SHA-256 key built from `userId`, `senderId`, a batch key and the recipient. The batch key is `batchKey` from the request, or the start time plus the first 32 characters of the subject. Repeating a request with the same values skips existing recipients.

The dashboard does not send a `batchKey`. If the start time is left blank, submitting the same batch again schedules it again.

### Restart recovery
Redis holds delayed jobs and PostgreSQL holds status. On boot, every `SCHEDULED` or `DEFERRED` row without a BullMQ job is re-added. The job ID is the row ID. The worker skips rows already marked `SENT`.

Delivery is not exactly-once: a crash after SMTP accepts an email but before the row is updated can cause a resend.

### Rate limiting and retries
- A Redis Lua script atomically checks the hourly count and the minimum gap for each sender.
- Hour windows are UTC. The count is shared by all of a sender's batches.
- Over-limit emails move to the next hour with 0.15 to 1.5 seconds of random jitter, so strict order is not guaranteed.
- The gap is the batch spacing (or the sender's default if spacing is 0), with a 250 ms floor.
- Failed sends get up to 3 attempts with exponential backoff starting at 3 seconds.
- Worker concurrency is set by `WORKER_CONCURRENCY` (default 5).

## Features
- Google OAuth login with a 7-day session in an HTTP-only cookie
- Multiple senders: one-click Ethereal test accounts or custom SMTP
- Compose with typed recipients or `.csv` / `.txt` upload, start time, spacing and hourly limit
- Scheduled and Sent tabs with Ethereal preview links
- Elasticsearch fuzzy search over recipient, subject and body, with status filter
- Slack alert when a sender hits its limit (at most once per sender per hour)
- Bull Board queue monitor at `/admin/queues`

## Local setup

**Prerequisites:** a recent Node.js LTS release, PostgreSQL, Redis, Elasticsearch, and Google and Slack OAuth apps. All environment variables except the defaulted settings are required at startup.

For a local Elasticsearch:
```bash
docker run -p 9200:9200 -e discovery.type=single-node -e xpack.security.enabled=false docker.elastic.co/elasticsearch/elasticsearch:7.17.24
```

Create the database (`createdb outbox_pulse`), then start the backend:
```bash
cd server
npm install
cp .env.example .env   # fill in your values
npm run dev
```
The schema is applied automatically on startup. The API runs at `http://localhost:4000`.

Start the frontend in a second terminal:
```bash
cd client
npm install
npm run dev
```
Open `http://localhost:5173`, sign in, and add an Ethereal sender from **Senders**.

For production, set `CLIENT_URL` to the frontend's HTTPS URL, `VITE_API_URL` to the backend URL (without `/api`), and use production OAuth redirect URLs.

## Known limitations
- `/admin/queues` has no authentication. Protect it before exposing the backend.
- SMTP passwords and Slack tokens are stored unencrypted.
- The worker runs in the same process as the API.
- Lists return up to 200 rows and search up to 100.
