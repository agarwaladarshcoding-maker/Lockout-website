# ⚔️ Lockout Platform

[![CI](https://github.com/agarwaladarshcoding-maker/Lockout-website/actions/workflows/ci.yml/badge.svg)](https://github.com/agarwaladarshcoding-maker/Lockout-website/actions/workflows/ci.yml)

Real-time **1v1 competitive programming lockout matches** on Codeforces problems.

**Live:** https://lockout-website-agarwaladarshcoding-8739s-projects.vercel.app (the free-tier backend can take a minute to wake)

**Stack:** Go (`net/http`, gorilla/websocket), PostgreSQL (pgx), Redis, Next.js. Deployed on Render and Vercel.

## Engineering notes

- **One goroutine per match room.** It owns the match state; players, claims and timers reach it over channels, so there is no lock around the state itself.
- **Backpressure.** Broadcasts never block: a client whose send buffer is full is dropped.
- **Server-side judging.** A claim is checked against the Codeforces API for both players, and the earliest Accepted submission wins the problem, whoever pressed claim first.
- **Storage.** Matches are created in a PostgreSQL transaction; sessions and pending challenges live in Redis with TTLs.
- **Kubernetes.** [`deploy/k8s`](deploy/k8s) runs the backend, PostgreSQL and Redis with readiness and liveness probes, graceful shutdown and a non-root container (tested on kind). One backend replica, because match rooms live in memory.

---

## 📌 What is Lockout?

Lockout is a fast-paced head-to-head competitive programming race:
- Two players face off with the **same set of 5 Codeforces problems** of ascending difficulty.
- Each problem can be **claimed by only one player** — the first player to achieve an **Accepted (AC)** verdict locks their opponent out of that problem.
- Points are awarded per problem solved (100, 200, 300, 400, 500).
- The player with the highest total points when the timer expires wins the match.
- If tied, a fresh **tie-breaker problem** decides the winner.

For complete rules and gameplay specifications, refer to [LOCKOUT.md](./LOCKOUT.md).

---

## 🏗️ Architecture

```
Lockout-website/
├── backend/          # Go HTTP API server (PostgreSQL + Redis)
│   ├── internal/
│   │   ├── database/ # User store (pgxpool) & session store (Redis)
│   │   ├── handlers/ # Auth, Codeforces verification & Problem Picker
│   │   └── models/   # User and game data structures
│   └── main.go       # Server entrypoint and route definitions
├── frontend/         # Next.js App Router frontend (React + Tailwind CSS)
│   ├── src/
│   │   ├── app/      # Next.js pages and layouts
│   │   ├── components/ # Dashboard, challenge builder, verification, auth
│   │   └── context/  # Global state and auth providers
├── test/             # Development & testing utilities
└── LOCKOUT.md        # Tournament and gameplay rulebook
```

---

## 🚀 Getting Started

### Prerequisites

- [Go](https://golang.org/) (v1.22+ recommended)
- [Node.js](https://nodejs.org/) (v18+ or v20+) & [npm](https://npmjs.com/)
- [PostgreSQL](https://www.postgresql.org/)
- [Redis](https://redis.io/)

---

### Backend Setup

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```

3. Ensure PostgreSQL and Redis are running locally, then update `.env` if necessary:
   ```env
   DATABASE_URL=postgres://username:password@localhost:5432/lockout?sslmode=disable
   REDIS_ADDR=localhost:6379
   PORT=:8080
   ```

4. Run the Go server:
   ```bash
   go run main.go
   ```
   The backend server runs on `http://localhost:8080`.

---

### Frontend Setup

1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) to view the application.

---

## 🛡️ Key Features

- **Fairness Filter:** Guarantees neither participant has ever submitted to any problem in the match, accounting for Div. 1/Div. 2 twins and skipping interactive problems.
- **Automated Codeforces Verification:** Verifies user handles by validating test submissions made on Codeforces.
- **Secure Authentication:** Password hashing with bcrypt, session tracking backed by Redis, and protected API endpoints.
- **Real-Time Matchmaking & Challenges:** Send and receive match challenges with custom base ratings and durations.
