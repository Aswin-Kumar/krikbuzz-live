# Krikbuzz Live

## Run (Node 22.13+)
    npm install && npm test
    ADMIN_EMAIL=admin@x.com ADMIN_PASSWORD=change-me JWT_SECRET=long-random LLM_URL=... LLM_KEY=... LLM_MODEL=... npm start

LLM_URL is a full OpenAI-compatible chat completions URL (Groq, OpenRouter, Gemini). Without a key, template commentary, keyword Q&A and a word-list filter are used.
Deploy as one always-on instance with WebSocket support and a persistent disk (set DB_PATH to a file on it).

## Assumptions
Overs are numbered from 1. Only the next unstarted over is open. "3 for the next one" means an adjacent bucket. Demo games loop; seq never resets.

## Design answers
**Missed balls:** the client sends its last seq. The server replays from SQLite and joins the socket to the room in one synchronous block, so there is no gap. The client also ignores duplicate seqs.

**No invented stats:** the LLM only chooses an intent; SQL supplies every number and code writes the answer. Unknown intents are refused. LLM commentary containing digits is discarded. (Commentary wording is still model output, so it is constrained rather than guaranteed.)

**At 100,000 fans:** one Node process breaks first: the fan-out loop, socket memory and reconnect storms share a thread with the database. LLM rate limits throttle moderation and commentary. Next steps: a single simulator publishing to Redis, many stateless WS nodes behind a load balancer, Postgres, jittered reconnects and a moderation queue.

## Not built
Redis scaling, innings summary, push, PWA, voice.
