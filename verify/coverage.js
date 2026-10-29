// Coverage check for the engine: simulate scores from known truth and see how often the 95% intervals
// and the 5% gap tests behave as claimed. Run: node verify/coverage.js
const P = require('../calc.js');
const rnd = P.mulberry32(20261021);
const gauss = () => { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function design(kind) {
  const rows = [];
  if (kind === 'example') {
    [['Asha','A','B'],['Bilal','A','C'],['Chen','B','C'],['Dev','A','B'],['Elena','B','C'],['Farid','A','C']].forEach(r => { rows.push([r[0], r[1]]); rows.push([r[0], r[2]]); });
  } else if (kind === 'unbalanced') {
    for (let c = 0; c < 30; c++) { const a = c % 5, b = (c * 2 + 1) % 5 === a ? (a + 2) % 5 : (c * 2 + 1) % 5; rows.push(['c' + c, 'i' + a]); rows.push(['c' + c, 'i' + b]); if (c % 4 === 0) rows.push(['c' + c, 'i' + ((a + 3) % 5 === b ? (b + 1) % 5 : (a + 3) % 5)]); }
  } else { // thin: many candidates seen by one interviewer
    for (let c = 0; c < 20; c++) { rows.push(['c' + c, 'i' + (c % 4)]); if (c % 3 === 0) rows.push(['c' + c, 'i' + ((c + 1) % 4)]); }
  }
  return rows;
}

let allOK = true;
['example', 'unbalanced', 'thin'].forEach(kind => {
  const base = design(kind);
  const cands = [...new Set(base.map(r => r[0]))], ints = [...new Set(base.map(r => r[1]))];
  let hit = 0, tot = 0, falsePos = 0, pairs = 0, used = 0;
  for (let rep = 0; rep < 2000; rep++) {
    const q = {}; cands.forEach(c => q[c] = 6 + 0.8 * gauss());
    const lenRaw = ints.map(() => gauss()), m = lenRaw.reduce((a, b) => a + b, 0) / lenRaw.length;
    const len = {}; ints.forEach((i, k) => len[i] = 0.9 * (lenRaw[k] - m));
    const rows = base.map(([c, i], k) => ({ c, i, y: q[c] + len[i] + 0.7 * gauss(), line: k, loop: null, round: null, screen: null }));
    const r = P.analyse(rows, { has: {}, draws: 200 });
    if (!r.linked || r.s === null) continue;
    used += 1;
    r.candidates.forEach((c, k) => { tot += 1; if (Math.abs(r.adjusted[k] - q[c]) <= r.tCrit * r.se[k]) hit += 1; });
    // a pair of candidates with equal truth: give the first two the same quality and test them
    // (done by comparing estimates with the known difference instead, so every pair is usable)
    for (let a = 0; a < Math.min(5, r.nc - 1); a++) {
      const b = a + 1, x = r.compare(a, b), trueDiff = q[r.candidates[a]] - q[r.candidates[b]];
      const t = (x.diff - trueDiff) / x.se; pairs += 1;
      if (P.tTwoSidedP(t, r.df) < 0.05) falsePos += 1;
    }
  }
  const cov = hit / tot, fp = falsePos / pairs;
  const ok = Math.abs(cov - 0.95) < 0.01 && Math.abs(fp - 0.05) < 0.01;
  allOK = allOK && ok;
  console.log(kind.padEnd(11), 'datasets', used, '| 95% interval coverage', cov.toFixed(4), '| gap-test error rate', fp.toFixed(4), ok ? 'OK' : 'OUT OF RANGE');
});
process.exit(allOK ? 0 : 1);
