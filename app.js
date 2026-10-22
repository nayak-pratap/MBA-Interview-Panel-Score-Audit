/* Panel Score Audit: page logic. Every number comes from calc.js (window.PSA). */
(function () {
  'use strict';

  var PSA = window.PSA;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- small helpers ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  // Numbers shown to the reader use a real minus sign and never show "-0.00".
  function num(x, d) {
    if (x === null || x === undefined || isNaN(x)) return '—';
    var places = d === undefined ? 2 : d;
    var v = Math.abs(x) < 0.5 * Math.pow(10, -places) ? 0 : x;
    return v.toFixed(places).replace('-', '−');
  }
  function signed(x) {
    var s = num(x, 2);
    return (x > 0 && s !== '0.00') ? '+' + s : s;
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function niceStep(raw) {
    var exp = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / exp;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
  }
  function shorten(s, n) { return s.length > n ? s.slice(0, Math.max(1, n - 1)) + '…' : s; }

  /* ---------- reading the settings ---------- */

  function setErr(id, msg) {
    var input = $(id);
    var err = $(id + '-err');
    if (err) err.textContent = msg || '';
    if (input) {
      if (msg) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    }
  }

  function readNumber(id, blankOk, what) {
    var s = $(id).value.trim().replace(/−/g, '-');
    if (s === '') { setErr(id, blankOk ? '' : 'Enter a number.'); return blankOk ? { ok: true, v: null } : { ok: false }; }
    if (s.indexOf(',') !== -1) { setErr(id, 'Use a dot for decimals, for example 7.5 and not 7,5.'); return { ok: false }; }
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) { setErr(id, 'Enter a number, for example ' + what + '.'); return { ok: false }; }
    setErr(id, '');
    return { ok: true, v: Number(s) };
  }

  /* ---------- charts: one row for each item, a dot, and an interval ---------- */

  function RowPlot(host) {
    var self = this;
    this.host = host;
    this.plot = host.querySelector('.plot');
    this.tip = host.querySelector('.tip');
    this.cfg = null;
    this.idx = null;
    this.lastW = 0;
    this.parts = null;
    host.addEventListener('keydown', function (e) { self.onKey(e); });
    host.addEventListener('focus', function () { if (self.cfg && self.cfg.items.length) self.showAt(self.idx === null ? 0 : self.idx); });
    host.addEventListener('blur', function () { self.hide(); });
  }

  RowPlot.prototype.onKey = function (e) {
    if (!this.cfg || !this.cfg.items.length) return;
    var n = this.cfg.items.length;
    var i = this.idx === null ? 0 : this.idx;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') i += 1;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') i -= 1;
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else if (e.key === 'Escape') { this.hide(); return; }
    else return;
    e.preventDefault();
    this.showAt(clamp(i, 0, n - 1));
  };

  RowPlot.prototype.hide = function () {
    this.idx = null;
    this.tip.hidden = true;
    if (this.parts) this.parts.band.setAttribute('visibility', 'hidden');
  };

  RowPlot.prototype.showAt = function (i) {
    var P = this.parts, cfg = this.cfg;
    if (!P || !cfg || !cfg.items.length) return;
    var it = cfg.items[i];
    this.idx = i;
    var cy = P.top + P.rowH * (i + 0.5);
    P.band.setAttribute('y', cy - P.rowH / 2);
    P.band.setAttribute('visibility', 'visible');
    this.tip.textContent = '';
    this.tip.appendChild(el('strong', '', it.tip[0]));
    for (var k = 1; k < it.tip.length; k++) this.tip.appendChild(el('span', '', it.tip[k]));
    this.tip.hidden = false;
    var tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
    var px = P.sx(it.value);
    var left = px + 14;
    if (left + tw > P.w) left = px - 14 - tw;
    if (left < 0) left = 0;
    var top = cy - th - 10;
    if (top < 0) top = cy + 12;
    this.tip.style.left = left + 'px';
    this.tip.style.top = top + 'px';
  };

  RowPlot.prototype.draw = function (cfg) {
    if (cfg) this.cfg = cfg;
    cfg = this.cfg;
    if (!cfg) return;
    var self = this;
    var w = Math.max(280, Math.floor(this.plot.clientWidth || 320));
    this.lastW = this.plot.clientWidth;
    var narrow = w < 480;
    var labW = narrow ? 84 : 132;
    var rowH = 26;
    var m = { l: labW + 10, r: 20, t: 16, b: 44 };
    var n = cfg.items.length;
    var h = m.t + n * rowH + m.b;
    var pw = w - m.l - m.r;

    var lo = Infinity, hi = -Infinity;
    cfg.items.forEach(function (it) {
      [it.value, it.lo, it.hi, it.raw].forEach(function (v) {
        if (v !== null && v !== undefined && !isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      });
    });
    (cfg.vlines || []).forEach(function (v) { lo = Math.min(lo, v.x); hi = Math.max(hi, v.x); });
    if (cfg.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var pad = (hi - lo) * 0.06 || 1;
    var x0 = lo - pad, x1 = hi + pad;
    var sx = function (x) { return m.l + ((x - x0) / (x1 - x0)) * pw; };

    var svg = svgEl('svg', { width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, 'aria-hidden': 'true', focusable: 'false' });

    var step = niceStep((x1 - x0) / 5), t0 = Math.ceil(x0 / step - 1e-9) * step;
    for (var v = t0; v <= x1 + 1e-9; v += step) {
      var x = sx(v);
      svg.appendChild(svgEl('line', { x1: x, x2: x, y1: m.t, y2: m.t + n * rowH, stroke: Math.abs(v) < 1e-9 && cfg.zero ? 'var(--base)' : 'var(--grid)', 'stroke-width': 1 }));
      var tl = svgEl('text', { x: x, y: m.t + n * rowH + 18, 'text-anchor': 'middle' });
      tl.textContent = String(Number(v.toFixed(3))).replace('-', '−');
      svg.appendChild(tl);
    }
    var xt = svgEl('text', { x: w / 2, y: h - 6, 'text-anchor': 'middle' });
    xt.textContent = cfg.xTitle;
    svg.appendChild(xt);

    var band = svgEl('rect', { x: 0, y: 0, width: w, height: rowH, fill: 'var(--track)', 'fill-opacity': 0.45, visibility: 'hidden' });
    svg.appendChild(band);

    // reference lines: the shortlist cut (between two rows) and a vertical bar
    if (cfg.cut !== null && cfg.cut !== undefined && cfg.cut > 0 && cfg.cut < n) {
      var cy = m.t + cfg.cut * rowH;
      svg.appendChild(svgEl('line', { x1: m.l, x2: m.l + pw, y1: cy, y2: cy, stroke: 'var(--ink2)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
    }
    (cfg.vlines || []).forEach(function (vl) {
      var vx = sx(vl.x);
      svg.appendChild(svgEl('line', { x1: vx, x2: vx, y1: m.t, y2: m.t + n * rowH, stroke: 'var(--ink2)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
      var onRight = vx < m.l + pw * 0.6;
      var vt = svgEl('text', { x: vx + (onRight ? 5 : -5), y: m.t - 4, 'text-anchor': onRight ? 'start' : 'end', class: 'ref' });
      vt.textContent = vl.label;
      svg.appendChild(vt);
    });

    cfg.items.forEach(function (it, i) {
      var cy2 = m.t + rowH * (i + 0.5);
      var lab = svgEl('text', { x: m.l - 8, y: cy2 + 4, 'text-anchor': 'end', class: 'lab' });
      lab.textContent = shorten(it.label, Math.floor(labW / 6.6));
      svg.appendChild(lab);
      if (it.lo !== null && it.lo !== undefined) {
        svg.appendChild(svgEl('line', { x1: sx(it.lo), x2: sx(it.hi), y1: cy2, y2: cy2, stroke: 'var(--series)', 'stroke-width': 2, 'stroke-linecap': 'round' }));
        [it.lo, it.hi].forEach(function (e) {
          svg.appendChild(svgEl('line', { x1: sx(e), x2: sx(e), y1: cy2 - 4, y2: cy2 + 4, stroke: 'var(--series)', 'stroke-width': 2, 'stroke-linecap': 'round' }));
        });
      }
      if (it.raw !== null && it.raw !== undefined) {
        svg.appendChild(svgEl('circle', { cx: sx(it.raw), cy: cy2, r: 6, fill: 'var(--surface)' }));
        svg.appendChild(svgEl('circle', { cx: sx(it.raw), cy: cy2, r: 4, fill: 'var(--surface)', stroke: 'var(--series)', 'stroke-width': 2 }));
      }
      svg.appendChild(svgEl('circle', { cx: sx(it.value), cy: cy2, r: 7, fill: 'var(--surface)' }));
      svg.appendChild(svgEl('circle', { cx: sx(it.value), cy: cy2, r: 5, fill: 'var(--series)' }));
    });

    var hit = svgEl('rect', { x: 0, y: m.t, width: w, height: n * rowH, fill: 'transparent' });
    var fromPointer = function (e) {
      var box = svg.getBoundingClientRect();
      var i = Math.floor((e.clientY - box.top - m.t) / rowH);
      if (i >= 0 && i < n) self.showAt(i);
    };
    hit.addEventListener('pointermove', fromPointer);
    hit.addEventListener('pointerdown', fromPointer);
    hit.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') self.hide(); });
    svg.appendChild(hit);

    this.plot.textContent = '';
    this.plot.appendChild(svg);
    this.parts = { sx: sx, w: w, band: band, rowH: rowH, top: m.t };
    this.tip.hidden = true;
    if (this.idx !== null && document.activeElement === this.host) this.showAt(Math.min(this.idx, n - 1));
    else this.idx = null;
  };

  var chart1 = new RowPlot($('chart1'));
  var chart2 = new RowPlot($('chart2'));

  if (typeof ResizeObserver === 'function') {
    var ro = new ResizeObserver(function () {
      [chart1, chart2].forEach(function (c) {
        if (c.cfg && c.plot.clientWidth && c.plot.clientWidth !== c.lastW) c.draw();
      });
    });
    ro.observe(chart1.plot);
    ro.observe(chart2.plot);
  }

  /* ---------- tables ---------- */

  function fillTable(table, caption, headers, rows, boldRows) {
    table.textContent = '';
    table.appendChild(el('caption', '', caption));
    var thead = el('thead'), hr = el('tr');
    headers.forEach(function (h) {
      var th = el('th', '', h);
      th.setAttribute('scope', 'col');
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody');
    rows.forEach(function (r, i) {
      var tr = el('tr', boldRows && boldRows.indexOf(i) !== -1 ? 'top' : '');
      r.forEach(function (c, j) {
        var cell = el(j === 0 ? 'th' : 'td', '', c);
        if (j === 0) cell.setAttribute('scope', 'row');
        tr.appendChild(cell);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  /* ---------- the page ---------- */

  var last = { result: null };
  var timer = null;
  var copyTimer = null;

  function legendItem(hollow, text) {
    var s = el('span');
    var svg = svgEl('svg', { width: 28, height: 14, viewBox: '0 0 28 14', 'aria-hidden': 'true' });
    if (hollow) {
      svg.appendChild(svgEl('circle', { cx: 14, cy: 7, r: 4, fill: 'var(--surface)', stroke: 'var(--series)', 'stroke-width': 2 }));
    } else {
      svg.appendChild(svgEl('line', { x1: 2, x2: 26, y1: 7, y2: 7, stroke: 'var(--series)', 'stroke-width': 2, 'stroke-linecap': 'round' }));
      svg.appendChild(svgEl('circle', { cx: 14, cy: 7, r: 5, fill: 'var(--series)' }));
    }
    s.appendChild(svg);
    s.appendChild(document.createTextNode(text));
    return s;
  }

  function showEmpty(msg) {
    $('empty').textContent = msg;
    $('empty').hidden = false;
    $('out').hidden = true;
    $('bar-verdict').textContent = 'Paste your scores';
    $('bar-value').textContent = '—';
    last.result = null;
  }

  function render() {
    var text = $('data').value;
    var min = null, max = null, settingsOK = true;
    var rmin = readNumber('smin', false, '1'), rmax = readNumber('smax', false, '10');
    if (rmin.ok && rmax.ok) {
      if (rmin.v >= rmax.v) { setErr('smax', 'The highest score must be above the lowest.'); settingsOK = false; }
      else { min = rmin.v; max = rmax.v; }
    } else settingsOK = false;
    var rbar = readNumber('hbar', true, '7.5');

    if (text.trim() === '') {
      $('data').removeAttribute('aria-invalid');
      $('data-errs').textContent = '';
      setErr('n', '');
      showEmpty('Paste your scores on the left, or load the example to see how it works.');
      return;
    }

    var parsed = PSA.parseData(text, { min: min === null ? undefined : min, max: max === null ? undefined : max });
    var errs = $('data-errs');
    errs.textContent = '';
    if (!parsed.ok) {
      $('data').setAttribute('aria-invalid', 'true');
      parsed.errors.forEach(function (e) { errs.appendChild(el('li', '', (e.line ? 'Line ' + e.line + ': ' : '') + e.msg)); });
      if (parsed.errorCount > parsed.errors.length) errs.appendChild(el('li', '', (parsed.errorCount - parsed.errors.length) + ' more problems. Fix these first.'));
      $('out').hidden = last.result === null;
      $('empty').hidden = last.result !== null;
      if (last.result === null) $('empty').textContent = 'Fix the rows listed on the left, and the results will appear here.';
      $('results').classList.add('stale');
      var sum = $('err-summary');
      sum.hidden = last.result === null;
      sum.textContent = parsed.errorCount + (parsed.errorCount === 1 ? ' problem' : ' problems') + ' in the data. The results below are from your last valid data.';
      $('bar-verdict').textContent = 'Check the data';
      $('bar-value').textContent = '—';
      return;
    }
    $('data').removeAttribute('aria-invalid');

    // shortlist size
    var N = null;
    var ns = $('n').value.trim();
    var nCand = Object.keys(parsed.rows.reduce(function (o, r) { o[r.c] = 1; return o; }, {})).length;
    if (ns === '') setErr('n', '');
    else if (!/^\d+$/.test(ns) || Number(ns) < 1) setErr('n', 'Enter a whole number, for example 3.');
    else if (Number(ns) >= nCand) setErr('n', 'Use a number below the number of candidates (' + nCand + ').');
    else { N = Number(ns); setErr('n', ''); }

    $('results').classList.remove('stale');
    $('err-summary').hidden = true;
    $('empty').hidden = true;
    $('out').hidden = false;

    var r = PSA.analyse(parsed.rows, { N: N, bar: rbar.ok ? rbar.v : null, has: parsed.has });
    if (!r.ok) return;
    last.result = r;

    var hl = r.headline;
    $('bar-verdict').textContent = hl.short;
    $('bar-value').textContent = hl.value;
    $('hero-main').textContent = hl.value;
    $('hero-cap').textContent = (r.selection && r.selection.adjIn) ? 'raw shortlist places change hands' : '';
    var hlines = $('hlines');
    hlines.textContent = '';
    hl.lines.forEach(function (l) { hlines.appendChild(el('li', '', l)); });
    $('spread').textContent = r.spread
      ? 'The most generous and the strictest interviewers are ' + num(r.spread.lenientRange) + ' points apart. Candidates\' adjusted scores span ' + num(r.spread.candRange) + ' points.'
      : '';

    // design check
    var design = $('design');
    design.textContent = '';
    r.design.items.forEach(function (it) {
      var li = el('li', it.level === 'info' ? '' : it.level);
      if (it.level !== 'info') li.appendChild(el('span', 'sr', it.level === 'error' ? 'Problem: ' : 'Note: '));
      li.appendChild(document.createTextNode(it.text));
      design.appendChild(li);
    });

    renderCandidates(r);
    renderInterviewers(r);
    renderFragility(r);
    renderRounds(r);
  }

  function statusOf(r, c) {
    var sel = r.selection;
    if (!sel || !sel.adjIn) return null;
    var a = sel.rawIn.indexOf(c) !== -1, b = sel.adjIn.indexOf(c) !== -1;
    return a && b ? 'Both' : a ? 'Raw only' : b ? 'Adjusted only' : 'Neither';
  }

  function renderCandidates(r) {
    var key = r.adjusted || r.raw;
    var order = r.candidates.map(function (_, c) { return c; }).sort(function (a, b) { return key[b] - key[a] || a - b; });
    var hasChance = !!r.pTop, hasStatus = !!(r.selection && r.selection.adjIn);

    var headers = ['Candidate', 'Raw'];
    if (r.adjusted) headers.push('Adjusted (likely range)');
    headers.push(r.adjusted ? 'Rank' : 'Rank');
    if (hasChance) headers.push('In top ' + r.N);
    if (hasStatus) headers.push('Shortlist');
    if (r.adjusted) headers.push('Tied with');
    var bold = [];
    var rows = order.map(function (c, i) {
      var row = [r.candidates[c], num(r.raw[c])];
      if (r.adjusted) row.push(r.lo[c] !== null ? num(r.adjusted[c]) + ' (' + num(r.lo[c]) + ' to ' + num(r.hi[c]) + ')' : num(r.adjusted[c]));
      row.push(r.adjusted ? r.rankRaw[c] + ' → ' + r.rankAdj[c] : String(r.rankRaw[c]));
      if (hasChance) row.push(pct(r.pTop[c]));
      if (hasStatus) {
        var st = statusOf(r, c);
        row.push(st);
        if (st === 'Raw only' || st === 'Adjusted only') bold.push(i);
      }
      if (r.adjusted) row.push(r.tiesWith ? (r.tiesWith[c].length ? r.tiesWith[c].length + (r.tiesWith[c].length === 1 ? ' other' : ' others') : 'No one') : (r.s === null ? '—' : 'Not shown'));
      return row;
    });
    fillTable($('cand-table'), 'Candidates, best first. Raw is the simple average of the scores a candidate got. Adjusted is the score they would get from an average interviewer. Rank shows the place on raw, then on adjusted. Tied with counts the other candidates who are too close to tell apart.', headers, rows, bold);

    var zrows = order.map(function (c) { return [r.candidates[c], r.z[c] === null ? '—' : num(r.z[c]), r.zMapped[c] === null ? '—' : num(r.zMapped[c]), r.rankZ[c] === null ? '—' : String(r.rankZ[c])]; });
    fillTable($('z-table'), 'Common-scale view: each ' + r.zBy + '\'s scores put on the same scale', ['Candidate', 'Average z-score', 'On a 0 to 10 scale', 'Rank'], zrows);
    $('z-sub').textContent = 'Each ' + r.zBy + '\'s scores are moved to the same average and the same spread, then averaged for each candidate. The 0 to 10 score uses 5 + z × 10/6, a formula that a business school has published. It never changes the order. It works only if every ' + r.zBy + ' saw candidates of similar strength.' + (r.zUnusable ? ' ' + r.zUnusable + ' scores could not be used because the ' + r.zBy + ' gave everyone the same score or scored only one candidate.' : '');
    var sub = r.adjusted
      ? 'Best adjusted score first. The adjusted score is what each candidate would get from an average interviewer.'
      : 'The scores cannot be adjusted, so only the raw average and the common-scale score are shown.';
    $('cand-sub').textContent = sub;

    var legend = $('cand-legend');
    legend.textContent = '';
    var plotOK = !!r.adjusted;
    $('chart1').hidden = !plotOK;
    legend.hidden = !plotOK;
    $('c1-note').textContent = '';
    if (plotOK) {
      legend.appendChild(legendItem(false, r.lo[0] !== null ? 'Adjusted score and likely range' : 'Adjusted score'));
      legend.appendChild(legendItem(true, 'Raw average'));
      if (r.N && r.N < Math.min(order.length, 40)) legend.appendChild(el('span', '', 'Dashed line across: shortlist cut-off'));
      if (r.bar !== null) legend.appendChild(el('span', '', 'Dashed line up: pass mark ' + num(r.bar)));
      var shown = order.slice(0, 40);
      if (order.length > 40) $('c1-note').textContent = 'The chart shows the top 40 of ' + order.length + ' candidates. The table lists everyone.';
      var items = shown.map(function (c) {
        var tip = [r.candidates[c], 'Adjusted ' + num(r.adjusted[c]) + (r.lo[c] !== null ? ' (' + num(r.lo[c]) + ' to ' + num(r.hi[c]) + ')' : ''), 'Raw average ' + num(r.raw[c])];
        if (hasChance) tip.push('In the top ' + r.N + ' in ' + pct(r.pTop[c]) + ' of simulations');
        if (r.pAbove) tip.push('Above the pass mark in ' + pct(r.pAbove[c]) + ' of trial runs');
        return { label: r.candidates[c], value: r.adjusted[c], lo: r.lo[c], hi: r.hi[c], raw: r.raw[c], tip: tip };
      });
      var vlines = r.bar !== null ? [{ x: r.bar, label: 'Pass mark ' + num(r.bar) }] : [];
      chart1.draw({
        items: items, xTitle: 'Score', zero: false, vlines: vlines,
        cut: r.N && r.N < shown.length ? r.N : null, cutLabel: 'Shortlist cut-off'
      });
      $('c1-sum').textContent = 'Adjusted scores run from ' + num(r.adjusted[order[order.length - 1]]) + ' to ' + num(r.adjusted[order[0]]) + '. ' +
        'The best is ' + r.candidates[order[0]] + '.' + (r.lo[0] !== null ? ' Intervals are wide: see the table.' : '');
    }
  }

  function renderInterviewers(r) {
    var rows = r.interviewerTable.map(function (t) {
      var row = [t.name, String(t.nCand), num(t.mean), t.sd === null ? '—' : num(t.sd)];
      if (t.effect !== null) row.push(t.lo !== null ? signed(t.effect) + ' (' + signed(t.lo) + ' to ' + signed(t.hi) + ')' : signed(t.effect));
      return row;
    });
    var headers = ['Interviewer', 'Candidates scored', 'Average score given', 'How much their scores vary'];
    if (r.leniency) headers.push('Generosity (likely range)');
    fillTable($('int-table'), 'Interviewers, with their average score and how generous they are', headers, rows);
    var plot = !!r.leniency && r.nr > 1;
    $('chart2').hidden = !plot;
    $('int-sub').textContent = r.leniency
      ? 'This shows how generous each interviewer is: how many points above (plus) or below (minus) an average interviewer they score, after allowing for which candidates they saw.'
      : 'How generous each interviewer is cannot be worked out, because the groups share no candidates.';
    if (plot) {
      var ord = r.leniency.map(function (_, j) { return j; }).sort(function (a, b) { return r.leniency[b].effect - r.leniency[a].effect; });
      var items = ord.map(function (j) {
        var L = r.leniency[j], T = r.interviewerTable[j];
        return {
          label: L.name, value: L.effect, lo: L.lo, hi: L.hi, raw: null,
          tip: [L.name, 'Generosity ' + signed(L.effect) + (L.lo !== null ? ' (' + signed(L.lo) + ' to ' + signed(L.hi) + ')' : ''), 'Scored ' + T.nCand + ' candidates, average ' + num(T.mean)]
        };
      });
      chart2.draw({ items: items, xTitle: 'Points above or below average', zero: true, vlines: [], cut: null });
      $('c2-sum').textContent = 'The most generous interviewer is ' + r.leniency[ord[0]].name + ' at ' + signed(r.leniency[ord[0]].effect) + ' and the strictest is ' + r.leniency[ord[ord.length - 1]].name + ' at ' + signed(r.leniency[ord[ord.length - 1]].effect) + '.';
    }
  }

  function renderFragility(r) {
    var sec = $('frag-sec');
    sec.hidden = !r.fragility;
    if (!r.fragility) return;
    var avail = r.fragility.filter(function (f) { return f.available; });
    $('frag-sub').textContent = 'Each row redoes the calculation without one interviewer. If the order of candidates changes a lot, the result depends too much on that person.';
    var rows = r.fragility.map(function (f) {
      if (!f.available) return ['Without ' + f.dropped, 'Not available: it ' + f.why, '—'];
      var names = f.order.slice(0, 8).map(function (c) { return r.candidates[c]; }).join(', ') + (f.order.length > 8 ? ', …' : '');
      return ['Without ' + f.dropped, names, f.sameShortlist === undefined ? '—' : (f.sameShortlist ? 'Same shortlist' : 'Shortlist changes')];
    });
    var bold = [];
    r.fragility.forEach(function (f, i) { if (f.available && f.sameShortlist === false) bold.push(i); });
    var t = $('frag-table');
    fillTable(t, 'Order of candidates when each interviewer is left out', ['Interviewer left out', 'Order, best first (top 8)', 'Shortlist'], rows, bold);
    if (!avail.length) $('frag-sub').textContent += ' None of these refits is possible here, because each interviewer is needed to link the scores.';
    t.querySelectorAll('td').forEach(function (td) { td.style.whiteSpace = 'normal'; });
  }

  function renderRounds(r) {
    var sec = $('round-sec');
    sec.hidden = !r.byRound;
    if (!r.byRound) return;
    fillTable($('round-table'), 'Scores by round', ['Round', 'Scores', 'Average', 'Spread'],
      r.byRound.map(function (x) { return [x.round, String(x.n), num(x.mean), x.sd === null ? '—' : num(x.sd)]; }));
  }

  /* ---------- inputs ---------- */

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(render, ms === undefined ? 180 : ms);
  }

  ['data', 'n', 'hbar', 'smin', 'smax'].forEach(function (id) { $(id).addEventListener('input', function () { schedule(); }); });

  function loadExample() {
    $('data').value = PSA.EXAMPLE_TEXT;
    $('n').value = '3';
    $('hbar').value = '7.4';
    $('smin').value = '1';
    $('smax').value = '10';
    render();
  }
  $('example').addEventListener('click', loadExample);
  $('clear').addEventListener('click', function () {
    $('data').value = '';
    render();
    $('data').focus();
  });

  /* ---------- copy and download ---------- */

  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { if (document.execCommand('copy')) resolve(); else reject(new Error('copy failed')); }
      catch (e) { reject(e); }
      finally { document.body.removeChild(ta); }
    });
  }

  function note(msg) {
    $('copy-note').textContent = msg;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(function () { $('copy-note').textContent = ''; }, 3000);
  }

  $('copy').addEventListener('click', function () {
    var t = PSA.toText(last.result);
    if (!t) { note('Fix the data first.'); return; }
    copyText(t).then(function () { note('Copied as plain text.'); }, function () { note('Could not copy. Your browser blocked it.'); });
  });

  $('csv').addEventListener('click', function () {
    var t = PSA.toCSV(last.result);
    if (!t) { note('Fix the data first.'); return; }
    try {
      var blob = new Blob([t + '\n'], { type: 'text/csv' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'panel-score-audit.csv';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      note('Downloaded.');
    } catch (e) { note('Could not download. Use Copy result instead.'); }
  });

  /* ---------- theme ---------- */

  var modes = ['auto', 'light', 'dark'];
  var mode = 0;
  $('theme').addEventListener('click', function () {
    mode = (mode + 1) % modes.length;
    var name = modes[mode];
    if (name === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', name);
    $('theme').textContent = 'Theme: ' + name;
    $('theme').setAttribute('aria-label', 'Colour theme: ' + name + '. Press to change.');
  });

  $('smin').value = '1';
  $('smax').value = '10';
  loadExample();
})();
