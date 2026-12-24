import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { normalizeCspReportBatch } from '../src/csp-reporting.js';

const modern = normalizeCspReportBatch([
  {
    age: 12,
    type: 'csp-violation',
    url: 'https://orbit-x-ai.onrender.com/ORBIT_X_v1495.html?private=page',
    user_agent: 'must-not-be-retained',
    body: {
      effectiveDirective: 'script-src-elem',
      blockedURL: 'https://tracker.invalid/assets/payload.js?token=secret',
      documentURL: 'https://orbit-x-ai.onrender.com/ORBIT_X_v1495.html?user=private',
      disposition: 'report',
      statusCode: 200,
      lineNumber: 42,
      columnNumber: 9,
      originalPolicy: 'must-not-be-retained',
      sample: 'must-not-be-retained',
      referrer: 'https://referrer.invalid/private'
    }
  }
]);
assert.deepEqual(modern, [{
  directive: 'script-src-elem',
  disposition: 'report',
  blockedOrigin: 'https://tracker.invalid',
  documentOrigin: 'https://orbit-x-ai.onrender.com',
  statusCode: 200,
  lineNumber: 42,
  columnNumber: 9
}]);
assert.doesNotMatch(JSON.stringify(modern), /secret|private|must-not-be-retained|payload.js/);

const legacy = normalizeCspReportBatch({
  'csp-report': {
    'effective-directive': 'img-src',
    'blocked-uri': 'https://images.invalid/private/avatar.png?session=secret',
    'document-uri': 'https://orbit-x-ai.onrender.com/private/page?token=secret',
    disposition: 'report',
    'status-code': 200,
    'line-number': 23,
    'column-number': 4,
    'original-policy': 'must-not-be-retained'
  }
});
assert.deepEqual(legacy, [{
  directive: 'img-src',
  disposition: 'report',
  blockedOrigin: 'https://images.invalid',
  documentOrigin: 'https://orbit-x-ai.onrender.com',
  statusCode: 200,
  lineNumber: 23,
  columnNumber: 4
}]);
assert.doesNotMatch(JSON.stringify(legacy), /secret|private|avatar.png|must-not-be-retained/);

const special = normalizeCspReportBatch({
  body: {
    violatedDirective: 'script-src',
    blockedURL: 'inline',
    documentURL: 'https://orbit-x-ai.onrender.com/secret'
  }
});
assert.equal(special[0].blockedOrigin, 'inline');
assert.equal(special[0].documentOrigin, 'https://orbit-x-ai.onrender.com');

assert.equal(normalizeCspReportBatch({ body: { blockedURL: 'https://evil.invalid/x' } }).length, 0,
  'reports without a CSP directive must be ignored');
assert.equal(normalizeCspReportBatch(Array.from({ length: 20 }, () => ({
  body: { effectiveDirective: 'img-src', blockedURL: 'https://evil.invalid/x' }
}))).length, 12, 'report batches must be capped');
assert.equal(normalizeCspReportBatch({
  body: { effectiveDirective: 'invalid directive with spaces', blockedURL: 'https://evil.invalid/x' }
}).length, 0, 'reports with malformed directive strings must be discarded');

const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
assert.ok(server.includes('contentSecurityPolicy: {'));
assert.ok(server.includes('useDefaults: false'));
assert.ok(server.includes('directives: CSP_REPORT_ONLY_DIRECTIVES'));
assert.ok(server.includes('reportOnly: true'));
assert.ok(server.includes("'report-to': ['csp']"));
assert.ok(server.includes("'report-uri': [CSP_REPORT_PATH]"));
assert.ok(server.includes("const cspReportJsonParser = express.json({\n  limit: '256kb'"),
  'CSP reports must accept large initial batches while retaining a finite payload ceiling');
assert.ok(!server.includes('contentSecurityPolicy: false'));
assert.ok(server.includes("res.removeHeader('Content-Security-Policy-Report-Only')"),
  'the report-only policy must remain limited to HTML navigations');
assert.ok(server.includes("res.set('Reporting-Endpoints'"),
  'HTML navigation responses must keep the CSP reporting endpoint');

console.log('CSP reporting privacy checks passed: modern and legacy payloads, origin-only URLs, bounded batches, and sensitive-field removal.');
