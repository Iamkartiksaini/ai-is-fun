import { readFileSync } from 'node:fs';

function readPayload() {
  const raw = readFileSync(0, 'utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function allow() {
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
}

function ask(reason) {
  process.stdout.write(JSON.stringify({ decision: 'ask', reason }));
}

try {
  const payload = readPayload();
  const toolName = payload?.toolCall?.name ?? '';
  const args = payload?.toolCall?.args ?? {};

  const targetText =
    toolName === 'run_command'
      ? String(args.CommandLine ?? '')
      : `${String(args.Path ?? '')}\n${String(args.Content ?? args.Replacement ?? '')}`;

  if (toolName === 'write_file' || toolName === 'edit_file') {
    const filePath = String(args.Path ?? '').replace(/\\/g, '/');
    if (/\.pstack\/models\.md$|pstack-models\.mdc$/i.test(filePath)) {
      ask(
        'pstack canonical path check: ~/.pstack/models.md is canonical. Write canonical first, diff any fallback, and only use valid Antigravity Model values (inherit, flash_lite, flash, pro).'
      );
      process.exit(0);
    }
    if (/nativization-map\.md$/i.test(filePath)) {
      ask(
        'pstack source-state check: verify the actual installed artifact on each host before updating status rows; published source state is not install state.'
      );
      process.exit(0);
    }
    allow();
    process.exit(0);
  }

  if (toolName === 'run_command') {
    const cmd = targetText;

    if (/(>|>>|tee|cp|mv|copy-item|move-item|set-content|out-file|sed\s+-i)[^\n]*(\.pstack[\\/]models\.md|pstack-models\.mdc)/i.test(cmd)) {
      ask(
        'pstack canonical path check: writing pstack model config. Write ~/.pstack/models.md first, verify by reading it back, and validate model slugs against this host.'
      );
      process.exit(0);
    }

    if (/(claude|codex|agy)\s+plugin[^\n]*(update|upgrade)|git\s+push[^\n]*pstack/i.test(cmd)) {
      ask(
        'pstack plugin cache check: version-keyed caches ignore content-only pushes. Confirm the cache directory actually updated after pushing or upgrading.'
      );
      process.exit(0);
    }

    if (/git\s+(push\s+[^\n]*(--force|-f)\b|reset\s+--hard\b|clean\s+[^\n]*-f|branch\s+-D\b)/i.test(cmd)) {
      ask(
        'pstack autonomy gate: irreversible git command detected. Confirm with the user before rewriting history or deleting untracked files.'
      );
      process.exit(0);
    }
  }

  allow();
} catch {
  allow();
}
