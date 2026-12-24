# D365 Command Toolkit

A Power Platform ToolBox (PPTB) tool that replaces the Ribbon Workbench. Plan, measurements and decisions live in the architecture concept (Claude Doc,
German): https://claude.ai/artifact/KXYPHjnY4P8joNmFxtu4sr. Read it before larger changes.

`npm run check` runs everything CI runs except `npm run audit:prod`. `DATAVERSE_URL=… npm run test:contract:live` runs the contract against a real environment.

## Layers (enforced by eslint-plugin-boundaries)

- `src/core/` pure TypeScript: XML, ribbon model, loading. No DOM, no host globals, no `fetch`. Reaches the outside only through `src/core/ports.ts`.
- `src/adapters/` port implementations. `fake/` is an in-memory Dataverse for tests. May import `core`.
- `src/app/` framework-free stores (zustand vanilla). May import `core`.

## How we work

- **Test first, meaningful tests only.** Write the failing test before the code. Prefer integration tests through public entry points (`createRibbonStore`)
  against the fake, property tests where the input space is large, and the contract suite, which runs the same assertions against the fake and a live
  environment. No tests that restate the implementation or mock internals. Every new Web API query gets a contract assertion.
- **KISS and clean code.** Nothing "for later". Code, comments and docs are English; UI texts come in German and English.
- Larger changes are planned in the concept first, UI changes as mockups. Every PR is reviewed by a fresh `code-reviewer` agent, which only reports.
- Checks run in the cloud and never take over the owner's screen.

## Rules that must not be broken

- **A corrupt ribbon is never published.** Dataverse accepts most broken ribbons without an error, so the tool must check everything itself. A part the tool
  cannot read or does not know is an error, never something to leave out: whatever is missing from an import is deleted.
- **"Published" means proven:** the change was found in the environment, the solution and the data of the app.
- No query may keep the user waiting longer than 30 seconds, and only what the user looks at is loaded.
- An AI may propose changes to the draft. Only the user publishes or rolls back.
- No solution exports.
- `GetClientMetadata` is undocumented. Nothing but the bar and the proof that a change reached the app may depend on it.
- Command Bar Studio is AGPL: never copy code from it.
- Security: no backend, no telemetry, no external endpoints. The tool never reads, logs or stores tokens. The only exception is the live contract test, which is
  never shipped and keeps its refresh token in the temp folder.
