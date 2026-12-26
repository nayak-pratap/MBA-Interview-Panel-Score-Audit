/* Panel Score Audit: calculation engine. No page code here, so it can be tested on its own.
   Works in a browser (window.PSA) and in Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PSA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var LIMITS = { rows: 5000, candidates: 1000, interviewers: 60, name: 60, pairsMax: 200 };
  var EPS = 1e-9;

  var EXAMPLE_TEXT = [
    'CANDIDATE\tINTERVIEWER\tSCORE',
    'C01\tI01\t9', 'C01\tI02\t7',
    'C02\tI01\t8', 'C02\tI03\t8',
    'C03\tI02\t6', 'C03\tI03\t8',
    'C04\tI01\t8', 'C04\tI02\t5',
    'C05\tI02\t5', 'C05\tI03\t6',
    'C06\tI01\t9', 'C06\tI03\t8'
  ].join('\n');

  /* ---------- special functions: t and F tail areas, built from the incomplete beta ---------- */

  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, tmp = x + 5.5;
    tmp -= (x + 0.5) * Math.log(tmp);
    var ser = 1.000000000190015;
    for (var j = 0; j < 6; j++) { y += 1; ser += c[j] / y; }
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }

  function betacf(x, a, b) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    d = 1 / d;
    var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m;
      var aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d;
      var del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 3e-15) break;
    }
    return h;
  }

  function regBeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * betacf(x, a, b) / a;
    return 1 - bt * betacf(1 - x, b, a) / b;
  }

  // Two-sided p-value for a t statistic.
  function tTwoSidedP(t, df) { return regBeta(df / (df + t * t), df / 2, 0.5); }

  // Upper-tail area of the F distribution.
  function fUpperP(F, d1, d2) {
    if (!(F > 0)) return 1;
    return regBeta(d2 / (d2 + d1 * F), d2 / 2, d1 / 2);
  }

  // t value with the given two-sided coverage, for example 0.95 -> 2.776 at 4 degrees of freedom.
  function tCritical(coverage, df) {
    var target = 1 - coverage; // two-sided tail area
    var lo = 0, hi = 1;
    while (tTwoSidedP(hi, df) > target && hi < 1e9) hi *= 2;
    for (var i = 0; i < 200; i++) {
      var mid = (lo + hi) / 2;
      if (tTwoSidedP(mid, df) > target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* ---------- seeded random numbers ---------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeNormal(rng) {
    var spare = null;
    return function () {
      if (spare !== null) { var s = spare; spare = null; return s; }
      var u, v, q;
      do { u = 2 * rng() - 1; v = 2 * rng() - 1; q = u * u + v * v; } while (q >= 1 || q === 0);
      var f = Math.sqrt(-2 * Math.log(q) / q);
      spare = v * f;
      return u * f;
    };
  }

  function gammaDraw(a, rng, norm) {
    if (a < 1) { var u; do { u = rng(); } while (u === 0); return gammaDraw(a + 1, rng, norm) * Math.pow(u, 1 / a); }
    var d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      var x, v;
      do { x = norm(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      var u = rng();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }

  /* ---------- small linear algebra (the matrices are interviewers by interviewers, so they are small) ---------- */

  function invert(M) {
    var n = M.length, A = [], i, j, k;
    for (i = 0; i < n; i++) {
      A.push(new Float64Array(2 * n));
      for (j = 0; j < n; j++) A[i][j] = M[i][j];
      A[i][n + i] = 1;
    }
    var scale = 0;
    for (i = 0; i < n; i++) scale = Math.max(scale, Math.abs(M[i][i]));
    for (i = 0; i < n; i++) {
      var piv = i;
      for (k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[piv][i])) piv = k;
      if (Math.abs(A[piv][i]) < 1e-10 * Math.max(scale, 1e-12)) return null;
      var tmp = A[i]; A[i] = A[piv]; A[piv] = tmp;
      var d = A[i][i];
      for (j = 0; j < 2 * n; j++) A[i][j] /= d;
      for (k = 0; k < n; k++) {
        if (k === i) continue;
        var f = A[k][i];
        if (f === 0) continue;
        for (j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];
      }
    }
    var out = [];
    for (i = 0; i < n; i++) out.push(Array.prototype.slice.call(A[i], n));
    return out;
  }

  function cholesky(M) {
    var n = M.length, L = [], i, j, k;
    for (i = 0; i < n; i++) L.push(new Float64Array(n));
    for (i = 0; i < n; i++) {
      for (j = 0; j <= i; j++) {
        var s = M[i][j];
        for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) L[i][i] = Math.sqrt(Math.max(s, 0));
        else L[i][j] = L[j][j] > 0 ? s / L[j][j] : 0;
      }
    }
    return L;
  }

  function quad(M, v) {
    var s = 0;
    for (var i = 0; i < v.length; i++) for (var j = 0; j < v.length; j++) s += v[i] * M[i][j] * v[j];
    return s;
  }

  /* ---------- reading the pasted data ---------- */

  var HEADERS = {
    candidate: ['candidate', 'candidate id', 'candidate_id', 'id'],
    interviewer: ['interviewer', 'rater', 'interviewer id', 'interviewer_id'],
    score: ['score', 'rating'],
    loop: ['loop', 'panel'],
    round: ['round', 'stage'],
    screen: ['screen', 'prior', 'screen score']
  };

  function cleanNumber(s) { return s.trim().replace(/−/g, '-'); }
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)$/;

  function parseData(text, opts) {
    opts = opts || {};
    var min = opts.min, max = opts.max;
    var errors = [];
    var lines = String(text == null ? '' : text).split(/\r?\n/);
    var items = [];
    for (var li = 0; li < lines.length; li++) {
      if (lines[li].trim() !== '') items.push({ no: li + 1, text: lines[li] });
    }
    var fail = function (no, msg) { errors.push({ line: no, msg: msg }); };
    if (!items.length) return { ok: false, rows: [], errors: [{ line: 0, msg: 'Paste your scores, or load the example.' }], errorCount: 1 };

    var delim = items[0].text.indexOf('\t') !== -1 ? '\t' : ',';
    var split = function (t) {
      var out = [], cur = '', inq = false;
      for (var q = 0; q < t.length; q++) {
        var ch = t[q];
        if (inq) {
          if (ch === '"') { if (t[q + 1] === '"') { cur += '"'; q++; } else inq = false; }
          else cur += ch;
        } else if (ch === '"' && cur.trim() === '') { inq = true; cur = ''; }
        else if (ch === delim) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };

    var head = split(items[0].text).map(function (h) { return h.toLowerCase(); });
    var col = {};
    Object.keys(HEADERS).forEach(function (k) {
      for (var i = 0; i < head.length; i++) if (HEADERS[k].indexOf(head[i]) !== -1 && col[k] === undefined) col[k] = i;
    });
    var start = 1;
    if (col.candidate === undefined || col.interviewer === undefined || col.score === undefined) {
      var first = split(items[0].text);
      if (first.length >= 3 && NUM.test(cleanNumber(first[2]))) { col = { candidate: 0, interviewer: 1, score: 2 }; start = 0; }
      else {
        return { ok: false, rows: [], errors: [{ line: items[0].no, msg: 'The first row must name the columns: candidate, interviewer, score. Optional columns are loop, round and screen.' }], errorCount: 1 };
      }
    }
    var width = start === 1 ? head.length : 3;
    var rows = [], seen = Object.create(null), screenOf = Object.create(null);
    var maxLen = LIMITS.name;
    for (var k = start; k < items.length; k++) {
      var no = items[k].no, f = split(items[k].text);
      if (f.length !== width) {
        fail(no, 'Expected ' + width + ' fields but found ' + f.length + '.' + (delim === ',' && f.length > width ? ' If a score uses a decimal comma, such as 7,5, write it with a dot: 7.5.' : ''));
        continue;
      }
      var c = f[col.candidate], i = f[col.interviewer], sraw = cleanNumber(f[col.score]);
      var bad = false;
      if (!c) { fail(no, 'The candidate is blank.'); bad = true; }
      if (!i) { fail(no, 'The interviewer is blank.'); bad = true; }
      if ((c && c.length > maxLen) || (i && i.length > maxLen)) { fail(no, 'Names can be up to ' + maxLen + ' characters.'); bad = true; }
      var y = NaN;
      if (sraw.indexOf(',') !== -1) { fail(no, 'Use a dot for decimals, for example 7.5 and not 7,5.'); bad = true; }
      else if (!NUM.test(sraw)) { fail(no, 'The score "' + f[col.score] + '" is not a number.'); bad = true; }
      else {
        y = Number(sraw);
        if (!Number.isFinite(y)) { fail(no, 'The score must be finite.'); bad = true; }
        else if ((min !== undefined && y < min) || (max !== undefined && y > max)) { fail(no, 'The score ' + y + ' is outside the scale ' + min + ' to ' + max + '.'); bad = true; }
      }
      var screen = null;
      if (col.screen !== undefined && f[col.screen] !== '') {
        var sc = cleanNumber(f[col.screen]);
        if (!NUM.test(sc)) { fail(no, 'The screen score "' + f[col.screen] + '" is not a number.'); bad = true; }
        else { screen = Number(sc); if (!Number.isFinite(screen)) { fail(no, 'The screen score must be finite.'); bad = true; } }
      }
      if (bad) continue;
      var key = JSON.stringify([c, i]);
      if (seen[key] !== undefined) {
        fail(no, 'Interviewer ' + i + ' already scored ' + c + ' on line ' + seen[key] + '. Average multiple criteria first, so each interviewer appears once per candidate.');
        continue;
      }
      seen[key] = no;
      if (screen !== null) {
        if (screenOf[c] !== undefined && Math.abs(screenOf[c] - screen) > 1e-12) { fail(no, 'Candidate ' + c + ' has two different screen scores.'); continue; }
        screenOf[c] = screen;
      }
      rows.push({
        c: c, i: i, y: y, line: no,
        loop: col.loop !== undefined ? f[col.loop] : null,
        round: col.round !== undefined ? f[col.round] : null,
        screen: screen
      });
    }
    if (!rows.length && !errors.length) fail(0, 'There are no score rows under the header.');
    if (rows.length > LIMITS.rows) fail(0, 'This version reads up to ' + LIMITS.rows + ' scores.');
    var cset = Object.create(null), iset = Object.create(null);
    rows.forEach(function (r) { cset[r.c] = 1; iset[r.i] = 1; });
    if (Object.keys(cset).length > LIMITS.candidates) fail(0, 'This version reads up to ' + LIMITS.candidates + ' candidates.');
    if (Object.keys(iset).length > LIMITS.interviewers) fail(0, 'This version reads up to ' + LIMITS.interviewers + ' interviewers.');
    return {
      ok: errors.length === 0, rows: rows, errors: errors.slice(0, 10), errorCount: errors.length,
      has: { loop: col.loop !== undefined, round: col.round !== undefined, screen: col.screen !== undefined }
    };
  }

  /* ---------- indexing ---------- */

  function indexRows(rows) {
    var cands = [], ints = [], cmap = Object.create(null), imap = Object.create(null);
    var ci = [], ri = [], y = [];
    rows.forEach(function (r) {
      if (cmap[r.c] === undefined) { cmap[r.c] = cands.length; cands.push(r.c); }
      if (imap[r.i] === undefined) { imap[r.i] = ints.length; ints.push(r.i); }
      ci.push(cmap[r.c]); ri.push(imap[r.i]); y.push(r.y);
    });
    return { cands: cands, ints: ints, ci: ci, ri: ri, y: y, nc: cands.length, nr: ints.length, n: y.length };
  }

  function components(ix) {
    var parent = [], total = ix.nc + ix.nr, i;
    for (i = 0; i < total; i++) parent.push(i);
    var find = function (a) { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (i = 0; i < ix.n; i++) {
      var a = find(ix.ci[i]), b = find(ix.nc + ix.ri[i]);
      if (a !== b) parent[a] = b;
    }
    var groups = {};
    for (i = 0; i < ix.nr; i++) {
      var g = find(ix.nc + i);
      (groups[g] = groups[g] || []).push(ix.ints[i]);
    }
    return Object.keys(groups).map(function (k) { return groups[k]; });
  }

  /* ---------- the linked model (view C) ----------
     score = candidate + interviewer + noise, interviewer effects add to zero (a hard constraint).
     Candidate parameters are removed by centring within each candidate, which leaves a small
     interviewers-by-interviewers system. */

  function fitLinked(ix) {
    var nc = ix.nc, nr = ix.nr, n = ix.n, m = nr - 1, i, j, k, c;
    var cnt = new Array(nc).fill(0), ybar = new Array(nc).fill(0), W = [];
    for (c = 0; c < nc; c++) W.push(new Float64Array(m));
    for (i = 0; i < n; i++) {
      c = ix.ci[i]; cnt[c] += 1; ybar[c] += ix.y[i];
      if (m > 0) {
        if (ix.ri[i] < m) W[c][ix.ri[i]] += 1;
        else for (k = 0; k < m; k++) W[c][k] -= 1;
      }
    }
    for (c = 0; c < nc; c++) {
      ybar[c] /= cnt[c];
      for (k = 0; k < m; k++) W[c][k] /= cnt[c];
    }
    var Q = [], q = new Float64Array(m), u = new Float64Array(m);
    for (j = 0; j < m; j++) Q.push(new Float64Array(m));
    var zrow = function (r, out) {
      for (var t = 0; t < m; t++) out[t] = r === m ? -1 : (t === r ? 1 : 0);
    };
    var z = new Float64Array(m);
    for (i = 0; i < n; i++) {
      c = ix.ci[i];
      zrow(ix.ri[i], z);
      for (j = 0; j < m; j++) u[j] = z[j] - W[c][j];
      var dy = ix.y[i] - ybar[c];
      for (j = 0; j < m; j++) {
        q[j] += u[j] * dy;
        for (k = 0; k < m; k++) Q[j][k] += u[j] * u[k];
      }
    }
    var Qinv = [], rfree = new Float64Array(m);
    if (m > 0) {
      Qinv = invert(Q);
      if (!Qinv) return { singular: true };
      for (j = 0; j < m; j++) { var s = 0; for (k = 0; k < m; k++) s += Qinv[j][k] * q[k]; rfree[j] = s; }
    }
    var r = Array.prototype.slice.call(rfree), last = 0;
    for (j = 0; j < m; j++) last -= rfree[j];
    r.push(m > 0 ? last : 0);
    var a = new Array(nc);
    for (c = 0; c < nc; c++) {
      var w = 0;
      for (k = 0; k < m; k++) w += W[c][k] * rfree[k];
      a[c] = ybar[c] - w;
    }
    var sse = 0, withinScale = 0;
    for (i = 0; i < n; i++) {
      c = ix.ci[i];
      zrow(ix.ri[i], z);
      var fit = 0;
      for (j = 0; j < m; j++) fit += (z[j] - W[c][j]) * rfree[j];
      var e = (ix.y[i] - ybar[c]) - fit;
      withinScale = Math.max(withinScale, Math.abs(ix.y[i] - ybar[c]));
      sse += e * e;
    }
    var p = nc + m, df = n - p;
    // A numerically exact fit cannot establish a positive noise variance.
    var exact = df >= 1 && sse <= n * Math.pow(1e-12 * withinScale, 2);
    var s2 = df >= 1 && !exact ? sse / df : null;
    var sumInv = 0;
    for (j = 0; j < m; j++) for (k = 0; k < m; k++) sumInv += Qinv[j][k];
    return { singular: false, a: a, r: r, W: W, Qinv: Qinv, cnt: cnt, ybar: ybar, sse: sse, df: df, p: p, s2: s2, exact: exact, m: m, sumInv: sumInv };
  }

  function candSE(fit, c) {
    if (fit.s2 === null) return null;
    return Math.sqrt(fit.s2 * (1 / fit.cnt[c] + (fit.m > 0 ? quad(fit.Qinv, fit.W[c]) : 0)));
  }

  function pairSE(fit, c, d) {
    if (c === d) return 0;
    var v = 1 / fit.cnt[c] + 1 / fit.cnt[d];
    if (fit.m > 0) {
      var diff = new Float64Array(fit.m);
      for (var k = 0; k < fit.m; k++) diff[k] = fit.W[c][k] - fit.W[d][k];
      v += quad(fit.Qinv, diff);
    }
    return Math.sqrt(fit.s2 * v);
  }

  // Two-sided p-value for a gap; exact-fit inference is suppressed upstream.
  function gapP(diff, se, df) {
    if (se === 0) return diff === 0 ? 1 : 0;
    return tTwoSidedP(diff / se, df);
  }

  function raterSE(fit, j) {
    if (fit.s2 === null) return null;
    if (fit.m === 0) return null;
    if (j < fit.m) return Math.sqrt(fit.s2 * fit.Qinv[j][j]);
    return Math.sqrt(fit.s2 * fit.sumInv);
  }

  /* ---------- helpers on lists ---------- */

  function mean(v) { var s = 0; for (var i = 0; i < v.length; i++) s += v[i]; return v.length ? s / v.length : NaN; }
  function sd(v) {
    if (v.length < 2) return null;
    var m = mean(v), s = 0;
    for (var i = 0; i < v.length; i++) s += (v[i] - m) * (v[i] - m);
    return Math.sqrt(s / (v.length - 1));
  }
  // Competition ranks use a consistent, anchored numerical tie group.
  function rankDesc(vals) {
    var ranks = vals.map(function () { return null; });
    var order = vals.map(function (_, i) { return i; }).filter(function (i) { return Number.isFinite(vals[i]); });
    order.sort(function (a, b) { return vals[b] - vals[a]; });
    var anchor, rank;
    order.forEach(function (i, pos) {
      if (pos === 0 || anchor - vals[i] > EPS) { anchor = vals[i]; rank = pos + 1; }
      ranks[i] = rank;
    });
    return ranks;
  }
  // Include all candidates tied across the Nth-place boundary.
  function topSet(vals, N) {
    var ranks = rankDesc(vals);
    if (!Number.isInteger(N) || N < 1 || N > ranks.filter(function (v) { return v !== null; }).length) return { set: [], tie: 0, size: 0 };
    var set = [];
    ranks.forEach(function (r, i) { if (r !== null && r <= N) set.push(i); });
    var boundary = Math.max.apply(null, set.map(function (i) { return ranks[i]; }));
    return { set: set, tie: set.length > N ? set.filter(function (i) { return ranks[i] === boundary; }).length : 0, size: set.length };
  }

  /* ---------- design check ---------- */

  function anova(groups) {
    groups = groups.filter(function (g) { return g.length > 0; });
    var k = groups.length, N = 0, all = [];
    groups.forEach(function (g) { N += g.length; all = all.concat(g); });
    if (k < 2 || N - k < 1) return null;
    var gm = mean(all), ssb = 0, ssw = 0;
    groups.forEach(function (g) {
      var m = mean(g);
      ssb += g.length * (m - gm) * (m - gm);
      g.forEach(function (x) { ssw += (x - m) * (x - m); });
    });
    if (ssw <= 0) return ssb > 0 ? { F: Infinity, p: 0, k: k, N: N } : null;
    var F = (ssb / (k - 1)) / (ssw / (N - k));
    return { F: F, p: fUpperP(F, k - 1, N - k), k: k, N: N };
  }

  function designCheck(rows, ix, fit, has) {
    var items = [];
    var add = function (level, id, text) { items.push({ level: level, id: id, text: text }); };
    var comps = components(ix);
    var linked = comps.length === 1;
    if (!linked) {
      add('error', 'linked', 'The scores form ' + comps.length + ' separate groups with no candidate in common (' +
        comps.slice(0, 4).map(function (g) { return 'interviewers ' + g.slice(0, 5).join(', ') + (g.length > 5 ? ' and more' : ''); }).join('; ') +
        '). Scores from different groups cannot be compared. Add some candidates who were interviewed by more than one group.');
    }
    var p = ix.nc + ix.nr - comps.length, df = ix.n - p;
    if (linked) {
      if (df < 1) add('warn', 'df', 'There are too few scores to tell how much scores vary by chance, so no ranges or chances are shown. Each candidate needs more than one score, and interviewers need to share candidates.');
      else if (fit && fit.exact) add('warn', 'exact', 'The scores fit the model exactly (within numerical precision). A positive noise variance cannot be estimated, so ranges, chances and significance comparisons are not shown.');
      else if (df < 5) add('warn', 'df', 'There is very little data left to measure chance variation in the scores (' + df + ' spare data point' + (df === 1 ? '' : 's') + '), so the ranges are wide. That is expected, not a fault.');
    }
    var perInt = {}, perCand = new Array(ix.nc).fill(0), spread = {};
    for (var i = 0; i < ix.n; i++) {
      (perInt[ix.ri[i]] = perInt[ix.ri[i]] || []).push(ix.y[i]);
      perCand[ix.ci[i]] += 1;
    }
    var thin = [];
    for (var r = 0; r < ix.nr; r++) if (perInt[r].length < 3) thin.push(ix.ints[r]);
    if (ix.nr > 1 && thin.length) add('warn', 'thin', (thin.length === 1 ? 'Interviewer ' : 'Interviewers ') + thin.slice(0, 5).join(', ') + (thin.length > 5 ? ' and more' : '') + ' scored fewer than 3 candidates, so how generous they are is only a rough estimate.');
    var single = perCand.filter(function (x) { return x === 1; }).length;
    if (ix.nr > 1 && single) add('warn', 'single', single + (single === 1 ? ' candidate was' : ' candidates were') + ' scored by one interviewer only. ' + 'Their ranges are wider.');
    var flat = [];
    for (r = 0; r < ix.nr; r++) { var s = sd(perInt[r]); if (s !== null && s < 1e-12) flat.push(ix.ints[r]); }
    if (flat.length) add('info', 'flat', (flat.length === 1 ? 'Interviewer ' : 'Interviewers ') + flat.slice(0, 5).join(', ') + ' gave every candidate the same score, so the common-scale view cannot use ' + 'their scores.');
    if (ix.nr === 1) add('info', 'one', 'There is only one interviewer, so there is nothing to compare. The adjusted score is the same as the raw average.');
    add('info', 'allocation', 'The additive model estimates interviewer differences from shared candidates. Nonrandom assignment, interviewer–candidate interactions, different rounds or rubrics, and correlated errors can invalidate the interpretation. An allocation test cannot establish fairness.');

    var allocation = null;
    if (has && has.screen) {
      var screenOf = Object.create(null), loopOf = Object.create(null), intOf = Object.create(null);
      var loopOK = has.loop, intOK = true;
      rows.forEach(function (rw) {
        if (rw.screen !== null && rw.screen !== undefined) screenOf[rw.c] = rw.screen;
        if (!rw.loop || (loopOf[rw.c] !== undefined && loopOf[rw.c] !== rw.loop)) loopOK = false;
        loopOf[rw.c] = rw.loop;
        if (intOf[rw.c] !== undefined && intOf[rw.c] !== rw.i) intOK = false;
        intOf[rw.c] = rw.i;
      });
      var groups = Object.create(null), by = loopOK ? 'loop' : 'interviewer';
      if (loopOK || intOK) {
        var assignment = loopOK ? loopOf : intOf;
        Object.keys(screenOf).forEach(function (c) { var g = assignment[c]; (groups[g] = groups[g] || []).push(screenOf[c]); });
        var res = anova(Object.keys(groups).map(function (k) { return groups[k]; }));
        if (res) {
          allocation = { p: res.p, groups: res.k, approximate: false, by: by };
          var label = by === 'loop' ? 'loops' : 'interviewers';
          if (res.p >= 0.05) add('info', 'alloc-test', 'No statistically significant difference was detected in mean pre-interview scores across ' + label + ' (p = ' + res.p.toFixed(2) + '). This does not establish fair assignment.');
          else add('warn', 'alloc-test', 'Mean pre-interview scores differ across ' + label + ' (p ' + (res.p < 0.001 ? '< 0.001' : '= ' + res.p.toFixed(3)) + '). Interpret the adjustment cautiously.');
        } else add('info', 'alloc-test', 'Pre-interview ANOVA is unavailable: insufficient groups or residual variation.');
      } else {
        add('info', 'alloc-test', 'Pre-interview ANOVA is not reported: candidates appear in overlapping interviewer groups and no exclusive loop assignment is available. Ordinary one-way ANOVA would incorrectly treat repeated candidates as independent.');
      }
    }
    return { items: items, linked: linked, components: comps.length, df: df, p: p, allocation: allocation };
  }

  /* ---------- the analysis ---------- */

  function standardised(rows, ix, has) {
    var useLoop = has && has.loop && rows.every(function (rw) { return !!rw.loop; });
    var groups = Object.create(null), key = function (rw) { return useLoop ? 'L:' + rw.loop : 'I:' + rw.i; };
    rows.forEach(function (rw) { (groups[key(rw)] = groups[key(rw)] || []).push(rw.y); });
    var stats = {};
    Object.keys(groups).forEach(function (k) {
      var s = sd(groups[k]);
      stats[k] = (s !== null && s > 1e-12) ? { m: mean(groups[k]), s: s } : null;
    });
    var zs = new Array(ix.nc).fill(null).map(function () { return []; });
    var unusable = 0;
    rows.forEach(function (rw, idx) {
      var st = stats[key(rw)];
      if (!st) { unusable += 1; return; }
      zs[ix.ci[idx]].push((rw.y - st.m) / st.s);
    });
    var z = zs.map(function (a) { return a.length ? mean(a) : null; });
    var mapped = z.map(function (v) { return v === null ? null : Math.min(10, Math.max(0, 5 + v * 10 / 6)); });
    return { z: z, mapped: mapped, by: useLoop ? 'loop' : 'interviewer', unusable: unusable };
  }

  function simulate(fit, ix, opt) {
    var nc = ix.nc, m = fit.m, D = opt.draws, i, j, c;
    var rng = mulberry32(opt.seed), norm = makeNormal(rng);
    var L = m > 0 ? cholesky(fit.Qinv) : [];
    var pTop = new Float64Array(nc), pAbove = new Float64Array(nc);
    var N = opt.N, bar = opt.bar;
    var draw = new Float64Array(nc), sorted = new Float64Array(nc);
    var rdraw = new Float64Array(m), zz = new Float64Array(m);
    var doTop = N >= 1 && N <= nc, doBar = bar !== null && bar !== undefined && !isNaN(bar);
    for (var d = 0; d < D; d++) {
      var sigma = Math.sqrt(fit.s2 * fit.df / (2 * gammaDraw(fit.df / 2, rng, norm)));
      for (j = 0; j < m; j++) zz[j] = norm();
      for (j = 0; j < m; j++) {
        var s = 0;
        for (i = 0; i <= j; i++) s += L[j][i] * zz[i];
        rdraw[j] = fit.r[j] + sigma * s;
      }
      for (c = 0; c < nc; c++) {
        var w = 0;
        for (j = 0; j < m; j++) w += fit.W[c][j] * rdraw[j];
        draw[c] = fit.ybar[c] - w + sigma * norm() / Math.sqrt(fit.cnt[c]);
      }
      if (doTop) {
        sorted.set(draw); sorted.sort();
        var cut = sorted[nc - N];
        // Share the remaining slots among exact ties, preserving sum(pTop) = N.
        var above = 0, tied = 0;
        for (c = 0; c < nc; c++) { if (draw[c] > cut) above++; else if (draw[c] === cut) tied++; }
        for (c = 0; c < nc; c++) { if (draw[c] > cut) pTop[c] += 1; else if (draw[c] === cut) pTop[c] += (N - above) / tied; }
      }
      if (doBar) for (c = 0; c < nc; c++) if (draw[c] > bar) pAbove[c] += 1;
    }
    return {
      pTop: Array.prototype.map.call(pTop, function (x) { return x / D; }),
      pAbove: Array.prototype.map.call(pAbove, function (x) { return x / D; })
    };
  }

  function analyse(rows, opt) {
    opt = opt || {};
    var has = opt.has || { loop: false, round: false, screen: false };
    if (!rows || !rows.length) return { ok: false, reason: 'no-data' };
    var ix = indexRows(rows);
    var out = { ok: true, nc: ix.nc, nr: ix.nr, n: ix.n, candidates: ix.cands.slice(), interviewers: ix.ints.slice() };

    // raw
    var sums = new Array(ix.nc).fill(0), cnt = new Array(ix.nc).fill(0);
    for (var i = 0; i < ix.n; i++) { sums[ix.ci[i]] += ix.y[i]; cnt[ix.ci[i]] += 1; }
    var raw = sums.map(function (s, c) { return s / cnt[c]; });
    out.raw = raw; out.scoreCount = cnt;
    out.rankRaw = rankDesc(raw);

    // standardised
    var sdz = standardised(rows, ix, has);
    out.z = sdz.z; out.zMapped = sdz.mapped; out.zBy = sdz.by; out.zUnusable = sdz.unusable;
    out.rankZ = rankDesc(sdz.z);

    // linked
    var linked = components(ix).length === 1;
    var fit = linked ? fitLinked(ix) : null;
    if (fit && fit.singular) { fit = null; linked = false; }
    out.design = designCheck(rows, ix, fit, has);
    out.linked = !!fit;
    out.df = out.design.df;

    var N = Number.isInteger(opt.N) && opt.N >= 1 && opt.N <= ix.nc ? opt.N : null;
    var bar = Number.isFinite(opt.bar) ? opt.bar : null;
    out.N = N; out.bar = bar;

    if (fit) {
      var tcrit = fit.s2 !== null ? tCritical(0.95, fit.df) : null;
      out.adjusted = fit.a.slice();
      out.rankAdj = rankDesc(fit.a);
      out.s = fit.s2 !== null ? Math.sqrt(fit.s2) : null;
      out.exact = fit.exact;
      out.tCrit = tcrit;
      out.se = fit.a.map(function (_, c) { return candSE(fit, c); });
      out.lo = out.se.map(function (s, c) { return s === null ? null : fit.a[c] - tcrit * s; });
      out.hi = out.se.map(function (s, c) { return s === null ? null : fit.a[c] + tcrit * s; });
      out.compare = function (a, b) {
        if (fit.s2 === null) return null;
        var se = pairSE(fit, a, b), diff = fit.a[a] - fit.a[b];
        return { diff: diff, se: se, t: se > 0 ? diff / se : (diff === 0 ? 0 : Math.sign(diff) * Infinity), p: gapP(diff, se, fit.df) };
      };
      out.leniency = fit.r.map(function (v, j) {
        var s = raterSE(fit, j);
        return { name: ix.ints[j], effect: v, se: s, lo: s === null ? null : v - tcrit * s, hi: s === null ? null : v + tcrit * s };
      });
      if (ix.nr === 1) out.leniency[0].se = null;

      // who cannot be told apart
      out.tiesWith = null;
      if (fit.s2 !== null && ix.nc <= LIMITS.pairsMax) {
        out.tiesWith = fit.a.map(function () { return []; });
        for (var c = 0; c < ix.nc; c++) for (var d = c + 1; d < ix.nc; d++) {
          var se = pairSE(fit, c, d);
          if (gapP(Math.abs(fit.a[c] - fit.a[d]), se, fit.df) >= 0.05) { out.tiesWith[c].push(d); out.tiesWith[d].push(c); }
        }
      }

      // chances by simulation
      out.pTop = null; out.pAbove = null;
      if (fit.s2 !== null) {
        if (N !== null) {
          var draws = Number.isInteger(opt.draws) && opt.draws > 0 ? opt.draws : Math.min(20000, Math.max(2000, Math.floor(2e6 / ix.nc)));
          var sim = simulate(fit, ix, { draws: draws, seed: opt.seed === undefined ? 20261021 : opt.seed, N: N, bar: null });
          out.draws = draws;
          out.pTop = sim.pTop;
        }
        if (bar !== null) out.pAbove = fit.a.map(function (a, c) {
          var t = (a - bar) / out.se[c], half = tTwoSidedP(t, fit.df) / 2;
          return t >= 0 ? 1 - half : half;
        });
      }
      out.spread = {
        lenientRange: Math.max.apply(null, fit.r) - Math.min.apply(null, fit.r),
        candRange: Math.max.apply(null, fit.a) - Math.min.apply(null, fit.a),
        candSD: sd(fit.a)
      };
    }

    // interviewers
    var perInt = [];
    for (var r = 0; r < ix.nr; r++) perInt.push([]);
    var candsOf = [];
    for (r = 0; r < ix.nr; r++) candsOf.push({});
    for (i = 0; i < ix.n; i++) { perInt[ix.ri[i]].push(ix.y[i]); candsOf[ix.ri[i]][ix.ci[i]] = 1; }
    out.interviewerTable = ix.ints.map(function (name, j) {
      var L = out.leniency ? out.leniency[j] : null;
      return {
        name: name, nCand: Object.keys(candsOf[j]).length, mean: mean(perInt[j]), sd: sd(perInt[j]),
        effect: L ? L.effect : null, se: L ? L.se : null, lo: L ? L.lo : null, hi: L ? L.hi : null
      };
    });

    // selection and bar
    var adjVals = out.adjusted || null;
    if (N >= 1 && N < ix.nc) {
      var rt = topSet(raw, N), at = adjVals ? topSet(adjVals, N) : null;
      var sel = { N: N, rawIn: rt.set, rawTie: rt.tie };
      if (at) {
        sel.adjIn = at.set; sel.adjTie = at.tie;
        sel.out = rt.set.filter(function (c) { return at.set.indexOf(c) === -1; });
        sel.in = at.set.filter(function (c) { return rt.set.indexOf(c) === -1; });
        sel.ambiguous = !!(rt.tie || at.tie);
        sel.changed = sel.ambiguous ? null : sel.out.length;
      }
      out.selection = sel;
    }
    if (bar !== null) {
      var rawPass = [], adjPass = [];
      raw.forEach(function (v, c) { if (v >= bar) rawPass.push(c); });
      if (adjVals) adjVals.forEach(function (v, c) { if (v >= bar) adjPass.push(c); });
      out.barView = { bar: bar, rawPass: rawPass, adjPass: adjVals ? adjPass : null };
      if (adjVals) {
        out.barView.lose = rawPass.filter(function (c) { return adjPass.indexOf(c) === -1; });
        out.barView.gain = adjPass.filter(function (c) { return rawPass.indexOf(c) === -1; });
      }
    }

    // fragility: drop each interviewer in turn
    out.fragility = null;
    if (fit && ix.nr > 1) {
      out.fragility = ix.ints.map(function (name) {
        var sub = rows.filter(function (rw) { return rw.i !== name; });
        var six = indexRows(sub);
        if (six.nc < ix.nc) return { dropped: name, available: false, why: 'leaves ' + (ix.nc - six.nc) + ' candidate' + (ix.nc - six.nc === 1 ? '' : 's') + ' with no score' };
        if (components(six).length !== 1) return { dropped: name, available: false, why: 'leaves the remaining scores unlinked' };
        var f2 = fitLinked(six);
        if (f2.singular) return { dropped: name, available: false, why: 'leaves the remaining scores unlinked' };
        if (f2.df < 1) return { dropped: name, available: false, why: 'leaves too little data to estimate noise' };
        var map = Object.create(null);
        six.cands.forEach(function (cn, k) { map[cn] = f2.a[k]; });
        var vals = ix.cands.map(function (cn) { return map[cn]; });
        var order = ix.cands.map(function (cn, k) { return k; }).sort(function (a, b) { return vals[b] - vals[a]; });
        var res = { dropped: name, available: true, order: order, df: f2.df };
        if (N >= 1 && N < ix.nc && adjVals) {
          var t2 = topSet(vals, N), base = topSet(adjVals, N);
          res.ambiguous = !!(t2.tie || base.tie);
          res.sameShortlist = res.ambiguous ? null : t2.set.length === base.set.length && t2.set.every(function (c) { return base.set.indexOf(c) !== -1; });
        }
        return res;
      });
    }

    // scores by round
    out.byRound = null;
    if (has.round) {
      var rounds = Object.create(null);
      rows.forEach(function (rw) { if (rw.round !== null && rw.round !== '') (rounds[rw.round] = rounds[rw.round] || []).push(rw.y); });
      var names = Object.keys(rounds);
      if (names.length) out.byRound = names.map(function (k) { return { round: k, n: rounds[k].length, mean: mean(rounds[k]), sd: sd(rounds[k]) }; });
    }

    out.headline = headline(out);
    out.verdict = verdict(out);
    out.nextSteps = nextSteps(out);
    return out;
  }


  /* ---------- verdict and next steps ---------- */

  // level: 'steady' (same result either way), 'check' (some places change), 'risky' (half or more change), 'none' (cannot say).
  function verdict(out) {
    var v = { level: 'none', title: 'Cannot say yet', text: '' };
    if (!out.linked) { v.text = 'The groups of interviewers share no candidates, so their scores cannot be compared.'; return v; }
    var sel = out.selection, b = out.barView;
    var thin = out.df < 5 || out.s === null;
    if (out.exact) { v.level = 'check'; v.title = 'Check before you decide'; v.text = 'The model fits exactly, so the uncertainty cannot be estimated reliably. Review the scores before relying on the adjusted result.'; return v; }
    if (out.nr === 1) { v.text = 'Only one interviewer is represented; interviewer effects cannot be compared.'; return v; }
    if (sel && sel.adjIn) {
      if (sel.ambiguous) { v.level = 'check'; v.title = 'Check before you decide'; v.text = 'A tie crosses the shortlist boundary. No unique shortlist or swap count exists without a tie-breaking rule.'; return v; }
      var fragile = (out.fragility || []).some(function (f) { return f.available && (f.sameShortlist === false || f.ambiguous); });
      if (sel.changed === 0 && !fragile) {
        v.level = 'steady'; v.title = 'Looks steady';
        v.text = 'The same people make the shortlist whether or not the scores are adjusted.' + (thin ? ' The data is thin, so this is only a weak sign.' : '');
      } else if (sel.changed === 0) {
        v.level = 'check'; v.title = 'Check before you decide';
        v.text = 'The shortlist stays the same, but changes or becomes ambiguous if one interviewer is left out.';
      } else {
        var half = sel.changed * 2 >= sel.rawIn.length;
        v.level = half ? 'risky' : 'check';
        v.title = half ? 'Do not rely on these scores alone' : 'Check before you decide';
        v.text = 'Which interviewer a candidate got changed ' + sel.changed + ' of ' + sel.rawIn.length + ' shortlist places' + (half ? ', which is half or more of them.' : '.');
      }
      return v;
    }
    if (b) {
      var moved = b.lose.length + b.gain.length;
      var union = b.rawPass.concat(b.gain).length;
      if (moved === 0) {
        v.level = 'steady'; v.title = 'Looks steady';
        v.text = 'The same people pass the pass mark whether or not the scores are adjusted.' + (thin ? ' The data is thin, so this is only a weak sign.' : '');
      } else {
        var h2 = union > 0 && moved * 2 >= union;
        v.level = h2 ? 'risky' : 'check';
        v.title = h2 ? 'Do not rely on these scores alone' : 'Check before you decide';
        v.text = 'Which interviewer a candidate got changes who passes the pass mark for ' + moved + (moved === 1 ? ' person.' : ' people.');
      }
      return v;
    }
    v.text = 'Enter a shortlist size or a pass mark to see whether the interviewers changed the result.';
    return v;
  }

  function orList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1]; }

  function nextSteps(out) {
    var steps = [];
    if (!out.linked) {
      steps.push('Make sure some candidates are interviewed by more than one group, so the scores can be compared.');
      steps.push('Use this as a second opinion. The panel makes the decision.');
      return steps;
    }
    var v = out.verdict, sel = out.selection, b = out.barView;
    var swapped = [];
    if (sel && sel.adjIn && !sel.ambiguous) swapped = sel.out.concat(sel.in);
    else if (b) swapped = b.lose.concat(b.gain);
    if (sel && sel.ambiguous) steps.push('Resolve the tied shortlist boundary using a documented, independent tie-breaking rule.');
    if (v.level !== 'steady' && swapped.length) {
      var names = swapped.slice(0, 5).map(function (c) { return out.candidates[c]; }).join(', ') + (swapped.length > 5 ? ' and others' : '');
      steps.push('Before you decide, ask a second interviewer to meet ' + names + '. Their places depend on who interviewed them.');
    }
    var frag = (out.fragility || []).filter(function (f) { return f.available && f.sameShortlist === false; });
    if (frag.length) {
      steps.push('The shortlist changes if ' + orList(frag.slice(0, 3).map(function (f) { return f.dropped; })) + (frag.length === 1 ? ' is' : ' are') + ' left out. Look again at the scores ' + (frag.length === 1 ? 'that person' : 'those people') + ' gave.');
    }
    if (out.leniency && out.nr > 1) {
      var odd = out.leniency.filter(function (l) { return l.lo !== null && (l.lo > 0 || l.hi < 0); });
      if (odd.length) {
        steps.push('Tell the panel how generous each person has been (' + odd.slice(0, 4).map(function (l) { return l.name + ' ' + (l.effect >= 0 ? '+' : '−') + Math.abs(l.effect).toFixed(1); }).join(', ') + ') and agree, before the next round, what a 7 or an 8 means.');
      }
    }
    if (out.df < 5 || out.s === null) {
      steps.push('Collect more scores. Aim for at least two interviewers per candidate, with interviewers sharing some candidates.');
    }
    steps.push('Next round, rotate who interviews whom, so no interviewer only meets the strongest or the weakest candidates.');
    steps.push('Use this as a second opinion. The panel makes the decision.');
    return steps;
  }

  /* ---------- plain-language headline ---------- */

  function nameList(out, idxs) {
    return idxs.map(function (c) { return out.candidates[c]; }).join(', ');
  }
  function pct0(x) { return Math.round(x * 100) + '%'; }

  function headline(out) {
    var h = { lines: [], short: '', value: '' };
    if (!out.linked) {
      h.short = 'Cannot adjust: the groups share no candidates';
      h.value = '—';
      h.lines.push('Scores from different interviewers cannot be compared, so there is no adjusted view. See the data check.');
      return h;
    }
    var sel = out.selection;
    if (sel && sel.adjIn) {
      h.value = sel.ambiguous ? '—' : sel.changed + ' of ' + sel.N;
      if (sel.ambiguous) {
        h.short = 'Shortlist boundary is tied';
        h.lines.push('At N = ' + sel.N + ', the raw eligible set contains ' + sel.rawIn.length + ' candidates and the adjusted eligible set contains ' + sel.adjIn.length + '. No unique swap count can be reported without a tie-breaking rule.');
      } else if (sel.changed === 0) {
        h.short = 'The same ' + sel.rawIn.length + ' are on the shortlist either way';
        h.lines.push('With a shortlist of ' + sel.N + ', the same people are on it whether you use raw or adjusted scores.');
      } else {
        h.short = sel.changed + ' of ' + sel.rawIn.length + ' shortlist places change';
        h.lines.push('With a shortlist of ' + sel.N + ', ' + sel.changed + ' of the ' + sel.rawIn.length + ' people on the raw shortlist would be swapped once scores are adjusted.');
        var part = function (idxs) {
          return idxs.map(function (c) {
            return out.candidates[c] + (out.pTop ? ' (in the top ' + sel.N + ' in ' + pct0(out.pTop[c]) + ' of trial runs)' : '');
          }).join('; ') + '.';
        };
        h.lines.push('Would drop off the shortlist: ' + part(sel.out));
        h.lines.push('Would move onto the shortlist: ' + part(sel.in));
        if (out.pTop) h.lines.push('The data cannot be sure about every swap. Look at the percentages, not just the names.');
      }
      if (sel.rawTie) h.lines.push('Raw averages are tied across the boundary: ' + sel.rawTie + ' candidates share the cut-off rank.');
      if (sel.adjTie) h.lines.push('Adjusted scores are tied across the boundary: ' + sel.adjTie + ' candidates share the cut-off rank.');
    } else if (out.bar !== null && out.barView && out.barView.lose) {
      var bv = out.barView;
      h.value = (bv.lose.length + bv.gain.length) + '';
      h.short = (bv.lose.length + bv.gain.length) === 0 ? 'The same people pass the pass mark' : (bv.lose.length + bv.gain.length) + ' candidates move across the pass mark';
    } else {
      h.short = 'Set a shortlist size to see who changes';
      h.value = '—';
    }
    if (out.bar !== null && out.barView && out.barView.lose) {
      var b = out.barView;
      if (b.lose.length + b.gain.length === 0) h.lines.push('With a pass mark of ' + out.bar + ', the same people pass whether you use raw or adjusted scores.');
      else {
        h.lines.push('With a pass mark of ' + out.bar + ', the raw average passes ' + (b.rawPass.length ? nameList(out, b.rawPass) : 'no one') + ' and the adjusted score passes ' + (b.adjPass.length ? nameList(out, b.adjPass) : 'no one') + '.');
        if (out.pAbove) h.lines.push('Model-based probability of reaching the pass mark: ' + b.rawPass.concat(b.adjPass.filter(function (c) { return b.rawPass.indexOf(c) === -1; })).map(function (c) { return out.candidates[c] + ' ' + pct0(out.pAbove[c]); }).join(', ') + '.');
      }
    }
    if (out.s === null) h.lines.push(out.exact ? 'The model fits exactly; a positive noise variance cannot be estimated, so no ranges or chances are shown.' : 'There are too few scores to measure chance variation, so no ranges or chances are shown.');
    return h;
  }

  /* ---------- text and CSV ---------- */

  function fmt(x, d) {
    if (x === null || x === undefined || isNaN(x)) return '';
    var v = Math.abs(x) < 0.5 * Math.pow(10, -(d === undefined ? 2 : d)) ? 0 : x;
    return v.toFixed(d === undefined ? 2 : d);
  }

  function toText(out) {
    if (!out || !out.ok) return '';
    var L = [];
    L.push('Panel Score Audit');
    L.push(out.nc + ' candidates, ' + out.nr + ' interviewers, ' + out.n + ' scores.');
    L.push('');
    out.design.items.forEach(function (it) { if (it.level !== 'info' || it.id === 'allocation') L.push((it.level === 'error' ? 'Problem: ' : it.level === 'warn' ? 'Note: ' : 'Remember: ') + it.text); });
    L.push('');
    out.headline.lines.forEach(function (l) { L.push(l); });
    if (out.linked) {
      L.push('');
      L.push('How generous each interviewer is (points above or below an average interviewer):');
      out.leniency.forEach(function (l) {
        L.push('  ' + l.name + ': ' + (l.effect >= 0 ? '+' : '') + fmt(l.effect) + (l.lo !== null ? ' (likely range ' + fmt(l.lo) + ' to ' + fmt(l.hi) + ')' : ''));
      });
      L.push('');
      L.push('Candidates, best adjusted score first (raw average, adjusted score, likely range, rank from raw to adjusted):');
      var order = out.candidates.map(function (_, c) { return c; }).sort(function (a, b) { return out.adjusted[b] - out.adjusted[a]; });
      order.forEach(function (c) {
        L.push('  ' + out.candidates[c] + ': raw ' + fmt(out.raw[c]) + ', adjusted ' + fmt(out.adjusted[c]) +
          (out.lo[c] !== null ? ' (' + fmt(out.lo[c]) + ' to ' + fmt(out.hi[c]) + ')' : '') +
          ', rank ' + out.rankRaw[c] + ' to ' + out.rankAdj[c] +
          (out.pTop ? ', chance in top ' + out.N + ': ' + pct0(out.pTop[c]) : '') +
          (out.tiesWith && out.tiesWith[c].length ? ', too close to separate from ' + out.tiesWith[c].length + ' other' + (out.tiesWith[c].length === 1 ? '' : 's') : ''));
      });
    }
    L.push('');
    L.push('A person makes the decision. This is an audit of the interview scores, not a selection. Check your local rules and your employer\'s policy before using it in a real hiring process.');
    return L.join('\n');
  }

  function csvCell(v) {
    var s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;           // stop spreadsheets reading a name as a formula
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(out) {
    if (!out || !out.ok) return '';
    var head = ['candidate', 'scores', 'raw_mean', 'z_mean', 'z_0_to_10', 'adjusted', 'adjusted_low', 'adjusted_high', 'rank_raw', 'rank_z', 'rank_adjusted', 'chance_in_top_n', 'chance_above_bar', 'cannot_separate_from'];
    var lines = [head.join(',')];
    out.candidates.forEach(function (name, c) {
      var cells = [
        csvCell(name), out.scoreCount[c], fmt(out.raw[c], 4), fmt(out.z[c], 4), fmt(out.zMapped[c], 4),
        out.adjusted ? fmt(out.adjusted[c], 4) : '', out.lo && out.lo[c] !== null ? fmt(out.lo[c], 4) : '', out.hi && out.hi[c] !== null ? fmt(out.hi[c], 4) : '',
        out.rankRaw[c], out.rankZ[c] === null ? '' : out.rankZ[c], out.rankAdj ? out.rankAdj[c] : '',
        out.pTop ? fmt(out.pTop[c], 3) : '', out.pAbove ? fmt(out.pAbove[c], 3) : '',
        out.tiesWith ? out.tiesWith[c].length : ''
      ];
      lines.push(cells.join(','));
    });
    return lines.join('\n');
  }

  return {
    LIMITS: LIMITS, EXAMPLE_TEXT: EXAMPLE_TEXT,
    parseData: parseData, indexRows: indexRows, components: components, fitLinked: fitLinked,
    analyse: analyse, toText: toText, toCSV: toCSV,
    tTwoSidedP: tTwoSidedP, fUpperP: fUpperP, tCritical: tCritical, mulberry32: mulberry32,
    rankDesc: rankDesc, topSet: topSet, anova: anova
  };
});
