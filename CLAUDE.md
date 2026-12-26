# D365 Command Toolkit

A Power Platform ToolBox (PPTB) tool that replaces the Ribbon Workbench. Plan, measurements and decisions live in the architecture concept (Claude Doc,
German): https://claude.ai/artifact/KXYPHjnY4P8joNmFxtu4sr. Read it before larger changes.

`npm run check` runs everything CI runs except `npm run audit:prod`. `DATAVERSE_URL=… npm run test:contract:live` runs the contract against a real environment.

## Layers (enforced by eslint-plugin-boundaries)

- `src/core/` pure TypeScript: XML, ribbon model, loading. No DOM, no host globals, no `fetch`. Reaches the outside only through `src/core/ports.ts`.
- `src/adapters/` port implementations. `pptb/` is the host, `fake/` an in-memory Dataverse for tests and `npm run dev`. May import `core`.
- `src/app/` framework-free stores (zustand vanilla). May import `core`.
- `src/ui/` React window, texts (`i18n/`) and look (`theme/`, the only place for colours). May import `core` and `app`, never `adapters`.
- `src/helper/` the page the tool brings into a Dev environment: opens the app without its old bar, and runs it for a trial without saving. It is built into one
  text (`virtual:helper-page`, `scripts/helperPage.ts`) and imports nothing of the tool. Raise `VERSION` in `src/core/openApp.ts` when it changes.
- `src/headless.ts` is the entry for an AI (PPTB's MCP server), declared in `pptb.config.json`. What it can do lives in `src/core/agent/`.
- `src/main.tsx` wires the adapters into the window: PPTB in the build, demo data in `npm run dev`.

## How we work

- **Test first, meaningful tests only.** Write the failing test before the code. Prefer integration tests through public entry points (`createRibbonStore`)
  against the fake, property tests where the input space is large, and the contract suite, which runs the same assertions against the fake and a live
  environment. `tests/fixtures/realApp.json` holds what the real app showed; the preview must match it. UI tests use roles and visible text (German), never
  CSS classes. No tests that restate the implementation or mock internals. Every new Web API query gets a contract assertion.
- **KISS and clean code.** Nothing "for later". Code, comments and docs are English; UI texts come in German and English.
- Larger changes are planned in the concept first, UI changes as mockups. Every PR is reviewed by a fresh `code-reviewer` agent, which only reports.
- **A PR that changes something the user sees in `npm run dev`, texts and errors included, is tried by a fresh `average-user` agent before the
  `code-reviewer`.** It runs in cloud sessions only: open its window with `node .claude/average-user/window.cjs <url>` in the background, then give it the
  goal of the PR in everyday words, without naming a button or a way. Fix a `BLOCKS` the PR caused and try again, at most three runs per PR. If the third
  still has one, the owner decides. A `BLOCKS` that was there before the PR does not hold up the merge: tell the owner. The PR description names the result.
- Checks run in the cloud and never take over the owner's screen.

## Rules that must not be broken

- **A corrupt ribbon is never published.** Dataverse accepts most broken ribbons without an error, so the tool must check everything itself. A part the tool
  cannot read or does not know is an error, never something to leave out: whatever is missing from an import is deleted.
- **"Published" means proven:** the change was found in the environment, the solution and the data of the app.
- No query may keep the user waiting longer than 30 seconds, and only what the user looks at is loaded.
- An AI may propose changes to the draft. Only the user publishes or rolls back.
- Modern commands (`appactions`) are parts of the same draft, marked with `modern`. They go out as changes of rows in one transaction, never in the import:
  all of them arrive or none. A classic command never gets a rule of a modern one, nor the other way round.
- No solution exports.
- `GetClientMetadata` is undocumented. Nothing but the bar and the proof that a change reached the app may depend on it.
- Command Bar Studio is AGPL: never copy code from it.
- Security: no backend, no telemetry, no external endpoints. The tool never reads, logs or stores tokens. The only exception is the live contract test, which is
  never shipped and keeps its refresh token in the temp folder.
