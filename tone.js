// Lightweight, request-local communication adaptation.
// This deliberately adapts delivery style, not the user's identity or psychological profile.
const DETAILED = /با\s*دقت|مرحله\s*به\s*مرحله|گام\s*به\s*گام|با\s*جزئیات|کامل\s*توضیح|موشکافانه|thorough|step\s*by\s*step|in\s*detail|explain\s+fully/i;
const BRIEF = /خلاصه|مختصر|کوتاه\s*بگو|فقط\s*جواب|بدون\s*توضیح|quick\s+answer|briefly|be\s+concise|just\s+the\s+answer/i;
const TECHNICAL = /\b(api|http|https|sql|javascript|typescript|python|html|css|json|server|database|debug|deploy|github|render|neon|algorithm|code)\b|کد|برنامه.?نویسی|سرور|پایگاه.?داده|دیباگ|خطا|ریاضی|معادله|مشتق|انتگرال|تابع|فرمول/i;
const TROUBLE = /کار\s*نمی.?کنه|کار\s*نمی.?کند|خراب|مشکل|خطا|نشد|دوباره|عصبان|کلافه|frustrat|doesn.?t work|broken|error|failed|urgent/i;
const CASUAL = /سلام|درود|مرسی|ممنون|دمت\s*گرم|عالیه|😊|😄|😂|✨|hey|hi\b|thanks|awesome/i;

export function buildStyleGuidance(message, history = []) {
  const latest = String(message || '').trim();
  const recentUserText = Array.isArray(history)
    ? history.filter(item => item && item.role === 'user' && typeof item.content === 'string').slice(-3).map(item => item.content).join(' ')
    : '';
  const combined = latest + ' ' + recentUserText;
  const details = DETAILED.test(latest);
  const brief = BRIEF.test(latest);
  const technical = TECHNICAL.test(latest);
  const trouble = TROUBLE.test(latest);
  const casual = CASUAL.test(latest);

  const guidance = [
    'Communication adaptation for this reply (derived only from the wording in this conversation; do not label or diagnose the user):',
    'Keep the language consistent with the latest user message.',
    brief && !details
      ? 'Be concise and answer directly; omit background unless needed for correctness or safety.'
      : details
        ? 'Give a thorough, carefully checked answer with clear steps, assumptions, and a short verification/checklist when useful.'
        : 'Use a balanced level of detail: answer directly, then add only the explanation that helps.',
    technical
      ? 'For technical or mathematical content, be rigorous and structured; distinguish verified facts from assumptions, show calculations or concrete steps when useful, and never claim an action or test that was not performed.'
      : 'Use plain, natural wording and explain unfamiliar terms without talking down to the user.',
    trouble
      ? 'The wording suggests the user may be dealing with a problem: stay calm and respectful, acknowledge the issue briefly, avoid blame or defensive language, and prioritize the next actionable step.'
      : casual
        ? 'A friendly, conversational tone is appropriate, while remaining respectful and not overfamiliar.'
        : 'Use a warm, respectful, neutral tone.',
    'If the user explicitly requests a tone, format, or level of detail, that request overrides these heuristics.',
    'Do not imitate hostility, exaggerate slang, use pet names, infer sensitive traits, or create a persistent personality profile. Adapt the response, not the user.'
  ];
  return guidance.join(' ');
}
