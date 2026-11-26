# ReachInbox — Full-Stack Email Job Scheduler

## Deploying on Render

The repository includes a Render Blueprint at [`render.yaml`](render.yaml) for a free static frontend and API service. The API starts both Express and the BullMQ email worker in one process because Render's free plan does not include a separate background worker. When the free API sleeps after 15 minutes of inactivity, scheduled jobs pause until a request wakes it.

The Blueprint selects `EMAIL_DELIVERY_PROVIDER=resend`, since Render Free blocks outbound SMTP. Existing Resend senders continue to use the Resend HTTPS API. Users can also connect a Gmail account from **Settings → Connect Gmail**; those senders use Gmail's HTTPS API and do not require a custom domain or SMTP access. Gmail OAuth tokens are encrypted with `SMTP_ENCRYPTION_KEY`.

To deploy:

1. In Render, choose **New → Blueprint** and connect this GitHub repository.
2. Enter the required secrets when Render prompts: `DATABASE_URL`, Google OAuth client values, Slack OAuth values, Elasticsearch URL/API key, Redis connection values, Resend API key, and a 64-character hexadecimal `SMTP_ENCRYPTION_KEY`.
3. In Google Cloud, enable the Gmail API, add the `gmail.send` OAuth scope, and add both redirect URIs: `https://reachinbox-api-2k7h.onrender.com/api/v1/auth/google/callback` and `https://reachinbox-api-2k7h.onrender.com/api/v1/auth/google/gmail/callback`. In Slack app settings, add `https://reachinbox-api-2k7h.onrender.com/api/v1/slack/callback` as a redirect URL.
4. Deploy the Blueprint. The API runs Prisma migrations at startup, serves `/health`, and the static site uses the API URL declared in `render.yaml`.

For Google OAuth consent in **Testing** mode, add each reviewer who needs to connect Gmail as a test user. `gmail.send` is a sensitive Google scope; broader public use requires Google's OAuth verification. After deployment, sign in, open **Settings**, click **Connect Gmail**, approve the send permission, and choose the new Gmail sender when composing a campaign.

Keep all secret values in Render's environment settings; do not commit `.env` files. The free API may take about a minute to wake after idle time and is intended for demos, not reliable always-on scheduled delivery.

The Blueprint assumes the named Render subdomains are available. If Render assigns different URLs, update `FRONTEND_URL`, `VITE_API_BASE_URL`, and the OAuth callback URLs before completing the deployment.

**ReachInbox** is a full-stack email scheduling and delivery platform built with React, TypeScript, Express, MySQL, Redis, and BullMQ.

The platform allows users to authenticate with Google, configure multiple SMTP sender accounts, import recipient lists, schedule email campaigns, and monitor delivery activity through a dashboard.

Its backend uses a distributed background-processing architecture with delayed jobs, configurable worker concurrency, sender-level rate limiting, idempotency controls, and queue recovery.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Features](#features)
3. [Technology Stack](#technology-stack)
4. [System Architecture](#system-architecture)
5. [Project Structure](#project-structure)
6. [Prerequisites](#prerequisites)
7. [Installation and Setup](#installation-and-setup)
8. [Environment Configuration](#environment-configuration)
9. [Running the Application](#running-the-application)
10. [API Reference](#api-reference)
11. [Email Scheduling Workflow](#email-scheduling-workflow)
12. [Background Processing and Queue Management](#background-processing-and-queue-management)
13. [Rate Limiting and Delivery Control](#rate-limiting-and-delivery-control)
14. [Idempotency and Recovery](#idempotency-and-recovery)
15. [Email Search and Slack Integration](#email-search-and-slack-integration)
16. [Database Design](#database-design)
17. [Queue Monitoring](#queue-monitoring)
18. [Testing and Build](#testing-and-build)
19. [Security Considerations](#security-considerations)
20. [Known Limitations and Trade-offs](#known-limitations-and-trade-offs)
21. [Future Improvements](#future-improvements)
22. [License](#license)

---

## Project Overview

ReachInbox addresses the challenge of scheduling and managing large volumes of email delivery requests without blocking the main application server.

Instead of sending emails directly from API requests, the application stores campaign and recipient information in MySQL and delegates delivery to background workers through BullMQ.

The architecture separates the following responsibilities:

- **Frontend:** User authentication, campaign composition, recipient uploads, and email monitoring.
- **Backend API:** Authentication, sender management, validation, campaign creation, and business logic.
- **MySQL:** Persistent application data and delivery state.
- **Redis and BullMQ:** Delayed jobs, worker coordination, and rate-limit reservations.
- **Email workers:** Background email processing and SMTP delivery.
- **Elasticsearch:** Search and filtering of indexed email records.
- **Slack:** Notifications when sender-level hourly limits are reached.
- **Bull Board:** Background job monitoring.

## Features

### Authentication and User Management
- Google OAuth 2.0 authentication.
- Protected application routes.
- HTTP-only session cookies.
- User profile information, including name, email, and avatar.
- Logout and session revocation.

### Sender Management
- Multiple SMTP sender accounts.
- Sender-specific SMTP configuration.
- Sender activation and status management.
- Encrypted SMTP password storage.
- Configurable minimum delay between emails.
- Configurable hourly sending limit.

### Campaign Management
- Compose emails with subject and body.
- Schedule campaigns for future delivery.
- Upload CSV and TXT recipient files.
- Validate email addresses.
- Detect duplicate recipients.
- Preview recipient counts before scheduling.
- Support large recipient lists with a configurable processing limit.

### Background Email Processing
- BullMQ-based job scheduling.
- Redis-backed delayed jobs.
- Configurable worker concurrency.
- Automatic retry configuration with exponential backoff.
- Persistent campaign and recipient records in MySQL.
- Queue recovery and reconciliation after application restarts.

### Delivery Management
- Individual recipient delivery tracking.
- Delivery attempt records.
- Sent and failed email views.
- Delivery status management.
- Protection against unsafe automatic retries when SMTP outcomes are ambiguous.

### Rate Limiting
- Sender-level hourly limits.
- Configurable minimum delay between sends.
- Redis-backed atomic rate-limit reservations.
- Delayed job rescheduling when limits are reached.

### Search and Integrations
- Elasticsearch-based email indexing and search.
- Slack OAuth connection.
- Configurable Slack notification channel.
- Hourly-limit notifications.
- Bull Board queue monitoring.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19 |
| Programming Language | TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS 4 |
| Animations | Framer Motion |
| Icons | Lucide React |
| Routing | React Router |
| API State Management | TanStack Query |
| HTTP Client | Axios |
| Backend Runtime | Node.js |
| Backend Framework | Express 5 |
| Database | MySQL 8 |
| ORM | Prisma |
| Job Queue | BullMQ |
| Queue Storage | Redis |
| SMTP Integration | Nodemailer |
| Test SMTP Provider | Ethereal Email |
| Search Engine | Elasticsearch |
| Authentication | Google OAuth 2.0 |
| Notifications | Slack API |
| Queue Dashboard | Bull Board |
| Validation | Zod |
| Backend Testing | Vitest |

---

## System Architecture

```mermaid
flowchart TD
    U[User] --> FE[React Frontend]
    FE --> API[Express REST API]

    API --> AUTH[Google OAuth]
    API --> DB[(MySQL Database)]
    API --> REDIS[(Redis)]
    API --> ES[Elasticsearch]
    API --> SLACK[Slack API]

    API --> QUEUE[BullMQ Email Queue]
    QUEUE --> REDIS

    QUEUE --> WORKER[Email Worker]
    WORKER --> DB
    WORKER --> LIMIT[Rate Limiter]
    LIMIT --> REDIS

    WORKER --> SMTP[Nodemailer SMTP]
    SMTP --> ETH[Ethereal Email]

    API --> BOARD[Bull Board]
    BOARD --> QUEUE
```

### Architecture principles

1. **Separation of concerns:** API requests and background email delivery are handled independently.
2. **Persistent application state:** MySQL stores campaign, recipient, authentication, sender, and delivery information.
3. **Asynchronous processing:** BullMQ handles scheduled jobs without blocking API requests.
4. **Distributed coordination:** Redis coordinates job processing and rate-limit reservations.
5. **Search separation:** Elasticsearch provides search capabilities without replacing MySQL as the primary database.
6. **Failure awareness:** Delivery states distinguish confirmed success, failure, and ambiguous delivery outcomes.

---

## Project Structure

```text
ReachInbox/
│
├── backend/
│   ├── prisma/
│   │   └── schema.prisma
│   │
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middlewares/
│   │   ├── queues/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── workers/
│   │   ├── app.ts
│   │   └── server.ts
│   │
│   ├── tests/
│   ├── prisma.config.ts
│   ├── package.json
│   └── tsconfig.json
│
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── dashboard/
│   │   │   ├── email/
│   │   │   └── ui/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   └── dashboard/
│   │   ├── routes/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   │
│   ├── package.json
│   └── vite.config.ts
│
└── README.md
```

---

## Prerequisites

Install or configure the following services:

| Requirement | Purpose |
|---|---|
| Node.js | Backend and frontend runtime |
| npm | Dependency management |
| MySQL 8 | Persistent database |
| Redis | Queue and distributed coordination |
| Google Cloud OAuth credentials | User authentication |
| Elasticsearch deployment | Email search |
| Slack application | Slack notifications |
| Ethereal Email account | Test SMTP delivery |

The API server, frontend, and email worker run as separate processes during local development.

---

## Installation and Setup

### 1. Clone the repository

```bash
git clone <YOUR_PRIVATE_REPOSITORY_URL>
cd ReachInbox
```

### 2. Create the MySQL database

Start MySQL and execute:

```sql
CREATE DATABASE reachinbox;
```

The database connection must use the same database name configured in the backend environment.

### 3. Install backend dependencies

```bash
cd backend
npm install
```

### 4. Configure backend environment variables

Create a `.env` file inside the `backend` directory.

Use the configuration template in the [Environment Configuration](#environment-configuration) section.

### 5. Generate Prisma Client and run migrations

From the backend directory:

```bash
npx prisma generate
npx prisma migrate dev
```

To inspect the database visually:

```bash
npx prisma studio
```

### 6. Install frontend dependencies

Open a separate terminal:

```bash
cd frontend
npm install
```

Create a `.env.local` file inside the frontend directory.

```env
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

Only public frontend configuration should be placed in frontend environment files. Never put OAuth secrets, database credentials, or API keys in frontend variables.

---

## Environment Configuration

### Backend `.env`

```env
# Application
NODE_ENV=development
PORT=5000
API_PREFIX=/api/v1
FRONTEND_URL=http://localhost:5173
LOG_LEVEL=debug

# MySQL Database
DATABASE_URL="mysql://root:YOUR_MYSQL_PASSWORD@localhost:3306/reachinbox"

# Google OAuth
GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/callback

# Slack OAuth
SLACK_CLIENT_ID=YOUR_SLACK_CLIENT_ID
SLACK_CLIENT_SECRET=YOUR_SLACK_CLIENT_SECRET
SLACK_REDIRECT_URI=http://localhost:5000/api/v1/slack/callback

# Elasticsearch
ELASTICSEARCH_NODE=https://YOUR_ELASTICSEARCH_ENDPOINT
ELASTICSEARCH_API_KEY=YOUR_ELASTICSEARCH_API_KEY

# Session / JWT Configuration
JWT_SECRET=YOUR_SECURE_SECRET_AT_LEAST_32_CHARACTERS
JWT_EXPIRES_IN=1d

# SMTP Credential Encryption
SMTP_ENCRYPTION_KEY=YOUR_64_CHARACTER_HEX_KEY

# Redis
REDIS_HOST=YOUR_REDIS_HOST
REDIS_PORT=YOUR_REDIS_PORT
REDIS_USERNAME=default
REDIS_PASSWORD=YOUR_REDIS_PASSWORD
REDIS_TLS=true

# Worker Configuration
WORKER_CONCURRENCY=5
```

### Environment variable reference

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | No | Environment: development, production, or test |
| `PORT` | No | API server port; default 5000 |
| `API_PREFIX` | No | API prefix; default `/api/v1` |
| `FRONTEND_URL` | No | Frontend origin |
| `LOG_LEVEL` | No | Pino logging level; default debug |
| `DATABASE_URL` | Yes | MySQL connection URL |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | Yes | Google OAuth callback URL |
| `SLACK_CLIENT_ID` | Yes | Slack application client ID |
| `SLACK_CLIENT_SECRET` | Yes | Slack application client secret |
| `SLACK_REDIRECT_URI` | Yes | Slack OAuth callback URL |
| `ELASTICSEARCH_NODE` | Yes | HTTPS Elasticsearch endpoint |
| `ELASTICSEARCH_API_KEY` | Yes | Elasticsearch API key |
| `JWT_SECRET` | Yes | Minimum 32 characters |
| `JWT_EXPIRES_IN` | No | Token expiry format; default `1d` |
| `SMTP_ENCRYPTION_KEY` | Yes | Exactly 64 hexadecimal characters |
| `REDIS_HOST` | Yes | Redis hostname |
| `REDIS_PORT` | Yes | Redis port |
| `REDIS_USERNAME` | Yes | Redis username |
| `REDIS_PASSWORD` | Yes | Redis password |
| `REDIS_TLS` | No | TLS setting; defaults to `true` |
| `WORKER_CONCURRENCY` | No | Worker concurrency; default 5, range 1–100 |

Environment variables are validated at application startup using Zod. Missing required values or invalid formats cause startup to fail with configuration errors.

**Important:** The example values are placeholders. Replace them with your own service credentials. Never commit actual `.env` files to GitHub.

---

## Running the Application

Run the API, worker, and frontend in separate terminals.

### Terminal 1 — Backend API

```bash
cd backend
npm run dev
```

Default API address:

```text
http://localhost:5000
```

### Terminal 2 — Email Worker

```bash
cd backend
npx tsx src/workers/worker.ts
```

The worker connects to Redis and processes queued email jobs.

### Terminal 3 — Frontend

```bash
cd frontend
npm run dev
```

Open the application:

```text
http://localhost:5173
```

### Optional — Bull Board

Open the queue monitoring dashboard:

```text
http://localhost:5000/admin/queues
```

The monitoring endpoint requires authentication. Its current authorization should be restricted to administrators before production deployment.

---

## API Reference

Base URL:

```text
http://localhost:5000/api/v1
```

### Authentication

| Endpoint | Method | Purpose |
|---|---|---|
| `/auth/google` | GET | Start Google OAuth |
| `/auth/google/callback` | GET | Handle OAuth callback |
| `/auth/me` | GET | Retrieve authenticated user |
| `/auth/logout` | POST | Revoke the current session |

### Sender Management

| Endpoint | Method | Purpose |
|---|---|---|
| `/senders` | GET | List sender accounts |
| `/senders` | POST | Create a sender account |
| `/senders/:id` | GET | Retrieve sender details |
| `/senders/:id` | PATCH | Update sender configuration |
| `/senders/:id` | DELETE | Delete a sender account |

### Campaign Management

| Endpoint | Method | Purpose |
|---|---|---|
| `/campaigns/preview-recipients` | POST | Upload and preview recipient file |
| `/campaigns` | POST | Create and schedule a campaign |

Campaign creation requires an `Idempotency-Key` request header.

### Email Management

| Endpoint | Method | Purpose |
|---|---|---|
| `/emails/scheduled` | GET | Retrieve scheduled email records |
| `/emails/sent` | GET | Retrieve sent and failed email records |
| `/emails/search` | GET | Search indexed email records |

### Slack Integration

| Endpoint | Method | Purpose |
|---|---|---|
| `/slack/connect` | GET | Start Slack OAuth |
| `/slack/callback` | GET | Handle Slack OAuth callback |
| `/slack/status` | GET | Retrieve connection status |
| `/slack/disconnect` | DELETE | Disconnect Slack |
| `/slack/channels` | GET | Retrieve available channels |
| `/slack/channel` | PATCH | Select notification channel |
| `/slack/test` | POST | Send a test notification |

Protected endpoints use the authenticated session cookie. Campaign creation additionally requires the idempotency header.

---

## Email Scheduling Workflow

The application follows an asynchronous email delivery workflow.

```mermaid
flowchart TD
    A[User Login] --> B[Configure SMTP Sender]
    B --> C[Upload CSV or TXT]
    C --> D[Validate Recipients]
    D --> E[Compose Email]
    E --> F[Choose Schedule and Limits]
    F --> G[Create Campaign API Request]
    G --> H[(Store Campaign in MySQL)]
    H --> I[Create Recipient Records]
    I --> J[Enqueue BullMQ Jobs]
    J --> K[Worker Processes Job]
    K --> L{Rate Limit Available?}
    L -->|No| M[Delay Job]
    M --> K
    L -->|Yes| N[Send through SMTP]
    N --> O[Update Delivery Status]
    O --> P[Sync Email to Elasticsearch]
    O --> Q[Update Dashboard]
```

### Recipient processing

The recipient parser supports CSV and TXT uploads.

It performs the following operations:

1. Reads the uploaded file.
2. Extracts email addresses.
3. Validates email address formats.
4. Normalizes addresses.
5. Detects duplicate addresses.
6. Returns recipient statistics for preview.

The campaign creation endpoint accepts a recipient list and stores individual scheduled email records in MySQL.

---

## Background Processing and Queue Management

ReachInbox uses BullMQ to process email delivery asynchronously.

### Queue responsibilities

- Schedule jobs for future execution.
- Maintain delayed jobs.
- Coordinate job processing between workers.
- Track completed and failed jobs.
- Retry eligible failures.
- Recover eligible database records after application restarts.

### Worker concurrency

Worker concurrency is configurable using:

```env
WORKER_CONCURRENCY=5
```

The environment schema accepts values between 1 and 100.

Increasing concurrency can improve throughput, but it must be balanced against SMTP provider limits, Redis capacity, and sender-specific delivery restrictions.

### Retry strategy

The email queue uses retry attempts with exponential backoff.

Retryable errors may be attempted again, while permanent failures are recorded as failed.

Ambiguous SMTP outcomes are handled separately to avoid blindly resending an email that may already have been accepted by the provider.

---

## Rate Limiting and Delivery Control

ReachInbox supports sender-level delivery controls.

### Hourly limit

Each sender has a configurable hourly limit.

For example:

```text
Sender hourly limit: 10 emails
```

Once the limit is reached, additional jobs are delayed until a later eligible sending window.

### Minimum delay

Each sender also supports a configurable minimum delay between individual email sends.

For example:

```text
Minimum delay: 2000 milliseconds
```

This configures a two-second minimum interval between rate-limit reservations.

### Redis coordination

Redis-backed atomic reservations coordinate rate-limit decisions across workers.

This helps prevent multiple workers from independently exceeding the same sender's configured limit.

Rate-limit reservations are coordinated in Redis rather than relying on an in-memory counter in an individual worker process.

---

## Idempotency and Recovery

### Campaign idempotency

Campaign creation uses an `Idempotency-Key` header.

The backend associates the key with the authenticated user and stores a hash of the request.

The expected behavior is:

- Same user, same key, same request: return the existing campaign.
- Same user, same key, different request: reject the conflicting request.
- Different users: maintain separate idempotency scopes.

Recipient-level identifiers and database constraints provide additional duplicate protection.

### Queue recovery

MySQL stores scheduled email records independently of Redis queue state.

The recovery service reconciles eligible database records with BullMQ after application restarts.

This helps restore scheduled or queued work that needs to be represented in the queue again.

### Delivery outcome safety

An SMTP request can reach the provider even when the application does not receive a definitive response.

In this situation, automatically retrying can produce duplicate delivery.

ReachInbox uses the `DELIVERY_UNKNOWN` state for ambiguous outcomes rather than treating every uncertain result as a safe retry.

Exactly-once delivery cannot be guaranteed across an external SMTP provider boundary.

---

## Email Search and Slack Integration

### Elasticsearch

ReachInbox indexes email records in Elasticsearch.

The search service supports filtering by:

- Search query
- Sender
- Recipient
- Email status
- Date range
- Pagination

Search access is scoped to the authenticated user's records.

MySQL remains the primary application database. Elasticsearch is a separate search index.

### Slack notifications

Users can connect a Slack workspace through Slack OAuth.

The integration supports:

- Workspace connection.
- Channel retrieval.
- Notification channel selection.
- Connection status.
- Disconnect and reconnect.
- Test notifications.
- Hourly-limit notifications.

When a sender reaches its hourly limit, the application attempts to notify the configured Slack channel.

Slack notification failures should not interrupt email processing.

---

## Database Design

ReachInbox uses MySQL with Prisma ORM.

The primary data models include:

| Model | Responsibility |
|---|---|
| `User` | User profile and account information |
| `OAuthAccount` | External OAuth account mapping |
| `AuthSession` | Authenticated session records |
| `Sender` | SMTP sender configurations |
| `EmailCampaign` | Campaign metadata and content |
| `ScheduledEmail` | Individual recipient delivery records |
| `DeliveryAttempt` | Email delivery attempt history |
| `SlackConnection` | Slack workspace and channel connection |
| `IdempotencyKey` | Campaign request deduplication |
| `SystemLock` | Distributed application lock records |

### Important email statuses

| Status | Meaning |
|---|---|
| `SCHEDULED` | Email is scheduled for future processing |
| `QUEUED` | Email is represented in the queue |
| `PROCESSING` | Worker is processing the email |
| `SENT` | SMTP provider accepted the send request |
| `FAILED` | Email processing ended in failure |
| `RETRYING` | Email is eligible for another attempt |
| `CANCELLED` | Email has been cancelled |
| `DELIVERY_UNKNOWN` | Delivery outcome is ambiguous |

Delivery attempts separately record success, failure, or unknown outcomes.

---

## Queue Monitoring

Bull Board provides visibility into BullMQ job states.

Dashboard URL:

```text
http://localhost:5000/admin/queues
```

It provides visibility into:

- Waiting jobs
- Active jobs
- Delayed jobs
- Completed jobs
- Failed jobs

The queue dashboard is useful for monitoring worker behavior, diagnosing delayed jobs, and inspecting processing failures.

**Production consideration:** The current route is protected by authentication, but it should be restricted to authorized administrators because it exposes global queue information.

---

## Testing and Build

### Backend testing

Run the backend test suite:

```bash
cd backend
npm test
```

Run tests in watch mode:

```bash
npm run test:watch
```

Run coverage:

```bash
npm run test:coverage
```

Run TypeScript validation:

```bash
npm run typecheck
```

Build the backend:

```bash
npm run build
```

Start the compiled application:

```bash
npm start
```

### Frontend build

```bash
cd frontend
npm run build
```

Run frontend linting:

```bash
npm run lint
```

Preview the production build:

```bash
npm run preview
```

---

## Security Considerations

ReachInbox applies multiple security practices:

- Google OAuth authentication.
- HTTP-only authentication cookies.
- Session revocation on logout.
- Zod-based environment and request validation.
- Helmet security middleware.
- Configured CORS policy.
- Rate limiting for API protection.
- Encrypted SMTP credential storage.
- Encrypted Slack access-token storage.
- Sensitive-field redaction in application logs.
- User-scoped email search.
- Database constraints for duplicate prevention.

### Credential handling

Never commit the following to source control:

- `.env`
- Google OAuth client secrets
- Slack OAuth secrets
- Redis passwords
- Elasticsearch API keys
- SMTP passwords
- SMTP encryption keys
- JWT secrets

Use environment variables or a secure secrets manager for deployment.

---

## Known Limitations and Trade-offs

The following limitations should be considered when evaluating or deploying the current implementation.

### 1. SMTP delivery guarantees

Exactly-once delivery cannot be guaranteed across an external SMTP provider boundary.

An ambiguous provider response may result in `DELIVERY_UNKNOWN`. This avoids unsafe automatic retries but may require manual investigation.

### 2. Redis persistence

The current Redis Cloud free-tier setup does not provide the persistence guarantees of a dedicated durable queue deployment.

MySQL records support queue reconciliation, but Redis rate-limit reservations and other temporary coordination state may be lost if Redis data is lost.

### 3. Elasticsearch synchronization

Email indexing currently uses best-effort synchronization.

If Elasticsearch is unavailable, indexed records may become stale until synchronization succeeds again. A durable outbox or reconciliation mechanism would improve eventual consistency.

### 4. Rate-limit reservation behavior

Rate-limit reservations are made before the email delivery claim. A reservation can therefore be consumed even if a later database claim does not succeed.

The minimum-delay control is based on reservation timing, not a guarantee of the exact interval between SMTP provider acceptance events.

### 5. SMTP test environment

Ethereal Email is a testing provider. It allows developers to inspect generated messages but does not deliver emails to actual recipient inboxes.

### 6. Administrative access

Bull Board currently requires authentication, but production deployment should also enforce an administrator-only authorization policy.

---

## Future Improvements

Potential improvements include:

- Durable transactional outbox for Elasticsearch synchronization.
- More comprehensive Redis persistence and recovery configuration.
- Administrator roles and permissions for operational dashboards.
- Delivery analytics and campaign reporting.
- Production SMTP provider integration.
- More extensive end-to-end testing.
- Deployment automation and centralized monitoring.
- Improved delivery reconciliation for ambiguous SMTP outcomes.

---

## License

This project was developed as a hiring assignment.

Repository access and usage are controlled by the project owner.
