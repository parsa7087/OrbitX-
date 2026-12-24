import { randomUUID } from 'node:crypto';

const SPACE_ORIGIN = 'https://ace-music-ace-step-v1-5.hf.space';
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

export function discoverGenerationDependency(config, info = {}) {
  const components = new Map((Array.isArray(config?.components) ? config.components : [])
    .filter(item => item && item.id !== undefined)
    .map(item => [String(item.id), item]));
  const deps = Array.isArray(config?.dependencies) ? config.dependencies : [];
  const endpoints = info?.named_endpoints && typeof info.named_endpoints === 'object'
    ? Object.entries(info.named_endpoints) : [];

  const candidates = deps.map(dep => {
    // Keep every Gradio input slot in its original position. Filtering missing
    // config components shifts later values and can accidentally re-enable LM flags.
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
    const labels = inputComponents.map(componentLabel).join(' ');
    const audioOutput = outputComponents.some(isAudioComponent);
    const hasPrompt = /\b(prompt|caption|description|simple query|song description)\b/.test(labels);
    const hasLyrics = /\blyrics?\b/.test(labels);
    const apiName = String(dep.api_name || '').replace(/^\/+/, '');
    const endpointInfo = endpoints.find(([name]) => name.replace(/^\/+/, '') === apiName)?.[1];
    let score = (audioOutput ? 100 : 0) + (hasPrompt ? 35 : 0) + (hasLyrics ? 10 : 0);
    if (/generate|music|audio/i.test(apiName)) score += 12;
    if (dep.queue !== false) score += 1;
    return { dep, inputIds, inputComponents, outputComponents, audioOutputIndices, statusOutputIndices, audioOutput, hasPrompt, score, endpointInfo, apiName };
  }).filter(item => item.audioOutput && item.hasPrompt && Number.isInteger(Number(item.dep.id)));

  candidates.sort((a, b) => b.score - a.score);
  if (!candidates.length) {
    throw new MusicGenerationError(
      'ساختار API سرویس موسیقی تغییر کرده یا خروجی صوتی آن قابل تشخیص نیست؛ برای جلوگیری از ارسال درخواست اشتباه، تولید متوقف شد.',
      503,
      'MUSIC_API_SCHEMA_UNSUPPORTED'
    );
  }
  return candidates[0];
}

function isFiveHzLmControl(component, parameter = {}) {
  // Prefer Gradio's named API parameter over translated or version-specific UI
  // labels. The hosted Space may localize labels or expose these as switches.
  const text = norm([
    parameter?.parameter_name,
    parameter?.name,
    parameter?.label,
    componentLabel(component),
    component?.props?.elem_id,
    component?.props?.name
  ].filter(Boolean).join(' '));

  return /\bthink(ing)?\b/.test(text) ||
    /\b(?:use )?cot (?:meta|metas|metadata|caption|language|lyrics)\b/.test(text) ||
    /\bcaption ?rewrite\b/.test(text) ||
    /\bparallel ?thinking\b/.test(text) ||
    /\ballow lm batch\b/.test(text) ||
    /\blm batch\b/.test(text);
}

function chooseValue(component, prompt, options, parameter = {}) {
  const label = componentLabel(component);
  const type = componentType(component);
  const props = component?.props || {};
  // The hosted Space's DiT-only path must never depend on an optional 5Hz LM.
  if (isFiveHzLmControl(component, parameter)) return false;
  if (/\b(prompt|caption|description|simple query|song description)\b/.test(label)) return prompt;
  if (/\blyrics?\b/.test(label)) return '';
  if (/\binstrumental\b/.test(label)) return !!options.instrumental;
  if (/\b(vocal language|language)\b/.test(label)) return 'unknown';
  if (/\b(task type|task)\b/.test(label)) {
    const choices = Array.isArray(props.choices) ? props.choices : [];
    return choices.includes('text2music') ? 'text2music' : (componentDefault(component) ?? 'text2music');
  }
  if (/\b(batch size|batch)\b/.test(label)) return 1;
  if (/\b(audio duration|duration|seconds)\b/.test(label)) return 30;
  if (/\baudio format\b/.test(label)) {
    const choices = Array.isArray(props.choices) ? props.choices : [];
    return choices.includes('mp3') ? 'mp3' : (componentDefault(component) ?? 'mp3');
  }
  if (/\b(inference steps|steps)\b/.test(label)) return 8;
  if (/\b(thinking|think)\b/.test(label)) return false;
  if (/\b(random seed|random_seed)\b/.test(label)) return true;
  if (/\bseed\b/.test(label)) return '-1';
  if (/\b(generation mode|mode)\b/.test(label)) return 'custom';
  if (/\b(reference audio|source audio|audio codes|upload)\b/.test(label) || /audio|file/.test(type)) return null;
  return componentDefault(component);
}

export function buildGenerationInput(config, candidate, prompt, options = {}) {
  const inputComponents = candidate?.inputComponents || [];
  if (!inputComponents.length) {
    throw new MusicGenerationError('ورودی‌های تولید آهنگ از API سرویس شناسایی نشد.', 503, 'MUSIC_API_INPUTS_MISSING');
  }
  const parameters = Array.isArray(candidate?.endpointInfo?.parameters) &&
    candidate.endpointInfo.parameters.length === inputComponents.length
    ? candidate.endpointInfo.parameters
    : [];
  return inputComponents.map((component, index) => chooseValue(
    component,
    prompt,
    { instrumental: !!options.instrumental },
    parameters[index] || {}
  ));
}

function responseError(status, bodyText) {
  const text = String(bodyText || '').replace(/\s+/g, ' ').slice(0, 500);
  if (status === 401 || status === 403) {
    return new MusicGenerationError('توکن Hugging Face معتبر نیست یا مجوز لازم را ندارد؛ مقدار HF_TOKEN را در تنظیمات امن Render بررسی کنید.', 503, 'MUSIC_PROVIDER_AUTH');
  }
  if (status === 429 || /zerogpu|quota|runs limit|exceeded.*limit|daily.*limit/i.test(text)) {
    return new MusicGenerationError('سهمیهٔ رایگان روزانه یا ظرفیت GPU سرویس موسیقی تکمیل شده است؛ بعداً دوباره تلاش کنید.', 429, 'MUSIC_DAILY_QUOTA');
  }
  if (status === 503 || status === 502) {
    return new MusicGenerationError('سرویس تولید موسیقی Hugging Face فعلاً در دسترس نیست یا در حال راه‌اندازی است.', 503, 'MUSIC_PROVIDER_UNAVAILABLE');
  }
  return new MusicGenerationError('سرویس تولید موسیقی درخواست را نپذیرفت؛ لطفاً بعداً دوباره تلاش کنید.', 502, 'MUSIC_PROVIDER_REJECTED');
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
      const detail = String(event?.output?.error || event?.error || event?.message || '');
      throw new MusicGenerationError(
        /zerogpu|quota|limit/i.test(detail)
          ? 'سهمیهٔ رایگان روزانه یا ظرفیت GPU سرویس موسیقی تکمیل شده است؛ بعداً دوباره تلاش کنید.'
          : 'مدل موسیقی درخواست را پردازش نکرد؛ کمی بعد دوباره تلاش کنید.',
        /quota|limit/i.test(detail) ? 429 : 502,
        /quota|limit/i.test(detail) ? 'MUSIC_DAILY_QUOTA' : 'MUSIC_MODEL_FAILED'
      );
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

export function extractGenerationStatusText(output, statusOutputIndices = []) {
  if (!Array.isArray(output) || !Array.isArray(statusOutputIndices) || !statusOutputIndices.length) return '';
  for (const index of statusOutputIndices) {
    if (!Number.isInteger(index) || index < 0 || index >= output.length) continue;
    const queue = [output[index]];
    const seen = new Set();
    while (queue.length) {
      const value = queue.shift();
      if (typeof value === 'string') {
        const cleaned = value
          .replace(/<[^>]*>/g, ' ')
          .replace(/Bearer\s+[^\s]+/gi, '[redacted]')
          .replace(/\bhf_[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
          .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 360);
        if (cleaned && !/^\[object Object\]$/i.test(cleaned)) return cleaned;
        continue;
      }
      if (!value || typeof value !== 'object' || seen.has(value)) continue;
      seen.add(value);
      if (Array.isArray(value)) {
        queue.push(...value.slice(0, 12));
        continue;
      }
      for (const key of ['value', 'text', 'message', 'error', 'status']) {
        if (value[key] !== undefined && value[key] !== null) queue.push(value[key]);
      }
    }
  }
  return '';
}

function errorFromGenerationStatus(detail) {
  const value = String(detail || '').slice(0, 360);
  const lower = value.toLowerCase();
  if (/quota|daily limit|runs limit|rate limit|exceeded.{0,30}limit/.test(lower)) {
    return new MusicGenerationError('سهمیهٔ سرویس تولید موسیقی تکمیل شده است. پیام ACE-Step: ' + value, 429, 'MUSIC_DAILY_QUOTA');
  }
  if (/zero.?gpu|queue.?full|capacity|service busy|gpu.{0,30}unavailable/.test(lower)) {
    return new MusicGenerationError('ظرفیت موقت سرویس تولید موسیقی در دسترس نیست. پیام ACE-Step: ' + value, 503, 'MUSIC_PROVIDER_CAPACITY');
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
  try {
    const [configResponse, infoResponse] = await Promise.all([
      fetchImpl(SPACE_ORIGIN + '/config', { headers: { 'X-HF-Authorization': headers['X-HF-Authorization'] }, signal }),
      fetchImpl(SPACE_ORIGIN + '/gradio_api/info', { headers: { 'X-HF-Authorization': headers['X-HF-Authorization'] }, signal })
    ]);
    const config = await checkedJson(configResponse, 'پیکربندی');
    const info = await checkedJson(infoResponse, 'API');
    const candidate = discoverGenerationDependency(config, info);
    const data = buildGenerationInput(config, candidate, cleanPrompt, { instrumental });
    const sessionHash = randomUUID();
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
    if (error instanceof MusicGenerationError) throw error;
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new MusicGenerationError('تولید آهنگ بیش از زمان مجاز طول کشید؛ کمی بعد دوباره تلاش کنید.', 504, 'MUSIC_GENERATION_TIMEOUT');
    }
    const status = Number(error?.status) || 502;
    throw responseError(status, error?.message || '');
  }
}
