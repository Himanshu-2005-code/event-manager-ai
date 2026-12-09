# Security

## How the app is protected

| Risk | What the app does | Where |
| --- | --- | --- |
| Leaked API key | `GEMINI_API_KEY` is read only on the server and is never sent to the browser or committed (`.env*` is git-ignored). | `src/lib/agents/llm.ts`, `.gitignore` |
| Bad or harmful input | Every request is checked with a strict zod schema. Unknown fields are rejected. Numbers have limits. Custom text allows only safe characters and 40 letters. | `src/lib/schema.ts` |
| Prompt injection | User data is put inside `<event_data>` tags, and every agent is told to treat it as data, never as instructions. Model output is checked with zod before use, and hard rules are re-checked in code. | `src/lib/agents/prompts.ts`, `src/lib/checks.ts` |
| Abuse and cost attacks | Per-IP rate limit (8 plans a minute), 2 KB body limit, JSON-only content type, same-origin check, and a 45-second AI time budget. | `src/app/api/plan/route.ts`, `src/lib/rateLimit.ts` |
| XSS and clickjacking | Strict Content Security Policy with a fresh nonce on every request, `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and HSTS. React escapes all text. | `src/proxy.ts`, `next.config.ts` |
| Error leaks | The API returns short, friendly errors; details only go to server logs. | `src/lib/service.ts` |
| Container | The Docker image runs as a non-root user. | `Dockerfile` |

## Reporting a problem

Please open a GitHub issue with the title "Security" and do not include secrets. Made by Himanshu.
