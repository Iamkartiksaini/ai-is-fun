import { readFileSync } from 'node:fs';

function readPayload() {
  const raw = readFileSync(0, 'utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

try {
  const payload = readPayload();
  const userInput = String(payload?.lastUserInput ?? '');
  const invocationNum = Number(payload?.invocationNum ?? 0);
  const messages = [];

  if (/\/?setup-pstack\b/i.test(userInput) && invocationNum === 0) {
    messages.push(
      'pstack setup confirmation gate: show every role with its current and proposed model and ask the user via ask_question before writing ~/.pstack/models.md. Only accept valid host model slugs (inherit, flash_lite, flash, pro in Antigravity).'
    );
  }

  if (/\/?poteto-mode\b/i.test(userInput) && invocationNum === 0) {
    messages.push(
      'pstack poteto-mode active: read .agents/plugins/pstack/skills/poteto-mode/SKILL.md in full, match a playbook, read each leaf principle-* skill you apply, and cite applied principles in your final reply.'
    );
  }

  if (/nativization-map\.md|serverInfo\.version|source-state/i.test(userInput) && invocationNum === 0) {
    messages.push(
      'pstack source-state reminder: reading a manifest from GitHub proves published state only, not installed host state. Inspect the actual installed artifact on each host.'
    );
  }

  if (messages.length === 0) {
    process.stdout.write('{}');
  } else {
    process.stdout.write(
      JSON.stringify({
        injectSteps: messages.map((text) => ({
          systemMessage: { systemMessage: text },
        })),
        terminationBehavior: '',
      })
    );
  }
} catch {
  process.stdout.write('{}');
}
