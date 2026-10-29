'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../calc.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 1e-9 : tol), (msg || '') + ' expected ' + b + ' got ' + a);
const parse = (t, o) => P.parseData(t, o || { min: 1, max: 10 });
const run = (t, o) => { const d = parse(t); assert.ok(d.ok, JSON.stringify(d.errors)); return P.analyse(d.rows, Object.assign({ has: d.has }, o || {})); };
const by = (r, arr) => Object.fromEntries(r.candidates.map((n, i) => [n, arr[i]]));

/* ---------- golden: the worked example in the brief (checked against statsmodels) ---------- */

test('worked example: adjusted scores, leniency, noise and intervals', () => {
  const r = run(P.EXAMPLE_TEXT, { N: 3, bar: 7.4 });
  const a = by(r, r.adjusted);
  near(a.C01, 8.1666667, 1e-6); near(a.C06, 7.8333333, 1e-6); near(a.C03, 7.5, 1e-9);
  near(a.C02, 7.3333333, 1e-6); near(a.C04, 6.6666667, 1e-6); near(a.C05, 6.0, 1e-9);
  near(r.leniency[0].effect, 1.0); near(r.leniency[1].effect, -1.3333333, 1e-6); near(r.leniency[2].effect, 0.3333333, 1e-6);
  r.leniency.forEach(l => near(l.se, 0.2152, 1e-4));
  near(r.s, 0.4564, 1e-4); assert.equal(r.df, 4); near(r.tCrit, 2.7764, 1e-4);
  r.se.forEach(s => near(s, 0.3402, 1e-4));
  near(r.hi[0] - r.adjusted[0], 0.9446, 1e-3);
});

test('worked example: raw, standardised and ranks', () => {
  const r = run(P.EXAMPLE_TEXT);
  const raw = by(r, r.raw);
  assert.deepEqual(raw, { C01: 8, C02: 8, C03: 7, C04: 6.5, C05: 5.5, C06: 8.5 });
  assert.deepEqual(by(r, r.rankRaw), { C01: 2, C02: 2, C03: 4, C04: 5, C05: 6, C06: 1 });
  assert.deepEqual(by(r, r.rankAdj), { C01: 1, C06: 2, C03: 3, C02: 4, C04: 5, C05: 6 });
  const z = by(r, r.z);
  near(z.C01, 1.086, 1e-3); near(z.C06, 0.683, 1e-3); near(z.C03, 0.381, 1e-3);
  near(z.C02, -0.183, 1e-3); near(z.C04, -0.825, 1e-3); near(z.C05, -1.142, 1e-3);
  const m = by(r, r.zMapped);
  near(m.C01, 6.81, 5e-3); near(m.C06, 6.14, 5e-3); near(m.C05, 3.10, 5e-3);
  assert.equal(r.zBy, 'interviewer');
});

test('worked example: pairwise gaps', () => {
  const r = run(P.EXAMPLE_TEXT);
  const i = n => r.candidates.indexOf(n);
  const af = r.compare(i('C01'), i('C06'));
  near(af.diff, 0.3333, 1e-3); near(af.se, 0.493, 1e-3); near(af.p, 0.536, 2e-3);
  const ad = r.compare(i('C01'), i('C04'));
  near(ad.se, 0.456, 1e-3); near(ad.p, 0.030, 1e-3);
  const ae = r.compare(i('C01'), i('C05'));
  near(ae.p, 0.012, 1e-3);
  assert.ok(r.tiesWith[i('C01')].includes(i('C06')));
  assert.ok(!r.tiesWith[i('C01')].includes(i('C04')));
});

test('worked example: shortlist and bar views', () => {
  const r = run(P.EXAMPLE_TEXT, { N: 3, bar: 7.4 });
  const names = idx => idx.map(c => r.candidates[c]).sort();
  assert.deepEqual(names(r.selection.rawIn), ['C01', 'C02', 'C06']);
  assert.deepEqual(names(r.selection.adjIn), ['C01', 'C03', 'C06']);
  assert.deepEqual(names(r.selection.out), ['C02']);
  assert.deepEqual(names(r.selection.in), ['C03']);
  assert.equal(r.selection.changed, 1);
  assert.match(r.headline.lines[0], /1 of the 3 people on the raw shortlist would be swapped/);
  assert.deepEqual(names(r.barView.rawPass), ['C01', 'C02', 'C06']);
  assert.deepEqual(names(r.barView.adjPass), ['C01', 'C03', 'C06']);
  const p = by(r, r.pTop);
  near(p.C01, 0.963, 0.02); near(p.C06, 0.896, 0.02); near(p.C03, 0.651, 0.02); near(p.C02, 0.425, 0.02); near(p.C04, 0.056, 0.02);
  const q = by(r, r.pAbove);
  near(q.C01, 0.956, 0.02); near(q.C03, 0.609, 0.02); near(q.C02, 0.430, 0.02);
});

test('worked example: fragility view', () => {
  const r = run(P.EXAMPLE_TEXT, { N: 3 });
  const f = Object.fromEntries(r.fragility.map(x => [x.dropped, x]));
  assert.ok(f.I01.available && f.I02.available && f.I03.available);
  assert.equal(f.I01.df, 1);
  assert.deepEqual(f.I01.order.map(c => r.candidates[c]), ['C01', 'C02', 'C06', 'C03', 'C04', 'C05']);
  assert.deepEqual(f.I02.order.map(c => r.candidates[c]), ['C01', 'C06', 'C03', 'C02', 'C04', 'C05']);
  assert.equal(f.I02.sameShortlist, true);
  assert.equal(f.I01.sameShortlist, false);
});

test('the five-score toy example, worked by hand', () => {
  const r = run('candidate,interviewer,score\nX,A,9\nX,B,7\nY,A,7\nY,B,6\nZ,B,5');
  near(r.leniency[0].effect, 0.75); near(r.leniency[1].effect, -0.75);
  near(r.leniency[0].se, 0.25);
  const a = by(r, r.adjusted);
  near(a.X, 8); near(a.Y, 6.5); near(a.Z, 5.75);
  near(r.s, 0.5); assert.equal(r.df, 1);
  near(r.se[0], Math.sqrt(0.125)); near(r.se[2], Math.sqrt(0.3125));
  near(r.tCrit, 12.7062, 1e-3);
});

/* ---------- special functions against scipy ---------- */

const ref = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'verify', 'reference', 'psa.json'), 'utf8'));

test('t critical values, t p-values and F p-values match scipy', () => {
  Object.keys(ref.tq).forEach(d => near(P.tCritical(0.95, Number(d)), ref.tq[d], 1e-7, 'tcrit df ' + d));
  ref.tp.forEach(x => near(P.tTwoSidedP(x.t, x.df), x.p, 1e-9, 't p ' + x.t + ' ' + x.df));
  ref.fp.forEach(x => near(P.fUpperP(x.F, x.d1, x.d2), x.p, 1e-9, 'F p ' + x.F));
});

/* ---------- 240 random designs against statsmodels ---------- */

test('adjusted scores, standard errors, leniency, noise and gaps match statsmodels on 240 designs', () => {
  ref.cases.forEach((c, k) => {
    const text = 'candidate,interviewer,score\n' + c.rows.map(r => r.join(',')).join('\n');
    const d = parse(text); assert.ok(d.ok, 'case ' + k + JSON.stringify(d.errors));
    const r = P.analyse(d.rows, { has: d.has, N: c.N });
    assert.equal(r.df, c.df, 'df case ' + k);
    near(r.s, c.s, 1e-9, 's case ' + k);
    near(r.tCrit, c.tcrit, 1e-7, 'tcrit case ' + k);
    r.candidates.forEach((n, i) => {
      near(r.adjusted[i], c.adjusted[n], 1e-8, 'adjusted case ' + k + ' ' + n);
      near(r.se[i], c.se[n], 1e-8, 'se case ' + k + ' ' + n);
    });
    r.leniency.forEach(l => {
      near(l.effect, c.lenient[l.name].effect, 1e-8, 'leniency case ' + k);
      near(l.se, c.lenient[l.name].se, 1e-8, 'leniency se case ' + k);
    });
    c.pairs.forEach(pr => {
      const x = r.compare(r.candidates.indexOf(pr.a), r.candidates.indexOf(pr.b));
      near(x.diff, pr.diff, 1e-8, 'diff case ' + k);
      if (c.s < 1e-9) return; // a perfect fit has no noise, and the reference then returns float dust
      near(x.se, pr.se, 1e-8, 'pair se case ' + k); near(x.p, pr.p, 1e-8, 'pair p case ' + k);
    });
  });
});

test('chance of being in the top N matches an independent 200,000-draw simulation on 40 designs', () => {
  let worst = 0, checked = 0;
  ref.cases.filter(c => c.pTop).forEach((c, k) => {
    const text = 'candidate,interviewer,score\n' + c.rows.map(r => r.join(',')).join('\n');
    const d = parse(text);
    const r = P.analyse(d.rows, { has: d.has, N: c.N });
    r.candidates.forEach((n, i) => { worst = Math.max(worst, Math.abs(r.pTop[i] - c.pTop[n])); checked += 1; });
    near(r.pTop.reduce((a, b) => a + b, 0), c.N, 1e-9, 'chances add up to N');
  });
  assert.ok(worst < 0.02, 'worst gap ' + worst + ' over ' + checked + ' chances');
});

/* ---------- properties on random designs ---------- */

function mulberry(a) { return P.mulberry32(a); }

function randomText(seed) {
  const rnd = mulberry(seed);
  const nc = 6 + Math.floor(rnd() * 10), nr = 3 + Math.floor(rnd() * 3);
  const rows = ['candidate,interviewer,score'];
  for (let c = 0; c < nc; c++) {
    const k = 2 + Math.floor(rnd() * (nr - 1));
    const picked = [];
    while (picked.length < k) { const r = Math.floor(rnd() * nr); if (!picked.includes(r)) picked.push(r); }
    // chain candidates so the design is linked
    if (c < nr) { if (!picked.includes(c)) picked[0] = c; }
    picked.sort((a, b) => a - b);
    picked.filter((v, i) => picked.indexOf(v) === i).forEach(r => rows.push('c' + c + ',r' + r + ',' + (1 + Math.floor(rnd() * 10))));
  }
  return rows.join('\n');
}

test('properties: row order, renaming, constant shifts and scale', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const text = randomText(seed);
    const d = parse(text);
    if (!d.ok) continue;
    const r = P.analyse(d.rows, { has: d.has });
    if (!r.linked || r.df < 1) continue;
    const a0 = by(r, r.adjusted);
    // row order
    const shuffled = d.rows.slice().sort((x, y) => (x.c + x.i).localeCompare(y.c + y.i) * -1);
    const r2 = P.analyse(shuffled, { has: d.has });
    r.candidates.forEach(n => near(by(r2, r2.adjusted)[n], a0[n], 1e-9, 'row order'));
    // adding a constant to every score moves every adjusted score by it
    const up = d.rows.map(x => Object.assign({}, x, { y: x.y + 3 }));
    const r3 = P.analyse(up, { has: d.has });
    r.candidates.forEach(n => near(by(r3, r3.adjusted)[n], a0[n] + 3, 1e-9, 'level shift'));
    near(r3.s, r.s, 1e-9);
    // scaling every score scales the adjusted scores and the errors
    const sc = d.rows.map(x => Object.assign({}, x, { y: x.y * 2 }));
    const r4 = P.analyse(sc, { has: d.has });
    r.candidates.forEach(n => near(by(r4, r4.adjusted)[n], a0[n] * 2, 1e-9, 'scale'));
    near(r4.s, r.s * 2, 1e-9);
    // adding a constant to one interviewer moves every adjusted score by the same amount and changes no gap
    const target = d.rows[0].i;
    const one = d.rows.map(x => Object.assign({}, x, { y: x.i === target ? x.y + 2 : x.y }));
    const r5 = P.analyse(one, { has: d.has });
    const shifts = r.candidates.map(n => by(r5, r5.adjusted)[n] - a0[n]);
    shifts.forEach(s => near(s, shifts[0], 1e-9, 'one-interviewer shift'));
    near(r5.s, r.s, 1e-9, 'noise unchanged by a one-interviewer shift');
    // renaming candidates
    const ren = d.rows.map(x => Object.assign({}, x, { c: 'z_' + x.c.split('').reverse().join('') }));
    const r6 = P.analyse(ren, { has: d.has });
    const sorted = arr => arr.slice().sort((x, y) => x - y);
    sorted(r.adjusted).forEach((v, i) => near(v, sorted(r6.adjusted)[i], 1e-9, 'renaming'));
  }
});

test('when every interviewer scores every candidate, adjusted order equals raw order', () => {
  const rows = ['candidate,interviewer,score'];
  const grid = { p: [7, 8, 9], q: [5, 6, 6], r: [9, 9, 8], s: [6, 7, 7], t: [4, 5, 5] };
  Object.keys(grid).forEach(c => grid[c].forEach((s, j) => rows.push(c + ',' + 'ABC'[j] + ',' + s)));
  const r = run(rows.join('\n'));
  const order = arr => r.candidates.map((n, i) => [n, arr[i]]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  assert.deepEqual(order(r.adjusted), order(r.raw));
  r.candidates.forEach((n, i) => near(r.adjusted[i] - r.raw[i], r.adjusted[0] - r.raw[0], 1e-9));
});

test('one interviewer: the adjusted score equals the raw average', () => {
  const r = run('candidate,interviewer,score\nA,X,5\nB,X,7\nC,X,6');
  assert.equal(r.nr, 1);
  r.candidates.forEach((n, i) => near(r.adjusted[i], r.raw[i]));
  assert.equal(r.leniency[0].effect, 0);
  assert.equal(r.leniency[0].se, null);
});

/* ---------- design check ---------- */

test('unlinked panels are named and no adjusted view is produced', () => {
  const r = run('candidate,interviewer,score\nA,P,5\nA,Q,6\nB,P,7\nC,R,6\nC,S,7\nD,R,8');
  assert.equal(r.linked, false);
  assert.equal(r.adjusted, undefined);
  const it = r.design.items.find(x => x.id === 'linked');
  assert.equal(it.level, 'error');
  assert.match(it.text, /2 separate groups with no candidate in common/);
  assert.match(r.headline.short, /share no candidates/);
});

test('too little data gives point estimates but no intervals or chances', () => {
  const r = run('candidate,interviewer,score\nX,A,9\nX,B,7\nY,B,6', { N: 1 });
  assert.equal(r.df, 0);
  assert.ok(r.adjusted);
  assert.equal(r.s, null); assert.equal(r.lo[0], null); assert.equal(r.pTop, null);
  assert.ok(r.design.items.some(i => i.id === 'df'));
  assert.match(r.headline.lines.join(' '), /too few scores/i);
});

test('warnings: few degrees of freedom, thin interviewers, single-interviewer candidates, flat interviewer', () => {
  const r = run('candidate,interviewer,score\nA,P,5\nA,Q,6\nB,P,7\nB,Q,7\nC,P,6\nC,Q,7\nD,Q,6\nE,P,8\nE,Q,8\nF,R,6\nF,Q,7');
  const ids = r.design.items.map(i => i.id);
  assert.ok(ids.includes('thin'));
  assert.ok(ids.includes('single'));
  assert.ok(ids.includes('allocation'));
  const flat = run('candidate,interviewer,score\nA,P,5\nA,Q,6\nB,P,5\nB,Q,8\nC,P,5\nC,Q,7\nD,P,5\nD,Q,9');
  assert.ok(flat.design.items.some(i => i.id === 'flat'));
  assert.equal(flat.zUnusable, 4);
});

test('allocation test on a screen column, by loop', () => {
  const rows = ['candidate,interviewer,score,loop,screen'];
  const mk = (loop, name, screens) => screens.forEach((s, k) => { rows.push(name + k + ',I' + loop + ',6,' + loop + ',' + s); rows.push(name + k + ',J' + loop + ',7,' + loop + ',' + s); });
  mk('one', 'a', [50, 52, 49, 51, 50]); mk('two', 'b', [51, 50, 49, 52, 50]); mk('three', 'c', [49, 51, 50, 52, 50]);
  // link loops with two shared candidates
  rows.push('a0,Ione,6,one,50', 'a0,Itwo,6,two,50');
  const d = parse(rows.join('\n'));
  assert.ok(d.ok === false || d.ok === true);
  // a loop column with one candidate in two loops is not a clean grouping, so the test falls back to interviewers
  const r = P.analyse(d.rows, { has: d.has });
  const t = r.design.items.find(i => i.id === 'alloc-test');
  assert.ok(t);
  assert.equal(r.design.allocation.by, 'interviewer');
  assert.equal(r.design.allocation.approximate, true);
});

test('allocation test flags loops that differ in pre-interview score', () => {
  const rows = ['candidate,interviewer,score,loop,screen'];
  const add = (loop, n, base) => { for (let k = 0; k < n; k++) { const c = loop + k, s = base + (k % 3); rows.push(c + ',' + loop + '1,6,' + loop + ',' + s); rows.push(c + ',' + loop + '2,7,' + loop + ',' + s); } };
  add('x', 6, 40); add('y', 6, 70);
  rows.push('x0,y1,6,x,40');
  const d = parse(rows.join('\n'));
  const r = P.analyse(d.rows, { has: d.has });
  const t = r.design.items.find(i => i.id === 'alloc-test');
  assert.ok(t, 'a test result is shown');
  assert.equal(t.level, 'warn');
});

test('standardising within a loop column', () => {
  const rows = ['candidate,interviewer,score,loop'];
  ['a', 'b', 'c', 'd'].forEach((c, k) => { rows.push(c + ',I1,' + (3 + k) + ',L1'); rows.push(c + ',I2,' + (5 + k) + ',L1'); });
  const d = parse(rows.join('\n'));
  const r = P.analyse(d.rows, { has: d.has });
  assert.equal(r.zBy, 'loop');
});

/* ---------- reading the data ---------- */

test('parser: tabs, commas, positional columns, quotes, minus sign', () => {
  assert.ok(parse('candidate\tinterviewer\tscore\nA\tX\t7').ok);
  assert.ok(parse('Candidate,Rater,Rating\nA,X,7').ok);
  const pos = parse('A,X,7\nA,Y,6');
  assert.ok(pos.ok); assert.equal(pos.rows.length, 2);
  assert.equal(parse('candidate,interviewer,score\n"A, Jr",X,7').rows[0].c, 'A, Jr');
  assert.equal(P.parseData('candidate,interviewer,score\nA,X,−1', {}).rows[0].y, -1);
});

test('parser: decimal comma, duplicates, ranges, blanks, headers and limits', () => {
  let d = parse('candidate,interviewer,score\nA,X,7,5');
  assert.equal(d.ok, false); assert.match(d.errors[0].msg, /decimal comma/);
  d = parse('candidate\tinterviewer\tscore\nA\tX\t7,5');
  assert.match(d.errors[0].msg, /dot for decimals/);
  d = parse('candidate,interviewer,score\nA,X,7\nA,X,8');
  assert.match(d.errors[0].msg, /already scored A on line 2/);
  d = parse('candidate,interviewer,score\nA,X,11\nB,X,0');
  assert.equal(d.errorCount, 2); assert.match(d.errors[0].msg, /outside the scale 1 to 10/);
  d = parse('candidate,interviewer,score\n,X,5\nA,,5\nA,X,abc');
  assert.equal(d.errorCount, 3);
  d = parse('name,who,points\nA,X,5');
  assert.match(d.errors[0].msg, /first row must name the columns/);
  d = parse('');
  assert.equal(d.ok, false);
  d = parse('candidate,interviewer,score\n' + 'a'.repeat(61) + ',X,5');
  assert.match(d.errors[0].msg, /up to 60 characters/);
  const many = ['candidate,interviewer,score'];
  for (let i = 0; i < 1001; i++) many.push('c' + i + ',X,5');
  d = parse(many.join('\n'));
  assert.equal(d.ok, false); assert.match(d.errors[0].msg, /up to 1000 candidates/);
  d = parse('candidate,interviewer,score,screen\nA,X,5,50\nA,Y,6,51');
  assert.match(d.errors[0].msg, /two different screen scores/);
});

test('the errors shown are capped at ten but all are counted', () => {
  const lines = ['candidate,interviewer,score'];
  for (let i = 0; i < 25; i++) lines.push('c' + i + ',X,99');
  const d = parse(lines.join('\n'));
  assert.equal(d.errors.length, 10); assert.equal(d.errorCount, 25);
});

/* ---------- selection, ties and chances ---------- */

test('raw ties at the cut-line are reported', () => {
  const r = run('candidate,interviewer,score\nA,X,8\nA,Y,8\nB,X,7\nB,Y,7\nC,X,7\nC,Y,7\nD,X,5\nD,Y,5', { N: 2 });
  assert.equal(r.selection.rawTie, 2);
  assert.ok(r.selection.rawIn.length === 3);
  assert.match(r.headline.lines.join(' '), /tied for the last place/);
});

test('the same seed gives the same chances; a clear winner is near 1; chances add up to N', () => {
  const d = parse(randomText(7));
  const a = P.analyse(d.rows, { has: d.has, N: 3, seed: 5 });
  const b = P.analyse(d.rows, { has: d.has, N: 3, seed: 5 });
  const c = P.analyse(d.rows, { has: d.has, N: 3, seed: 6 });
  assert.deepEqual(a.pTop, b.pTop);
  assert.notDeepEqual(a.pTop, c.pTop);
  near(a.pTop.reduce((x, y) => x + y, 0), 3, 1e-9);
  const clear = run('candidate,interviewer,score\nA,X,10\nA,Y,10\nB,X,2\nB,Y,2\nC,X,3\nC,Y,2\nD,X,2\nD,Y,3\nE,X,3\nE,Y,3', { N: 1 });
  assert.ok(clear.pTop[0] > 0.99);
});

test('a shortlist size of every candidate or none produces no selection view', () => {
  assert.equal(run(P.EXAMPLE_TEXT, { N: 6 }).selection, undefined);
  assert.equal(run(P.EXAMPLE_TEXT, { N: 0 }).selection, undefined);
});

test('fragility: dropping an interviewer who alone scored a candidate is unavailable', () => {
  const r = run('candidate,interviewer,score\nA,X,5\nA,Y,6\nB,X,7\nB,Y,6\nC,X,6\nC,Y,8\nD,Z,5\nD,X,6\nE,X,6\nE,Y,5');
  const z = r.fragility.find(f => f.dropped === 'Z');
  assert.equal(z.available, true);
  const r2 = run('candidate,interviewer,score\nA,X,5\nA,Y,6\nB,X,7\nB,Y,6\nC,X,6\nC,Y,8\nD,Z,5\nE,X,6\nE,Y,5\nE,Z,5');
  const z2 = r2.fragility.find(f => f.dropped === 'Z');
  assert.equal(z2.available, false);
  assert.match(z2.why, /1 candidate with no score/);
});

test('scores by round and interviewer table', () => {
  const rows = ['candidate,interviewer,score,round'];
  [['a', 'X', 6, 'First'], ['a', 'Y', 7, 'First'], ['b', 'X', 5, 'First'], ['b', 'Y', 8, 'Final'], ['c', 'X', 7, 'Final'], ['c', 'Y', 6, 'Final']].forEach(r => rows.push(r.join(',')));
  const r = run(rows.join('\n'));
  assert.deepEqual(r.byRound.map(x => [x.round, x.n]), [['First', 3], ['Final', 3]]);
  assert.equal(r.interviewerTable.length, 2);
  assert.equal(r.interviewerTable[0].nCand, 3);
});

/* ---------- text, CSV, speed ---------- */

test('plain-text result and CSV', () => {
  const r = run(P.EXAMPLE_TEXT, { N: 3 });
  const t = P.toText(r);
  assert.match(t, /^Panel Score Audit/);
  assert.match(t, /A person makes the decision/);
  assert.match(t, /Check your local rules/);
  assert.doesNotMatch(t, /undefined|NaN/);
  const csv = P.toCSV(r).split('\n');
  assert.equal(csv.length, 7);
  assert.match(csv[0], /^candidate,scores,raw_mean/);
  assert.equal(csv[1].split(',').length, csv[0].split(',').length);
});

test('CSV neutralises names a spreadsheet would read as a formula', () => {
  const r = run('candidate,interviewer,score\n=1+1,X,5\n=1+1,Y,6\nB,X,6\nB,Y,5\nC,X,7\nC,Y,6');
  assert.match(P.toCSV(r).split('\n')[1], /^'=1\+1,/);
});

test('a large design finishes quickly', () => {
  const rnd = mulberry(3), rows = ['candidate,interviewer,score'];
  for (let c = 0; c < 1000; c++) { const a = Math.floor(rnd() * 20), b = (a + 1 + Math.floor(rnd() * 19)) % 20; rows.push('c' + c + ',i' + a + ',' + (1 + Math.floor(rnd() * 10))); rows.push('c' + c + ',i' + b + ',' + (1 + Math.floor(rnd() * 10))); }
  const d = parse(rows.join('\n')); assert.ok(d.ok);
  const t0 = Date.now();
  const r = P.analyse(d.rows, { has: d.has, N: 100 });
  assert.ok(Date.now() - t0 < 15000, 'took ' + (Date.now() - t0) + ' ms');
  assert.equal(r.tiesWith, null, 'pairwise ties are skipped above 200 candidates');
  assert.ok(r.pTop);
});

test('a perfect fit (zero noise) has zero-width intervals, a warning, and certain gaps', () => {
  const r = run('candidate,interviewer,score\nA,X,9\nA,Y,8\nB,X,7\nB,Y,6\nC,X,5\nC,Y,4\nD,X,6\nD,Y,5', { N: 2 });
  assert.ok(r.s < 1e-9);
  assert.ok(r.design.items.some(i => i.id === 'exact'));
  const g = r.compare(0, 1);
  assert.equal(g.p, 0);
  assert.equal(r.compare(1, 3).p, 0);
  assert.ok(Number.isFinite(r.pTop[0]));
});

test('worked example: who cannot be separated from whom (counts pinned)', () => {
  const r = run(P.EXAMPLE_TEXT);
  const got = {};
  r.candidates.forEach((c, k) => { got[c] = r.tiesWith[k].length; });
  assert.deepEqual(got, { C01: 3, C02: 5, C03: 4, C04: 4, C05: 2, C06: 4 });
});

test('allocation test: a moderate difference (p near 0.2) is info, not a warning', () => {
  const rows = ['candidate,interviewer,score,loop,screen'];
  const add = (l, sc) => sc.forEach((s, k) => { rows.push(l + k + ',' + l + '1,6,' + l + ',' + s); rows.push(l + k + ',' + l + '2,7,' + l + ',' + s); });
  add('x', [40, 44, 48, 43, 46, 45]); add('y', [44, 48, 44, 47, 45, 50]); rows.push('x0,y1,6,x,40');
  const d = parse(rows.join('\n'));
  const r = P.analyse(d.rows, { has: d.has });
  near(r.design.allocation.p, 0.2094, 1e-3);
  assert.equal(r.design.items.find(i => i.id === 'alloc-test').level, 'info');
});


/* ---------- verdict and next steps ---------- */

test('verdict: the worked example is "check", with its reason and steps', () => {
  const r = run(P.EXAMPLE_TEXT, { N: 3 });
  assert.equal(r.verdict.level, 'check');
  assert.equal(r.verdict.title, 'Check before you decide');
  assert.match(r.verdict.text, /changed 1 of 3 shortlist places/);
  assert.match(r.nextSteps[0], /second interviewer to meet C02, C03/);
  assert.ok(r.nextSteps.some(s => /I01 is left out/.test(s)));
  assert.ok(r.nextSteps.some(s => /I01 \+1\.0, I02 −1\.3/.test(s)));
  assert.match(r.nextSteps[r.nextSteps.length - 1], /second opinion/);
});

test('verdict by shortlist size on the worked example: 1 risky, 2 and 3 check, 4 and 5 steady', () => {
  const lv = N => run(P.EXAMPLE_TEXT, { N }).verdict;
  assert.equal(lv(1).level, 'risky');
  assert.match(lv(1).text, /changed 1 of 1 shortlist places, which is half or more/);
  assert.equal(lv(2).level, 'check');
  assert.equal(lv(3).level, 'check');
  assert.equal(lv(4).level, 'steady');
  assert.equal(lv(5).level, 'steady');
});

test('verdict: no change at all is "steady", and thin data is said to be a weak sign', () => {
  const rows = ['candidate,interviewer,score'];
  for (let c = 0; c < 8; c++) for (const i of ['X', 'Y', 'Z']) rows.push('c' + c + ',' + i + ',' + (3 + c));
  const r = run(rows.join('\n'), { N: 3 });
  assert.equal(r.verdict.level, 'steady');
  assert.match(r.verdict.text, /same people make the shortlist/);
  assert.ok(!/weak sign/.test(r.verdict.text) || r.df < 5);
  const thin = run('candidate,interviewer,score\nA,X,9\nA,Y,8\nB,X,6\nB,Y,5\nC,X,4\nC,Y,3', { N: 1 });
  assert.equal(thin.verdict.level, 'steady');
  assert.match(thin.verdict.text, /thin, so this is only a weak sign/);
});

test('verdict: unlinked groups say so, and no size or pass mark asks for one', () => {
  const u = run('candidate,interviewer,score\nA,P,5\nA,Q,6\nB,P,7\nC,R,6\nC,S,7\nD,R,8', { N: 1 });
  assert.equal(u.verdict.level, 'none');
  assert.match(u.verdict.text, /share no candidates/);
  assert.match(u.nextSteps[0], /interviewed by more than one group/);
  const n = run(P.EXAMPLE_TEXT, {});
  assert.equal(n.verdict.level, 'none');
  assert.match(n.verdict.text, /shortlist size or a pass mark/);
});

test('verdict: a pass mark alone is judged on who crosses it', () => {
  const r = run(P.EXAMPLE_TEXT, { bar: 7.4 });
  assert.equal(r.verdict.level, 'risky');   // 2 of the 4 people involved move
  assert.match(r.verdict.text, /pass mark for 2 people/);
});

test('verdict: the shortlist is the same but changes if one interviewer is left out is "check"', () => {
  const r = run('candidate,interviewer,score\nc0,Y,6\nc0,Z,8\nc0,X,5\nc1,Y,6\nc1,Z,5\nc2,Z,4\nc2,X,7\nc3,X,2\nc3,Y,3\nc3,Z,4\nc4,Y,2\nc4,Z,6\nc5,Y,8\nc5,Z,8\nc5,X,7', { N: 2 });
  assert.equal(r.selection.changed, 0);
  assert.equal(r.verdict.level, 'check');
  assert.match(r.verdict.text, /stays the same, but it changes if one interviewer is left out/);
});
