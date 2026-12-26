import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const [store, chat, pages] = await Promise.all([
  readFile(new URL('public/orbitx-attachment-store.js', root), 'utf8'),
  readFile(new URL('client/parts/v1495/part-060.txt', root), 'utf8'),
  readFile(new URL('src/pages.js', root), 'utf8')
]);

assert.ok(store.includes("index('chat')") && store.includes("source.openCursor(chat, 'prev')"), 'lookup must read only the active chat and scan newest-first');
assert.ok(store.includes('chat !== chatId()'), 'chat switches during lookup must cancel stale results');
assert.ok(store.includes('window.ORBITX_ATTACHMENT_HISTORY = Object.freeze({ findLatestForFollowUp })'), 'the existing IndexedDB attachment store must expose a narrow lookup API');
assert.ok(store.includes("if (mode === 'audio') candidates = candidates.slice(0, 1)"), 'audio follow-ups must select a single track for Gemini');
assert.ok(store.includes('maxTotalBytes = 15 * 1024 * 1024'), 'restored file context must stay within the existing per-message upload envelope');
assert.ok(store.includes('scanned >= 80'), 'lookup must bound its IndexedDB scan');

assert.ok(chat.includes('function orbitFileFollowupIntent(message)'), 'chat must recognize file-referencing follow-up prompts');

const intentStart = chat.indexOf('function orbitFileFollowupIntent(message){');
const intentEnd = chat.indexOf('async function orbitResolvePreviousAttachmentContext', intentStart);
assert.ok(intentStart >= 0 && intentEnd > intentStart, 'file follow-up intent function must remain extractable');
const detectIntent = vm.runInNewContext(chat.slice(intentStart, intentEnd) + '\norbitFileFollowupIntent;');
assert.equal(detectIntent('این آهنگ قبلی رو تحلیل کن')?.kind, 'audio');
assert.equal(detectIntent('این MP3 رو متن‌نگاری کن')?.kind, 'audio');
assert.equal(detectIntent('متنشو بده')?.kind, 'any');
assert.equal(detectIntent('این فایل PDF رو خلاصه کن')?.kind, 'document');
assert.equal(detectIntent('Analyze the previous file')?.kind, 'document');
assert.equal(detectIntent('توضیحش بده')?.kind, 'any');
assert.equal(detectIntent('سبکش چطوره')?.kind, 'audio');
assert.equal(detectIntent('مدتش چقدره')?.kind, 'audio');
assert.equal(detectIntent('خواننده‌ش کیه')?.kind, 'audio');
assert.equal(detectIntent('یه آهنگ بساز'), null, 'new song generation must not attach an older song');
assert.equal(detectIntent('درباره سبک موسیقی توضیح بده'), null, 'general music questions must not attach an older track');
assert.equal(detectIntent('این رو بررسی کن'), null, 'ambiguous pronouns must not attach an unrelated prior file');
assert.equal(detectIntent('Explain how to make an MP3'), null, 'how-to questions must not attach old audio');

assert.ok(chat.includes('async function orbitResolvePreviousAttachmentContext(message,extra)'), 'chat must resolve previous attachments before sending the next request');
assert.ok(chat.includes("requestExtra={...extra,attachments:prior.files,attachmentContext:prior.context}"), 'previous files must be added to the model request without changing the displayed user message');
assert.ok(chat.includes('orbitRemoteReply(q,requestExtra)'), 'model request must receive the recovered attachment data');
assert.ok(chat.includes('let rich=extra.attachments.length+extra.tools.length>0;'), 'follow-up file context must be treated as an attachment request');
assert.ok(chat.includes("const endpoint=audioFiles.length&&geminiCompatible?ORBIT_PROVIDER_ENDPOINTS.gemini:"), 'one supported audio track must use Gemini audio understanding');
assert.ok(chat.includes("(attachments.length?'/api/chat':ORBIT_REMOTE_CONFIG.endpoint)"), 'all non-native file formats, images and multiple tracks must use the provider-independent file-analysis route');
assert.ok(chat.includes('const requestMessage=attachmentContext?message+'), 'the model must be told that the attachment came from an earlier message in this chat');

assert.ok(pages.includes('orbitx-attachment-store.js?v=1.2.0-chat-followup-file-context'), 'the attachment lookup runtime must be cache-busted');
console.log('[ORBIT X] previous-chat attachment context checks passed: same-chat scope, newest-first bounded lookup, audio selection, safe file limits, and provider-independent fallback.');
