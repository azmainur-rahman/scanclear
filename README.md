# ScanClear

Know what the payer will ask for before you press submit. ScanClear is a demo prior authorization copilot for MRI orders. It reads a clinic note, checks coverage and documents, explains the denial risk, drafts the payer packet and sends urgent cases to a clinician.

**Synthetic data only.** Payers, patients and payer rules are invented. No payer is connected and submission is simulated. Not medical advice.

## Run it

```bash
npm install
npm run dev
```

No key or database is needed. Without them the app uses browser storage and the built-in rules engine.

## Optional settings

| Setting | Effect |
| --- | --- |
| `ANTHROPIC_API_KEY` | Turns on the AI model for reading, advice and drafting. The checker still validates every answer. This has a cost for each call. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SCANCLEAR_DB_TOKEN` | Keeps a copy of each visitor's data in Supabase. Needs the tables and token-checked functions in the project's `scanclear_schema` migration. |

## Test it

```bash
npm test                                          # rules, checker, clocks, audit chain
npx playwright install chromium
node tests/e2e.mjs http://localhost:3000 claims   # also: routes, extra
```

## Where things are

- `lib/rules.ts`: the only rules module (rules, retrieval, risk, clocks, states, permissions)
- `lib/seed.ts`: the only seed file (14 test cases, 8 submitted requests, 3 denials)
- `lib/agents.ts` and `lib/checker.ts`: deterministic agents and the checker for AI output
- `lib/store.tsx`: state, role checks and audit entries for every action
- `app/api`: server routes for the AI model and the database copy
