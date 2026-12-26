/* Central registry of everything ORBIT X voice control may touch.
 * Data only. Every selector comes from the assembled v1495 DOM; scripts/e2e-orbitx-voice-control.mjs
 * resolves them in a real browser and scripts/fixtures/orbitx-ui-inventory.json proves coverage.
 * To add a feature: add one row here (and aliases) - the parser and executor need no change. */

const list = s => s.split('|').map(v => v.trim()).filter(Boolean);
export const CONTROLS = [];
const C = (key, ctx, selector, fa, en, extra) => CONTROLS.push(Object.assign(
  { key, ctx, selector, aliases: list(fa).concat(list(en)), label: { fa: list(fa)[0], en: list(en)[0] } }, extra));

/* ---- calculator keypad ---- */
const digits = [['0', 'صفر', 'zero'], ['1', 'یک', 'one'], ['2', 'دو', 'two'], ['3', 'سه', 'three'], ['4', 'چهار', 'four'],
  ['5', 'پنج', 'five'], ['6', 'شش|شیش', 'six'], ['7', 'هفت', 'seven'], ['8', 'هشت', 'eight'], ['9', 'نه', 'nine']];
for (const [d, fa, en] of digits) C('calc.digit' + d, 'calc', '#calcPanel .key[data-value="' + d + '"]', d + '|' + fa, en, { digit: d });
const calcValue = (name, value, fa, en) => C('calc.' + name, 'calc', '#calcPanel .key[data-value="' + value + '"]', fa, en);
calcValue('decimal', '.', 'ممیز|نقطه اعشار', 'decimal point|dot');
calcValue('plus', '+', 'جمع|به علاوه|بعلاوه|مثبت', 'plus|add');
calcValue('minus', '−', 'منها|تفریق|منفی', 'minus|subtract');
calcValue('multiply', '×', 'ضرب|ضربدر', 'multiply|times');
calcValue('divide', '÷', 'تقسیم', 'divide|division');
calcValue('percent', '%', 'علامت درصد', 'percent sign');
calcValue('paren', '(', 'پرانتز', 'parentheses|bracket');
C('calc.equals', 'calc', '#calcPanel [data-action="equals"]', 'مساوی|دکمه مساوی', 'equals|equal button');
C('calc.clear', 'calc', '#calcPanel [data-action="clear"]', 'پاک کردن همه', 'all clear|clear button', { word: true });
C('calc.delete', 'calc', '#calcPanel [data-action="del"]', 'حذف اخرین|بک اسپیس|پاک کردن اخرین رقم', 'backspace|delete last', { word: true });

/* quick symbols and the "more symbols" panel (matched by real aria-label / data-value) */
const quick = (name, label, fa, en) => C('quick.' + name, 'calc', '.quick-symbol[aria-label="' + label + '"]', fa, en);
quick('sqrt', 'جذر', 'جذر|رادیکال', 'square root|sqrt');
quick('square', 'توان دوم', 'توان دو|مربع', 'squared');
quick('power', 'توان دلخواه', 'توان دلخواه|به توان', 'to the power');
quick('pi', 'عدد پی', 'عدد پی|پی', 'pi');
quick('sin', 'سینوس', 'سینوس', 'sine|sin');
quick('cos', 'کسینوس', 'کسینوس', 'cosine|cos');
quick('ln', 'لگاریتم طبیعی', 'لگاریتم طبیعی|ال ان', 'natural log|ln');
quick('ans', 'پاسخ قبلی', 'پاسخ قبلی|جواب قبلی', 'previous answer|ans');
const more = (name, value, fa, en) => C('more.' + name, 'calc-more', '#morePanel .symbol[data-value="' + value + '"]', fa, en);
more('asin', 'asin(', 'ارک سینوس|سینوس معکوس', 'arcsine|inverse sine|asin');
more('acos', 'acos(', 'ارک کسینوس|کسینوس معکوس', 'arccosine|inverse cosine|acos');
more('atan', 'atan(', 'ارک تانژانت|تانژانت معکوس', 'arctangent|inverse tangent|atan');
more('cbrt', 'cbrt(', 'ریشه سوم', 'cube root');
more('pow10', '10^(', 'توان ده|ده به توان', 'ten to the power');
more('exp', 'exp(', 'تابع نمایی', 'exponential');
more('floor', 'floor(', 'تابع کف|جز صحیح', 'floor');
more('ceil', 'ceil(', 'تابع سقف', 'ceiling');
more('round', 'round(', 'گرد کردن', 'round');
more('factorial', '!', 'فاکتوریل', 'factorial');
more('reciprocal', '1/(', 'معکوس عدد|یک تقسیم بر', 'reciprocal');
more('abs', 'abs(', 'قدر مطلق', 'absolute value');
more('log', 'log(', 'لگاریتم', 'logarithm|log');
more('tan', 'tan(', 'تانژانت', 'tangent|tan');

for (const [v, fa, en] of [['mod', 'باقیمانده', 'modulo|mod'], ['(', 'پرانتز باز', 'open parenthesis'], [')', 'پرانتز بسته', 'close parenthesis'], ['−', 'تغییر علامت عدد', 'negate number']]) {
  C('more.' + (v === 'mod' ? 'mod' : v === '(' ? 'open' : v === ')' ? 'close' : 'negate'), 'calc-more', '#morePanel .symbol[data-value="' + (v === 'mod' ? ' mod ' : v) + '"]', fa, en);
}
for (const [name, v] of [['square', '^2'], ['sqrt', 'sqrt('], ['e', 'e'], ['pi', 'pi'], ['ans', 'Ans'], ['pow', '^'], ['percent', '%'], ['ln', 'ln('], ['sin', 'sin('], ['cos', 'cos(']]) {
  C('more.' + name, 'calc-more', '#morePanel .symbol[data-value="' + v + '"]', 'نماد ' + ({ square: 'مربع', sqrt: 'جذر', e: 'عدد نپر', pi: 'پی', ans: 'پاسخ', pow: 'توان', percent: 'درصد', ln: 'ال ان', sin: 'سینوس', cos: 'کسینوس' })[name], name + ' symbol');
}

/* calculator chrome */
C('calc.copy', 'calc', '#copy', 'کپی نتیجه|کپی جواب', 'copy result|copy answer');
C('calc.editExpr', 'calc', '#editExpressionToggle', 'ویرایش عبارت', 'edit expression');
C('calc.applyExpr', 'calc', '#applyExpressionEdit', 'اعمال و محاسبه|اعمال ویرایش', 'apply expression');
C('calc.cancelExpr', 'calc', '#cancelExpressionEdit', 'لغو ویرایش', 'cancel edit');
C('calc.caretLeft', 'calc', '#expressionCaretLeft', 'مکان نما به چپ|نشانگر چپ', 'cursor left', { reveal: '#editExpressionToggle' });
C('calc.caretRight', 'calc', '#expressionCaretRight', 'مکان نما به راست|نشانگر راست', 'cursor right', { reveal: '#editExpressionToggle' });
C('memory.store', 'memory', '#memoryHubPanel [data-memory="ms"]', 'ذخیره در حافظه|ذخیره جواب در حافظه', 'memory store|save to memory');
C('memory.recall', 'memory', '#memoryHubPanel [data-memory="mr"]', 'فراخوانی حافظه|خواندن حافظه', 'memory recall');
C('memory.add', 'memory', '#memoryHubPanel [data-memory="mplus"]', 'افزودن به حافظه|جمع با حافظه', 'memory add|memory plus');
C('memory.subtract', 'memory', '#memoryHubPanel [data-memory="mminus"]', 'کم کردن از حافظه', 'memory subtract|memory minus');

/* ---- settings, feedback, key studio ---- */
C('layout.menu', 'keystudio', '#keyLayoutTrigger', 'چینش اعداد|چیدمان اعداد', 'number layout|key layout', { toggle: 'aria-expanded' });
for (const [v, fa, en] of [['bottom-up', 'چینش از پایین به بالا', 'bottom up layout'], ['top-down', 'چینش از بالا به پایین', 'top down layout'],
  ['phone', 'چینش تلفنی|چیدمان تلفنی', 'phone layout'], ['columns', 'چینش ستونی|چیدمان ستونی', 'column layout']]) {
  C('layout.' + v, 'layout-menu', '[data-key-layout="' + v + '"]', fa, en, { choice: true });
}
C('sound.test', 'feedback', '#soundTest', 'تست صدا|ازمایش صدا', 'test sound');
C('vibration.test', 'feedback', '#vibrationTest', 'تست ویبره|ازمایش ویبره', 'test vibration');
for (const [v, fa, en] of [['soft', 'صدای نرم کلید', 'soft key sound'], ['click', 'صدای کلیک|تیک مکانیکی', 'click key sound'],
  ['crystal', 'صدای بلور|صدای کریستال', 'crystal key sound'], ['wood', 'صدای چوبی', 'wood key sound']]) {
  C('soundStyle.' + v, 'feedback', '#soundStyleOptions [data-snd-style="' + v + '"]', fa, en, { choice: true });
}
for (const [v, fa, en] of [['circle', 'کلید دایره ای|کلیدهای گرد', 'round keys|circle keys'], ['rounded', 'کلید گوشه گرد|مربع گوشه گرد', 'rounded keys'],
  ['square', 'کلید مستطیلی|دکمه مربعی', 'square keys'], ['oval', 'کلید بیضی|کلید کپسولی شکل', 'oval keys']]) {
  C('keyShape.' + v, 'keystudio', '#keyShapeOptions [data-key-shape="' + v + '"]', fa, en, { choice: true });
}
for (const [v, fa, en] of [['default', 'سبک پیش فرض', 'default preset'], ['orbs', 'سبک کروی|کروی نرم', 'orbs preset'], ['mech', 'سبک مکانیکی', 'mechanical preset'],
  ['flat', 'سبک تخت', 'flat preset'], ['big', 'سبک درشت|درشت و راحت', 'big preset'], ['capsule', 'سبک کپسولی', 'capsule preset']]) {
  C('keyPreset.' + v, 'keystudio', '#orbitKeyPresets [data-preset="' + v + '"]', fa, en, { choice: true });
}
C('keys.preview', 'keystudio', '.orbit-key-preview-toggle', 'پیش نمایش کلیدها|پیش نمایش زنده', 'key preview|live preview');
C('keys.orderReset', 'keystudio', '#orbitKeyOrderReset', 'بازنشانی جایگاه ها|ریست جایگاه کلیدها', 'reset positions');
C('keys.apply', 'keystudio', '#orbitKeyStudioApply', 'اعمال تغییرات کلیدها', 'apply key changes');
C('keys.cancel', 'keystudio', '#orbitKeyStudioCancel', 'لغو تغییرات کلیدها', 'cancel key changes');
C('keys.close', 'keystudio', '#orbitKeySettingsClose', 'بستن پنل کلیدها|بستن استودیوی کلیدها', 'close key panel');

/* ---- history and tools ---- */
C('history.searchClear', 'history', '#historySearchClear', 'پاک کردن جستجوی تاریخچه', 'clear history search');
C('history.cancelClear', 'history', '#cancelClearHistory', 'انصراف از پاک کردن', 'cancel clearing');
C('tools.searchClear', 'tools', '.os-btn.os-clear', 'پاک کردن جستجوی ابزارها', 'clear tool search');
for (const [v, fa, en] of [['all', 'دسته همه ابزارها', 'all tools category'], ['quick', 'دسترسی سریع', 'quick access'], ['math', 'دسته ریاضی و معادلات', 'math category'],
  ['data', 'دسته امار و داده', 'data category'], ['geometry', 'دسته هندسه', 'geometry category'], ['convert', 'دسته تبدیل ها|همه تبدیل ها', 'conversions category']]) {
  C('category.' + v, 'tools', '#toolCategoryFilters [data-category="' + v + '"]', fa, en, { choice: true });
}
C('tool.close', 'tool', '#closeTool', 'بستن ابزار', 'close tool');

/* ---- controls inside the open tool ---- */
const T = (key, tool, selector, fa, en, extra) => C('tool.' + tool + '.' + key, 'tool:' + tool, '#toolWorkspace ' + selector, fa, en, extra);
T('build', 'mean', '.mean-build-button', 'ساخت پنل های ورود|ساخت خانه ها', 'build inputs');
T('build', 'stats', '.stats-build-button', 'ساخت پنل های ورود|ساخت خانه ها', 'build inputs');
T('replay', 'stats', '.bp968-replay', 'پخش دوباره انیمیشن', 'replay animation');
for (const [v, fa, en] of [['car', 'ماشین متحرک|خودرو', 'car'], ['moto', 'موتور|موتورسیکلت', 'motorcycle'], ['bus', 'اتوبوس', 'bus']]) {
  T(v, 'convert', '[data-v="' + v + '"]', fa, en, { choice: true });
}
T('view', 'convert', '.ox10-view', 'نمای کناری|تغییر نما', 'side view|change view');
T('sound', 'convert', '[data-muted]', 'صدای خودرو|صدای موتور خودرو', 'vehicle sound');
for (const t of ['temperature']) {
  T('swap', t, '.tx-swap', 'جابه جایی واحدها|برعکس کردن واحدها', 'swap units');
}
for (const t of ['energy', 'force']) T('swap', t, '.oxl-swap', 'جابه جایی واحدها|برعکس کردن واحدها', 'swap units');
T('swap', 'density', '.oxd-swap', 'جابه جایی واحدها|برعکس کردن واحدها', 'swap units');
T('swap', 'power', '.pw-route', 'جابه جایی واحدها|برعکس کردن واحدها', 'swap units');
T('replay', 'density', '.oxd-replay', 'پخش دوباره|انداختن دوباره', 'replay');
for (const [v, fa, en] of [['view', 'تغییر زاویه دید', 'change camera angle'], ['spin', 'چرخش محفظه', 'spin container'], ['auto', 'چرخش خودکار', 'auto rotate'],
  ['in', 'بزرگنمایی|زوم این', 'zoom in'], ['out', 'کوچکنمایی|زوم اوت', 'zoom out'], ['home', 'بازنشانی نما', 'reset view']]) T('a-' + v, 'density', '[data-a="' + v + '"]', fa, en);
for (const [v, fa, en] of [['water', 'مایع اب', 'water'], ['sea', 'اب دریا', 'sea water'], ['eth', 'اتانول', 'ethanol'], ['oil', 'روغن زیتون', 'olive oil'],
  ['gly', 'گلیسرین', 'glycerin'], ['hg', 'جیوه', 'mercury']]) T('l-' + v, 'density', '[data-l="' + v + '"]', fa, en, { choice: true });
for (const [v, fa, en] of [['auto', 'خط کش خودکار', 'auto ruler'], ['fine', 'خط کش ریزتر', 'fine ruler'], ['overview', 'نمای کلی خط کش', 'ruler overview']]) {
  T('ruler-' + v, 'length', '[data-mode="' + v + '"]', fa, en, { choice: true });
}
T('rulerCopy', 'length', '.length-ruler-copy', 'کپی مقدار|کپی نتیجه', 'copy value');
T('today', 'date', '#dateTodayButton', 'تاریخ امروز|امروز', 'today');
T('clear', 'date', '#dateClearButton', 'پاک کردن تاریخ', 'clear date');
for (const d of ['left', 'right']) T('pan-' + d, 'quadratic', '[data-oxsg="' + d + '"]', d === 'left' ? 'نمودار به چپ' : 'نمودار به راست', 'pan ' + d);
for (const [v, fa, en] of [['zin', 'بزرگنمایی|زوم این', 'zoom in'], ['zout', 'کوچکنمایی|زوم اوت', 'zoom out'], ['home', 'بازنشانی نما', 'reset view'],
  ['replay', 'پخش دوباره رسم|رسم دوباره', 'replay drawing'], ['sound', 'صدای نمودار', 'graph sound']]) T(v, 'quadratic', '[data-oxsg="' + v + '"]', fa, en);

for (const [v, fa, en] of [['ms-s', 'میلی ثانیه به ثانیه', 'milliseconds to seconds'], ['s-min', 'ثانیه به دقیقه', 'seconds to minutes'], ['min-h', 'دقیقه به ساعت', 'minutes to hours'],
  ['h-d', 'ساعت به روز', 'hours to days'], ['d-wk', 'روز به هفته', 'days to weeks'], ['yr-d', 'سال به روز', 'years to days']]) {
  const [from, to] = v.split('-');
  T('preset-' + v, 'time', '[data-time-from="' + from + '"][data-time-to="' + to + '"]', 'میانبر ' + fa, en + ' preset');
}
T('swap', 'time', '.time-swap-button', 'جابه جایی واحدها|برعکس کردن واحدها', 'swap units');
T('copy', 'time', '.time-visual-badge', 'کپی نتیجه|کپی مقدار', 'copy result');
['صفر مطلق', 'منفی چهل درجه', 'انجماد اب', 'دمای اتاق', 'دمای بدن', 'جوش اب'].forEach((fa, i) => T('example' + i, 'temperature', '[data-i="' + i + '"]', 'نمونه ' + fa, ['absolute zero', 'minus forty', 'water freezing', 'room temperature', 'body temperature', 'water boiling'][i] + ' example'));
for (const [tool, rows] of [['energy', [['1|kWh|MJ', 'یک کیلووات ساعت'], ['15|Wh|kJ', 'باتری گوشی'], ['105|kcal|kJ', 'موز'], ['1|eV|J', 'یک الکترون ولت'], ['1|BTU|J', 'یک بی تی یو']]],
  ['force', [['1|N|gf', 'یک نیوتن'], ['1|kgf|N', 'یک کیلوگرم نیرو'], ['70|kgf|N', 'هفتاد کیلوگرم نیرو'], ['100|kN|lbf', 'صد کیلونیوتن'], ['1|lbf|N', 'یک پوند نیرو']]],
  ['density', [['1|g/cm³|kg/m³', 'اب'], ['0.917|g/cm³|kg/m³', 'یخ'], ['7.874|g/cm³|kg/m³', 'اهن'], ['1.204|kg/m³|g/L', 'هوا'], ['19.32|g/cm³|lb/ft³', 'طلا']]]]) {
  rows.forEach(([key, fa], i) => { const [v, f, t] = key.split('|'); T('example' + i, tool, '[data-v="' + v + '"][data-f="' + f + '"][data-t="' + t + '"]', 'نمونه ' + fa, tool + ' example ' + (i + 1)); });
}
for (const m of ['1', '70', '1500']) T('mass' + m, 'force', '[data-m="' + m + '"]', 'جرم ' + m + ' کیلوگرم', 'mass ' + m + ' kg', { choice: true });
for (const [v, fa] of [['W', 'وات'], ['kW', 'کیلووات'], ['hp', 'اسب بخار'], ['PS', 'اسب بخار متریک'], ['BTU/h', 'بی تی یو بر ساعت'], ['kcal/h', 'کیلوکالری بر ساعت']]) {
  T('tile-' + v, 'power', '[data-u="' + v + '"]', 'کاشی ' + fa, v + ' tile', { choice: true });
}
for (const [v, fa, en] of [['r', 'حالت شعاع', 'radius mode'], ['d', 'حالت قطر', 'diameter mode'], ['c', 'حالت محیط', 'circumference mode'], ['a', 'حالت مساحت دایره', 'area mode']]) {
  T('chip-' + v, 'circle', '[data-m="' + v + '"]', fa, en, { choice: true, svg: true });
}
['داده', 'مرتب سازی', 'میانه', 'چارک', 'میانگین', 'پراکندگی'].forEach((fa, i) => T('stage' + i, 'stats', '.stats-boxplot-visual button:not(.bp968-replay)', 'مرحله ' + fa, 'stage ' + ['data', 'sort', 'median', 'quartile', 'mean', 'spread'][i], { nth: i }));

/* ---- solver ---- */
export const SOLVER_TABS = { equation: 0, fraction: 1, inequality: 2, system: 3, matrix: 4, trig: 5, limit: 6, derivative: 7, integral: 7 };
const card = n => '#orbit-solver-card-v338-' + n;
const solveIds = { equation: ['solveEq', card(0)], fraction: ['solveFraction', card(1)], inequality: ['solveIneq', card(2)], system: ['solveSystem', card(3)],
  matrix: ['solveMatrix', card(4)], limit: ['solveLimit', '#limitCalculatorCard'], derivative: ['solveCalculus', card(7)] };
const scopes = Object.assign({}, ...Object.entries(solveIds).map(([k, v]) => ({ [k]: v })));
for (const [name, [id, scope]] of Object.entries(scopes)) {
  const ctx = 'solver:' + name;
  C('solve.' + name, ctx, '#' + id, 'حل کن|محاسبه کن|حل|محاسبه مجدد', 'solve|calculate', { solve: true });
  C('reset.' + name, ctx, scope + ' .solver-reset-btn', 'بازگردانی ورودی ها|ریست ورودی ها|بازنشانی ورودی ها', 'reset inputs');
  C('copyAnswer.' + name, ctx, scope + ' .solver-copy-answer', 'کپی پاسخ|کپی جواب', 'copy answer');
  if (name !== 'limit' && name !== 'derivative') C('copySteps.' + name, ctx, scope + ' .copy-steps', 'کپی مراحل|کپی مراحل حل', 'copy steps');
  if (name !== 'limit') C('explain.' + name, ctx, scope + ' .solver-explain-toggle', 'توضیح راه حل|توضیح حل', 'explanation', { toggle: 'aria-expanded' });
}
for (const [op, fa, en] of [['+', 'جمع کسرها', 'add fractions'], ['-', 'تفریق کسرها', 'subtract fractions'], ['*', 'ضرب کسرها', 'multiply fractions'], ['/', 'تقسیم کسرها', 'divide fractions']]) {
  C('fraction.op' + op, 'solver:fraction', '.fraction-op-btn[data-op="' + op + '"]', fa, en, { choice: true });
}
for (const [op, fa, en] of [['<', 'کوچکتر از', 'less than'], ['<=', 'کوچکتر یا مساوی', 'less than or equal'], ['=', 'علامت مساوی', 'equal sign'],
  ['>', 'بزرگتر از', 'greater than'], ['>=', 'بزرگتر یا مساوی', 'greater than or equal']]) {
  C('ineq.op' + op, 'solver:inequality', '.ineq-o' + 'p-btn[data-ineq-op="' + op + '"], [data-ineq-op="' + op + '"]', fa, en, { choice: true });
}
for (const [v, fa, en] of [['inverse', 'وارون ماتریس|معکوس ماتریس', 'inverse matrix'], ['det', 'دترمینان', 'determinant'], ['transpose', 'ترانهاده', 'transpose'],
  ['trace', 'رد ماتریس|تریس', 'trace'], ['add', 'جمع ماتریس|جمع دو ماتریس', 'add matrices'], ['subtract', 'تفریق ماتریس', 'subtract matrices'],
  ['multiply', 'ضرب ماتریس|ضرب دو ماتریس', 'multiply matrices'], ['scale', 'ضرب اسکالر|ضرب عدد در ماتریس', 'scalar multiply']]) {
  C('matrix.' + v, 'solver:matrix', '#matrixOp', fa, en, { selectValue: v, choice: true });
}
for (const [v, fa, en] of [['sin', 'سینوس', 'sine|sin'], ['cos', 'کسینوس', 'cosine|cos'], ['tan', 'تانژانت', 'tangent|tan'],
  ['cot', 'کتانژانت', 'cotangent|cot'], ['sec', 'سکانت', 'secant|sec'], ['csc', 'کسکانت', 'cosecant|csc']]) {
  C('trig.' + v, 'solver:trig', '[data-trig-function="' + v + '"]', 'نمودار ' + fa + '|تابع ' + fa + '|' + fa, en, { choice: true });
}
C('trig.zoomIn', 'solver:trig', '#trigZoomIn', 'بزرگنمایی|زوم این|بزرگنمایی نمودار', 'zoom in');
C('trig.zoomOut', 'solver:trig', '#trigZoomOut', 'کوچکنمایی|زوم اوت|کوچکنمایی نمودار', 'zoom out');
C('trig.resetView', 'solver:trig', '#trigResetView', 'نمای پیش فرض|بازنشانی نما', 'reset view|default view');
C('trig.sound', 'solver:trig', '#trigAudioToggle', 'صدای نمودار', 'graph sound', { toggle: 'aria-pressed' });
C('trig.asymptotes', 'solver:trig', '#trigShowAsymptotes', 'مجانب ها|خط مجانب', 'asymptotes', { toggle: 'checked' });
C('trig.rad', 'solver:trig', '#trigGraphCard [data-angle-mode="rad"]', 'نمودار رادیان', 'graph radians', { choice: true });
C('trig.deg', 'solver:trig', '#trigGraphCard [data-angle-mode="deg"]', 'نمودار درجه', 'graph degrees', { choice: true });
for (const [v, fa, en] of [['both', 'حد دوطرفه', 'two sided limit'], ['left', 'حد چپ|از چپ', 'left limit|from left'], ['right', 'حد راست|از راست', 'right limit|from right']]) {
  C('limit.' + v, 'solver:limit', '[data-limit-approach="' + v + '"]', fa, en, { choice: true });
}
C('limit.infinity', 'solver:limit', '#limitInfinityKey', 'بی نهایت', 'infinity');
for (const [v, fa, en] of [['cancel', 'مثال رفع ابهام', 'cancellation example'], ['sine', 'مثال حد سینوس', 'sine limit example'],
  ['pole', 'مثال حد بی نهایت', 'infinite limit example'], ['root', 'مثال ریشه و دامنه', 'root example']]) C('limit.example-' + v, 'solver:limit', '[data-limit-example="' + v + '"]', fa, en);
C('copySteps.limit', 'solver:limit', '[data-copy-output="limitOut"]', 'کپی مراحل|کپی توضیح و نتیجه', 'copy explanation');
C('limit.steps', 'solver:limit', '#limitDetails summary', 'مراحل حل حد', 'limit steps');
for (let n = 1; n <= 4; n++) {
  C('calculus.order' + n, 'solver:derivative', '[data-calculus-order="' + n + '"]', 'مشتق مرتبه ' + ['اول', 'دوم', 'سوم', 'چهارم'][n - 1], ['first', 'second', 'third', 'fourth'][n - 1] + ' derivative', { choice: true });
}
C('calculus.indefinite', 'solver:integral', '[data-calculus-integral="indefinite"]', 'انتگرال نامعین', 'indefinite integral', { choice: true });
C('calculus.definite', 'solver:integral', '[data-calculus-integral="definite"]', 'انتگرال معین', 'definite integral', { choice: true });

/* ---- theme gallery / studio ---- */
for (const [v, fa, en] of [['all', 'فیلتر همه تم ها', 'all themes filter'], ['dark', 'فیلتر تم های تیره|دسته تم های تاریک', 'dark themes'], ['light', 'فیلتر تم های روشن|دسته تم های روشن', 'light themes'], ['vivid', 'فیلتر تم های پرنشاط', 'vivid themes'], ['custom', 'تم های من|تم های سفارشی', 'custom themes']]) {
  C('themeFilter.' + v, 'themes', '#themeFilters [data-tg-filter="' + v + '"]', fa, en, { choice: true });
}
C('studio.toggle', 'themes', '#ctsStudioToggle', 'استودیوی ساخت تم', 'theme builder', { toggle: 'aria-expanded' });
for (const [v, fa, en] of [['ocean', 'پالت اقیانوس', 'ocean palette'], ['aurora', 'پالت شفق', 'aurora palette'], ['ember', 'پالت اخگر', 'ember palette'], ['violet', 'پالت بنفش', 'violet palette'], ['pearl', 'پالت مروارید', 'pearl palette']]) {
  C('studio.preset-' + v, 'themestudio', '[data-custom-preset="' + v + '"]', fa, en, { choice: true });
}
for (const [id, fa, en] of [['ptlSurprise', 'غافلگیرم کن|تم تصادفی', 'surprise me|random theme'], ['ptlUndo', 'برگرداندن رنگ|واگرد رنگ', 'undo color'],
  ['ptlFix', 'اصلاح خوانایی', 'fix readability'], ['ctsAutoContrast', 'بهینه سازی خودکار|کنتراست خودکار', 'auto contrast'],
  ['ctsApply', 'ذخیره تم جدید|ذخیره به عنوان تم', 'save new theme'], ['ctsReset', 'بازگشت به تم فعال', 'back to active theme'],
  ['ptlShareCopy', 'کپی کد تم|کپی کد پالت', 'copy theme code']]) C('studio.' + id, 'themestudio', '#' + id, fa, en);

/* ---- bot ---- */
C('bot.new', 'bot', '#botPanel [data-a="new"]', 'گفتگوی جدید|چت جدید', 'new chat|new conversation');
C('bot.history', 'bot', '#botPanel [data-a="hist"]', 'گفتگوهای قبلی|چت های قبلی|تاریخچه چت', 'chat history|previous chats');
C('bot.sound', 'bot', '#botPanel .ox-snd', 'صدای ربات بازیگوش|صدای اتاق بازی', 'playroom sound', { toggle: 'aria-pressed' });
C('bot.room', 'bot', '#botPanel .ox-fold', 'اتاق بازی|اتاق بازی ربات', 'playroom', { toggle: 'aria-expanded' });
for (const [v, fa, en] of [['grav', 'جاذبه زمین', 'gravity'], ['dance', 'رقص ربات|برقص', 'dance'], ['star', 'ستاره ربات', 'star'], ['flip', 'فلیپ ربات|پشتک', 'flip'], ['sleep', 'خواب ربات', 'sleep']]) {
  C('bot.act-' + v, 'bot', '#botPanel [data-act="' + v + '"]', fa, en, { word: true });
}

/* ---- numeric / text fields: "set <field> to <number>" ---- */
export const FIELDS = [];
const F = (key, ctx, selector, fa, en, extra) => FIELDS.push(Object.assign({ key, ctx, selector, aliases: list(fa).concat(list(en)), label: { fa: list(fa)[0], en: list(en)[0] } }, extra));
const L = (n) => ({ a: 'a|ای', b: 'b|بی', c: 'c|سی' })[n].split('|');
const coef = (key, ctx, id, letter, suffix = '', faSuffix = '') => F(key, ctx, '#' + id,
  L(letter).map(x => 'ضریب ' + x + suffix + faSuffix).join('|'), 'coefficient ' + letter + suffix);
for (const x of ['a', 'b', 'c']) {
  coef('eq.' + x, 'solver:equation', 'eq' + x.toUpperCase(), x);
  coef('ineq.' + x, 'solver:inequality', 'ineq' + x.toUpperCase(), x);
  F('quad.' + x, 'tool:quadratic', '#q' + x, L(x).map(v => 'ضریب ' + v).join('|'), 'coefficient ' + x);
  for (const row of [1, 2]) coef('sys.' + x + row, 'solver:system', 'sys' + x.toUpperCase() + row, x, ' ' + row);
}
F('frac.n1', 'solver:fraction', '#fN1', 'صورت کسر اول|صورت اول', 'first numerator');
F('frac.d1', 'solver:fraction', '#fD1', 'مخرج کسر اول|مخرج اول', 'first denominator');
F('frac.n2', 'solver:fraction', '#fN2', 'صورت کسر دوم|صورت دوم', 'second numerator');
F('frac.d2', 'solver:fraction', '#fD2', 'مخرج کسر دوم|مخرج دوم', 'second denominator');
F('matrix.scalar', 'solver:matrix', '#matrixScalar', 'عدد اسکالر', 'scalar');
for (const [p, id, name] of [['a', 'm', 'a'], ['b', 'mb', 'b']]) {
  for (const r of [1, 2, 3, 4]) for (const c of [1, 2, 3, 4]) {
    F('matrix.' + p + r + c, 'solver:matrix', '#' + id + r + c, 'ماتریس ' + name + ' سطر ' + r + ' ستون ' + c + '|درایه ' + name + ' ' + r + ' ' + c, 'matrix ' + name + ' row ' + r + ' column ' + c);
  }
  F('matrix.' + p + 'rows', 'solver:matrix', '#matrix' + p.toUpperCase() + 'Rows', 'تعداد سطرهای ماتریس ' + name + '|سطرهای ' + name, 'matrix ' + name + ' rows');
  F('matrix.' + p + 'cols', 'solver:matrix', '#matrix' + p.toUpperCase() + 'Cols', 'تعداد ستون های ماتریس ' + name + '|ستون های ' + name, 'matrix ' + name + ' columns');
}
for (const [k, id, fa, en] of [['amp', 'trigAmp', 'دامنه', 'amplitude'], ['freq', 'trigFreq', 'بسامد|فرکانس', 'frequency'], ['phase', 'trigPhase', 'فاز', 'phase'],
  ['shift', 'trigShift', 'انتقال|جابجایی عمودی', 'vertical shift'], ['xmin', 'trigXMin', 'حداقل x|کمینه x', 'minimum x'], ['xmax', 'trigXMax', 'حداکثر x|بیشینه x', 'maximum x'],
  ['ymin', 'trigYMin', 'حداقل y|کمینه y', 'minimum y'], ['ymax', 'trigYMax', 'حداکثر y|بیشینه y', 'maximum y']]) F('trig.' + k, 'solver:trig', '#' + id, fa, en);
F('limit.point', 'solver:limit', '#limitPoint', 'نقطه حد', 'limit point');
F('calculus.point', 'solver:derivative', '#calculusDerivativePoint', 'نقطه مشتق', 'derivative point');
F('calculus.lower', 'solver:integral', '#calculusLowerBound', 'کران پایین|حد پایین انتگرال', 'lower bound', { reveal: '[data-calculus-integral="definite"]' });
F('calculus.upper', 'solver:integral', '#calculusUpperBound', 'کران بالا|حد بالای انتگرال', 'upper bound', { reveal: '[data-calculus-integral="definite"]' });
F('percent.base', 'tool:percent', '#base', 'عدد اصلی|عدد پایه', 'base number');
F('percent.percent', 'tool:percent', '#percent', 'مقدار درصد|درصد', 'percent value|percentage');
F('circle.radius', 'tool:circle', '#radius', 'شعاع', 'radius');
F('mean.count', 'tool:mean', '#meanCountInput', 'تعداد اعداد', 'count of numbers');
F('stats.count', 'tool:stats', '#statsCountInput', 'تعداد اعداد', 'count of numbers');
for (let n = 1; n <= 10; n++) for (const t of ['mean', 'stats']) F(t + '.value' + n, 'tool:' + t, '#' + t + 'Value' + n, 'عدد ' + n + 'ام|عدد شماره ' + n, 'number ' + n);
for (const [tool, id, fa, en] of [['convert', 'speedValue', 'مقدار سرعت|سرعت', 'speed value|speed'], ['temperature', 'tempValue', 'مقدار دما|دما', 'temperature value'],
  ['time', 'timeValue', 'مقدار زمان', 'time value'], ['length', 'lengthValue', 'مقدار طول', 'length value'], ['area', 'areaValue', 'مقدار مساحت', 'area value'],
  ['pressure', 'pressureValue', 'مقدار فشار', 'pressure value'], ['volume', 'volumeValue', 'مقدار حجم', 'volume value'], ['energy', 'energyValue', 'مقدار انرژی', 'energy value'],
  ['force', 'forceValue', 'مقدار نیرو', 'force value'], ['density', 'densityValue', 'مقدار چگالی', 'density value'], ['power', 'powerValue', 'مقدار توان', 'power value']]) {
  F(tool + '.value', 'tool:' + tool, '#' + id, fa + '|مقدار|عدد ورودی', en + '|value|input value');
}
F('date.year', 'tool:date', '#dateInputYear', 'سال', 'year');
F('date.month', 'tool:date', '#dateInputMonth', 'ماه', 'month');
F('date.day', 'tool:date', '#dateInputDay', 'روز', 'day');
for (const [k, id, fa, en] of [['size', 'orbitKeySize', 'اندازه کلید|اندازه دکمه', 'key size'], ['gap', 'orbitKeyGap', 'فاصله کلیدها', 'key gap'],
  ['depth', 'orbitKeyDepth', 'عمق کلید', 'key depth'], ['touch', 'orbitKeyTouch', 'بازخورد لمس', 'touch feedback strength']]) F('keys.' + k, 'keystudio', '#' + id, fa, en);
F('sound.volume', 'feedback', '#soundVolume', 'بلندی صدای کلیدها|ولوم کلیدها|میزان صدای کلیدها', 'key sound volume');

/* ---- unit selects inside converters: "from kilometre to metre" ---- */
export const UNITS = {};
const U = (tool, from, to, rows) => {
  UNITS[tool] = { from, to, units: rows.split(';').map(r => r.trim().split('=')).map(([value, names]) => ({ value, aliases: list(names) })) };
};
U('time', '#timeFrom', '#timeTo', 'ps=پیکوثانیه|picosecond;ns=نانوثانیه|nanosecond;µs=میکروثانیه|microsecond;ms=میلی ثانیه|millisecond;s=ثانیه|second|seconds;min=دقیقه|minute|minutes;h=ساعت|hour|hours;d=روز|day|days;wk=هفته|week|weeks;fortnight=دو هفته|fortnight;yr=سال|year|years;dec=دهه|decade;century=قرن|سده|century;millennium=هزاره|millennium');
U('length', '#lengthFrom', '#lengthTo', 'nm=نانومتر|nanometer;µm=میکرومتر|micrometer;mm=میلی متر|millimeter|millimeters;cm=سانتی متر|سانت|centimeter|centimeters;m=متر|meter|meters|metre;km=کیلومتر|kilometer|kilometers;in=اینچ|inch|inches;ft=فوت|foot|feet;yd=یارد|yard|yards;mi=مایل|mile|miles;nmi=مایل دریایی|nautical mile');
U('area', '#areaFrom', '#areaTo', 'mm2=میلی متر مربع|square millimeter;cm2=سانتی متر مربع|square centimeter;dm2=دسی متر مربع|square decimeter;m2=متر مربع|square meter|square meters;km2=کیلومتر مربع|square kilometer;ha=هکتار|hectare|hectares;a=آر|are unit;in2=اینچ مربع|square inch;ft2=فوت مربع|square foot|square feet;yd2=یارد مربع|square yard;acre=ایکر|acre|acres;mi2=مایل مربع|square mile');
U('pressure', '#pressureFrom', '#pressureTo', 'Pa=پاسکال|pascal;hPa=هکتوپاسکال|hectopascal;kPa=کیلوپاسکال|kilopascal;MPa=مگاپاسکال|megapascal;GPa=گیگاپاسکال|gigapascal;bar=بار|bar;mbar=میلی بار|millibar;atm=اتمسفر|اتم|atmosphere|atm;psi=پی اس ای|psi;torr=تور|torr;mmHg=میلی متر جیوه|millimeter of mercury|mmhg;inHg=اینچ جیوه|inch of mercury');
U('volume', '#volumeFrom', '#volumeTo', 'mL=میلی لیتر|سی سی|milliliter;cL=سانتی لیتر|centiliter;dL=دسی لیتر|deciliter;L=لیتر|liter|liters|litre;m3=متر مکعب|cubic meter;cm3=سانتی متر مکعب|cubic centimeter;ft3=فوت مکعب|cubic foot;in3=اینچ مکعب|cubic inch;us_cup=پیمانه|cup|cups;us_tsp=قاشق چای خوری|teaspoon;us_tbsp=قاشق غذاخوری|tablespoon;us_gal=گالن|گالن آمریکا|gallon|gallons;imp_gal=گالن بریتانیایی|imperial gallon;us_pt=پینت|pint;us_qt=کوارت|quart;us_floz=اونس سیال|fluid ounce');
U('energy', '#energyFrom', '#energyTo', 'J=ژول|joule|joules;kJ=کیلوژول|kilojoule;MJ=مگاژول|megajoule;GJ=گیگاژول|gigajoule;Wh=وات ساعت|watt hour;kWh=کیلووات ساعت|کیلو وات ساعت|kilowatt hour;MWh=مگاوات ساعت|megawatt hour;cal=کالری|calorie|calories;kcal=کیلوکالری|کیلو کالری|kilocalorie;eV=الکترون ولت|electron volt;BTU=بی تی یو|btu;erg=ارگ|erg;therm=ترم|therm');
U('force', '#forceFrom', '#forceTo', 'mN=میلی نیوتن|millinewton;N=نیوتن|newton|newtons;kN=کیلونیوتن|kilonewton;MN=مگانیوتن|meganewton;dyn=دین|dyne;gf=گرم نیرو|gram force;kgf=کیلوگرم نیرو|kilogram force;tf=تن نیرو|ton force;lbf=پوند نیرو|pound force');
U('density', '#densityFrom', '#densityTo', 'kg/m³=کیلوگرم بر متر مکعب|kilogram per cubic meter;g/cm³=گرم بر سانتی متر مکعب|gram per cubic centimeter;g/L=گرم بر لیتر|gram per liter;kg/L=کیلوگرم بر لیتر|kilogram per liter;g/mL=گرم بر میلی لیتر|gram per milliliter;t/m³=تن بر متر مکعب|ton per cubic meter;lb/ft³=پوند بر فوت مکعب|pound per cubic foot');
U('power', '#powerFrom', '#powerTo', 'mW=میلی وات|milliwatt;W=وات|watt|watts;kW=کیلووات|کیلو وات|kilowatt;MW=مگاوات|megawatt;GW=گیگاوات|gigawatt;hp=اسب بخار|horsepower;PS=اسب بخار متریک|metric horsepower;BTU/h=بی تی یو بر ساعت|btu per hour;dBm=دی بی ام|dbm');
U('temperature', '[data-unit]', '[data-unit]', 'c=سلسیوس|سانتیگراد|سانتی گراد|celsius|centigrade;f=فارنهایت|fahrenheit;k=کلوین|kelvin');
UNITS.temperature.buttons = true;
U('convert', '#speedMode', '#speedMode', 'kmh=کیلومتر بر ساعت|کیلومتر در ساعت|kilometers per hour|kmh;mph=مایل بر ساعت|مایل در ساعت|miles per hour|mph;ms=متر بر ثانیه|متر در ثانیه|meters per second');
UNITS.convert.pair = true;
U('date', '#dateCalendarSource', '#dateCalendarSource', 'persian=شمسی|هجری شمسی|هجری خورشیدی|persian calendar;hijri=قمری|هجری قمری|hijri|lunar calendar;gregorian=میلادی|gregorian');

/* Elements voice control deliberately does not operate, with the reason. */
/* Controls operated by dedicated command types rather than by a CONTROLS row. */
export const HANDLED = ['.tab[data-panel]', '#toolsPanel [data-tool]', '.theme-card[data-theme]', '#deg', '#rad', '#sciToggle', '#moreToggle', '#memoryHubToggle', '#settingsToggle',
  '#settingsClose', '#themeShortcut', '#historyShortcut', '#fullscreenToggle', '#languageToggle', '[data-motion-mode]', '#feedbackTrigger', '#vibrationToggle', '#soundToggle',
  '#orbitSettingsThemeStudio', '#orbitSettingsKeyStudio', '[data-history-filter]', '#historySearch', '#toolSearch', '#orbit-solver-tab-v338-0', '#orbit-solver-tab-v338-1',
  '#orbit-solver-tab-v338-2', '#orbit-solver-tab-v338-3', '#orbit-solver-tab-v338-4', '#orbit-solver-tab-v338-5', '#orbit-solver-tab-v338-6', '#orbit-solver-tab-v338-7',
  '#calculusDerivativeTab', '#calculusIntegralTab', '#toolWorkspace [data-unit]'];

export const EXCLUDED = [
  ['.oh-undo button', 'chat drawer: manual'], ['textarea', 'free-form text'],
  ['.ox-edit-bar button', 'manual tool-layout editing (long press)'], ['.ox-stage', '3D playroom gesture surface'], ['canvas', 'gesture surface'],
  ['.oxsg-svg', 'graph gesture surface'], ['.length-unit-trigger', 'covered by unit commands'], ['.length-unit-option', 'covered by unit commands'],
  ['#tempMode', 'covered by temperature unit commands'],
  ['#clearHistory', 'destructive: deletes history'], ['#confirmClearHistory', 'destructive: confirms history deletion'],
  ['#memoryHubPanel [data-memory="mc"]', 'destructive: clears calculator memory'], ['#ctsDeleteAccept', 'destructive: deletes a theme'],
  ['#ctsDeleteCancel', 'only appears inside the manual delete confirmation'],
  ['#botPanel .obot-send', 'sends a message on the user\'s behalf'], ['#botPanel textarea', 'free-form message text'],
  ['#obotMic', 'would open a second microphone during a live session'], ['#historyMic', 'would open a second microphone'], ['.os-mic', 'would open a second microphone'],
  ['#botPanel .ob-conv', 'conversation mode is already running; stop is handled by stop-conversation'],
  ['#botPanel .ob8-tool', 'opens a menu that needs a manual choice'], ['#botPanel .ob8-pop', 'empty popup container'],
  ['#botPanel .oxs-btn', 'unlabelled decorative control'],
  ['[data-ob6]', 'suggestion chips send a chat message'], ['[data-bt]', 'suggestion chips send a chat message'],
  ['.oh-ic', 'chat drawer: manual'], ['.oh-new', 'chat drawer: manual'], ['.oh-sx', 'chat drawer: manual (delete)'], ['.oh-sa', 'chat drawer: manual (select all)'],
  ['.oh-sd', 'chat drawer: destructive'], ['.oh-search', 'chat drawer: manual'], ['.oh-drawer', 'chat drawer container'],
  ['#expression', 'display area'], ['#expressionEditor', 'free-form formula text'], ['#limitExpression', 'free-form formula text'], ['#calculusExpression', 'free-form formula text'],
  ['#ctsThemeName', 'free text'], ['#ptlShareCode', 'free text code'], ['#ptlShareLoad', 'needs a pasted code'], ['#ptlShare summary', 'needs a pasted code'],
  ['[data-color-key]', 'colour picking is visual'], ['#ctsColorPicker *', 'colour picking is visual'], ['#ptlModes button', 'visual palette editing'],
  ['#ptlHarmonies button', 'visual palette editing'], ['#ptlTint', 'visual palette editing'],
  ['[data-limit-insert]', 'formula keypad: free-form formula entry'], ['[data-limit-action]', 'formula keypad'], ['[data-limit-fraction]', 'formula keypad'],
  ['[data-limit-pad-target]', 'formula keypad target'], ['[data-fraction-part]', 'formula keypad target'], ['.limit-fraction-denomin', 'formula keypad'],
  ['.limit-fraction-denominator', 'formula keypad'], ['[data-target="denominator"]', 'formula keypad'], ['[data-limit-angle-choice]', 'covered by the limit angle select'], ['#limitAngle', 'manual angle select'],
  ['[data-calculus-insert]', 'formula keypad'], ['[data-calculus-action]', 'formula keypad'], ['[data-calculus-target]', 'formula keypad target'],
  ['[data-calculus-more-toggle]', 'formula keypad'], ['[data-calculus-example]', 'example formulas'],
  ['#calculusDerivativeOrder', 'hidden mirror of the order buttons'], ['#calculusIntegralMode', 'hidden mirror of the integral buttons'],
  ['[data-sign-target]', 'say a negative value instead'], ['[data-negate-trig]', 'say a negative value instead'], ['[data-trig-fraction-for]', 'say a decimal value instead'],
  ['[data-trig-pi-for]', 'formula keypad'], ['[data-matrix-fraction-key]', 'formula keypad'], ['[data-matrix-sign-toggle]', 'say a negative value instead'],
  ['.matrix-dimension-choic', 'covered by the rows/columns fields'], ['.matrix-dimension-choice', 'covered by the rows/columns fields'],
  ['.matrix-op-trigger-v339', 'covered by the matrix operation commands'], ['.matrix-op-option-v339', 'covered by the matrix operation commands'],
  ['#fOp', 'covered by the fraction operation commands'], ['#ineqOp', 'covered by the inequality sign commands'],
  ['#trigGraphCanvas', 'gesture surface'], ['.history-stat', 'display card'], ['.history-hero-orbit', 'decorative'], ['.logo', 'decorative'], ['html', 'document root'],
  ['.vo-stage', 'decorative'], ['.vo-cta', 'empty-history shortcut to the calculator'], ['.numberline-control', 'graph gesture control'], ['.numberline-graph', 'graph surface'],
  ['.matrix-result-scroll', 'scroll area'], ['#reset', 'hidden legacy reset'], ['.obot-fab', 'scroll helper'], ['.obot-fab2', 'scroll helper'],
  ['.orbit-key-preview-key', 'preview only'], ['#soundQuickPower', 'covered by key-sound commands'], ['#soundVolumeQuick', 'covered by the key sound volume field'],
  ['#feedbackClose', 'closed automatically after feedback changes'], ['#ob-voice', 'voice sheet: manual'], ['.ob-db', 'voice dock: handled through the OrbitConversation API'],
  ['.ob-vchip', 'voice choice: manual'], ['.ox-vc-switch-button', 'handled by enable/disable control commands'], ['.ob-verr', 'voice sheet retry: manual']
];
