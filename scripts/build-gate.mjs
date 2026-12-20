/* Runs the checks during `npm install` on Render only (the build step), so a broken commit fails the BUILD
 * and the previous version stays live. The running server no longer repeats them on every start or wake-up.
 * Skipped on a developer machine; set SKIP_BUILD_CHECKS=1 to bypass in an emergency. */
import { spawnSync } from 'node:child_process';
if (!process.env.RENDER || process.env.SKIP_BUILD_CHECKS === '1') process.exit(0);
console.log('ORBIT X build gate: running checks before deploy…');
const run = spawnSync(process.execPath, ['scripts/run-checks.mjs'], { stdio: 'inherit' });
process.exit(run.status ?? 1);
