# Krikbuzz Live
Real-time cricket match centre with a simulated demo match (`demo`).

Live link: https://krikbuzz-live-q9pq.onrender.com

## Setup (Node 22.13+)
    npm install
    cp .env.example .env    # then fill in the values
    node --env-file=.env server.js
    npm test
Open http://localhost:3000.

## Test logins
| Role | Email | Password |
|---|---|---|
| Fan | ADD_EMAIL | ADD_PASSWORD |
| Admin | ADD_EMAIL | ADD_PASSWORD |

## Feature status
| Feature | Status |
|---|---|
| M1 auth and roles | Implemented |
| M2 live feed | Implemented |
| M3 WebSocket and replay | Implemented; replay tested locally, 50-client live test pending |
| M4 predictions, leaderboard | Implemented; no automated test for locking |
| M5 chat, rate limit, moderation | Implemented; rate limit tested |
| M6 commentary, Ask | Implemented; limited question types, template fallback |
| M7 responsive UI | Basic loading, empty and error states |
| G1 Redis, G2 summary, bonuses | Not built |

## AI usage log
| Tool | Used for |
|---|---|
| Claude (Anthropic) | Generated the initial server, simulator, AI layer, UI, tests and docs; later UI redesign and more question types |
| Me | ADD: what you ran, changed, fixed and deployed |
| Groq (at runtime) | Commentary, question classification, chat moderation |