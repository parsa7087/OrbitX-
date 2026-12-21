import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const setupSecret = 'local-only-runtime-security-test-secret';
const memorySecret = 'local-only-memory-signing-test-secret';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function unusedPort() {
  const probe = createNetServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return port;
}

async function bodyText(response) {
  const chunks = [];
  for await (const chunk of response) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const port = await unusedPort();
  const base = 'http://127.0.0.1:' + port;
  const origin = base;
  const childEnv = {
    PATH: process.env.PATH || '',
    HOME: process.env.HOME || '',
    TMPDIR: process.env.TMPDIR || '/tmp',
    TEMP: process.env.TEMP || '/tmp',
    PORT: String(port),
    NODE_ENV: 'test',
    DATABASE_URL: '',
    MEMORY_SECRET: memorySecret,
    AI_PROVIDER: 'groq',
    OPENAI_API_KEY: '',
    OPENAI_MODEL: '',
    GROQ_API_KEY: '',
    GROQ_MODEL: '',
    GROQ_BASE_URL: '',
    GEMINI_API_KEY: '',
    GEMINI_TTS_API_KEY: '',
    GEMINI_LIVE_MODEL: '',
    GAPGPT_API_KEY: '',
    CEREBRAS_API_KEY: '',
    CLOUDFLARE_ACCOUNT_ID: '',
    CLOUDFLARE_API_TOKEN: '',
    CILLA_API_KEY: '',
    FARSISHOOSH_API_KEY: '',
    ELEVENLABS_API_KEY: '',
    ELEVENLABS_SPEECH_ENGINE_ID: '',
    ELEVENLABS_SETUP_SECRET: setupSecret,
    ELEVENLABS_TTS_VOICE_ID: 'RBEKbcQ62sKk2tsmPsAU',
    ELEVENLABS_VOICE_SARA: '',
    ELEVENLABS_VOICE_MYRIAM: '',
    ELEVENLABS_VOICE_JAVID: '',
    ELEVENLABS_VOICE_KASRA: '',
    PUBLIC_WS_URL: 'wss://127.0.0.1:' + port + '/ws',
    VOICE_ALLOWED_ORIGINS: origin,
    TTS_PROVIDER_ORDER: ''
  };

  let stdout = '';
  let stderr = '';
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', chunk => { stdout = (stdout + chunk.toString()).slice(-8000); });
  child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8000); });

  const api = async (path, init = {}) => {
    const response = await fetch(base + path, {
      ...init,
      signal: AbortSignal.timeout(8000)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    return { response, text, json };
  };

  try {
    let ready = false;
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error('Isolated server exited before readiness: ' + child.exitCode);
      }
      try {
        const response = await fetch(base + '/healthz', { signal: AbortSignal.timeout(1500) });
        if (response.status === 200) {
          const value = await response.json();
          assert.equal(value.ok, true);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(response.headers.get('x-powered-by'), null);
          assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
          assert.equal(response.headers.get('Content-Security-Policy-Report-Only'), null,
            'API health responses must not receive document-only CSP policies');
          assert.equal(response.headers.get('Reporting-Endpoints'), null,
            'API health responses must not receive document reporting endpoints');
          ready = true;
          break;
        }
      } catch (_) {}
      await wait(200);
    }
    assert.equal(ready, true, 'isolated production server must start and expose healthz');

    // Browser-like HTML requests receive Report-Only; wildcard API probes and health do not.
    const nonDocumentProbe = await fetch(base + '/healthz', {
      headers: { Accept: '*/*' }, signal: AbortSignal.timeout(1500)
    });
    assert.equal(nonDocumentProbe.headers.get('content-security-policy-report-only'), null);
    const apiLikeProbe = await fetch(base + '/healthz', {
      headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(1500)
    });
    assert.equal(apiLikeProbe.headers.get('content-security-policy-report-only'), null);

    // The main document receives a report-only policy, never an enforced CSP.
    const cspPage = await fetch(base + '/ORBIT_X_v1495.html', {
      method: 'HEAD',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(8000)
    });
    assert.equal(cspPage.status, 200);
    const reportPolicy = cspPage.headers.get('content-security-policy-report-only') || '';
    assert.ok(reportPolicy.includes("default-src 'self'"));
    assert.ok(reportPolicy.includes("object-src 'none'"));
    assert.ok(reportPolicy.includes("script-src 'self' https://cdn.jsdelivr.net"));
    assert.ok(reportPolicy.includes('report-to csp'));
    assert.ok(reportPolicy.includes('report-uri /api/security/csp-report'));
    assert.equal(cspPage.headers.get('content-security-policy'), null,
      'CSP must not be enforced during the observation phase');
    assert.ok((cspPage.headers.get('reporting-endpoints') || '').includes(
      'csp="https://orbit-x-ai.onrender.com/api/security/csp-report"'
    ));

    // Both modern Reporting API and legacy CSP report payloads are accepted.
    const modernCspReport = await api('/api/security/csp-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify([{
        type: 'csp-violation',
        url: base + '/ORBIT_X_v1495.html?should-not-be-logged=secret',
        body: {
          effectiveDirective: 'script-src-elem',
          blockedURL: 'https://tracker.invalid/script.js?token=secret',
          documentURL: base + '/ORBIT_X_v1495.html?session=secret',
          disposition: 'report',
          statusCode: 200,
          lineNumber: 8
        }
      }])
    });
    assert.equal(modernCspReport.response.status, 204);
    assert.equal(modernCspReport.response.headers.get('cache-control'), 'no-store');

    const legacyCspReport = await api('/api/security/csp-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify({
        'csp-report': {
          'effective-directive': 'img-src',
          'blocked-uri': 'https://images.invalid/private.png?token=secret',
          'document-uri': base + '/ORBIT_X_v1495.html?session=secret',
          disposition: 'report',
          'status-code': 200,
          'line-number': 22
        }
      })
    });
    assert.equal(legacyCspReport.response.status, 204);
    assert.equal(legacyCspReport.response.headers.get('cache-control'), 'no-store');

    const unsupportedCspType = await api('/api/security/csp-report', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'not a CSP report'
    });
    assert.equal(unsupportedCspType.response.status, 415);

    // The report endpoint itself is bounded and returns 429 instead of growing unbounded logs.
    const reportBursts = await Promise.all(Array.from({ length: 605 }, () => api('/api/security/csp-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/reports+json' },
      body: JSON.stringify([{
        type: 'csp-violation',
        body: { effectiveDirective: 'img-src', blockedURL: 'https://noise.invalid/image.png' }
      }])
    })));
    assert.ok(reportBursts.some(result =>
      result.response.status === 429 && result.json?.code === 'CSP_REPORT_RATE_LIMITED'
    ), 'CSP report collection must enforce its own rate limit');

    // The status route must be no-store and return a normal pending state.
    const status = await api('/api/chat/status?id=00000000-0000-4000-8000-000000000001');
    assert.equal(status.response.status, 200);
    assert.equal(status.response.headers.get('cache-control'), 'no-store');
    assert.equal(status.json?.phase, 'pending');

    // Private memory writes reject cross-origin and headerless browser requests.
    const memoryPayload = JSON.stringify({ history: [] });
    const crossSiteMemory = await api('/api/memory/bootstrap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.invalid',
        'Sec-Fetch-Site': 'cross-site'
      },
      body: memoryPayload
    });
    assert.equal(crossSiteMemory.response.status, 403);
    assert.equal(crossSiteMemory.json?.code, 'MEMORY_ORIGIN_FORBIDDEN');

    const headerlessMemory = await api('/api/memory/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: memoryPayload
    });
    assert.equal(headerlessMemory.response.status, 403);
    assert.equal(headerlessMemory.json?.code, 'MEMORY_ORIGIN_FORBIDDEN');

    // Same-origin requests remain functional; this isolated test uses no database.
    const validMemory = await api('/api/memory/bootstrap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin'
      },
      body: memoryPayload
    });
    assert.equal(validMemory.response.status, 200);
    assert.equal(validMemory.json?.enabled, false);
    const setCookie = validMemory.response.headers.get('set-cookie') || '';
    assert.match(setCookie, /orbitx_memory=/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /Secure/);
    assert.match(setCookie, /SameSite=Lax/);
    const cookiePair = setCookie.split(';', 1)[0];

    const reusedMemoryCookie = await api('/api/memory/bootstrap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
        Cookie: cookiePair
      },
      body: memoryPayload
    });
    assert.equal(reusedMemoryCookie.response.status, 200);
    assert.equal(reusedMemoryCookie.response.headers.get('set-cookie'), null,
      'a valid signed memory cookie must not be rotated');

    // Exercise the dedicated memory-write limiter without connecting to Neon.
    let memoryWriteLimited = false;
    let memoryWriteRequests = 0;
    for (let batch = 0; batch < 6 && !memoryWriteLimited; batch++) {
      const results = await Promise.all(Array.from({ length: 10 }, () => api('/api/memory/bootstrap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          'Sec-Fetch-Site': 'same-origin',
          Cookie: cookiePair
        },
        body: memoryPayload
      })));
      memoryWriteRequests += results.length;
      memoryWriteLimited = results.some(x =>
        x.response.status === 429 && x.json?.code === 'MEMORY_WRITE_RATE_LIMITED'
      );
    }
    assert.equal(memoryWriteLimited, true,
      'the memory-write route must enforce its separate request budget');

    // The transcript endpoint must also fail closed before consulting memory storage.
    const transcriptPayload = JSON.stringify({
      conversationId: '00000000-0000-4000-8000-000000000001',
      messages: [{ role: 'user', content: 'local security test' }]
    });
    const crossSiteTranscript = await api('/api/voice/gemini-live/transcript', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://attacker.invalid',
        'Sec-Fetch-Site': 'cross-site'
      },
      body: transcriptPayload
    });
    assert.equal(crossSiteTranscript.response.status, 403);
    assert.equal(crossSiteTranscript.json?.code, 'GEMINI_MEMORY_ORIGIN');

    const headerlessTranscript = await api('/api/voice/gemini-live/transcript', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: transcriptPayload
    });
    assert.equal(headerlessTranscript.response.status, 403);
    assert.equal(headerlessTranscript.json?.code, 'GEMINI_MEMORY_ORIGIN');

    // Correct secret + foreign Origin is denied before any ElevenLabs call.
    const crossSiteSetup = await api('/api/voice/setup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-orbit-voice-setup': setupSecret,
        Origin: 'https://attacker.invalid',
        'Sec-Fetch-Site': 'cross-site'
      },
      body: '{}'
    });
    assert.equal(crossSiteSetup.response.status, 403);
    assert.equal(crossSiteSetup.json?.code, 'VOICE_SETUP_ORIGIN');

    // A valid same-origin setup request proceeds to the expected no-credential guard.
    const sameOriginSetup = await api('/api/voice/setup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-orbit-voice-setup': setupSecret,
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin'
      },
      body: '{}'
    });
    assert.equal(sameOriginSetup.response.status, 503);
    assert.equal(sameOriginSetup.json?.code, 'ELEVENLABS_NOT_CONFIGURED');

    // Sensitive exports must never be cacheable, even when storage is disabled.
    const exportResponse = await api('/api/memory/export');
    assert.equal(exportResponse.response.status, 503);
    assert.equal(exportResponse.response.headers.get('cache-control'), 'no-store');

    // High-frequency chat progress polling has a dedicated finite budget.
    let chatStatusLimited = false;
    let statusPollRequests = 0;
    const validId = '00000000-0000-4000-8000-000000000001';
    for (let batch = 0; batch < 40 && !chatStatusLimited; batch++) {
      const results = await Promise.all(Array.from({ length: 50 }, () =>
        api('/api/chat/status?id=' + validId)
      ));
      statusPollRequests += results.length;
      chatStatusLimited = results.some(x =>
        x.response.status === 429 && x.json?.code === 'CHAT_STATUS_RATE_LIMITED'
      );
    }
    assert.equal(chatStatusLimited, true,
      'chat status polling must enforce its own higher finite request budget');

    // Other API routes remain subject to the lower general API request budget.
    let apiRateLimited = false;
    let generalApiRequests = 0;
    for (let batch = 0; batch < 14 && !apiRateLimited; batch++) {
      const results = await Promise.all(Array.from({ length: 50 }, () =>
        api('/api/voice/gemini-live/status')
      ));
      generalApiRequests += results.length;
      apiRateLimited = results.some(x =>
        x.response.status === 429 && x.json?.code === 'API_RATE_LIMITED'
      );
    }
    assert.equal(apiRateLimited, true,
      'ordinary API routes must remain protected by the global API rate limiter');

    console.log(
      'Dynamic security runtime checks passed: server startup, Helmet headers, CSRF boundaries, signed cookies, ' +
      'memory/API/status/CSP throttling, voice mutation guards, and privacy-safe reports (' +
      memoryWriteRequests + ' memory writes; ' + statusPollRequests + ' status polls; ' +
      generalApiRequests + ' general API requests; 605 CSP reports attempted).'
    );
  } catch (error) {
    throw new Error(
      String(error?.stack || error) +
      '\n--- isolated server stdout ---\n' + stdout +
      '\n--- isolated server stderr ---\n' + stderr
    );
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise(resolve => {
        if (child.exitCode !== null) return resolve();
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 4000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}

await main();
