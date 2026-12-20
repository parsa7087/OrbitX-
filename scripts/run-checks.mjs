/* Runs every ORBIT X check and prints ONE short line per check.
 * Why: raw check output is noisy in Render logs. Render marks any line containing the word "error" as an error
 * (even "PASS ... error envelope ..."), and a failed assert prints a whole source file. Here a failure is
 * shortened to the lines that matter. Exit code 1 if any check failed. */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/* One source of truth: the chain in package.json (`npm run check`), split into its `node ...` commands. */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const CHECKS = pkg.scripts.check.split('&&').map(c => c.trim().split(/\s+/).slice(1));

const MAX_LINES = 14, MAX_WIDTH = 200;
const isSourceDump = line => /^\s*['"`].*['"` ]\s*\+?,?\s*$/.test(line) || /^\s*(actual|expected):\s*['"`]/.test(line);
const summarize = text => {
  const lines = String(text).split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l && !isSourceDump(l));
  return lines.slice(0, MAX_LINES).map(l => (l.length > MAX_WIDTH ? l.slice(0, MAX_WIDTH) + '…' : l));
};
const only = process.argv.slice(2);
const label = args => args.filter(a => a !== '--check').join(' ');
let failed = 0;
const started = Date.now();
for (const args of CHECKS) {
  if (only.length && !only.some(o => label(args).includes(o))) continue;
  const t0 = Date.now();
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 180000, env: process.env });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (run.status === 0) { console.log(`ok   ${label(args)} (${secs}s)`); continue; }
  failed++;
  console.log(`FAIL ${label(args)} (${secs}s)${run.error ? ' ' + run.error.code : ''}`);
  for (const line of summarize((run.stderr || '') + '\n' + (run.stdout || ''))) console.log('     ' + line);
}
console.log(`${failed ? 'FAILED' : 'All checks passed'}: ${CHECKS.length - failed}/${CHECKS.length} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(failed ? 1 : 0);
