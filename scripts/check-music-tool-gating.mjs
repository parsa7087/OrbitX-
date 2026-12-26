import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const [chat, plus, layout, theme] = await Promise.all([
  readFile(new URL('client/parts/v1495/part-060.txt', root), 'utf8'),
  readFile(new URL('client/parts/v1495/part-064.txt', root), 'utf8'),
  readFile(new URL('client/parts/v1495/part-022.txt', root), 'utf8'),
  readFile(new URL('client/parts/v1495/part-024.txt', root), 'utf8')
]);

assert.ok(!chat.includes('function orbitWantsMusicGeneration('), 'remove automatic song-intent detector');
assert.ok(!chat.includes('orbitWantsMusicGeneration('), 'plain chat text must never trigger the music generator');
assert.ok(chat.includes("if(extra.tools.includes('music')&&!extra.attachments.length)"), 'generation must require explicit music tool selection');
assert.ok(chat.includes("else if(extra.tools.includes('music')){body="), 'music mode with unsupported attachments must fail safely');
assert.equal((chat.match(/window\\.OrbitMusic\\.make/g) || []).length, 1, 'keep one explicit OpenSoundBox generation call');

assert.ok(plus.includes("['music','🎵 آهنگ‌ساز','🎵 Music maker']"), 'music tool must be represented in the Plus tool registry');
assert.ok(plus.includes("['music',t('آهنگ‌ساز','Music maker'),t('ساخت آهنگ با هوش مصنوعی','Generate a song')]"), 'music maker must be visible in the Plus menu');
assert.ok(plus.includes("if(id==='music'){const was=tools.has(id);tools.clear();if(!was)tools.add(id);}else{tools.delete('music');"), 'music action must be exclusive with other tool modes');
assert.ok(plus.includes("k==='music'?t('در حال ساخت آهنگ…','Generating your song…')"), 'music mode must show its own progress state');
assert.ok(layout.includes('.ox-modes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));'), 'four mode icons must share one balanced row');
assert.ok(layout.includes('.ox-music{--c:#f59e0b}'), 'music icon must have a dedicated accent color');
assert.ok(theme.includes('.op-sheet .ox-mode.ox-music{--c:#fbbf24}'), 'music color must follow the existing theme override');

console.log('[ORBIT X] music-maker gating checks passed: explicit Plus selection only, exclusive tool mode, balanced icon layout and guarded attachment handling.');
