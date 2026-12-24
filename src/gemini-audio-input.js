const MAX_IMAGES = 3;
const MAX_IMAGE_BASE64_CHARS = 16 * 1024 * 1024;
const MAX_TOTAL_BASE64_CHARS = 20 * 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

const AUDIO_MIME_ALIASES = new Map([
  ['audio/mpeg', 'audio/mpeg'],
  ['audio/mp3', 'audio/mpeg'],
  ['audio/wav', 'audio/wav'],
  ['audio/x-wav', 'audio/wav'],
  ['audio/wave', 'audio/wav'],
  ['audio/vnd.wave', 'audio/wav'],
  ['audio/flac', 'audio/flac'],
  ['audio/x-flac', 'audio/flac'],
  ['audio/aac', 'audio/aac'],
  ['audio/x-aac', 'audio/aac'],
  ['audio/ogg', 'audio/ogg'],
  ['audio/aiff', 'audio/aiff'],
  ['audio/x-aiff', 'audio/aiff'],
  ['audio/m4a', 'audio/m4a'],
  ['audio/x-m4a', 'audio/m4a'],
  ['audio/opus', 'audio/opus'],
  ['audio/webm', 'audio/webm']
]);

const AUDIO_EXTENSION_MIME = new Map([
  ['mp3', 'audio/mpeg'],
  ['wav', 'audio/wav'],
  ['flac', 'audio/flac'],
  ['aac', 'audio/aac'],
  ['ogg', 'audio/ogg'],
  ['aiff', 'audio/aiff'],
  ['aif', 'audio/aiff'],
  ['m4a', 'audio/m4a'],
  ['opus', 'audio/opus'],
  ['webm', 'audio/webm']
]);

export class GeminiAttachmentError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'GeminiAttachmentError';
    this.status = status;
    this.code = code;
  }
}

function fail(status, code, message) {
  throw new GeminiAttachmentError(status, code, message);
}

function extensionOf(name) {
  const match = /\.([a-z0-9]{1,8})$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

function audioMimeFor(headerMime, name) {
  const declared = String(headerMime || '').trim().toLowerCase().split(';')[0];
  const canonical = AUDIO_MIME_ALIASES.get(declared);
  if (canonical) return canonical;
  if (declared === 'audio/mp4' && extensionOf(name) === 'm4a') return 'audio/m4a';
  if (declared === 'application/octet-stream' || declared === 'binary/octet-stream' || !declared) {
    return AUDIO_EXTENSION_MIME.get(extensionOf(name)) || '';
  }
  return '';
}

function decodedBase64Bytes(value) {
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor(value.length * 3 / 4) - padding);
}

/**
 * Convert the existing ORBIT X data-URL attachment format into Gemini
 * generateContent inlineData parts. No upload service or new browser UI needed.
 */
export function parseGeminiAttachments(attachments) {
  if (attachments == null) attachments = [];
  if (!Array.isArray(attachments)) {
    fail(400, 'GEMINI_ATTACHMENT_BAD_REQUEST', 'فهرست پیوست‌ها معتبر نیست.');
  }
  if (attachments.length > 4) {
    fail(413, 'GEMINI_ATTACHMENT_COUNT', 'برای تحلیل صوت، حداکثر یک فایل صوتی و سه تصویر را هم‌زمان ارسال کنید.');
  }

  const imageParts = [];
  const audioParts = [];
  let imageChars = 0;
  let totalEncodedChars = 0;

  for (const file of attachments) {
    const dataUrl = typeof file?.data === 'string' ? file.data : '';
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(dataUrl);
    if (!match) {
      fail(415, 'GEMINI_ATTACHMENT_FORMAT', 'قالب یکی از پیوست‌ها پشتیبانی نمی‌شود؛ فایل را با قالب اصلی و معتبر دوباره انتخاب کنید.');
    }

    const headerMime = match[1].toLowerCase();
    const encoded = match[2];
    totalEncodedChars += encoded.length;
    if (totalEncodedChars > MAX_TOTAL_BASE64_CHARS) {
      fail(413, 'GEMINI_ATTACHMENT_TOTAL_SIZE', 'حجم رمزگذاری‌شدهٔ مجموع پیوست‌ها از حد مجاز این درخواست بیشتر است. فایل‌ها را جداگانه ارسال کنید.');
    }

    if (/^image\//i.test(headerMime)) {
      if (!/^image\/(?:png|jpeg|webp)$/i.test(headerMime)) {
        fail(415, 'GEMINI_IMAGE_FORMAT', 'برای تصویر فقط قالب‌های PNG، JPEG و WebP پشتیبانی می‌شوند.');
      }
      if (imageParts.length >= MAX_IMAGES) {
        fail(413, 'GEMINI_IMAGE_LIMIT', 'در هر درخواست حداکثر سه تصویر مجاز است.');
      }
      imageChars += encoded.length;
      if (imageChars > MAX_IMAGE_BASE64_CHARS) {
        fail(413, 'GEMINI_IMAGE_SIZE', 'حجم مجموع تصویرها بیش از حد مجاز است.');
      }
      imageParts.push({ inlineData: { mimeType: headerMime, data: encoded } });
      continue;
    }

    const audioMime = audioMimeFor(headerMime, file?.name);
    if (audioMime) {
      if (audioParts.length) {
        fail(413, 'GEMINI_AUDIO_LIMIT', 'در هر پیام فقط یک فایل صوتی برای تحلیل ارسال کنید.');
      }
      if (decodedBase64Bytes(encoded) > MAX_AUDIO_BYTES) {
        fail(413, 'GEMINI_AUDIO_SIZE', 'حجم فایل صوتی برای تحلیل با Gemini نباید بیشتر از ۸ مگابایت باشد.');
      }
      audioParts.push({ inlineData: { mimeType: audioMime, data: encoded } });
      continue;
    }

    if (/^audio\//i.test(headerMime) || /\.(?:mp3|wav|flac|aac|ogg|aiff?|opus|m4a|webm)$/i.test(String(file?.name || ''))) {
      fail(415, 'GEMINI_AUDIO_FORMAT', 'قالب صوتی پشتیبانی نمی‌شود. از MP3، WAV، FLAC، AAC، OGG یا AIFF استفاده کنید.');
    }
    fail(415, 'GEMINI_ATTACHMENT_FORMAT', 'در مسیر Gemini فقط تصویر و فایل صوتیِ پشتیبانی‌شده قابل تحلیل است.');
  }

  return { imageParts, audioParts };
}
