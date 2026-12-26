# نقشهٔ پروژه ORBIT X

این فایل می‌گوید «برای تغییر هر چیز، کدام فایل را باید باز کرد». مسیرها نسبت به ریشهٔ ریپو هستند.

برای روال امن ساخت شاخه، اجرای تست‌ها و انتشار، [راهنمای توسعه](DEVELOPMENT.md) را ببینید.

## برای تغییر X، کجا بروم؟

| می‌خواهم تغییر بدهم | فایل |
|---|---|
| ظاهر و رفتار صفحهٔ اصلی چت (HTML، CSS، JS داخلی) | `client/parts/v1495/part-001.txt … part-070.txt` |
| دکمهٔ مکالمه، میوت، حالت مکالمه | `public/orbitx-conversation-mode.js` |
| موتور صوتی سمت کاربر | `public/orbit-voice.js` |
| فرمان صوتی برنامه (کنترل با صدا) | `public/orbitx-voice-control.js`، `-nlu.js`، `-registry.js`؛ [راهنما](VOICE-CONTROL.md) |
| مسیرهای صوتی سرور (`/api/voice/status`، `/voices`، `/token`) | `src/voice-router.cjs` |
| اتصال WebSocket به Gemini Live (`/api/voice/gemini-live`) | `src/gemini-live-proxy.js` |
| صفحهٔ راه‌اندازی صدا و `POST /api/voice/setup` | `public/voice-setup.html` و `server.js` |
| نمایش پیام‌ها (Markdown و LaTeX) | `public/orbitx-message-renderer.js`، `.css`، `public/orbitx-latex-document-renderer.js` |
| اسکرول افقی جدول و کد در چت | `public/orbitx-chat-table-drag.js` |
| حافظهٔ گفتگو (Neon) در سرور | `src/memory.js` |
| حافظهٔ گفتگو در مرورگر | `public/orbitx-memory-bridge-v1428.js` |
| تحلیل فایل‌های متنی، اسناد، تصویر و صوت (Whisper + Gemma) و ساخت فایل قابل‌دانلود | `src/files.cjs`، middleware پیوست در `server.js` |
| کارت فایل‌ها در چت | `public/orbitx-file-studio.js` |
| نگه‌داشتن پیوست‌ها بعد از رفرش | `public/orbitx-attachment-store.js` |
| پلیر فایل‌های صوتی ارسالی (MP3 و …): کارت، موج، ولوم، نمای مداری | `public/orbitx-audio-player.js` |
| تصاویر ساخته‌شده | `public/orbitx-image-studio.js` و مسیر `/api/images/cloudflare` در `server.js` |
| گفتار فارسی (TTS) | `POST /api/tts/persian` در `server.js`، `src/tts-fallback.js`، `src/farsihoosh-tts.js` |
| استریم GapGPT | `src/gapgpt-stream.js` |
| ارائه‌دهندگان چت | `server.js`: Groq `/api/chat`، Cloudflare `/api/chat/cloudflare`، Gemini `/api/chat/gemini`، GapGPT `/api/chat/gapgpt` |

برای پیدا کردن یک متن داخل صفحه: `grep -l "متن" client/parts/v1495/*`

## صفحه‌ها
- `/` (`public/index.html`) کاربر را به `/ORBIT_X_v1495.html` می‌فرستد.
- `/ORBIT_X_v1495.html` همان صفحهٔ زنده است. `src/pages.js` (که از `server.js` فراخوانی می‌شود) هنگام درخواست، پارت‌ها را به‌ترتیب به هم می‌چسباند و اسکریپت‌های `public/` را به آن اضافه می‌کند. پارت‌ها را جدا ویرایش کنید و خروجی چسبیده را دستی نسازید.
- پارت‌های هر نسخه در `client/parts/vNNNN/` هستند (`v1346`، `v1359`، `v1361`، `v1428`، `v1495`). این پوشه بیرون از `public/` است، پس خود پارت‌ها از اینترنت قابل‌دانلود نیستند و فقط `server.js` آن‌ها را می‌خواند.
- نسخه‌های قدیمی‌تر (`v1325`، `v1357` تا `v1361`، `v1428`) هنوز از مسیر خودشان سرو می‌شوند. بدون بررسی حذفشان نکنید.

## متغیرهای محیطی
فقط نام‌ها در `.env.example` هستند و مقدارهای واقعی فقط در تنظیمات Environment سرویس Render قرار می‌گیرند. متغیرهایی مانند `GROQ_*`، `CLOUDFLARE_*`، `GAPGPT_*`، `CILLA_*`، `DATABASE_URL` و `MEMORY_SECRET` در کد خوانده می‌شوند.
برای پیدا کردن ارجاع‌های مستقیم به متغیرهای محیطی در فایل‌های اجرایی (شامل ماژول‌های `src/` و فایل‌های `public/` و `scripts/`)، از دستور بازگشتی زیر استفاده کنید:

```sh
find server.js src public scripts -type f \( -name '*.js' -o -name '*.cjs' -o -name '*.mjs' \) -exec grep -ohE 'process\.env\.[A-Z0-9_]+' {} + | sort -u
```

این جست‌وجو فقط ارجاع‌های مستقیم `process.env.NAME` را نشان می‌دهد؛ دسترسی‌های پویا یا نام‌هایی که در زمان اجرا ساخته می‌شوند ممکن است در خروجی نباشند.

## چک‌ها
- `npm run check` همهٔ چک‌های `scripts/` را به‌ترتیب اجرا می‌کند و `npm run check:quiet` همان را با خروجی کوتاه.
- روی Render هنگام `npm install` همین چک‌ها اجرا می‌شود (`scripts/build-gate.mjs`)؛ چک خراب یعنی بیلد شکست می‌خورد و نسخهٔ قبلی زنده می‌ماند.
- چندین چک متن `server.js` و `src/pages.js` و مسیر دقیق فایل‌ها را می‌خوانند.

## قبل از جابه‌جایی یا تغییر نام فایل‌ها
این جاها به مسیر فایل‌ها وابسته‌اند و باید با هم عوض شوند:
1. `server.js` و `src/pages.js` (importها، مسیرهای `readFile`، `express.static` و آدرس اسکریپت‌ها در صفحه)
2. فایل‌های `scripts/check-*.mjs`
3. زنجیرهٔ `check` در `package.json`
4. مسیرهای `paths` در `.github/workflows/orbitx-server-syntax.yml`

بعد از تغییر، `npm run check` باید کامل پاس شود.

## دیپلوی
سرویس اصلی Render (`orbit-x-ai`) از یک شاخهٔ مشخص خودکار دیپلوی می‌شود: هر کامیت روی آن شاخه روی سایت زنده می‌رود. تغییرهای آزمایشی را روی شاخهٔ جدا بسازید و فقط بعد از چک‌ها به شاخهٔ دیپلوی بیاورید.
