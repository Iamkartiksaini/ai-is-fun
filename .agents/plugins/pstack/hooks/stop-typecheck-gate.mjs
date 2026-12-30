import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function readPayload() {
  const raw = readFileSync(0, 'utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function allow() {
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
}

try {
  const payload = readPayload();

  if (payload?.continuationActive === true) {
    allow();
    process.exit(0);
  }
  if (payload?.terminationReason !== 'NO_TOOL_CALL' || payload?.fullyIdle === false) {
    allow();
    process.exit(0);
  }

  const cwd = payload?.cwd || process.cwd();
  const tscBin = join(cwd, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!existsSync(tscBin)) {
    allow();
    process.exit(0);
  }

  let statusOut = '';
  try {
    statusOut = execFileSync('git', ['status', '--porcelain', '--', 'src'], {
      cwd,
      encoding: 'utf8',
      timeout: 5000,
    });
  } catch {
    allow();
    process.exit(0);
  }

  const hasDirtyTs = statusOut
    .split(/\r?\n/)
    .some((line) => /\.(ts|tsx)$/i.test(line.trim()));

  if (!hasDirtyTs) {
    allow();
    process.exit(0);
  }

  try {
    execFileSync(process.execPath, [tscBin, '--noEmit'], {
      cwd,
      encoding: 'utf8',
      timeout: 18000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    allow();
  } catch (err) {
    const output = `${err?.stdout ?? ''}\n${err?.stderr ?? ''}`.trim();
    const snippet = output.slice(0, 1800);
    process.stdout.write(
      JSON.stringify({
        decision: 'continue',
        reason: `TypeScript check failed (\`tsc --noEmit\`) with uncommitted src/ changes. Fix these errors before stopping:\n\n${snippet}`,
      })
    );
  }
} catch {
  allow();
}
