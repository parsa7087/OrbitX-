import fs from 'node:fs';

const source = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const checks = [
  ['Exa provider is fixed server-side', /provider:\s*'exa'/.test(source)],
  ['BYOK alias is explicitly pinned to default', /byokAlias:\s*'default'/.test(source)],
  ['Gateway id remains default', /options:\s*\{\s*gateway:\s*\{\s*id:\s*'default'\s*\}\s*\}/.test(source)],
  ['Cloudflare provider error code is captured', /error\.code\s*=\s*String\(firstError\?\.code/.test(source)],
  ['Cloudflare request id is captured safely', /error\.requestId\s*=/.test(source)],
  ['BYOK payment errors are distinguished', /CLOUDFLARE_WEB_SEARCH_PROVIDER_PAYMENT/.test(source)],
  ['Missing provider credentials have a clear diagnosis', /CLOUDFLARE_WEB_SEARCH_PROVIDER_KEY_MISSING/.test(source)],
  ['Provider diagnostics are logged without raw payloads', /providerMessage:\s*providerMessage/.test(source)]
];

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
}
if (failed.length) process.exit(1);
process.stdout.write('Cloudflare Web Search BYOK regression checks passed.\n');
