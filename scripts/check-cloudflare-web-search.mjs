import fs from 'node:fs';

const source = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const checks = [
  ['Exa provider is fixed server-side', /provider:\s*'exa'/.test(source)],
  ['BYOK alias is explicitly pinned to default', /byokAlias:\s*'default'/.test(source)],
  ['Gateway id remains default', /options:\s*\{\s*gateway:\s*\{\s*id:\s*'default'\s*\}\s*\}/.test(source)],
  ['Legacy Cloudflare error envelope remains supported', /payload\?\.errors/.test(source)],
  ['New Web Search error envelope is parsed', /payload\?\.error\s*&&\s*typeof payload\.error/.test(source)],
  ['Structured error code and category are captured', /structuredError\?\.code/.test(source) && /error\.category\s*=/.test(source)],
  ['Cloudflare gateway request id is captured', /structuredError\?\.gatewayRequestId/.test(source)],
  ['Top-level successful metadata request id is supported', /payload\?\.metadata\?\.requestId/.test(source)],
  ['BYOK payment errors are distinguished', /CLOUDFLARE_WEB_SEARCH_PROVIDER_PAYMENT/.test(source)],
  ['Credential, gateway, and provider errors are distinguished', /CLOUDFLARE_WEB_SEARCH_CREDENTIAL_ERROR/.test(source) && /CLOUDFLARE_WEB_SEARCH_GATEWAY_CONFIG/.test(source) && /CLOUDFLARE_WEB_SEARCH_PROVIDER_ERROR/.test(source)],
  ['Exact missing Exa BYOK code has a dedicated branch', /providerCode === 'web_search_byok_not_configured'/.test(source)],
  ['Missing-key diagnosis runs before generic credential handling', source.indexOf("providerCode === 'web_search_byok_not_configured'") >= 0 && source.indexOf("errorCategory === 'credential'") > source.indexOf("providerCode === 'web_search_byok_not_configured'")],
  ['Exa provider authentication failures have a dedicated diagnosis before generic 5xx handling', /providerCode === 'web_search_provider_authentication_failed'/.test(source) && source.indexOf("providerCode === 'web_search_provider_authentication_failed'") < source.indexOf('if (retryable || status >= 500)')],
  ['Exa provider authentication failure has a stable public error code', /CLOUDFLARE_WEB_SEARCH_PROVIDER_AUTH/.test(source)],
  ['Retryable upstream errors are distinguished', /CLOUDFLARE_WEB_SEARCH_RETRYABLE/.test(source)],
  ['Provider diagnostics are logged without raw payloads', /providerMessage:\s*providerMessage/.test(source)]
];

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
}
if (failed.length) process.exit(1);
process.stdout.write('Cloudflare Web Search error-envelope regression checks passed.\n');
