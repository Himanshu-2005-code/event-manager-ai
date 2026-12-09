# Event Manager AI

**Three AI agents plan your event, and one of them is paid to doubt the other two.**

Enter the **event type, date, budget and number of guests**. Three Gemini-powered agents then build a **schedule**, a **budget split** and a **checklist**:

| Agent | Job |
| --- | --- |
| **Mastermind** | Breaks the event down into three tasks (schedule, budget, checklist) and assigns them with event-specific constraints. |
| **Workhorse** | Completes every assigned task in one structured answer. When work is sent back, only the flagged parts are redone. |
| **Devil's Advocate** | Checks for mistakes in two layers: hard rules in code (maths, dates, overlaps) and a model review (common sense for this event). Sends work back with exact fixes, up to 2 rounds. |

You watch the agents work live in an **agent timeline**, including every time Devil's Advocate sends work back.

- **Chosen vertical:** Event Manager AI (PromptWars × Syntax Squad challenge)
- **Live app:** https://event-manager-ai-ashy.vercel.app
- **Stack:** Next.js 16 (App Router, TypeScript), Google Gemini API (`@google/genai`), zod, Vitest. Deploys to Google Cloud Run (Dockerfile) or Vercel.

---

## How it works

```
Browser form ──POST /api/plan──► validate (zod) ─► rate limit ─► cache?
                                                        │ miss
                                                        ▼
            ┌──────────── Orchestrator (src/lib/agents/orchestrator.ts) ────────────┐
            │ 1. Mastermind  → eventProfile + 3 tasks + assumptions                  │
            │ 2. Workhorse   → schedule + budget % + checklist  (one call)           │
            │ 3. Devil's Advocate                                                    │
            │      a) rule checks in code  (src/lib/checks.ts)                       │
            │      b) model review only if the rules pass                            │
            │    issues? → send back ONLY the flagged areas → Workhorse fixes → 3    │
            │ 4. Code finalises: % → exact ₹ amounts, daysBefore → real due dates    │
            └──────────────────────────────── streams progress (NDJSON) ─────────────┘
                                                        │
Browser ◄── live agent timeline + schedule, budget table, checklist, .ics, Google Calendar links
```

### Approach and logic

1. **Each agent has one narrow job and a typed output.** Every model answer must match a zod schema (`src/lib/schema.ts`) and Gemini's JSON mode. Invalid or empty JSON moves on to the next available Gemini model (up to 4, within the time budget) and is then replaced by the rule-based step, so the app never crashes on a bad model answer.
2. **Maths is never left to the model.** Workhorse proposes budget *percentages* with a reason. Code turns them into rupees with the largest-remainder method (`src/lib/budget.ts`), so the split **always adds up to the exact budget**. Workhorse gives checklist deadlines as *days before the event*, and code turns them into real dates, so no task is ever due in the past.
3. **Devil's Advocate is strict where it matters.** Rule checks catch: percentages not adding to 100, any category over 60%, a missing or wrong-sized contingency (3–15%), no food line when there are guests, duplicate items, overlapping or reversed schedule times, a day longer than 16 hours, tasks due before today, no high-priority task, and nothing planned for the event day. Only when every rule passes does the model review common sense (for example "no cake cutting at a birthday").
4. **Sending work back is targeted.** Only the flagged areas go back to Workhorse, with the exact problems and fixes in its prompt. After 2 rounds the loop stops; any hard rule still broken is repaired by the rule-based planner, and remaining soft notes are shown to the user.
5. **Decisions depend on context.** Every prompt includes guests, budget per guest and days left. Scale (intimate → massive) changes the plan; short notice compresses the checklist; a tight budget per guest triggers a warning.

### Assumptions

- All amounts are in Indian rupees (₹), whole rupees only. Budget ₹1,000 to ₹10 crore; 1 to 10,000 guests.
- The event is a single day at one venue. Schedule times are IST, on the event date.
- The event date must be today or within the next 2 years.
- Budget percentages from the model are rescaled to 100% if they are slightly off; the contingency buffer is kept between 3% and 15%.
- If no `GEMINI_API_KEY` is set, a model is busy, or the AI work exceeds a 45-second budget, the rule-based planner finishes the plan instantly and it is labelled "rule-based backup plan". Busy (503), quota (429) or missing models automatically rotate to another available Gemini Flash model first. The app asks Gemini which models this key can use and tries a Flash-Lite model first, because it is faster and has a higher free quota.

---

## Evaluation focus areas

| Area | Where to look |
| --- | --- |
| **Problem alignment** | The 4 required inputs (event type, date, budget, guests), plus 4 optional choices with safe defaults (priority, venue, food, time of day) that reach every agent; Mastermind / Workhorse / Devil's Advocate in `src/lib/agents/`; schedule, budget split and checklist in the result; visible "sent back" loop in the timeline. A live agent board shows each agent's state, and a quality report lists every mistake Devil's Advocate caught, with the fix it asked for. |
| **Code quality** | Small single-purpose files (every component and module under ~250 lines; the result page is split into 7 section components), doc comments on every exported function, a friendly error page (`src/app/error.tsx`), zero lint warnings. Strict TypeScript (`noUncheckedIndexedAccess`), ESLint (Next.js + TypeScript rules, complexity limits), small single-purpose modules, thin API route, all prompts in one file. |
| **Security** | API key only on the server; zod validation with a strict allowlist (unknown fields rejected); custom text limited to safe characters (blocks prompt-injection payloads); user data sent to the model inside `<event_data>` delimiters and described as data; 2 KB body limit; same-origin check; per-IP rate limit; strict CSP with a per-request nonce (`src/proxy.ts`), HSTS, X-Frame-Options, nosniff, Permissions-Policy; no `dangerouslySetInnerHTML`; errors never leak stack traces; Docker image runs as non-root. Full threat table in [`SECURITY.md`](SECURITY.md). |
| **Efficiency** | 3 model calls for a clean plan (Mastermind, one Workhorse call for all areas, Devil's Advocate); rule checks run first and skip the review call when they already found problems; only flagged areas are redone; identical requests are served from an in-memory LRU cache; progress is streamed; no UI library, no images except one SVG icon. Smart suggestions and the quality report are computed in code, so they add no model calls. |
| **Testing** | 81 Vitest tests across 12 files: budget maths, every rule check, date handling, input validation and injection, the full agent loop with a fake model (send back → fix → approve, revision limit, targeted redo, failures, AI labelling), API route (streaming, 400/403/413/415/429), cache, rate limiter, calendar export, quality report, preferences and smart suggestions, connection safety (heartbeat, auto-reconnect, safe disconnect), hardening (duplicate agent areas, empty model answers, oversized bodies), and **automated accessibility tests with axe-core** (WCAG 2.1 A/AA) on the form, agent board, finished plan and error page. ~88% line coverage of `src/lib`. **GitHub Actions CI** runs typecheck, lint, tests with coverage and a production build on every push (`.github/workflows/ci.yml`). |
| **Accessibility** | Semantic landmarks and headings, skip link, every input labelled, hints linked with `aria-describedby`, live region for agent progress, `role="alert"` errors, focus moves to the result, tables with captions and scoped headers, `<meter>` for budget shares, visible focus rings, 44px targets, reduced-motion and print styles, colour is never the only signal. Checked automatically by axe-core in `tests/a11y.test.tsx`; live agent states also shown as text, not only colour; animations respect reduced motion. |

### Practical extras

- **Live agent board:** three agent cards change state as they work, with counters for agent steps, mistakes caught and send-backs.
- **Quality report:** after every plan, the same hard rules are run again in code and shown as passed checks (exact budget, safe shares, schedule order, possible deadlines), plus every mistake Devil's Advocate caught and the fix it asked for.
- **More options (optional):** priority (balanced, save money, guest experience), venue, food and time of day. They are checked by zod, passed to every agent, included in the cache key, and even the backup planner moves the schedule to the chosen time of day.
- **Smart suggestions** after every plan, such as "Get three quotes for catering, save about ₹45,000" or "Think about a weekday date". They are worked out in code from the plan and your choices, so they are instant and need no extra AI call.
- **One-click examples** (wedding, college fest, birthday) so anyone can try the app in one click.
- **Budget bar** that shows the whole split at a glance (the table keeps the same data for screen readers).
- **Add to Google Calendar** link for every schedule item.
- **Download calendar (.ics)** with every schedule item and every checklist deadline.
- **Print plan**, and a tickable checklist with a done counter.

---

## Run it locally

```bash
git clone https://github.com/Himanshu-2005-code/event-manager-ai.git
cd event-manager-ai
npm install
cp .env.example .env.local   # then add your GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

Quality checks:

```bash
npm test            # unit + integration tests
npm run lint        # ESLint
npm run typecheck   # TypeScript
npm run build       # production build
```

### Deploy to Google Cloud Run

```bash
gcloud run deploy event-manager-ai --source . --region asia-south1 \
  --allow-unauthenticated --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

The `Dockerfile` builds a small standalone Next.js server on port 8080. `/api/health` is the health check.

---

## Project structure

```
src/
  app/            page, layout, styles, error page, API routes (/api/plan, /api/health)
  components/     Planner (fetch + reconnect), EventForm, AgentBoard, PlanResult
    form/         NumberField, ExamplePicker, PreferenceFields, shared form types
    plan/         Summary, QualityReport, Suggestions, ScheduleTable, BudgetBar, BudgetTable, ChecklistView
  lib/
    agents/       prompts.ts, llm.ts (Gemini client), orchestrator.ts (the agent loop)
    schema.ts     input, preference and agent output schemas
    checks.ts     Devil's Advocate rule checks
    quality.ts    quality report shown to the user
    suggestions.ts  smart suggestions (small, separate rules)
    budget.ts     exact rupee allocation
    context.ts    dates and shared event context
    fallback.ts   rule-based planner
    cache.ts, rateLimit.ts, calendar.ts, ndjson.ts, service.ts
  proxy.ts        per-request CSP nonce
tests/            Vitest suites (logic, API, streaming, accessibility with axe-core)
.github/workflows/ci.yml   typecheck, lint, tests with coverage, build
SECURITY.md       threats and how each one is handled
PROMPTS.md        the prompts used to build this project and the agent prompts
```

Made by Himanshu, IIIT Delhi.
