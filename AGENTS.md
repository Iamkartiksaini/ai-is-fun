# Dream — Engineering Rules & pstack Workflow

React 19 + TypeScript + Vite + Three.js 3D flight/serpent game with two world modes (`space` and `jungle`). This repo bundles `pstack` skills, agent templates, and Antigravity lifecycle hooks under `.agents/plugins/pstack/`. Full module layout and refactoring direction live in [docs/architecture.md](docs/architecture.md).

## Commands

On Windows PowerShell, use `npm.cmd` (execution policy blocks `npm.ps1`):

- `npm.cmd run dev` — Vite dev server on port 5173
- `npm.cmd run typecheck` — `tsc --noEmit`
- `npm.cmd run build` — `tsc --noEmit && vite build`
- `npm.cmd run preview` — serve built `dist/`

## Development Structure Rules

- **Boundary separation.** `src/game/` owns Three.js scene state, physics/flight simulation, procedural textures, and Web Audio. `src/App.tsx` and `src/components/` are thin presentation layers driven solely by `HudSnapshot` and engine method callbacks. Never import `three` into React components.
- **Model the domain.** Define state transitions and variants as discriminated unions or typed tables in `src/game/types.ts` and `src/game/galaxies.ts` (`WorldMode`, `GamePhase`, `PowerupKind`, `GalaxyTheme`). Do not scatter mode-specific `if/else` strings across unrelated modules.
- **Keep builders modular.** `src/game/engine.ts` (~2,600 lines) and `src/game/worldBuilders.ts` (~2,460 lines) are already large. Put new world/biome geometry in dedicated modules (following `src/game/jungleBuilders.ts`), and extract cohesive subsystems from `engine.ts` instead of growing it further.
- **Resource disposal.** Every Three.js builder returning geometry, materials, or textures must expose a `dispose()` method (or be attached to a group disposed recursively on world switch and engine unmount). Keep procedural `CanvasTexture` generators in `src/game/textures.ts`.
- **Hot-loop discipline.** Inside the `requestAnimationFrame` update loop, reuse module/instance scratch `THREE.Vector3`, `THREE.Quaternion`, and `THREE.Matrix4` objects. Avoid object spread allocations and React `setState` calls every frame; throttle `HudSnapshot` updates.
- **Audio isolation.** Route all Web Audio synthesis and mute state through `SpaceAudio` in `src/game/audio.ts`.

## Code & TypeScript Discipline

Apply the bundled `typescript-best-practices` skill whenever reading or editing `.ts`/`.tsx` files:

- Prefer discriminated unions, literal types, and `satisfies` over `as` casts and optional-field bags.
- Use `unknown` over `any` at external boundaries (`localStorage`, DOM events).
- Exhaustive `switch` checks with `const _exhaustive: never = x;` for `GamePhase`, `WorldMode`, and `PowerupKind` (`noFallthroughCasesInSwitch` is enabled in `tsconfig.json`).
- Keep object arguments for multi-parameter helpers, except on per-frame hot paths where positional arguments avoid allocation.
- Keep comments strictly for non-obvious *why* (external Three.js/WebGL/Web Audio quirks or math invariants). Never add phase-narrating or banner comments.
- Strip unrelated edits, dead compatibility paths, and speculative guards before finishing (`principle-subtract-before-you-add`).

## pstack Workflow Routing

Load the matching skill under `.agents/plugins/pstack/skills/` when the task fits:

| Task | Skill |
| :--- | :--- |
| Full pstack rigor across a multi-step task | `poteto-mode` (picks a playbook and tracks applied principles) |
| Understand code before changing it | `how` (behavior/ownership) or `why` (design rationale) |
| Changes crossing function/module boundaries | `architect` (sketch types and module structure before coding) |
| Competing design/code approaches | `arena` (parallel candidates, base selection, grafting) |
| Parallel exploration or coverage matrix | `swarm` |
| Stress-test a risky or contested design | `interrogate` |
| Find regressions beyond the diff | `blast-radius` |
| Large or cross-cutting effort | `figure-it-out` |
| Clean comments before review | `no-comments` (Comment Sicko template) |
| Tighten docs, PR bodies, and replies | `unslop` and `technical-writing` |
| Build a scripted app-verification harness | `create-verification-skill` (outputs `.agents/skills/verify-dream/`) |
| Post-session reflection on friction | `reflect` |

Key principles to name when they shape a decision (read the leaf `principle-*/SKILL.md` first): `principle-model-the-domain`, `principle-boundary-discipline`, `principle-type-system-discipline`, `principle-subtract-before-you-add`, `principle-minimize-reader-load`, `principle-sequence-verifiable-units`, `principle-prove-it-works`, `principle-fix-root-causes`.

## Autonomy & Verification Gate

- Proceed without asking on reversible local edits. Pause and confirm before destructive git operations (`push --force`, `reset --hard`, `clean -f`, `branch -D`) or deleting user work.
- Verify against the real artifact before declaring done (`principle-prove-it-works`):
  1. Run `npm.cmd run typecheck` (also enforced on `Stop` by `.agents/plugins/pstack/hooks/stop-typecheck-gate.mjs` when `src/` TS files change).
  2. Run `npm.cmd run build` for changes affecting bundling, assets, or Vite config.
  3. For visual, rendering, control, or HUD changes, run the dev server and verify live in the browser subagent rather than trusting compilation alone.
- Reply style: short declarative sentences, evidence attached to every claim (measured, inferred, or guess), no fabricated links, and frame impact for the player and the next maintainer.
