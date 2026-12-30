# pstack in Antigravity

These skills and agent templates are ported from `https://github.com/ahmedbenaw/pstack` (MIT, Copyright (c) 2026 Lauren Tan; fork of `cursor/plugins/pstack`). Forty-six of the forty-seven upstream skills are included; the Cursor-only Grok Bot webhook skill (`make-bot-ui`) is omitted.

## Host tool mapping

When a pstack skill or playbook references Claude Code or Cursor names, translate them to Antigravity equivalents:

| pstack reference | Antigravity equivalent |
| :--- | :--- |
| `AskUserQuestion` / `AskQuestion` | `ask_question` |
| `Task` / `Agent` subagent dispatch | `invoke_subagent` (pass `Model: "inherit"` unless the user asks for another model) |
| `subagent_type: "poteto-agent"` | `invoke_subagent` with `TypeName: "self"` and instruction to read `.agents/plugins/pstack/agents/poteto-agent.md` and `.agents/plugins/pstack/skills/poteto-mode/SKILL.md` |
| `Comment Sicko` / `comment-sicko` | `invoke_subagent` reading `.agents/plugins/pstack/agents/comment-sicko.md` |
| `control-ui` / browser proof | Delegate to the `browser` subagent against the running Vite dev server (`npm.cmd run dev`) |
| `.claude/skills/verify-<app>/` | `.agents/skills/verify-<app>/` |
| `~/.pstack/models.md` | Canonical model config file; validate model slugs against Antigravity's `invoke_subagent` `Model` enum (`inherit`, `flash_lite`, `flash`, `pro`) rather than Cursor/Claude slugs |
| `npm` on Windows PowerShell | Use `npm.cmd` / `npx.cmd` when PowerShell blocks `npm.ps1` execution policy |
| `gh` forge commands | Run via `run_command` |

## Upstream hookify port

The four upstream `hookify/` warning templates are implemented natively in `.agents/plugins/pstack/hooks.json` with cross-platform Node.js scripts under `.agents/plugins/pstack/hooks/`:

- `pre-tool-guard.mjs` (`PreToolUse`): canonical `models.md` path check, plugin cache version-bump check, and confirmation gate for destructive git operations.
- `pre-invocation-router.mjs` (`PreInvocation`): `setup-pstack` confirmation gate, source-state vs. install-state reminder, and `/poteto-mode` start reminder.
- `stop-typecheck-gate.mjs` (`Stop`): runs `tsc --noEmit` once when `src/` TypeScript files are modified and blocks stopping on type errors (never loops when `continuationActive` is true).
