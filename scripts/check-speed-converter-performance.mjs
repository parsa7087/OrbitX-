import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFile(path.join(root, file), 'utf8');

const [controllerPart, stylePart, scenePart, updatePart, legacyStylePart] = await Promise.all([
  read('client/parts/v1495/part-036.txt'),
  read('client/parts/v1495/part-008.txt'),
  read('client/parts/v1495/part-031.txt'),
  read('client/parts/v1495/part-030.txt'),
  read('client/parts/v1495/part-010.txt')
]);

const scriptMatch = controllerPart.match(/<script id="orbitx-v437-speed-distance-controller">([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'speed travel controller must be present');
new vm.Script(scriptMatch[1], { filename: 'orbitx-v437-speed-distance-controller.js' });

const tickStart = scriptMatch[1].indexOf('function tick(now){');
const tickEnd = scriptMatch[1].indexOf('\n  function onPointerActivity()', tickStart);
assert.ok(tickStart >= 0 && tickEnd > tickStart, 'the speed animation frame function must remain identifiable');
const tick = scriptMatch[1].slice(tickStart, tickEnd);

for (const forbidden of ['getBoundingClientRect(', 'getComputedStyle(', 'offsetWidth', 'clientWidth', 'clientHeight']) {
  assert.ok(!tick.includes(forbidden), 'the RAF hot path must not force layout reads: ' + forbidden);
}
assert.ok(tick.includes('const rw=state.roadWidth,cw=state.carWidth;'), 'the RAF hot path must use cached road and car dimensions');
assert.ok(scriptMatch[1].includes('new ResizeObserver(entries=>'), 'layout size must be observed outside the frame loop');
assert.ok(scriptMatch[1].includes('state.sizeObserver.observe(road)'), 'the road size must be observed');
assert.ok(scriptMatch[1].includes('state.sizeObserver.observe(car)'), 'the car size must be observed');
assert.ok(scriptMatch[1].includes('state.sizeObserver.disconnect()'), 'ResizeObserver must be disconnected when the scene is disposed');
assert.ok(scriptMatch[1].includes('state.roadWidth>state.carWidth+2'), 'animation must wait until valid cached dimensions are available');
assert.ok(scriptMatch[1].includes('if(!state.sizeObserver&&state.measureLayout)state.measureLayout();'), 'older browsers must refresh cached layout on resize');
assert.ok(scriptMatch[1].includes("scene.classList.toggle('orbitx-visual-idle',!runnable)"), 'the scene must pause when it cannot run');

assert.ok(scenePart.includes("scene.className='speed-road-scene orbitx-visual-idle';"), 'new scenes must start idle before first viewport observation');
assert.ok(stylePart.includes('#toolWorkspace .speed-road-scene.orbitx-visual-idle .road-lane-markers i'), 'idle scenes must pause road marker animations');
assert.ok(stylePart.includes('#toolWorkspace .speed-road-scene.orbitx-visual-idle .speed-car-wheels > g'), 'idle scenes must pause wheel animations');
assert.ok(stylePart.includes('#toolWorkspace .speed-road-scene.orbitx-visual-idle .speed-road-car:not(.orbitx-car-touch-jolt423)'), 'idle scenes must pause suspension animation without suppressing touch feedback');
assert.ok(stylePart.includes('#toolWorkspace .speed-road-scene.orbitx-visual-idle .speed-road-car .orbitx-v603-brake-lamp'), 'idle scenes must pause brake-light pulses');
assert.ok(stylePart.includes('#toolWorkspace .speed-road-scene.orbitx-visual-idle .speed-road-speedlines'), 'idle scenes must pause decorative speed-line effects');

const laneMarkerRule = legacyStylePart.match(/#toolWorkspace \.road-lane-markers i\{([\s\S]*?)\}/);
assert.ok(laneMarkerRule, 'road lane marker animation rule must remain present');
assert.ok(!laneMarkerRule[1].includes('will-change:transform'), 'lane markers must not keep permanent compositor-layer hints');
const speedLineRule = legacyStylePart.match(/#toolWorkspace \.speed-road-speedlines\{([\s\S]*?)\}/);
assert.ok(speedLineRule, 'speed-line decoration rule must remain present');
assert.ok(!speedLineRule[1].includes('will-change:transform'), 'decorative speed lines must not keep a permanent compositor layer');

assert.ok(updatePart.includes('let speedRoadVisualFrame=0;'), 'speed scene visual updates must be frame-coalesced');
assert.ok(updatePart.includes('let speedRoadVisualPending=null;'), 'only the latest pending visual state must be retained');
assert.ok(updatePart.includes('const pending=speedRoadVisualPending;speedRoadVisualPending=null;'), 'coalesced state must be consumed once per animation frame');
assert.ok(updatePart.includes('applySpeedRoad(pending.value,pending.mode,pending.valid);'), 'the RAF flush must apply the latest pending speed state');
assert.ok(updatePart.includes('function applySpeedRoad(value,mode,valid=true){'), 'the original visual update logic must remain intact behind the scheduler');
assert.ok(updatePart.includes("if(scene.dataset.orbitxSpeedVisualKey===visualKey)return;"), 'duplicate visual states must not rewrite CSS and text');
assert.ok(updatePart.includes("const converted=convertSpeed(n,mode);return showWorkspaceResult(formatSpeedResult(converted.value)+' '+converted.unit);"), 'numeric conversion and its result must remain synchronous');

for (const keyframe of ['@keyframes orbitxRoadFlow', '@keyframes orbitxWheelSpin419', '@keyframes orbitxNaturalSuspension419', '@keyframes orbitxFiveKmhRide422']) {
  assert.ok(legacyStylePart.includes(keyframe) || (await read('client/parts/v1495/part-007.txt')).includes(keyframe), 'existing visual keyframe must be preserved: ' + keyframe);
}

console.log('[ORBIT X] Speed converter performance checks passed: cached layout, no forced layout in RAF, ResizeObserver lifecycle, offscreen idle, frame-coalesced input, and visual keyframe preservation.');
