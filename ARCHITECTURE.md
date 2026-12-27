# Architecture
```mermaid
flowchart LR
  B[Browser] -- REST --> A[Express API]
  B <-- WebSocket --> A
  S[Ball simulator] --> D[(SQLite)]
  S --> A
  A <--> D
  A -- commentary, intent, moderation --> G[Groq LLM]
```
All server parts run in one Node process.

## Data model
| Table | Columns | Rule |
|---|---|---|
| users | id, email, name, hash, role | email unique |
| balls | match, seq, game, innings, over, ball, batter, non, bowler, runs, extra, wicket, legal, commentary | primary key (match, seq) |
| preds | user, match, game, innings, over, bucket, points | one per user per over |
| chat | id, match, user, name, text, at | |

Scores are derived from balls, never stored separately.

## Trade-offs
- **SQLite:** simple and durable on a persistent disk, but ties the app to one instance.
- **One process:** replay and room join cannot be interleaved with a new ball; limits scale.
- **LLM picks intent only:** answers stay grounded, but fewer questions are supported.
- **Commentary after broadcast:** the feed never waits; lines can change a moment later.
- **In-memory rate limits:** reset on restart and are not shared across instances.

## At 100,000 fans
The single process fails first. Next: Redis pub/sub, several WebSocket nodes, one simulator, Postgres.