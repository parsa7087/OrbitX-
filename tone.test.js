import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStyleGuidance } from './tone.js';

test('explicit brevity request produces concise guidance', () => {
  assert.match(buildStyleGuidance('فقط جواب کوتاه بده'), /Be concise and answer directly/);
});

test('explicit detailed request produces stepwise guidance', () => {
  assert.match(buildStyleGuidance('لطفاً مرحله به مرحله و با دقت توضیح بده'), /thorough, carefully checked answer/);
});

test('technical troubleshooting stays calm and actionable', () => {
  const guidance = buildStyleGuidance('API کار نمی‌کند و خطا می‌دهد');
  assert.match(guidance, /rigorous and structured/);
  assert.match(guidance, /stay calm and respectful/);
});

test('does not infer a permanent personality profile', () => {
  assert.match(buildStyleGuidance('سلام'), /do not label or diagnose/);
  assert.match(buildStyleGuidance('سلام'), /Do not imitate hostility/);
});
