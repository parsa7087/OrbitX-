import { randomUUID } from 'node:crypto';

const SPACE_ORIGIN = 'https://ace-music-ace-step-v1-5.hf.space';
const FLASH_SPACE_ORIGIN = 'https://ace-music-ace-music-v1-flash.hf.space';
const HF_HUB_ORIGIN = 'https://huggingface.co';
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const MAX_PROMPT_CHARS = 1400;
const UPSTREAM_TIMEOUT_MS = 240000;

export class MusicGenerationError extends Error {
  constructor(message, status = 502, code = 'MUSIC_GENERATION_FAILED') {
    super(message);
    this.name = 'MusicGenerationError';
    this.status = status;
    this.code = code;
  }
}

const norm = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s_\-]+/g, ' ').trim();

function componentType(component) {
  return norm(component?.type || component?.component?.type || component?.props?._type || '');
}

function componentLabel(component) {
  const props = component?.props || {};
  return norm(props.label || props.name || props.elem_id || props.info || '');
}

function componentDefault(component) {
  const props = component?.props || {};
  if (Object.prototype.hasOwnProperty.call(props, 'value')) return props.value;
  if (Object.prototype.hasOwnProperty.call(props, 'default')) return props.default;
  return null;
}

function isAudioComponent(component) {
  const type = componentType(component);
  const label = componentLabel(component);
  return /(^| )(audio|audio player|audio output|generated audio)( |$)/.test(type) ||
    /(^| )(audio|generated audio|music output)( |$)/.test(label);
}

function isStatusComponent(component) {
  const label = componentLabel(component);
  return /(^| )(generation )?status( output)?( |$)/.test(label) ||
    /(^| )status output( |$)/.test(label);
}

function parameterText(parameter = {}) {
  return norm(parameter?.parameter_name || parameter?.name || parameter?.label || '');
}

function componentIdentityText(component) {
  const props = component?.props || {};
  return norm([props.label, props.name, props.elem_id].filter(Boolean).join(' '));
}

function componentChoiceRawValue(choice) {
  if (Array.isArray(choice)) return choice[1] ?? choice[0] ?? '';
  if (choice && typeof choice === 'object') return choice.value ?? choice.label ?? '';
  return choice;
}

function componentChoiceValues(component) {
  const choices = Array.isArray(component?.props?.choices) ? component.props.choices : [];
  return choices.map(choice => norm(componentChoiceRawValue(choice)));
}

function isDitModelSelector(component, parameter = {}) {
  const identity = norm([parameterText(parameter), componentIdentityText(component)].filter(Boolean).join(' '));
  return /\bselected model\b|\bdit model selector\b|\bmodel selector\b/.test(identity) ||
    /\bdit model\b/.test(identity) ||
    (componentLabel(component) === 'models' && /dropdown/.test(componentType(component)));
}

function preferredDitModelValue(component) {
  const choices = Array.isArray(component?.props?.choices) ? component.props.choices : [];
  // The official Space currently starts on the XL model, then exposes
  // acestep-v15-turbo as its second handler. Prefer the smaller initialized
  // service-mode handler when it is actually present in the dropdown.
  const turbo = choices.find(choice =>
    norm(componentChoiceRawValue(choice)) === 'acestep v15 turbo'
  );
  return turbo !== undefined
    ? componentChoiceRawValue(turbo)
    : componentDefault(component);
}


function initializationStatusComponent(config) {
  const components = Array.isArray(config?.components) ? config.components : [];
  return components.find(component => {
    const props = component?.props || {};
    return norm(props.label || '') === 'status' || norm(props.elem_id || '') === 'init status';
  }) || null;
}

function sanitizeInitializationStatus(value) {
  return String(value ?? '')
    .replace(/Bearer\s+[^\s]+/gi, '[redacted]')
    .replace(/\bhf_[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/[\u0000-\u0008\u000B\u000C-\u001F]/g, ' ')
    .trim()
    .slice(0, 2400);
}

/**
 * Read ACE-Step's startup Status textbox from Gradio /config. The official
 * Space fills it from app.py's init_status before accepting generation calls.
 */
export function inspectSpaceInitialization(config) {
  const statusComponent = initializationStatusComponent(config);
  const props = statusComponent?.props || {};
  const status = sanitizeInitializationStatus(props.value ?? props.default ?? '');
  if (!status) {
    return { known: false, debugUi: false, primaryReady: false, readyModels: [], status: '' };
  }

  const debugUi = /DEBUG_UI\s+mode/i.test(status) &&
    /models not loaded|generation is disabled|skipping model initialization/i.test(status);
  const primaryReady = /model initialized successfully/i.test(status);
  const modelComponents = (Array.isArray(config?.components) ? config.components : [])
    .filter(component => isDitModelSelector(component, {}));
  const primaryModel = modelComponents.length ? componentDefault(modelComponents[0]) : null;
  const readyModels = [];

  if (primaryReady && primaryModel !== null && primaryModel !== undefined && String(primaryModel).trim()) {
    readyModels.push(String(primaryModel));
  }
  const secondarySuccess = status.match(/(?:✅|✓)?\s*DiT model 2:\s*([^\s\r\n]+)/i);
  if (secondarySuccess?.[1]) readyModels.push(secondarySuccess[1]);

  const explicitFailure = /error initializing model|initialization issue|initialisation issue|DiT model [12] failed:|models not loaded|generation is disabled/i.test(status);
  return {
    known: debugUi || primaryReady || Boolean(secondarySuccess) || explicitFailure,
    debugUi,
    primaryReady,
    primaryModel: primaryModel == null ? null : String(primaryModel),
    readyModels: [...new Set(readyModels)],
    status
  };
}


function publicStartupMessage(value) {
  return sanitizeInitializationStatus(value).slice(0, 1600);
}

/**
 * Read the upstream Space's startup status without invoking generation,
 * joining the queue, or consuming an inference run.
 */
export async function readAceStepStartupStatus({ token, fetchImpl = fetch } = {}) {
  const secret = String(token || '').trim();
  if (!secret) {
    throw new MusicGenerationError(
      'برای بررسی وضعیت میزبان، HF_TOKEN در تنظیمات امن Render ثبت نشده است.',
      503,
      'MUSIC_GENERATION_NOT_CONFIGURED'
    );
  }

  const signal = AbortSignal.timeout(15000);
  const response = await fetchImpl(SPACE_ORIGIN + '/config', {
    method: 'GET',
    headers: { 'X-HF-Authorization': 'Bearer ' + secret },
    signal
  });
  const config = await checkedJson(response, 'پیکربندی وضعیت');
  const readiness = inspectSpaceInitialization(config);
  const components = Array.isArray(config?.components) ? config.components : [];
  const selector = components.find(component => isDitModelSelector(component, {})) || null;
  const choices = Array.isArray(selector?.props?.choices) ? selector.props.choices : [];
  const availableModels = [...new Set(choices
    .map(componentChoiceRawValue)
    .filter(value => value !== null && value !== undefined && String(value).trim())
    .map(value => String(value).trim()))].slice(0, 8);

  const repositoryMissing = /repository not found|401 client error|gatedrepoerror|could not resolve.*repo/i.test(readiness.status);
  let state = 'unknown';
  if (readiness.debugUi) state = 'debug_ui';
  else if (readiness.readyModels.length) state = 'ready';
  else if (repositoryMissing) state = 'model_repository_missing';
  else if (readiness.known) state = 'initialization_failed';

  return {
    provider: 'ACE-Step v1.5',
    state,
    statusKnown: readiness.known,
    generationAvailable: state === 'ready',
    code: repositoryMissing ? 'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND' : null,
    debugUi: readiness.debugUi,
    primaryReady: readiness.primaryReady,
    readyModels: readiness.readyModels.slice(0, 4),
    availableModels,
    startupMessage: publicStartupMessage(readiness.status),
    checkedAt: new Date().toISOString()
  };
}


/**
 * Read the public ACE Music V1 Flash Gradio API schema. This is deliberately
 * read-only: it does not call a generation endpoint or consume ZeroGPU time.
 * Defaults and request values are never returned, only parameter names/types.
 */
export async function readAceMusicFlashApiInfo({ token, fetchImpl = fetch } = {}) {
  const secret = String(token || '').trim();
  if (!secret) {
    throw new MusicGenerationError(
      'برای بررسی API سرویس ACE Music V1 Flash، HF_TOKEN باید در تنظیمات امن Render ثبت شده باشد.',
      503,
      'MUSIC_GENERATION_NOT_CONFIGURED'
    );
  }

  const response = await fetchImpl(FLASH_SPACE_ORIGIN + '/gradio_api/info', {
    method: 'GET',
    headers: {
      'X-HF-Authorization': 'Bearer ' + secret,
      Accept: 'application/json'
    },
    signal: AbortSignal.timeout(15000)
  });
  const info = await checkedJson(response, 'مشخصات API سرویس ACE Music V1 Flash');
  const named = info?.named_endpoints && typeof info.named_endpoints === 'object'
    ? Object.entries(info.named_endpoints)
    : [];
  const endpoints = named.slice(0, 40).map(([name, endpoint]) => {
    const parameters = Array.isArray(endpoint?.parameters) ? endpoint.parameters : [];
    const returns = Array.isArray(endpoint?.returns) ? endpoint.returns : [];
    return {
      name: String(name).slice(0, 120),
      parameters: parameters.slice(0, 80).map((parameter, index) => {
        const rawType = parameter?.parameter_type ?? parameter?.type ?? null;
        const type = typeof rawType === 'string'
          ? rawType
          : rawType && typeof rawType === 'object'
            ? String(rawType.type || rawType.component || 'object')
            : 'unknown';
        const hasRequiredFlag = typeof parameter?.parameter_has_default === 'boolean';
        return {
          index,
          name: String(parameter?.parameter_name || parameter?.name || 'arg_' + index).slice(0, 100),
          type: type.slice(0, 80),
          required: hasRequiredFlag ? !parameter.parameter_has_default : null
        };
      }),
      returns: returns.slice(0, 40).map((item, index) => ({
        index,
        type: String(item?.type || item?.component || item?.label || 'unknown').slice(0, 80)
      }))
    };
  });

  const studioEndpoint = endpoints.find(endpoint => String(endpoint.name || '').replaceAll('/', '') === 'studio_stream') || null;
  const captionParameter = studioEndpoint?.parameters.find(parameter => parameter.name === 'caption') || null;
  const generationAvailable = Boolean(studioEndpoint && captionParameter?.required === true);

  return {
    provider: 'ACE Music V1 Flash',
    space: FLASH_SPACE_ORIGIN,
    state: generationAvailable ? 'schema_available' : 'schema_missing',
    schemaAvailable: endpoints.length > 0,
    generationAvailable,
    mainEndpoint: studioEndpoint?.name || null,
    endpointCount: endpoints.length,
    endpoints,
    checkedAt: new Date().toISOString()
  };
}


/**
 * Read the authenticated account's ZeroGPU allowance through Hugging Face's
 * official Hub API. This is read-only and never schedules a GPU run.
 * Fine-grained tokens need Billing > Read billing usage and payment method status.
 */
function parseQuotaSeconds(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function readQuotaResetAt(payload) {
  const value = payload?.resetsAt ?? payload?.resets_at ?? null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? value : null;
}

/**
 * Read the authenticated account's ZeroGPU allowance through Hugging Face's
 * official Hub API. The current API uses current/resetsAt/overquotaUsed;
 * older responses used remaining/resets_at/overquota_used.
 * This call is read-only and never schedules a GPU run.
 */
export async function readAceMusicZeroGpuQuota({ token, fetchImpl = fetch } = {}) {
  const secret = String(token || '').trim();
  if (!secret) {
    return {
      available: false,
      code: 'MUSIC_GENERATION_NOT_CONFIGURED',
      message: 'توکن Hugging Face برای بررسی سهمیه تنظیم نشده است.'
    };
  }

  let response;
  try {
    response = await fetchImpl(HF_HUB_ORIGIN + '/api/spaces/zero-gpu/quota', {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    return {
      available: false,
      code: 'MUSIC_ZERO_GPU_QUOTA_UNAVAILABLE',
      message: 'ارتباط با سرویس رسمی استعلام سهمیه Hugging Face برقرار نشد.'
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      available: false,
      code: 'MUSIC_ZERO_GPU_QUOTA_PERMISSION_REQUIRED',
      message: 'برای خواندن سهمیه، توکن باید مجوز Billing > Read billing usage and payment method status داشته باشد.'
    };
  }
  if (!response.ok) {
    return {
      available: false,
      code: 'MUSIC_ZERO_GPU_QUOTA_UNAVAILABLE',
      message: 'سرویس رسمی استعلام سهمیه Hugging Face موقتاً در دسترس نیست.'
    };
  }

  const body = await response.text().catch(() => '');
  let payload;
  try { payload = body ? JSON.parse(body) : null; } catch {}
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      available: false,
      code: 'MUSIC_ZERO_GPU_QUOTA_BAD_RESPONSE',
      message: 'پاسخ استعلام سهمیه Hugging Face JSON معتبر نبود.'
    };
  }

  // The current Hub API response uses current; remaining is kept for compatibility.
  const baseSeconds = parseQuotaSeconds(payload.base);
  const remainingSeconds = parseQuotaSeconds(payload.current ?? payload.remaining);
  if (baseSeconds === null || remainingSeconds === null || baseSeconds < 0) {
    return {
      available: false,
      code: 'MUSIC_ZERO_GPU_QUOTA_BAD_RESPONSE',
      message: 'پاسخ سهمیه فاقد فیلدهای عددی معتبر base/current بود.'
    };
  }

  const overquotaUsedSeconds = parseQuotaSeconds(payload.overquotaUsed ?? payload.overquota_used);
  const safeRemaining = Math.max(0, remainingSeconds);
  return {
    available: true,
    baseSeconds,
    remainingSeconds: safeRemaining,
    remainingMinutes: Number((safeRemaining / 60).toFixed(2)),
    resetAt: readQuotaResetAt(payload),
    overquotaUsedSeconds: overquotaUsedSeconds !== null ? Math.max(0, overquotaUsedSeconds) : null,
    exhausted: safeRemaining <= 0
  };
}

/**
 * Parse a Gradio named-call SSE frame. ACE Music documents POST
 * /gradio_api/call/v2/{endpoint}, followed by GET /gradio_api/call/{endpoint}/{event_id}.
 */
function readNamedApiSseBlock(block) {
  const lines = String(block || '').split(/\r?\n/);
  const eventLine = lines.find(line => line.startsWith('event:'));
  const eventName = eventLine ? eventLine.slice(6).trim().toLowerCase() : '';
  const data = lines.filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim()).join('\n');
  if (!data || data === '[DONE]') return null;
  try { return { eventName, payload: JSON.parse(data) }; }
  catch { return { eventName, payload: data }; }
}

async function waitForNamedApiResult(endpointName, eventId, headers, fetchImpl, signal) {
  const url = new URL(
    '/gradio_api/call/' + encodeURIComponent(endpointName) + '/' + encodeURIComponent(eventId),
    FLASH_SPACE_ORIGIN
  );
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { ...headers, Accept: 'text/event-stream' },
    signal
  });
  if (!response.ok || !response.body) {
    const body = await response.text().catch(() => '');
    throw responseError(response.status || 502, body);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      let splitAt;
      while ((splitAt = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, splitAt);
        buffer = buffer.slice(splitAt + 2);
        const event = readNamedApiSseBlock(block);
        if (!event) continue;
        if (event.eventName === 'error') {
          const detail = typeof event.payload === 'string'
            ? event.payload
            : event.payload?.error || event.payload?.message || JSON.stringify(event.payload);
          throw responseError(502, detail);
        }
        if (event.eventName === 'complete') return event.payload;
        const queueOutput = extractCompletedQueueOutput([event.payload]);
        if (queueOutput !== null) return queueOutput;
      }
    }
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    if (error instanceof MusicGenerationError) throw error;
    throw new MusicGenerationError('جریان پاسخ سرویس ACE Music V1 Flash قطع شد؛ دوباره تلاش کنید.', 502, 'MUSIC_FLASH_STREAM_FAILED');
  } finally {
    try { await reader.cancel(); } catch {}
  }

  if (buffer.trim()) {
    const event = readNamedApiSseBlock(buffer);
    if (event) {
      if (event.eventName === 'error') {
        const detail = typeof event.payload === 'string'
          ? event.payload
          : event.payload?.error || event.payload?.message || '';
        throw responseError(502, detail);
      }
      if (event.eventName === 'complete') return event.payload;
      const queueOutput = extractCompletedQueueOutput([event.payload]);
      if (queueOutput !== null) return queueOutput;
    }
  }
  throw new MusicGenerationError('جریان ACE Music V1 Flash بدون رویداد تکمیل بسته شد.', 502, 'MUSIC_FLASH_EMPTY_RESULT');
}

function safeFlashAudioUrl(reference) {
  const raw = String(reference?.url || '').trim();
  if (raw) {
    let url;
    try { url = new URL(raw, FLASH_SPACE_ORIGIN); } catch {}
    if (!url || url.protocol !== 'https:' || url.origin !== FLASH_SPACE_ORIGIN ||
        !url.pathname.startsWith('/gradio_api/file=')) {
      throw new MusicGenerationError('نشانی فایل خروجی خارج از مسیر معتبر ACE Music است.', 502, 'MUSIC_AUDIO_URL_REJECTED');
    }
    return url;
  }

  const filePath = String(reference?.path || '').trim();
  if (filePath.startsWith('/gradio_api/file=')) {
    const url = new URL(filePath, FLASH_SPACE_ORIGIN);
    if (url.origin !== FLASH_SPACE_ORIGIN) {
      throw new MusicGenerationError('نشانی فایل خروجی خارج از دامنهٔ معتبر ACE Music است.', 502, 'MUSIC_AUDIO_URL_REJECTED');
    }
    return url;
  }
  if (!filePath.startsWith('/tmp/gradio/')) {
    throw new MusicGenerationError('مسیر فایل صوتی ACE Music معتبر نیست.', 502, 'MUSIC_AUDIO_PATH_INVALID');
  }
  const safePath = filePath.split('/').map((part, index) => index ? encodeURIComponent(part) : '').join('/');
  return new URL('/gradio_api/file=' + safePath, FLASH_SPACE_ORIGIN);
}

async function retrieveFlashAudio(output, headers, fetchImpl, signal) {
  const normalizedOutput = Array.isArray(output)
    ? output
    : Array.isArray(output?.data)
      ? output.data
      : output;
  const reference = findAudioReference(
    normalizedOutput,
    Array.isArray(normalizedOutput) ? [0] : []
  );
  if (!reference) {
    const detail = extractGenerationStatusText(normalizedOutput, []);
    if (detail) throw errorFromGenerationStatus(detail);
    throw new MusicGenerationError('ACE Music پردازش را تمام کرد، اما فایل صوتی در خروجی API پیدا نشد.', 502, 'MUSIC_AUDIO_MISSING');
  }

  const url = safeFlashAudioUrl(reference);
  const response = await fetchImpl(url, { method: 'GET', headers, signal });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw responseError(response.status, body);
  }
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_AUDIO_BYTES) {
    throw new MusicGenerationError('حجم فایل صوتی تولیدشده از حد مجاز ORBIT X بیشتر است.', 413, 'MUSIC_AUDIO_TOO_LARGE');
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) {
    throw new MusicGenerationError('حجم یا محتوای فایل صوتی تولیدشده معتبر نیست.', 413, 'MUSIC_AUDIO_TOO_LARGE');
  }
  const format = detectAudioMime(
    buffer,
    response.headers.get('content-type'),
    reference.orig_name || reference.filename || reference.name || url.pathname
  );
  return {
    audioBase64: buffer.toString('base64'),
    mimeType: format.mime,
    filename: 'ORBIT-X-song.' + format.ext,
    sizeBytes: buffer.length
  };
}

/**
 * Generate with the official public ACE Music V1 Flash Space.
 * Schema discovery is read-only. Only the documented named-call request
 * can start inference and consume the user's daily ZeroGPU allowance.
 */
export async function generateAceMusicFlash({ prompt, token, instrumental = false, fetchImpl = fetch }) {
  const cleanPrompt = String(prompt || '').trim().slice(0, MAX_PROMPT_CHARS);
  const secret = String(token || '').trim();
  if (!secret) {
    throw new MusicGenerationError('تولید موسیقی نیازمند HF_TOKEN در تنظیمات امن Render است.', 503, 'MUSIC_GENERATION_NOT_CONFIGURED');
  }
  if (cleanPrompt.length < 6) {
    throw new MusicGenerationError('برای ساخت آهنگ، توضیح سبک، حال‌وهوا یا موضوع را کامل‌تر بنویسید.', 400, 'MUSIC_PROMPT_TOO_SHORT');
  }

  const caption = (cleanPrompt + (instrumental && !/(instrumental|no vocals?|without vocals?|بی[\s\u200c-]?کلام|بدون[\s\u200c-]?کلام)/i.test(cleanPrompt)
    ? ' Instrumental only, no vocals.'
    : '')).slice(0, MAX_PROMPT_CHARS);
  const headers = {
    'X-HF-Authorization': 'Bearer ' + secret,
    'Content-Type': 'application/json'
  };
  const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  let callSubmitted = false;

  try {
    let quotaSnapshot = null;
    try {
      quotaSnapshot = await readAceMusicZeroGpuQuota({ token: secret, fetchImpl });
    } catch {}
    if (quotaSnapshot?.code === 'MUSIC_ZERO_GPU_QUOTA_PERMISSION_REQUIRED') {
      const error = new MusicGenerationError(
        'توکن HF_TOKEN برای خواندن وضعیت سهمیهٔ حساب Hugging Face مجوز Billing لازم را ندارد. اگر توکن Fine-grained است، مجوز «Billing > Read billing usage and payment method status» را به همان توکن اضافه کنید یا از یک User Access Token معتبر با دسترسی خواندن سهمیه استفاده کنید. تا تأیید احراز هویت، ORBIT X درخواست GPU را ارسال نمی‌کند.',
        503,
        'MUSIC_ZERO_GPU_QUOTA_PERMISSION_REQUIRED'
      );
      error.beforeQueue = true;
      throw error;
    }
    if (quotaSnapshot?.available) {
      console.info('[ORBIT X] HF ZeroGPU quota preflight verified:', {
        remainingSeconds: quotaSnapshot.remainingSeconds,
        exhausted: quotaSnapshot.exhausted
      });
    } else if (quotaSnapshot?.code) {
      console.warn('[ORBIT X] HF ZeroGPU quota preflight unavailable:', {
        code: quotaSnapshot.code
      });
    }
    if (quotaSnapshot?.available && quotaSnapshot.exhausted) {
      const resetNote = quotaSnapshot.resetAt
        ? ' زمان بازنشانی اعلام‌شده: ' + quotaSnapshot.resetAt + '.'
        : ' زمان دقیق بازنشانی از حساب قابل خواندن نبود.';
      const error = new MusicGenerationError(
        'سهمیهٔ ZeroGPU حساب Hugging Face به صفر رسیده است؛ درخواست پیش از ورود به صف متوقف شد.' + resetNote,
        429,
        'MUSIC_DAILY_QUOTA'
      );
      error.beforeQueue = true;
      throw error;
    }

    const schema = await readAceMusicFlashApiInfo({ token: secret, fetchImpl });
    if (!schema.generationAvailable) {
      throw new MusicGenerationError(
        'endpoint تولید /studio_stream در ACE Music V1 Flash آماده یا قابل شناسایی نیست؛ درخواست ارسال نشد.',
        503,
        'MUSIC_FLASH_SCHEMA_UNSUPPORTED'
      );
    }
    const endpoint = schema.endpoints.find(item => String(item.name || '').replaceAll('/', '') === 'studio_stream');
    const parameterNames = new Set(endpoint.parameters.map(parameter => parameter.name));
    const payload = { caption };
    if (parameterNames.has('lyrics')) payload.lyrics = '';
    if (parameterNames.has('seconds')) payload.seconds = 60;
    if (parameterNames.has('score')) payload.score = false;

    const endpointName = 'studio_stream';
    const callUrl = new URL('/gradio_api/call/v2/' + endpointName, FLASH_SPACE_ORIGIN);
    const callResponse = await fetchImpl(callUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal
    });
    const callResult = await checkedJson(callResponse, 'پذیرش درخواست تولید ACE Music');
    const eventId = String(callResult?.event_id || '').trim();
    if (!eventId) {
      throw new MusicGenerationError('ACE Music شناسهٔ پیگیری درخواست را برنگرداند.', 502, 'MUSIC_FLASH_CALL_REJECTED');
    }
    callSubmitted = true;
    console.info('[ORBIT X] ACE Music Flash request accepted:', {
      endpoint: endpointName,
      fields: Object.keys(payload),
      eventId: eventId.slice(0, 40)
    });

    const output = await waitForNamedApiResult(endpointName, eventId, headers, fetchImpl, signal);
    return await retrieveFlashAudio(output, headers, fetchImpl, signal);
  } catch (error) {
    if (error instanceof MusicGenerationError) {
      if (!callSubmitted) error.beforeQueue = true;
      throw error;
    }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new MusicGenerationError('تولید آهنگ در ACE Music بیش از زمان مجاز طول کشید؛ بعداً دوباره تلاش کنید.', 504, 'MUSIC_GENERATION_TIMEOUT');
    }
    const status = Number(error?.status) || 502;
    throw responseError(status, error?.message || '');
  }
}

function initializationFailure(readiness) {
  const detail = sanitizeInitializationStatus(readiness?.status || '');
  if (/repository not found|401 client error|gatedrepoerror|could not resolve.*repo/i.test(detail)) {
    return new MusicGenerationError(
      'مخزن مدل در تنظیمات خود Space با شناسهٔ فعلی پیدا نشده است. نگاشت دانلود مدل در فایل acestep/handler.py هنوز از شناسه‌های سازمان ACE-Step استفاده می‌کند؛ مخازن رسمی فعلی با مالک ACE-Music منتشر شده‌اند. نگهدارندهٔ Space باید MODEL_REPO_MAPPING را با مخازن ACE-Music هماهنگ و خود Space را دوباره راه‌اندازی کند. تغییر متن درخواست یا انتخاب Turbo در ORBIT X این خطای دانلود را رفع نمی‌کند. پیام میزبان: ' + detail,
      503,
      'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND'
    );
  }
  if (readiness?.debugUi) {
    return new MusicGenerationError(
      'Space میزبان ACE-Step در حالت DEBUG_UI اجرا شده و عمداً مدل‌های تولید را بارگذاری نکرده است؛ درخواست پیش از صف متوقف شد. مدیر Space باید DEBUG_UI را خاموش یا حذف کند و Space را دوباره راه‌اندازی کند.' +
        (detail ? ' وضعیت میزبان: ' + detail : ''),
      503,
      'MUSIC_PROVIDER_DEBUG_UI'
    );
  }
  return new MusicGenerationError(
    'هیچ handler آماده‌ای در Space میزبان ACE-Step شناسایی نشد؛ مدل اصلی و مدل جایگزین هنگام راه‌اندازی initialize نشده‌اند. درخواست برای جلوگیری از مصرف بیهودهٔ ظرفیت صف ارسال نشد.' +
      (detail ? ' وضعیت میزبان: ' + detail : ''),
    503,
    'MUSIC_PROVIDER_MODEL_INIT_FAILED'
  );
}

/**
 * Use an upstream-confirmed initialized handler. Keep Turbo-first fallback
 * only for Space revisions that do not expose their startup Status textbox.
 */
export function resolveInitializedDitModel(config, readiness = inspectSpaceInitialization(config)) {
  const components = Array.isArray(config?.components) ? config.components : [];
  const selector = components.find(component => isDitModelSelector(component, {})) || null;

  if (!readiness?.known) return selector ? preferredDitModelValue(selector) : null;
  if (readiness.debugUi || !Array.isArray(readiness.readyModels) || readiness.readyModels.length === 0) {
    throw initializationFailure(readiness);
  }
  if (!selector) {
    if (readiness.primaryReady) return null;
    throw initializationFailure(readiness);
  }

  const choices = Array.isArray(selector?.props?.choices) ? selector.props.choices : [];
  const ready = new Set(readiness.readyModels.map(value => norm(value)));
  const entries = choices.map(choice => ({
    value: componentChoiceRawValue(choice),
    normalized: norm(componentChoiceRawValue(choice))
  })).filter(item => item.value !== undefined && item.value !== null);

  const turbo = entries.find(item => item.normalized === 'acestep v15 turbo' && ready.has(item.normalized));
  if (turbo) return turbo.value;

  const defaultValue = componentDefault(selector);
  if (defaultValue !== null && defaultValue !== undefined && ready.has(norm(defaultValue))) return defaultValue;

  const anyReady = entries.find(item => ready.has(item.normalized));
  if (anyReady) return anyReady.value;
  if (readiness.primaryReady && defaultValue !== null && defaultValue !== undefined) return defaultValue;

  throw initializationFailure(readiness);
}

function isGenerationModeComponent(component, parameter = {}) {
  const identity = norm([parameterText(parameter), componentIdentityText(component)].filter(Boolean).join(' '));
  if (/\bgeneration mode\b/.test(identity)) return true;
  const choices = componentChoiceValues(component);
  return /radio/.test(componentType(component)) && choices.includes('simple') && choices.includes('custom');
}

function isSimpleQueryComponent(component, parameter = {}) {
  const identity = norm([parameterText(parameter), componentIdentityText(component)].filter(Boolean).join(' '));
  return /\b(simple|sample) query\b|\bsimple query input\b/.test(identity);
}

function isPromptComponent(component, parameter = {}) {
  const identity = norm([parameterText(parameter), componentIdentityText(component)].filter(Boolean).join(' '));
  if (isSimpleQueryComponent(component, parameter)) return false;
  return /(^| )(prompt|caption|captions)( |$)/.test(identity);
}

export function discoverGenerationDependency(config, info = {}) {
  const components = new Map((Array.isArray(config?.components) ? config.components : [])
    .filter(item => item && item.id !== undefined)
    .map(item => [String(item.id), item]));
  const deps = Array.isArray(config?.dependencies) ? config.dependencies : [];
  const endpoints = info?.named_endpoints && typeof info.named_endpoints === 'object'
    ? Object.entries(info.named_endpoints) : [];

  const candidates = deps.map(dep => {
    const inputIds = Array.isArray(dep.inputs) ? dep.inputs : [];
    const inputComponents = inputIds.map(id => components.get(String(id)) || null);
    const outputIds = Array.isArray(dep.outputs) ? dep.outputs : [];
    const outputComponents = outputIds
      .map(id => components.get(String(id))).filter(Boolean);
    const audioOutputIndices = outputIds.reduce((indices, id, index) => {
      const component = components.get(String(id));
      if (component && isAudioComponent(component)) indices.push(index);
      return indices;
    }, []);
    const statusOutputIndices = outputIds.reduce((indices, id, index) => {
      const component = components.get(String(id));
      if (component && isStatusComponent(component)) indices.push(index);
      return indices;
    }, []);
    const apiName = String(dep.api_name || '').replace(/^\/+/, '');
    const endpointInfo = endpoints.find(([name]) => name.replace(/^\/+/, '') === apiName)?.[1];
    const parameters = Array.isArray(endpointInfo?.parameters) ? endpointInfo.parameters : [];
    const hasPrompt = inputComponents.some((component, index) =>
      isPromptComponent(component, parameters[index] || {}));
    const hasGenerationMode = inputComponents.some((component, index) =>
      isGenerationModeComponent(component, parameters[index] || {}));
    const hasLyrics = inputComponents.some((component, index) =>
      /\blyrics?\b/.test(norm([parameterText(parameters[index] || {}), componentIdentityText(component)].join(' '))));
    const audioOutput = outputComponents.some(isAudioComponent);
    let score = (audioOutput ? 100 : 0) + (hasPrompt ? 35 : 0) +
      (hasGenerationMode ? 30 : 0) + (hasLyrics ? 10 : 0);
    if (/generate|generation|music|audio/i.test(apiName)) score += 12;
    if (/sample|format|transcrib|score/i.test(apiName)) score -= 80;
    if (dep.queue !== false) score += 1;
    return {
      dep, inputIds, inputComponents, outputComponents, audioOutputIndices,
      statusOutputIndices, audioOutput, hasPrompt, hasGenerationMode,
      score, endpointInfo, apiName
    };
  }).filter(item =>
    item.audioOutput &&
    item.hasPrompt &&
    item.hasGenerationMode &&
    Number.isInteger(Number(item.dep.id))
  );

  candidates.sort((a, b) => b.score - a.score);
  if (!candidates.length) {
    throw new MusicGenerationError(
      'ساختار API سرویس موسیقی تغییر کرده یا مسیر تولید سفارشی آن قابل تشخیص نیست؛ برای جلوگیری از فراخوانی ناخواستهٔ Simple/LM، تولید متوقف شد.',
      503,
      'MUSIC_API_SCHEMA_UNSUPPORTED'
    );
  }
  return candidates[0];
}
function isFiveHzLmControl(component, parameter = {}) {
  // Hidden ACE-Step controls may have no UI label; named endpoint parameters
  // are therefore checked independently from the component's visible text.
  const text = norm([
    parameterText(parameter),
    componentIdentityText(component)
  ].filter(Boolean).join(' '));

  return /\bthink(ing)?\b/.test(text) ||
    /\b(?:use )?cot (?:meta|metas|metadata|caption|language|lyrics)\b/.test(text) ||
    /\buse cot\b/.test(text) ||
    /\bcaption ?rewrite\b/.test(text) ||
    /\bparallel ?thinking\b/.test(text) ||
    /\ballow lm batch\b/.test(text) ||
    /\blm batch\b/.test(text);
}

function isAceStepV15GenerationSignature(inputComponents, parameters = []) {
  if (!Array.isArray(inputComponents) || inputComponents.length < 50) return false;
  if (!isGenerationModeComponent(inputComponents[1], parameters[1] || {})) return false;
  if (!isPromptComponent(inputComponents[4], parameters[4] || {})) return false;

  // Verified order in ACE-Step v1.5 generation_wrapper:
  // 32=Thinking; 37-39=CoT flags; 40=is_format_caption_state;
  // 41=constrained_decoding_debug; 42=allow_lm_batch; 43-44=auto outputs;
  // 49=autogen_checkbox. Require checkbox anchors before positional use.
  return [32, 37, 38, 39, 42].every(index =>
    /checkbox|switch/.test(componentType(inputComponents[index] || {}))
  );
}
function chooseValue(component, prompt, options, parameter = {}) {
  const type = componentType(component);
  const props = component?.props || {};
  const parameterName = parameterText(parameter);
  const identity = norm([parameterName, componentIdentityText(component)].filter(Boolean).join(' '));

  if (isDitModelSelector(component, parameter)) return options.modelValue ?? preferredDitModelValue(component);
  if (isFiveHzLmControl(component, parameter)) return false;
  if (isGenerationModeComponent(component, parameter)) return 'custom';
  if (isSimpleQueryComponent(component, parameter)) return '';
  if (/\bis format caption state\b|\bauto score\b|\bauto lrc\b|\bautogen checkbox\b/.test(identity)) return false;
  if (/\b(prompt|caption|captions)\b/.test(parameterName) || isPromptComponent(component, parameter)) return prompt;
  if (/\blyrics?\b/.test(identity)) return '';
  if (/\binstrumental\b/.test(identity)) return !!options.instrumental;
  if (/\b(simple vocal language|vocal language|language)\b/.test(identity)) return 'unknown';
  if (/\btask type\b/.test(identity)) {
    const choices = Array.isArray(props.choices) ? props.choices : [];
    return choices.some(choice => norm(Array.isArray(choice) ? choice[1] ?? choice[0] : choice) === 'text2music')
      ? 'text2music'
      : (componentDefault(component) ?? 'text2music');
  }
  if (/\b(batch size|batch)\b/.test(identity)) return 1;
  if (/\b(audio duration|duration|seconds)\b/.test(identity)) return 30;
  if (/\baudio format\b/.test(identity)) {
    const choices = Array.isArray(props.choices) ? props.choices : [];
    return choices.some(choice => norm(Array.isArray(choice) ? choice[1] ?? choice[0] : choice) === 'mp3')
      ? 'mp3'
      : (componentDefault(component) ?? 'mp3');
  }
  if (/\b(inference steps|steps)\b/.test(identity)) return 8;
  if (/\b(random seed|random seed checkbox|random_seed)\b/.test(identity)) return true;
  if (/\bseed\b/.test(identity)) return '-1';
  if (/\b(reference audio|source audio|audio codes|upload)\b/.test(identity) || /audio|file/.test(type)) return null;
  return componentDefault(component);
}
export function buildGenerationInput(config, candidate, prompt, options = {}) {
  const inputComponents = candidate?.inputComponents || [];
  if (!inputComponents.length) {
    throw new MusicGenerationError('ورودی‌های تولید آهنگ از API سرویس شناسایی نشد.', 503, 'MUSIC_API_INPUTS_MISSING');
  }

  // Gradio's info endpoint can omit trailing State parameters. Do not discard
  // every parameter name just because its array length differs from config.inputs.
  const parameters = Array.isArray(candidate?.endpointInfo?.parameters)
    ? candidate.endpointInfo.parameters
    : [];
  const data = inputComponents.map((component, index) => chooseValue(
    component,
    prompt,
    { instrumental: !!options.instrumental, modelValue: options.modelValue },
    parameters[index] || {}
  ));

  const modeIndex = inputComponents.findIndex((component, index) =>
    isGenerationModeComponent(component, parameters[index] || {}));
  const promptIndex = inputComponents.findIndex((component, index) =>
    isPromptComponent(component, parameters[index] || {}));
  const simpleQueryIndex = inputComponents.findIndex((component, index) =>
    isSimpleQueryComponent(component, parameters[index] || {}));

  if (modeIndex < 0 || promptIndex < 0) {
    throw new MusicGenerationError(
      'پارامترهای Generation Mode و Prompt در ACE-Step قابل تطبیق امن نیستند؛ درخواست ارسال نشد.',
      503,
      'MUSIC_API_SCHEMA_UNSUPPORTED'
    );
  }

  // Always use the Custom/DiT generation path. The Simple path first calls
  // create_sample(), which requires the optional 5Hz LM and returns the exact
  // "5Hz LM not initialized" error seen in production.
  data[modeIndex] = 'custom';
  data[promptIndex] = prompt;
  if (simpleQueryIndex >= 0) data[simpleQueryIndex] = '';

  // ACE-Step v1.5 has four unnamed/hidden LM switches whose defaults are true.
  // Its current generation_wrapper input order is verified against stable
  // anchors above; force all LM-related paths off even when /info metadata is
  // shorter than config.dependencies[].inputs.
  if (isAceStepV15GenerationSignature(inputComponents, parameters)) {
    const forcedValues = new Map([
      [1, 'custom'], [2, ''], [3, 'unknown'], [4, prompt], [5, ''],
      [23, 'text2music'], [29, ''], [30, 'mp3'],
      [32, false], [37, false], [38, false], [39, false],
      [40, false], [41, false], [42, false], [43, false],
      [44, false], [49, false]
    ]);
    for (const [index, value] of forcedValues) {
      if (index < data.length) data[index] = value;
    }
  }

  return data;
}

function hasSafeDiTOnlyInputMapping(candidate, data) {
  const inputComponents = candidate?.inputComponents || [];
  const parameters = Array.isArray(candidate?.endpointInfo?.parameters)
    ? candidate.endpointInfo.parameters
    : [];
  const aceStepV15 = isAceStepV15GenerationSignature(inputComponents, parameters);
  const identities = inputComponents.map((component, index) =>
    norm([parameterText(parameters[index] || {}), componentIdentityText(component)].join(' ')));

  if (!aceStepV15) {
    const hasThinkingControl = identities.some(value => /\bthink(ing)?\b/.test(value));
    const hasMetasControl = identities.some(value => /\bcot metas\b|\buse cot metas\b/.test(value));
    const hasCaptionControl = identities.some(value => /\bcot caption\b|\buse cot caption\b/.test(value));
    const hasLanguageControl = identities.some(value => /\bcot language\b|\buse cot language\b/.test(value));
    if (!(hasThinkingControl && hasMetasControl && hasCaptionControl && hasLanguageControl)) return false;
  }

  const lmIndexes = new Set();
  inputComponents.forEach((component, index) => {
    if (isFiveHzLmControl(component, parameters[index] || {})) lmIndexes.add(index);
  });
  if (aceStepV15) [32, 37, 38, 39, 42].forEach(index => lmIndexes.add(index));
  return lmIndexes.size > 0 && [...lmIndexes].every(index =>
    index < data.length && data[index] === false
  );
}
function sanitizeProviderErrorText(value) {
  return String(value || '')
    .replace(/Bearer\s+[^\s]+/gi, '[redacted]')
    .replace(/\bhf_[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/[\u0000-\u0008\u000B\u000C-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

function responseError(status, bodyText) {
  const detail = sanitizeProviderErrorText(bodyText);
  const runsLimit =
    /zero.?gpu.{0,100}runs?\s+limit|runs?\s+limit.{0,100}zero.?gpu/i.test(detail);
  const quotaExceeded =
    /zerogpu.{0,120}(quota|limit|exceed|remaining)/i.test(detail) ||
    /(quota|daily allowance|runs? per day|run limit).{0,120}(exceed|limit|reached|used up|not enough)/i.test(detail) ||
    /quota exceeded|not enough zero.?gpu quota|zero.?gpu quota is exhausted/i.test(detail);
  const capacityUnavailable =
    /no gpu available|gpu.{0,40}(unavailable|not available)|worker.{0,40}(unavailable|not available)|queue[_ ]full|queue.{0,40}full|capacity.{0,40}(full|unavailable)|temporarily overloaded/i.test(detail);
  const illegalDuration =
    /zerogpu illegal duration|requested gpu duration.{0,80}(maximum|max allowed|exceeds)|requested duration.{0,80}(maximum|max allowed|exceeds)/i.test(detail);

  if (status === 401 || status === 403) {
    return new MusicGenerationError('توکن Hugging Face معتبر نیست یا مجوز لازم را ندارد؛ مقدار HF_TOKEN را در تنظیمات امن Render بررسی کنید.', 503, 'MUSIC_PROVIDER_AUTH');
  }
  if (runsLimit) {
    const error = new MusicGenerationError(
      'Hugging Face سقف مستقل تعداد اجراهای ZeroGPU را برای این درخواست اعمال کرده است. این محدودیت با ثانیه‌های باقی‌مانده در استعلام سهمیه فرق دارد؛ بنابراین ممکن است سهمیهٔ زمانی هنوز موجود باشد. تلاش‌های پیاپی آن را رفع نمی‌کند. پس از رفع محدودیت از سمت Hugging Face دوباره امتحان کنید و در صورت تداوم، اعتبار و نوع دسترسی HF_TOKEN برای احراز هویت X-HF-Authorization را بررسی کنید.',
      429,
      'MUSIC_ZERO_GPU_RUNS_LIMIT'
    );
    error.refundQuotaReservation = true;
    error.providerDetail = detail;
    return error;
  }
  if (quotaExceeded) {
    const retry = detail.match(/(?:try again in|retry (?:after|in))\s+([0-9:]{3,8})/i);
    const retryNote = retry?.[1] ? ' زمان اعلام‌شده برای تلاش بعدی: ' + retry[1] + '.' : '';
    const error = new MusicGenerationError(
      'سهمیهٔ واقعی ZeroGPU این حساب برای درخواست فعلی کافی نیست؛ این محدودیت از سمت Hugging Face است و با تکرار درخواست رفع نمی‌شود.' + retryNote,
      429,
      'MUSIC_DAILY_QUOTA'
    );
    error.refundQuotaReservation = true;
    error.providerDetail = detail;
    return error;
  }
  if (illegalDuration) {
    const error = new MusicGenerationError(
      'مدت پردازش درخواستی از سقف مجاز ZeroGPU بیشتر است؛ زمان یا تنظیمات اجرای میزبان باید اصلاح شود.',
      429,
      'MUSIC_PROVIDER_DURATION_LIMIT'
    );
    error.refundQuotaReservation = true;
    error.providerDetail = detail;
    return error;
  }
  if (capacityUnavailable) {
    const error = new MusicGenerationError(
      'GPU یا صف ACE Music در این لحظه ظرفیت ندارد؛ این خطا به‌تنهایی به معنی تمام‌شدن سهمیهٔ روزانه نیست.',
      503,
      'MUSIC_PROVIDER_CAPACITY'
    );
    error.refundQuotaReservation = true;
    error.providerDetail = detail;
    return error;
  }
  if (status === 429) {
    const error = new MusicGenerationError(
      'درخواست از طرف ACE Music به‌علت محدودیت موقت صف یا تعداد درخواست‌ها رد شد؛ وضعیت سهمیهٔ روزانه از این پاسخ مشخص نیست.',
      429,
      'MUSIC_PROVIDER_RATE_LIMITED'
    );
    error.refundQuotaReservation = true;
    error.providerDetail = detail;
    return error;
  }
  if (status === 503 || status === 502) {
    const error = new MusicGenerationError('سرویس تولید موسیقی Hugging Face فعلاً در دسترس نیست یا در حال راه‌اندازی است.', 503, 'MUSIC_PROVIDER_UNAVAILABLE');
    error.providerDetail = detail;
    return error;
  }
  const error = new MusicGenerationError('سرویس تولید موسیقی درخواست را نپذیرفت؛ لطفاً بعداً دوباره تلاش کنید.', 502, 'MUSIC_PROVIDER_REJECTED');
  error.providerDetail = detail;
  return error;
}

async function checkedJson(response, label) {
  const text = await response.text().catch(() => '');
  if (!response.ok) throw responseError(response.status, text);
  try { return text ? JSON.parse(text) : {}; }
  catch { throw new MusicGenerationError('پاسخ ' + label + ' از سرویس موسیقی معتبر نبود.', 502, 'MUSIC_PROVIDER_BAD_JSON'); }
}

function readSseDataBlock(block) {
  const data = block.split(/\r?\n/).filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim()).join('\n');
  if (!data || data === '[DONE]') return null;
  try { return JSON.parse(data); } catch { return null; }
}

export function extractCompletedQueueOutput(events) {
  for (const event of events) {
    const message = String(event?.msg || event?.type || event?.event || '');
    if (message === 'process_completed' || message === 'complete' || message === 'completed') {
      if (event?.success === false) {
        throw new MusicGenerationError('مدل موسیقی نتوانست این درخواست را کامل کند؛ متن درخواست را ساده‌تر کنید.', 502, 'MUSIC_MODEL_FAILED');
      }
      return event?.output?.data ?? event?.data ?? event?.output ?? event;
    }
    if (message === 'process_failed' || message === 'queue_full' || message === 'error') {
      const detail = String(event?.output?.error || event?.error || event?.message || message);
      throw responseError(message === 'queue_full' ? 429 : 502, detail);
    }
  }
  return null;
}

async function waitForQueueResult(sessionHash, headers, fetchImpl, signal) {
  const url = new URL('/gradio_api/queue/data', SPACE_ORIGIN);
  url.searchParams.set('session_hash', sessionHash);
  const response = await fetchImpl(url, { method: 'GET', headers: { ...headers, Accept: 'text/event-stream' }, signal });
  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '');
    throw responseError(response.status || 502, text);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const events = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      let splitAt;
      while ((splitAt = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, splitAt);
        buffer = buffer.slice(splitAt + 2);
        const event = readSseDataBlock(block);
        if (!event) continue;
        events.push(event);
        if (events.length > 80) events.shift();
        const completed = extractCompletedQueueOutput([event]);
        if (completed !== null) return completed;
      }
    }
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    if (error instanceof MusicGenerationError) throw error;
    throw new MusicGenerationError('اتصال به صف تولید موسیقی قطع شد؛ دوباره تلاش کنید.', 502, 'MUSIC_QUEUE_CONNECTION');
  } finally {
    try { await reader.cancel(); } catch {}
  }
  if (buffer.trim()) {
    const finalEvent = readSseDataBlock(buffer);
    if (finalEvent) events.push(finalEvent);
  }
  const completed = extractCompletedQueueOutput(events);
  if (completed !== null) return completed;
  throw new MusicGenerationError('صف سرویس موسیقی بدون نتیجه بسته شد؛ دوباره تلاش کنید.', 502, 'MUSIC_QUEUE_EMPTY');
}

function referenceFromAudioValue(value) {
  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return { url: raw };
    if (raw.startsWith('/')) return { path: raw };
    if (raw.startsWith('file=/')) return { path: raw.slice(5) };
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  const path = typeof value.path === 'string' ? value.path.trim() : '';
  if (!url && !path) return null;
  return { ...value, ...(url ? { url } : {}), ...(path ? { path } : {}) };
}

function findAudioReference(root, preferredIndices = []) {
  const search = (roots, trustedAudioSlot = false) => {
    const seen = new Set();
    const queue = [...roots];
    while (queue.length) {
      const current = queue.shift();
      if (typeof current === 'string') {
        const reference = referenceFromAudioValue(current);
        if (reference) {
          const looksLikeAudio = /\.(mp3|wav|flac|ogg|oga|m4a|aac|opus)(?:[?#]|$)/i.test(current);
          if (trustedAudioSlot || looksLikeAudio) return reference;
        }
        continue;
      }
      if (!current || typeof current !== 'object' || seen.has(current)) continue;
      seen.add(current);
      if (Array.isArray(current)) {
        queue.push(...current);
        continue;
      }
      const reference = referenceFromAudioValue(current);
      if (reference) {
        const mime = String(current.mime_type || current.mimeType || current.content_type || current.contentType || '').toLowerCase();
        const name = String(current.orig_name || current.filename || current.name || current.path || current.url || '');
        let urlPath = '';
        try { urlPath = new URL(String(current.url || ''), SPACE_ORIGIN).pathname; } catch {}
        const hasAudioHint = mime.startsWith('audio/') ||
          /\.(mp3|wav|flac|ogg|oga|m4a|aac|opus)(?:[?#]|$)/i.test(name) ||
          /\.(mp3|wav|flac|ogg|oga|m4a|aac|opus)$/i.test(urlPath);
        if (trustedAudioSlot || hasAudioHint) return reference;
      }
      for (const value of Object.values(current)) {
        if (value && typeof value === 'object') queue.push(value);
        else if (typeof value === 'string' && /^(?:https?:\/\/|\/|file=\/)/i.test(value)) queue.push(value);
      }
    }
    return null;
  };

  if (Array.isArray(root) && preferredIndices.length) {
    for (const index of preferredIndices) {
      if (!Number.isInteger(index) || index < 0 || index >= root.length) continue;
      const match = search([root[index]], true);
      if (match) return match;
    }
  } else if (!Array.isArray(root) && preferredIndices.includes(0)) {
    const match = search([root], true);
    if (match) return match;
  }
  return search([root], false);
}

function safeAudioUrl(reference) {
  const raw = String(reference?.url || '').trim();
  if (raw) {
    let url;
    try { url = new URL(raw, SPACE_ORIGIN); } catch {}
    if (!url || url.protocol !== 'https:' || url.hostname !== new URL(SPACE_ORIGIN).hostname) {
      throw new MusicGenerationError('نشانی فایل تولیدشده خارج از دامنهٔ معتبر سرویس است.', 502, 'MUSIC_AUDIO_URL_REJECTED');
    }
    return url;
  }
  const filePath = String(reference?.path || '');
  if (!filePath.startsWith('/tmp/gradio/') && !filePath.startsWith('/')) {
    throw new MusicGenerationError('مسیر فایل صوتی تولیدشده معتبر نیست.', 502, 'MUSIC_AUDIO_PATH_INVALID');
  }
  const safePath = filePath.split('/').map((part, index) => index ? encodeURIComponent(part) : '').join('/');
  return new URL('/file=' + safePath, SPACE_ORIGIN);
}

function detectAudioMime(buffer, headerMime, filename) {
  const header = String(headerMime || '').split(';')[0].trim().toLowerCase();
  if (header === 'text/html' || header === 'application/json' || header === 'text/plain') {
    throw new MusicGenerationError('سرویس به‌جای فایل صوتی، پاسخ متنی برگرداند.', 502, 'MUSIC_AUDIO_FORMAT_INVALID');
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return { mime: 'audio/wav', ext: 'wav' };
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC') return { mime: 'audio/flac', ext: 'flac' };
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') return { mime: 'audio/ogg', ext: 'ogg' };
  if (buffer.length >= 3 && buffer.toString('ascii', 0, 3) === 'ID3') return { mime: 'audio/mpeg', ext: 'mp3' };
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return { mime: 'audio/mpeg', ext: 'mp3' };
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: 'm4a' };
  const allowed = new Map([['audio/mpeg', 'mp3'], ['audio/mp3', 'mp3'], ['audio/wav', 'wav'], ['audio/x-wav', 'wav'], ['audio/flac', 'flac'], ['audio/ogg', 'ogg'], ['audio/mp4', 'm4a'], ['audio/aac', 'aac']]);
  if (allowed.has(header)) return { mime: header === 'audio/x-wav' ? 'audio/wav' : header, ext: allowed.get(header) };
  const ext = String(filename || '').split('.').pop().toLowerCase();
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac'].includes(ext)) {
    return { mime: ({ mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac' })[ext], ext };
  }
  throw new MusicGenerationError('فایل برگشتی از مدل، قالب صوتی قابل پخش نداشت.', 502, 'MUSIC_AUDIO_FORMAT_INVALID');
}

function cleanStatusText(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/Bearer\s+[^\s]+/gi, '[redacted]')
    .replace(/\bhf_[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360);
}

function findFailureStatusText(root) {
  const queue = [{ value: root, depth: 0 }];
  const seen = new Set();
  const failurePattern = /model not fully initialized|missing components|model not initialized|not initialized|not initialised|initialization failed|initialisation failed|model not loaded|failed to load|quota|zero.?gpu|capacity|out of memory|cuda.{0,30}memory|timeout|timed out|exception|^\s*❌/i;
  let visited = 0;
  while (queue.length && visited < 180) {
    const { value, depth } = queue.shift();
    visited++;
    if (typeof value === 'string') {
      const cleaned = cleanStatusText(value);
      if (cleaned && failurePattern.test(cleaned)) return cleaned;
      continue;
    }
    if (!value || typeof value !== 'object' || seen.has(value) || depth > 7) continue;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 16)) queue.push({ value: item, depth: depth + 1 });
      continue;
    }
    for (const key of ['value', 'text', 'message', 'error', 'status', 'status_message']) {
      if (value[key] !== undefined && value[key] !== null) {
        queue.push({ value: value[key], depth: depth + 1 });
      }
    }
  }
  return '';
}

export function extractGenerationStatusText(output, statusOutputIndices = []) {
  if (!Array.isArray(output)) return findFailureStatusText(output);

  // Prefer the declared Status output whenever its component can be identified.
  for (const index of Array.isArray(statusOutputIndices) ? statusOutputIndices : []) {
    if (!Number.isInteger(index) || index < 0 || index >= output.length) continue;
    const queue = [{ value: output[index], depth: 0 }];
    const seen = new Set();
    while (queue.length) {
      const { value, depth } = queue.shift();
      if (typeof value === 'string') {
        const cleaned = cleanStatusText(value);
        if (cleaned) return cleaned;
        continue;
      }
      if (!value || typeof value !== 'object' || seen.has(value) || depth > 5) continue;
      seen.add(value);
      if (Array.isArray(value)) {
        for (const item of value.slice(0, 12)) queue.push({ value: item, depth: depth + 1 });
        continue;
      }
      for (const key of ['value', 'text', 'message', 'error', 'status', 'status_message']) {
        if (value[key] !== undefined && value[key] !== null) {
          queue.push({ value: value[key], depth: depth + 1 });
        }
      }
    }
  }

  // Some Space revisions hide/rename the status component. Search only for
  // unmistakable failure phrases so metadata and file URLs are never mistaken
  // for a status message.
  return findFailureStatusText(output);
}
function errorFromGenerationStatus(detail) {
  const value = String(detail || '').slice(0, 360);
  const lower = value.toLowerCase();
  if (/repository not found|401 client error|gatedrepoerror|could not resolve.*repo/.test(lower)) {
    return new MusicGenerationError(
      'مخزن مدل در Space میزبان پیدا نشده است؛ نگاشت MODEL_REPO_MAPPING در خود Space باید با شناسهٔ فعلی مخازن ACE-Music هماهنگ شود. پیام ACE-Step: ' + value,
      503,
      'MUSIC_PROVIDER_MODEL_REPOSITORY_NOT_FOUND'
    );
  }
  if (/quota|daily limit|runs limit|rate limit|exceeded.{0,30}limit/.test(lower)) {
    return new MusicGenerationError('سهمیهٔ سرویس تولید موسیقی تکمیل شده است. پیام ACE-Step: ' + value, 429, 'MUSIC_DAILY_QUOTA');
  }
  if (/zero.?gpu|queue.?full|capacity|service busy|gpu.{0,30}unavailable/.test(lower)) {
    return new MusicGenerationError('ظرفیت موقت سرویس تولید موسیقی در دسترس نیست. پیام ACE-Step: ' + value, 503, 'MUSIC_PROVIDER_CAPACITY');
  }
  if (/model not fully initialized|missing components/.test(lower)) {
    return new MusicGenerationError(
      'چهارچوب اصلی ACE-Step در میزبان بارگذاری نشده است؛ این وضعیت از سمت Space میزبان است، نه متن درخواست. ORBIT X اکنون مدل Turbo را انتخاب می‌کند و گزارش واقعی میزبان را تشخیص می‌دهد. پیام ACE-Step: ' + value,
      503,
      'MUSIC_PROVIDER_MODEL_INIT_FAILED'
    );
  }
  if (/not initialized|not initialised|initialize.{0,30}service|service.{0,30}not ready|model.{0,30}not loaded/.test(lower)) {
    return new MusicGenerationError('مدل موسیقی در سرویس آماده یا بارگذاری نشده است. پیام ACE-Step: ' + value, 503, 'MUSIC_MODEL_NOT_READY');
  }
  if (/out of memory|cuda.{0,20}memory|allocation.{0,20}failed/.test(lower)) {
    return new MusicGenerationError('حافظهٔ پردازشی کافی برای ساخت آهنگ وجود نداشت. پیام ACE-Step: ' + value, 503, 'MUSIC_MODEL_RESOURCE_LIMIT');
  }
  if (/timeout|timed out|time limit/.test(lower)) {
    return new MusicGenerationError('زمان مجاز اجرای مدل موسیقی به پایان رسید. پیام ACE-Step: ' + value, 504, 'MUSIC_MODEL_TIMEOUT');
  }
  if (/error|failed|failure|exception|\bdenied\b|unavailable|invalid/.test(lower)) {
    return new MusicGenerationError('موتور ACE-Step نتوانست آهنگ را تولید کند. علت گزارش‌شده: ' + value, 502, 'MUSIC_MODEL_GENERATION_FAILED');
  }
  return new MusicGenerationError('پاسخ مدل فاقد فایل صوتی بود. وضعیت اعلام‌شده از ACE-Step: ' + value, 502, 'MUSIC_AUDIO_MISSING');
}

async function retrieveAudio(output, headers, fetchImpl, signal, audioOutputIndices = [], statusOutputIndices = []) {
  const reference = findAudioReference(output, audioOutputIndices);
  if (!reference) {
    const statusText = extractGenerationStatusText(output, statusOutputIndices);
    if (statusText) throw errorFromGenerationStatus(statusText);
    throw new MusicGenerationError('مدل پاسخ داد، اما هیچ فایل صوتی معتبری در خروجی یا گزارش وضعیت سرویس پیدا نشد.', 502, 'MUSIC_AUDIO_MISSING');
  }
  const url = safeAudioUrl(reference);
  const response = await fetchImpl(url, { method: 'GET', headers, signal });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw responseError(response.status, text);
  }
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_AUDIO_BYTES) {
    throw new MusicGenerationError('حجم آهنگ تولیدشده از حد مجاز ORBIT X بیشتر است.', 413, 'MUSIC_AUDIO_TOO_LARGE');
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_AUDIO_BYTES) {
    throw new MusicGenerationError('حجم یا محتوای فایل آهنگ تولیدشده معتبر نیست.', 413, 'MUSIC_AUDIO_TOO_LARGE');
  }
  const format = detectAudioMime(buffer, response.headers.get('content-type'), reference.orig_name || reference.filename || reference.name || url.pathname);
  return {
    audioBase64: buffer.toString('base64'),
    mimeType: format.mime,
    filename: 'ORBIT-X-song.' + format.ext,
    sizeBytes: buffer.length
  };
}

export async function generateAceStepMusic({ prompt, token, instrumental = false, fetchImpl = fetch }) {
  const cleanPrompt = String(prompt || '').trim().slice(0, MAX_PROMPT_CHARS);
  const secret = String(token || '').trim();
  if (!secret) throw new MusicGenerationError('تولید آهنگ هنوز فعال نشده است؛ مدیر سرویس باید HF_TOKEN را در تنظیمات امن Render ثبت کند.', 503, 'MUSIC_GENERATION_NOT_CONFIGURED');
  if (cleanPrompt.length < 6) throw new MusicGenerationError('برای ساخت آهنگ، توضیح سبک، حال‌وهوا یا موضوع آن را کمی کامل‌تر بنویسید.', 400, 'MUSIC_PROMPT_TOO_SHORT');

  const headers = {
    'X-HF-Authorization': 'Bearer ' + secret,
    'Content-Type': 'application/json'
  };
  const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  let queueSubmitted = false;
  try {
    const [configResponse, infoResponse] = await Promise.all([
      fetchImpl(SPACE_ORIGIN + '/config', { headers: { 'X-HF-Authorization': headers['X-HF-Authorization'] }, signal }),
      fetchImpl(SPACE_ORIGIN + '/gradio_api/info', { headers: { 'X-HF-Authorization': headers['X-HF-Authorization'] }, signal })
    ]);
    const config = await checkedJson(configResponse, 'پیکربندی');
    const info = await checkedJson(infoResponse, 'API');
    const candidate = discoverGenerationDependency(config, info);
    const readiness = inspectSpaceInitialization(config);
    const modelValue = resolveInitializedDitModel(config, readiness);
    const data = buildGenerationInput(config, candidate, cleanPrompt, { instrumental, modelValue });
    const parameters = Array.isArray(candidate?.endpointInfo?.parameters) ? candidate.endpointInfo.parameters : [];
    const modeIndex = candidate.inputComponents.findIndex((component, index) =>
      isGenerationModeComponent(component, parameters[index] || {}));
    const aceStepV15 = isAceStepV15GenerationSignature(candidate.inputComponents, parameters);
    const modelIndex = candidate.inputComponents.findIndex((component, index) =>
      isDitModelSelector(component, parameters[index] || {}));
    const selectedModel = modelIndex >= 0 ? data[modelIndex] : null;
    if (modeIndex < 0 || data[modeIndex] !== 'custom' || !hasSafeDiTOnlyInputMapping(candidate, data)) {
      throw new MusicGenerationError(
        'مسیر تولید بدون 5Hz LM در API فعلی ACE-Step قابل تأیید نیست؛ برای جلوگیری از فراخوانی مدل کمکی، درخواست ارسال نشد.',
        503,
        'MUSIC_API_LM_PATH_UNSAFE'
      );
    }
    console.info('[ORBIT X] ACE-Step request mapped:', {
      apiName: candidate.apiName || 'unnamed',
      inputCount: data.length,
      generationMode: data[modeIndex],
      selectedModel,
      initializationStatusAvailable: readiness.known,
      initializedModelCount: readiness.readyModels.length,
      aceStepV15Schema: aceStepV15,
      lmControlsDisabled: true
    });
    const sessionHash = randomUUID();
    queueSubmitted = true;
    const joinResponse = await fetchImpl(SPACE_ORIGIN + '/gradio_api/queue/join', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data, fn_index: Number(candidate.dep.id), session_hash: sessionHash }),
      signal
    });
    const joinResult = await checkedJson(joinResponse, 'صف تولید');
    if (!joinResult || (!joinResult.event_id && !joinResult.success && joinResult.error)) {
      throw new MusicGenerationError('درخواست وارد صف تولید موسیقی نشد؛ سرویس را دوباره امتحان کنید.', 502, 'MUSIC_QUEUE_REJECTED');
    }
    const output = await waitForQueueResult(sessionHash, headers, fetchImpl, signal);
    return await retrieveAudio(
      output,
      headers,
      fetchImpl,
      signal,
      candidate.audioOutputIndices || [],
      candidate.statusOutputIndices || []
    );
  } catch (error) {
    if (error instanceof MusicGenerationError) {
      if (!queueSubmitted) error.beforeQueue = true;
      throw error;
    }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new MusicGenerationError('تولید آهنگ بیش از زمان مجاز طول کشید؛ کمی بعد دوباره تلاش کنید.', 504, 'MUSIC_GENERATION_TIMEOUT');
    }
    const status = Number(error?.status) || 502;
    throw responseError(status, error?.message || '');
  }
}
