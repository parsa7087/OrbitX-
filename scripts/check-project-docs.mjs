import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const requiredPaths = [
  'README.md',
  'docs/MAP.md',
  'docs/DEVELOPMENT.md',
  'server.js',
  'src/pages.js',
  'src/memory.js',
  'src/voice-router.cjs',
  'public/orbitx-conversation-mode.js',
  'client/parts/v1495/part-070.txt',
  'scripts/run-checks.mjs',
  'scripts/build-gate.mjs',
  '.github/workflows/orbitx-server-syntax.yml',
  '.github/workflows/codeql.yml',
];
for (const path of requiredPaths) {
  check(existsSync(resolve(root, path)), 'Required project path is missing: ' + path);
}

const readme = read('README.md');
const map = read('docs/MAP.md');
const development = read('docs/DEVELOPMENT.md');
const packageJson = JSON.parse(read('package.json'));
const workflow = read('.github/workflows/orbitx-server-syntax.yml');
const codeql = read('.github/workflows/codeql.yml');

check(readme.includes('docs/MAP.md'), 'README must link to docs/MAP.md');
check(readme.includes('docs/DEVELOPMENT.md'), 'README must link to docs/DEVELOPMENT.md');
check(map.includes('DEVELOPMENT.md'), 'Project map must link to the developer guide');
check(
  map.includes('find server.js src public scripts') && map.includes('grep -ohE'),
  'Project map must scan environment references recursively across root and module folders',
);
check(
  packageJson.scripts?.check?.includes('node scripts/check-project-docs.mjs'),
  'npm run check must include the project documentation check',
);
check(
  /^\s+- README\.md\s*$/m.test(workflow) && /^\s+- docs\/\*\*\s*$/m.test(workflow) &&
    /^\s+- \.github\/workflows\/\*\*\s*$/m.test(workflow),
  'GitHub Actions path filters must run for README, docs, and all workflow changes',
);
check(
  codeql.includes('github/codeql-action/init@v4') &&
    codeql.includes('github/codeql-action/analyze@v4'),
  'CodeQL workflow must initialize and upload an analysis with the supported v4 actions',
);
check(
  codeql.includes('security-events: write') &&
    codeql.includes('javascript-typescript') &&
    codeql.includes('language: actions'),
  'CodeQL workflow must have upload permission and analyze application and workflow code',
);
check(
  development.includes('npm ci') &&
    development.includes('npm run check') &&
    development.includes('orbitx-math-render-v1347'),
  'Developer guide must document setup, checks, and the production base branch',
);

if (failures.length) {
  console.error('FAIL project documentation (' + failures.length + ' issue(s))');
  for (const failure of failures) console.error(' - ' + failure);
  process.exit(1);
}
console.log('PASS project documentation (' + (requiredPaths.length + 10) + ' assertions)');
