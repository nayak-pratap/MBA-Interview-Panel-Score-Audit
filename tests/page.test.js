'use strict';
// Behaviour tests for the page, run in jsdom. Layout (widths, overflow, tap sizes) is checked in a real browser separately.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const PAGE = path.join(__dirname, '..', 'index.html');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function load() {
  const dom = await JSDOM.fromFile(PAGE, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true });
  const { window } = dom;
  if (window.document.readyState !== 'complete') {
    await new Promise((resolve) => window.addEventListener('load', resolve));
  }
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const set = async (id, value) => {
    const n = $(id);
    n.value = value;
    n.dispatchEvent(new window.Event('input', { bubbles: true }));
    await wait(260);
  };
  const click = (id) => $(id).dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const key = (id, k) => $(id).dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const rows = (id) => Array.from($(id).querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((c) => c.textContent));
  return { window, doc, $, set, click, key, rows, close: () => window.close() };
}

const HEAD = 'candidate,interviewer,score\n';

test('opens with the worked example already computed', async () => {
  const pg = await load();
  assert.equal(pg.$('bar-value').textContent, '1 of 3');
  assert.equal(pg.$('bar-verdict').textContent, '1 of 3 shortlist places change');
  assert.equal(pg.$('hero-main').textContent, '1 of 3');
  assert.match(pg.$('hlines').textContent, /Would drop off the shortlist: C02 \(in the top 3 in 4\d% of trial runs\)/);
  assert.match(pg.$('hlines').textContent, /Would move onto the shortlist: C03/);
  assert.match(pg.$('spread').textContent, /2\.33 points apart/);
  assert.match(pg.$('design').textContent, /fair only if candidates were given to interviewers/);
  assert.match(pg.$('design').textContent, /4 spare data points/);
  const t = pg.rows('cand-table');
  assert.equal(t.length, 6);
  assert.equal(t[0][0], 'C01');
  assert.equal(t[0][2], '8.17 (7.22 to 9.11)');
  const chen = t.find((r) => r[0] === 'C03'), bilal = t.find((r) => r[0] === 'C02');
  assert.ok(chen.includes('Adjusted only')); assert.ok(bilal.includes('Raw only'));
  assert.equal(pg.$('empty').hidden, true);
  assert.equal(pg.$('out').hidden, false);
  assert.ok(!/NaN|undefined|Infinity/.test(pg.doc.body.textContent), 'no stray values on the page');
  pg.close();
});

test('interviewer table, chart and fragility table', async () => {
  const pg = await load();
  const it = pg.rows('int-table');
  assert.equal(it.length, 3);
  assert.equal(it[0][0], 'I01');
  assert.match(it[0][4], /\+1\.00 \(\+0\.40 to \+1\.60\)/);
  assert.match(it[1][4], /−1\.33 \(−1\.93 to −0\.74\)/);
  assert.ok(pg.$('chart1').querySelector('svg'));
  assert.ok(pg.$('chart2').querySelector('svg'));
  const f = pg.rows('frag-table');
  assert.equal(f.length, 3);
  assert.equal(f[0][0], 'Without I01');
  assert.equal(f[0][2], 'Shortlist changes');
  assert.equal(f[1][2], 'Same shortlist');
  pg.close();
});

test('the standardised view is available as a table', async () => {
  const pg = await load();
  const z = pg.rows('z-table');
  assert.equal(z.length, 6);
  assert.equal(z[0][0], 'C01');
  assert.equal(z[0][1], '1.09');
  assert.equal(z[0][2], '6.81');
  assert.match(pg.$('z-sub').textContent, /5 \+ z × 10\/6/);
  pg.close();
});

test('changing the shortlist size, and a size that is too big', async () => {
  const pg = await load();
  await pg.set('n', '2');
  assert.match(pg.$('hlines').textContent, /With a shortlist of 2/);
  await pg.set('n', '6');
  assert.match(pg.$('n-err').textContent, /below the number of candidates \(6\)/);
  assert.equal(pg.$('n').getAttribute('aria-invalid'), 'true');
  assert.ok(!pg.$('cand-table').textContent.includes('Shortlist'), 'no shortlist column without a valid size');
  await pg.set('n', 'abc');
  assert.match(pg.$('n-err').textContent, /whole number/);
  await pg.set('n', '');
  assert.equal(pg.$('n-err').textContent, '');
  await pg.set('n', '3');
  assert.equal(pg.$('bar-value').textContent, '1 of 3');
  assert.equal(pg.$('n').hasAttribute('aria-invalid'), false);
  pg.close();
});

test('a hiring bar with no shortlist size', async () => {
  const pg = await load();
  await pg.set('n', '');
  assert.match(pg.$('hlines').textContent, /With a pass mark of 7\.4, the raw average passes C01, C02, C06/);
  await pg.set('hbar', '7,4');
  assert.match(pg.$('hbar-err').textContent, /dot for decimals/);
  await pg.set('hbar', '');
  assert.equal(pg.$('hbar-err').textContent, '');
  pg.close();
});

test('a decimal comma is reported with its line, and fixing it restores the results', async () => {
  const pg = await load();
  await pg.set('data', HEAD + 'A,X,7,5\nA,Y,6\nB,X,5\nB,Y,6');
  assert.match(pg.$('data-errs').textContent, /Line 2: Expected 3 fields but found 4/);
  assert.match(pg.$('data-errs').textContent, /decimal comma/);
  assert.equal(pg.$('data').getAttribute('aria-invalid'), 'true');
  assert.equal(pg.$('bar-verdict').textContent, 'Check the data');
  assert.ok(pg.$('results').classList.contains('stale'));
  assert.equal(pg.$('err-summary').hidden, false);
  await pg.set('data', HEAD + 'A,X,7.5\nA,Y,6\nB,X,5\nB,Y,6');
  assert.equal(pg.$('data-errs').textContent, '');
  assert.equal(pg.$('data').hasAttribute('aria-invalid'), false);
  assert.ok(!pg.$('results').classList.contains('stale'));
  assert.equal(pg.$('err-summary').hidden, true);
  pg.close();
});

test('duplicates, out-of-range scores and a changed scale', async () => {
  const pg = await load();
  await pg.set('data', HEAD + 'A,X,7\nA,X,8\nB,X,5\nB,Y,6');
  assert.match(pg.$('data-errs').textContent, /already scored A on line 2/);
  await pg.set('data', HEAD + 'A,X,9\nA,Y,6\nB,X,5\nB,Y,6');
  assert.equal(pg.$('data-errs').textContent, '');
  await pg.set('smax', '8');
  assert.match(pg.$('data-errs').textContent, /outside the scale 1 to 8/);
  await pg.set('smax', '10');
  assert.equal(pg.$('data-errs').textContent, '');
  await pg.set('smax', '1');
  assert.match(pg.$('smax-err').textContent, /must be above the lowest/);
  await pg.set('smax', '10');
  pg.close();
});

test('unlinked scores say so and offer no adjusted view', async () => {
  const pg = await load();
  await pg.set('data', HEAD + 'A,P,5\nA,Q,6\nB,P,7\nC,R,6\nC,S,7\nD,R,8');
  assert.match(pg.$('design').textContent, /2 separate groups with no candidate in common/);
  assert.match(pg.$('bar-verdict').textContent, /share no candidates/);
  assert.equal(pg.$('chart1').hidden, true);
  assert.equal(pg.$('chart2').hidden, true);
  assert.ok(!Array.from(pg.$('cand-table').querySelectorAll('th')).some(h => /Adjusted/.test(h.textContent)));
  assert.equal(pg.$('frag-sec').hidden, true);
  pg.close();
});

test('empty input shows the prompt, and Clear empties the data', async () => {
  const pg = await load();
  pg.click('clear');
  assert.equal(pg.$('data').value, '');
  assert.equal(pg.$('out').hidden, true);
  assert.equal(pg.$('empty').hidden, false);
  assert.equal(pg.$('bar-value').textContent, '—');
  pg.click('example');
  assert.equal(pg.$('bar-value').textContent, '1 of 3');
  pg.close();
});

test('names are shown as text and never as markup', async () => {
  const pg = await load();
  await pg.set('data', HEAD + '<img src=x onerror=alert(1)>,<b>X</b>,7\n<img src=x onerror=alert(1)>,Y,6\nB,<b>X</b>,5\nB,Y,6');
  assert.equal(pg.doc.querySelectorAll('img').length, 0);
  assert.equal(pg.doc.querySelectorAll('#out b').length, 0);
  assert.ok(pg.$('cand-table').textContent.includes('<img src=x onerror=alert(1)>'));
  pg.close();
});

test('the chart reads out values with the keyboard', async () => {
  const pg = await load();
  const host = pg.$('chart1');
  host.focus();
  assert.equal(host.querySelector('.tip').hidden, false);
  assert.match(host.querySelector('.tip').textContent, /C01/);
  pg.key('chart1', 'ArrowDown');
  assert.match(host.querySelector('.tip').textContent, /C06/);
  pg.key('chart1', 'End');
  assert.match(host.querySelector('.tip').textContent, /C05/);
  assert.match(host.querySelector('.tip').textContent, /Raw average 5\.50/);
  pg.key('chart1', 'Escape');
  assert.equal(host.querySelector('.tip').hidden, true);
  pg.close();
});

test('the pointer shows a value', async () => {
  const pg = await load();
  const svg = pg.$('chart1').querySelector('svg');
  const hit = svg.querySelector('rect[fill="transparent"]');
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 320, bottom: 300, width: 320, height: 300 });
  const ev = new pg.window.Event('pointermove', { bubbles: true });
  ev.clientX = 100; ev.clientY = 16 + 26 * 3.5;
  hit.dispatchEvent(ev);
  assert.match(pg.$('chart1').querySelector('.tip').textContent, /C02/);
  pg.close();
});

test('scores by round appear only when a round column is given', async () => {
  const pg = await load();
  assert.equal(pg.$('round-sec').hidden, true);
  await pg.set('data', 'candidate,interviewer,score,round\nA,X,6,First\nA,Y,7,First\nB,X,5,First\nB,Y,8,Final\nC,X,7,Final\nC,Y,6,Final');
  assert.equal(pg.$('round-sec').hidden, false);
  assert.deepEqual(pg.rows('round-table').map((r) => [r[0], r[1]]), [['First', '3'], ['Final', '3']]);
  pg.close();
});

test('a screen column adds the allocation check', async () => {
  const pg = await load();
  const rows = ['candidate,interviewer,score,loop,screen'];
  for (let k = 0; k < 6; k++) { rows.push('x' + k + ',I1,6,x,' + (40 + k % 3)); rows.push('x' + k + ',I2,7,x,' + (40 + k % 3)); rows.push('y' + k + ',J1,6,y,' + (70 + k % 3)); rows.push('y' + k + ',J2,7,y,' + (70 + k % 3)); }
  rows.push('x0,J1,6,x,40');
  await pg.set('data', rows.join('\n'));
  assert.match(pg.$('design').textContent, /differ in average pre-interview score/);
  pg.close();
});

test('a long list charts the top 40 and says so', async () => {
  const pg = await load();
  const rows = [HEAD.trim()];
  for (let c = 0; c < 60; c++) { rows.push('c' + c + ',X,' + (1 + (c * 7) % 10)); rows.push('c' + c + ',' + (c % 2 ? 'Y' : 'Z') + ',' + (1 + (c * 3) % 10)); }
  await pg.set('data', rows.join('\n'));
  assert.match(pg.$('c1-note').textContent, /top 40 of 60 candidates/);
  assert.equal(pg.rows('cand-table').length, 60);
  pg.close();
});

test('copy result and download table', async () => {
  const pg = await load();
  let copied = null;
  Object.defineProperty(pg.window.navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } }, configurable: true });
  pg.click('copy');
  await wait(20);
  assert.match(pg.$('copy-note').textContent, /Copied as plain text/);
  assert.match(copied, /^Panel Score Audit/);
  assert.match(copied, /A person makes the decision/);
  let blob = null;
  pg.window.URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
  pg.window.URL.revokeObjectURL = () => {};
  pg.click('csv');
  assert.ok(blob);
  assert.equal(blob.type, 'text/csv');
  assert.match(pg.$('copy-note').textContent, /Downloaded/);
  pg.close();
});

test('copy with nothing valid asks for data first', async () => {
  const pg = await load();
  pg.click('clear');
  pg.click('copy');
  assert.match(pg.$('copy-note').textContent, /Fix the data first/);
  pg.close();
});

test('the theme button cycles', async () => {
  const pg = await load();
  pg.click('theme');
  assert.equal(pg.doc.documentElement.getAttribute('data-theme'), 'light');
  pg.click('theme');
  assert.equal(pg.doc.documentElement.getAttribute('data-theme'), 'dark');
  pg.click('theme');
  assert.equal(pg.doc.documentElement.hasAttribute('data-theme'), false);
  assert.equal(pg.$('theme').textContent, 'Theme: auto');
  pg.close();
});

test('every field has a label and every described-by target exists', async () => {
  const pg = await load();
  pg.doc.querySelectorAll('input, textarea').forEach((n) => {
    assert.ok(pg.doc.querySelector('label[for="' + n.id + '"]'), 'label for ' + n.id);
    (n.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).forEach((id) => assert.ok(pg.$(id), id + ' exists'));
  });
  pg.close();
});

test('no network and no storage use', async () => {
  const pg = await load();
  const html = require('node:fs').readFileSync(PAGE, 'utf8') + require('node:fs').readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|WebSocket/.test(html));
  assert.ok(!/https?:\/\//.test(require('node:fs').readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace('http://www.w3.org/2000/svg', '')));
  pg.close();
});

/* ---------- verdict, movement chart, next steps, add-a-score, sheet, print ---------- */

test('the verdict box and the next steps show for the example', async () => {
  const pg = await load();
  assert.equal(pg.$('vbox').getAttribute('data-level'), 'check');
  assert.equal(pg.$('v-title').textContent, 'Check before you decide');
  assert.equal(pg.$('v-glyph').textContent, '!');
  assert.match(pg.$('v-text').textContent, /changed 1 of 3 shortlist places/);
  const steps = Array.from(pg.$('next').querySelectorAll('li')).map((l) => l.textContent);
  assert.ok(steps.length >= 4);
  assert.match(steps[steps.length - 1], /second opinion/);
  await pg.set('n', '4');
  assert.equal(pg.$('vbox').getAttribute('data-level'), 'steady');
  assert.equal(pg.$('v-glyph').textContent, '✓');
  await pg.set('n', '1');
  assert.equal(pg.$('vbox').getAttribute('data-level'), 'risky');
  assert.equal(pg.$('v-glyph').textContent, '✕');
  pg.close();
});

test('the before and after chart marks who moves', async () => {
  const pg = await load();
  const svg = pg.$('chart0').querySelector('svg');
  assert.ok(svg);
  assert.equal(pg.$('move-sec').hidden, false);
  const texts = Array.from(svg.querySelectorAll('text')).map((t) => t.textContent.replace(/\s+/g, ' ').trim());
  assert.ok(texts.includes('Raw order') && texts.includes('Adjusted order'));
  assert.ok(texts.some((t) => /^C03 3 ▲$/.test(t)), 'C03 comes in');
  assert.ok(texts.some((t) => /^C02 4 ▼$/.test(t)), 'C02 drops off');
  assert.equal(svg.querySelectorAll('line').length, 6 + 1, 'six candidate lines and one cut-off line');
  assert.match(pg.$('move-sum').textContent, /change place/);
  assert.match(pg.$('move-legend').textContent, /moves onto the shortlist/);
  pg.close();
});

test('the chart is hidden when scores cannot be adjusted and notes a long list', async () => {
  const pg = await load();
  await pg.set('data', HEAD + 'A,P,5\nA,Q,6\nB,P,7\nC,R,6\nC,S,7\nD,R,8');
  assert.equal(pg.$('move-sec').hidden, true);
  const rows = [HEAD.trim()];
  for (let c = 0; c < 35; c++) { rows.push('c' + c + ',X,' + (1 + (c * 7) % 10)); rows.push('c' + c + ',' + (c % 2 ? 'Y' : 'Z') + ',' + (1 + (c * 3) % 10)); }
  await pg.set('data', rows.join('\n'));
  assert.equal(pg.$('chart0').querySelector('svg'), null);
  assert.match(pg.$('move-note').textContent, /up to 30 candidates/);
  rows.length = 1;
  for (let c = 0; c < 20; c++) { rows.push('c' + c + ',X,' + (1 + (c * 7) % 10)); rows.push('c' + c + ',' + (c % 2 ? 'Y' : 'Z') + ',' + (1 + (c * 3) % 10)); }
  await pg.set('data', rows.join('\n'));
  assert.ok(pg.$('chart0').querySelector('svg'), 'a 20-candidate list is charted');
  pg.close();
});

test('add a score builds the data one line at a time', async () => {
  const pg = await load();
  pg.click('clear');
  const fill = (c, i, s) => { pg.$('addc').value = c; pg.$('addi').value = i; pg.$('adds').value = s; pg.click('add'); };
  fill('', 'I1', '7');
  assert.match(pg.$('add-err').textContent, /Enter a candidate/);
  assert.equal(pg.$('addc').getAttribute('aria-invalid'), 'true');
  fill('C1', '', '7');
  assert.match(pg.$('add-err').textContent, /Enter an interviewer/);
  fill('C1', 'I1', '7,5');
  assert.match(pg.$('add-err').textContent, /dot for decimals/);
  fill('C1', 'I1', 'x');
  assert.match(pg.$('add-err').textContent, /as a number/);
  fill('C"1', 'I1', '7');
  assert.match(pg.$('add-err').textContent, /quote marks/);
  assert.equal(pg.$('data').value, '');
  fill('C1', 'I1', '7');
  assert.equal(pg.$('add-err').textContent, '');
  assert.equal(pg.$('data').value, 'candidate\tinterviewer\tscore\nC1\tI1\t7\n');
  assert.equal(pg.$('adds').value, '', 'the score box is cleared for the next one');
  assert.equal(pg.$('addc').value, 'C1', 'the candidate is kept');
  fill('C1', 'I2', '8');
  fill('C2', 'I1', '6');
  fill('C2', 'I2', '6');
  assert.equal(pg.$('data').value.trim().split('\n').length, 5);
  assert.equal(pg.$('data-errs').textContent, '');
  assert.equal(pg.$('dl-c').querySelectorAll('option').length, 2);
  assert.equal(pg.$('dl-i').querySelectorAll('option').length, 2);
  fill('C2', 'I2', '5');
  await wait(260);
  assert.match(pg.$('data-errs').textContent, /already scored C2/);
  pg.close();
});

test('adding to data that does not end in a new line keeps lines apart', async () => {
  const pg = await load();
  await pg.set('data', 'candidate,interviewer,score\nA,X,5');
  pg.$('addc').value = 'A'; pg.$('addi').value = 'Y'; pg.$('adds').value = '6'; pg.click('add');
  assert.equal(pg.$('data').value, 'candidate,interviewer,score\nA,X,5\nA\tY\t6\n');
  pg.close();
});

test('the blank score sheet download has only the headings', async () => {
  const pg = await load();
  let blob = null, name = null;
  pg.window.URL.createObjectURL = (b) => { blob = b; return 'blob:sheet'; };
  pg.window.URL.revokeObjectURL = () => {};
  const orig = pg.window.HTMLAnchorElement.prototype.click;
  pg.window.HTMLAnchorElement.prototype.click = function () { name = this.download; };
  pg.click('sheet');
  pg.window.HTMLAnchorElement.prototype.click = orig;
  assert.equal(name, 'blank-score-sheet.csv');
  assert.equal(blob.type, 'text/csv');
  const text = await new Promise((res) => { const fr = new pg.window.FileReader(); fr.onload = () => res(fr.result); fr.readAsText(blob); });
  assert.equal(text, 'candidate,interviewer,score\n');
  pg.close();
});

test('print summary prints only when there are results, and the date line is set', async () => {
  const pg = await load();
  let printed = 0;
  pg.window.print = () => { printed++; };
  assert.match(pg.$('print-meta').textContent, /Interview Panel Score Audit, \d{4}-\d{2}-\d{2}\. A person makes the decision/);
  pg.click('print');
  assert.equal(printed, 1);
  pg.click('clear');
  pg.click('print');
  assert.equal(printed, 1);
  assert.match(pg.$('copy-note').textContent, /Fix the data first/);
  pg.close();
});

test('the page leads with the hook and the plain promise', async () => {
  const pg = await load();
  assert.match(pg.doc.querySelector('.hook').textContent, /best candidates, or the luckiest ones/);
  assert.match(pg.doc.querySelector('.privacy').textContent, /candidate numbers, not names/);
  assert.match(pg.doc.querySelector('.why').textContent, /measuring instrument/);
  assert.match(pg.doc.querySelector('.why h2').textContent, /score 6 or 8/);
  pg.close();
});

test('the story uses numbers that match the example', async () => {
  const pg = await load();
  const story = pg.doc.querySelector('.why').textContent;
  const r = pg.window.PSA.analyse(pg.window.PSA.parseData(pg.window.PSA.EXAMPLE_TEXT).rows, { N: 3 });
  const i = (n) => r.candidates.indexOf(n);
  const f = (x) => x.toFixed(2);
  assert.ok(story.includes(f(r.raw[i('C02')])) && story.includes(f(r.raw[i('C03')])));
  assert.ok(story.includes(f(r.adjusted[i('C03')])) && story.includes(f(r.adjusted[i('C02')])));
  assert.ok(r.leniency[0].effect > 0.9 && r.leniency[0].effect < 1.1);
  assert.ok(r.leniency[1].effect < -1.2 && r.leniency[1].effect > -1.4);
  pg.close();
});
