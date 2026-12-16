# Playwright E2E Test Suite

Playwright end-to-end test suite powered by AI agents for automated test planning, generation, and healing.

## Stack

- [Playwright](https://playwright.dev/) — E2E testing framework
- [Claude Code](https://claude.ai/code) — AI agents for test lifecycle automation

## AI Agents

| Agent | Role |
|---|---|
| `playwright-test-planner` | Explores the app and writes `specs/test.plan.md` |
| `playwright-test-generator` | Reads the plan, replays steps in a real browser, writes `.spec.ts` files |
| `playwright-test-healer` | Runs failing tests, debugs and fixes selectors/assertions |
| `playwright-test-judge` | LLM-as-judge: scores each generated or healed spec against the test plan and blocks changes that weaken it |

## Test quality gate (LLM-as-judge)

A self-healing agent can make a red test green by asserting less. Two checks stop that:

1. **Judge in the agent loop**: the generator and the healer hand every spec they write or fix to
   `playwright-test-judge`, which scores it 0-2 on five criteria (plan coverage, assertion integrity,
   selector robustness, skip justification, conventions). A change is kept only if it scores 8/10 or more
   with full marks on assertion integrity; otherwise the agent retries (2 rounds max) or reports why.
2. **CI on every pull request** (`.github/workflows/test-quality-gate.yml`):
   - `npm run guard`: deterministic diff check that fails when a spec loses `expect(` calls or gains a
     `test.fixme`/`test.skip` without an explaining comment.
   - `npm run judge`: the same rubric run with the Claude API on each changed spec, with structured JSON
     output and the pass/fail rule applied in code. Writes `judge-report.json`. Needs the
     `ANTHROPIC_API_KEY` repository secret and skips cleanly without it.

## Setup

```bash
npm install
npx playwright install
```

Copy and fill in the config files:

```bash
cp .env.example .env
cp specs/fixtures/test-data.example.json specs/fixtures/test-data.json
```

## Commands

```bash
npm test              # run all tests
npm run test:headed   # run with visible browser
npm run test:ui       # open Playwright UI
npm run test:debug    # debug mode
npm run report        # open HTML report
```

## Structure

```
specs/
├── fixtures/         # test data (test-data.json is git-ignored)
├── helpers/          # shared helpers (navigateToApp)
├── pages/            # Page Objects extending BasePage
└── *.spec.ts         # test files
```
