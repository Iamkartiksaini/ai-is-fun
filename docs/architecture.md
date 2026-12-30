# Dream Architecture & Development Direction

This document records the current repository shape, architectural boundaries, and incremental direction for extending Dream (`React 19` + `TypeScript` + `Vite 8` + `Three.js 0.188`).

## Current Module Layout

| Path | Lines (approx.) | Responsibility |
| :--- | ---: | :--- |
| `src/App.tsx` | 168 | Mounts `GalaxySnakeEngine`, owns React UI state (`HudSnapshot`, toasts, flashes), wires callbacks to `Hud` and `Overlay`. |
| `src/components/Hud.tsx` | 319 | Active gameplay HUD (score, combo, boost, cores, banner, toasts, mouse emote bubble). |
| `src/components/Overlay.tsx` | 213 | Menu, pause, and game-over screens plus settings toggles (mute, invert pitch, pointer mode, turn sensitivity). |
| `src/components/FlightControls.tsx` | 121 | On-screen touch/click flight controls forwarding virtual input to the engine. |
| `src/components/Radar.tsx` | 77 | 2D radar projection reading normalized `RadarBlip[]` from `HudSnapshot`. |
| `src/index.css` | 1,172 | Global styling, HUD layout, and visual effects. |
| `src/game/types.ts` | 131 | Shared domain types (`GamePhase`, `WorldMode`, `PowerupKind`, `GalaxyTheme`, `HudSnapshot`). |
| `src/game/galaxies.ts` | 385 | Theme registries (`GALAXY_THEMES`, `JUNGLE_THEMES`) and lookup helpers (`getWorldTheme`, `getGalaxyTheme`). |
| `src/game/textures.ts` | 756 | Procedural `CanvasTexture` generators (star/flare sprites, nebulae, planets, rings, scales, eyes, fur, bark, moss, stone, water, sun rays). |
| `src/game/audio.ts` | 402 | Procedural Web Audio synthesizer (`SpaceAudio`). |
| `src/game/worldBuilders.ts` | 2,459 | Space-mode Three.js scene/entity builders plus shared serpent head/body, asteroids, mines, rockets, and portal builders. |
| `src/game/jungleBuilders.ts` | 1,118 | Jungle-mode Three.js builders (sky dome, floor/river, canopy, god rays, fireflies, animated critters, orchid core, temple portal, jungle obstacles/powerups). |
| `src/game/engine.ts` | 2,608 | `GalaxySnakeEngine`: scene lifecycle, fixed/clamped update loop, steering/physics, collisions, world transitions, HUD snapshot emission. |

## Boundary Contract

```text
User Input (keyboard / pointer / FlightControls)
        │
        ▼
GalaxySnakeEngine (src/game/engine.ts)
  ├── Theme data     ◄── src/game/galaxies.ts
  ├── Textures       ◄── src/game/textures.ts
  ├── Scene builders ◄── src/game/worldBuilders.ts | src/game/jungleBuilders.ts
  └── Audio          ◄── src/game/audio.ts
        │
        │  throttled HudSnapshot + onToast + onFlash
        ▼
App.tsx ──► Hud.tsx / Overlay.tsx / Radar.tsx / FlightControls.tsx
```

Rules enforcing this boundary:

1. **One-way data flow.** Components never mutate Three.js objects directly. They invoke explicit engine methods (`startNewRun`, `pause`, `resume`, `returnToMenu`, `setVirtualInput`, `toggleMute`, `togglePointerMode`, `toggleInvertPitch`, `setTurnSensitivity`, `triggerMouseEmote`).
2. **Typed snapshot contract.** Every UI-visible field belongs in `HudSnapshot` in `src/game/types.ts`. When adding a required field to `HudSnapshot`, update `INITIAL_HUD` in `src/App.tsx` in the same change.
3. **Pure domain config.** New themes, speeds, counts, and palette values belong in `src/game/galaxies.ts`, not hardcoded inside builders or `engine.ts`.

## World-Mode Expansion Direction

Dream now supports multiple `WorldMode` values (`'space' | 'jungle'`). To keep new biomes clean without duplicating loop logic:

1. **World builder adapter.** Define a typed interface for per-world scene handles (sky, environment, hazards, collectibles, powerups, portal, `update(dt, t)`, `dispose()`) rather than branching `if (worldMode === 'jungle')` throughout `engine.ts`.
2. **Per-biome builder files.** Keep each biome in its own module under `src/game/worlds/` (starting with migrating `jungleBuilders.ts` and splitting space-only builders from `worldBuilders.ts` only when actively refactoring). Shared serpent geometry belongs in `src/game/entities/`.
3. **Single disposal path.** Calling `dispose()` on the active world handle should release every geometry, material, and texture created for that world. Shared persistent assets (such as the serpent or reusable sprite textures) must have a separate owner so world switches do not dispose live textures.

## Incremental Refactoring Priorities

Do not rewrite `engine.ts` or `worldBuilders.ts` speculatively. Follow `principle-sequence-verifiable-units` and `principle-subtract-before-you-add` — extract only when a feature or bug touches the seam:

1. **Split `worldBuilders.ts`** when adding another biome or changing serpent visuals:
   - `src/game/entities/serpent.ts` (head, body, scales)
   - `src/game/worlds/space.ts` (sky dome, spiral galaxy, starfield, nebulae, planets, asteroids, mines, rockets, portal)
   - `src/game/worlds/jungle.ts` (moved from `jungleBuilders.ts`)
2. **Slim `engine.ts`** along natural state boundaries:
   - `src/game/input.ts` (keyboard, pointer, virtual input aggregation)
   - `src/game/collisions.ts` (spatial checks and pickup/hazard resolution)
   - `src/game/hudProjection.ts` (radar blips, waypoint screen projection, snapshot assembly)
3. **Keep `tsconfig.json` strict.** Avoid loosening compiler flags; verify every extraction with `npm.cmd run typecheck` and `npm.cmd run build`.
4. **Verification harness.** When ready for repeatable visual/gameplay proofs, run `/create-verification-skill` to generate `.agents/skills/verify-dream/` driving the Vite dev server in the browser.

## Jungle Environment Redesign Decisions (Locked)

Target feel: expansive, atmospheric tropical Everglades / rainforest with rich environmental storytelling (favoring vast varied environments and cohesive lighting over high-poly micro-detail).

1. **Scale.** Playable jungle radius expands from `162` to `380` (space stays `162`). Terrain plane expands to `1800×1800`, sky dome to `1300`, camera far plane to `2400`. Dense instanced outer forest fades into misty layered mountain ridges.
2. **Four connected zones** around a wider meandering river:
   - **Cypress / Mangrove Swamp** — flooded shallow pools, flared buttress trunks, hanging Spanish moss curtains, sawgrass/reeds, wet muddy banks.
   - **Kapok Canopy Grove** — towering emergent trunks, layered alpha-cutout leaf-card crowns, hanging lianas, diagonal golden god rays.
   - **Open Sunlit River Delta** — wide reflective river, sandbars, shoreline foam, lily pads, drifting low-lying mist.
   - **Overgrown Cliff / Temple Ridge** — elevated mossy rock outcrops, stepped stone temple with stairs/archways/vines, distant cliff waterfall with mist plume.
3. **Foliage & rendering technique.** Procedural alpha-cutout leaf/frond/reed/moss `CanvasTexture`s (`alphaTest: 0.45`, `DoubleSide`) rendered via `InstancedMesh` with gentle vertex wind sway. No external GLTF downloads.
4. **Lighting, water & ground PBR.**
   - `PCFSoftShadowMap` enabled with directional sun shadows tuned around the player/active clearing.
   - `HemisphereLight` (warm humid sky vs. mossy ground bounce) + directional sun + layered `FogExp2` haze + low-lying volumetric mist planes.
   - Vertex-color splatted terrain (wet mud near river, silt on sandbars, moss/leaf-litter on hills, rock on cliffs).
   - Custom river shader with ripples, Fresnel sky tint, shoreline foam, and subtle caustics.
5. **Gameplay & movement.** Keep grounded slithering across undulating terrain and riverbanks. Scale jungle pacing for the ~5.5× area: ~2× boulders/logs and spore pods, 14 active orchids across radius `240`, extended radar/waypoint range, and slightly faster jungle base speeds (`~32 u/s` start).
6. **Module layout.** Split new jungle systems cleanly instead of growing `jungleBuilders.ts`:
   - `src/game/jungleTextures.ts` — alpha-cutout leaf/frond/reed/moss textures & mist sprites.
   - `src/game/jungleWater.ts` — custom river, waterfall, and mist shaders.
   - `src/game/jungleFoliage.ts` — zone-aware `InstancedMesh` trees, palms, ferns, reeds, moss, and wind sway.
   - `src/game/jungleBuilders.ts` — authoritative heightfield/zone functions, terrain splatting, landmarks, critters, pickups, and portal.

## pstack Integration Layout

```text
AGENTS.md                                  # Always-on Dream rules, workflow routing, verification gate
docs/architecture.md                       # This structure & refactoring direction
.agents/plugins/pstack/
  ├── plugin.json                          # Native Antigravity plugin manifest
  ├── LICENSE                              # Upstream MIT license (Lauren Tan)
  ├── hooks.json                           # Antigravity lifecycle hooks config
  ├── hooks/
  │   ├── pre-tool-guard.mjs               # PreToolUse: config path, plugin cache, destructive git gates
  │   ├── pre-invocation-router.mjs        # PreInvocation: setup-pstack, poteto-mode, source-state reminders
  │   └── stop-typecheck-gate.mjs          # Stop: tsc --noEmit gate on dirty src/ TS files
  ├── rules/AGENTS.md                      # Antigravity tool-mapping adapter for pstack skills
  ├── agents/
  │   ├── poteto-agent.md                  # Subagent template for poteto-mode
  │   └── comment-sicko.md                 # Subagent template for comment cleanup
  └── skills/                              # 46 adapted skills (23 principles + 23 workflows)
```

To temporarily disable the bundled `pstack` plugin without deleting it, set `"plugins": { "pstack": { "enabled": false } }` in Antigravity `config.json`.
