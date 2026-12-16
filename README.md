# Outbox Pulse

A full-stack email job scheduler and dashboard built with TypeScript, Express, PostgreSQL, BullMQ (Redis), Elasticsearch, and React.

It schedules outbound email batches using delayed Redis jobs (without cron), enforces per-sender hourly rate limits, triggers Slack notifications when a rate limit is hit, and recovers pending jobs across server restarts.

## Links
- **Live Link:** `<https://outbox-pulse-scheduler.vercel.app/>`
- **Demo Video:** `<https://drive.google.com/file/d/1gck7ND_wLdQ-Av70BjuYmTaedmx06L7D/view>`

---

## Architecture Overview

### 1. Scheduling (No Cron Jobs)
- No OS cron or `node-cron` is used.
- When `POST /api/dispatches/schedule` is called, each recipient gets a SHA-256 idempotency key (`senderId + recipient + subject + scheduledFor`), is saved in PostgreSQL with status `SCHEDULED`, and is pushed to BullMQ (`cadenceQueue.ts`) with a calculated delay (`scheduledFor - Date.now()`).
- Batch spacing (`delayBetweenSeconds`) staggers each recipient's `scheduledFor` timestamp so emails send one by one instead of all at once.

### 2. Restart Persistence & Idempotency
- BullMQ persists delayed jobs in Redis, while PostgreSQL keeps the source-of-truth status (`SCHEDULED`, `PROCESSING`, `SENT`, `FAILED`).
- On server boot, `bootReconciler.ts` checks PostgreSQL for any uncompleted `SCHEDULED` or interrupted `PROCESSING` rows and re-adds them to BullMQ using their original `scheduledFor` timestamp and deterministic `jobId`.
- Before sending, the worker verifies the row is not already `SENT`, preventing duplicate emails after a crash or restart.

### 3. Rate Limiting, Concurrency & Load Handling
- **Concurrency:** `PulseWorker` runs with a configurable `WORKER_CONCURRENCY` (default `5` via `.env`).
- **Minimum Delay Between Sends:** Configured to `2000ms` (2 seconds) per sender by default (`DEFAULT_MIN_DELAY_MS`) to mimic provider throttling.
- **Hourly Rate Limit:** Enforced atomically in Redis via a Lua script (`quotaLua.ts`) keyed by `quota:{senderId}:{YYYY-MM-DD-HH}`. Because Lua runs atomically, counters stay accurate across parallel workers.
- **Behavior Under Load (1,000+ Emails):** Jobs are never dropped or failed when the hourly cap is reached. Instead, excess jobs are automatically rescheduled to the start of the next hour window (`nextHourWindow`) in both PostgreSQL and BullMQ, preserving relative order.
- **Slack Alerts:** Users can connect or disconnect Slack via OAuth 2.0. When a sender hits its hourly cap, `slackNotifier.ts` sends a live message to their workspace (once per sender per hour window). If Slack is not connected, rate-limit rescheduling continues normally without errors.

---

## Features Implemented

### Backend (`server/`)
- **Scheduler & Queue:** Express REST APIs, BullMQ delayed jobs, live Bull Board monitor at `/admin/queues`.
- **Persistence:** PostgreSQL schema, SHA-256 idempotency keys, startup boot reconciler.
- **Rate Limiting & Concurrency:** Configurable worker concurrency, 2s minimum send delay, Redis Lua hourly caps with next-hour deferral.
- **SMTP & Integrations:** Multi-sender support with 1-click Ethereal test account generation (`etherealPool.ts`), Elasticsearch indexing/search (`searchIndexer.ts`), and Slack OAuth alerts (`slackNotifier.ts`).

### Frontend (`client/`)
- **Auth:** Google OAuth 2.0 login showing user name, email, avatar, and logout in the header.
- **Dashboard:** Scheduled Emails and Sent Emails tabs with live status polling, loading/empty states, Ethereal receipt preview links, and Elasticsearch search.
- **Compose Modal:** Supports Subject, Body, `.csv` / `.txt` file upload with automatic email extraction and deduplication count, Start Time, Delay between emails, and Hourly Limit override.

---

## Local Setup

### Prerequisites
- Node.js (v18+)
- PostgreSQL
- Redis (local or Upstash)
- Elasticsearch (v8+)

### 1. Backend Setup
```bash
cd server
npm install
cp .env.example .env
```

Fill in `server/.env`:
```env
PORT=4000
CLIENT_URL=http://localhost:5173
DATABASE_URL=postgresql://postgres:password@localhost:5432/outbox_pulse
REDIS_URL=redis://localhost:6379
ELASTICSEARCH_URL=http://localhost:9200
JWT_SECRET=your_jwt_secret

GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_CALLBACK_URL=http://localhost:4000/api/auth/google/callback

SLACK_CLIENT_ID=your_slack_client_id
SLACK_CLIENT_SECRET=your_slack_client_secret
SLACK_REDIRECT_URI=http://localhost:4000/api/slack/callback

WORKER_CONCURRENCY=5
DEFAULT_MIN_DELAY_MS=2000
DEFAULT_HOURLY_LIMIT=100
```

Run migrations and start the API + BullMQ worker:
```bash
npm run migrate
npm run dev
```
- API: `http://localhost:4000`
- Queue Dashboard: `http://localhost:4000/admin/queues`

### 2. Ethereal Email Setup
No manual SMTP config is needed. In the dashboard, click **Senders -> Provision Ethereal Sender**—the backend calls `nodemailer.createTestAccount()` automatically and saves the test SMTP credentials. Sent emails show a **Preview** link to view the rendered email on Ethereal.

### 3. Frontend Setup
```bash
cd client
npm install
npm run dev
```
- App: `http://localhost:5173`

---

## Assumptions & Trade-offs
- **Single-process worker:** `PulseWorker` runs inside the Express process (`server.ts`) for simpler local setup and single-container deployment, though it can be split into a separate worker process since state lives in Redis and PostgreSQL.
- **Fixed UTC hour windows:** Hourly limits use UTC hour buckets (`YYYY-MM-DD-HH`) in Redis Lua so next-hour deferral timestamps remain predictable and atomic across concurrent jobs.
- **Ethereal SMTP:** Used for sandbox testing and receipt previews; custom SMTP credentials can also be added from the Senders modal.
