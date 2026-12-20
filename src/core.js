// SPC Studio core statistics. Pure functions, no DOM, so they run in the browser and in Node tests.
const SPC = (() => {
  // Control chart constants for subgroup size n (A2, D3, D4, d2), checked against a numeric derivation in test/constants_check.txt
  const K = {
    2: [1.880, 0, 3.267, 1.128], 3: [1.023, 0, 2.574, 1.693], 4: [0.729, 0, 2.282, 2.059],
    5: [0.577, 0, 2.114, 2.326], 6: [0.483, 0, 2.004, 2.534], 7: [0.419, 0.076, 1.924, 2.704],
    8: [0.373, 0.136, 1.864, 2.847], 9: [0.337, 0.184, 1.816, 2.970], 10: [0.308, 0.223, 1.777, 3.078]
  };
  const sum = a => a.reduce((s, x) => s + x, 0);
  const mean = a => sum(a) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(sum(a.map(x => (x - m) ** 2)) / (a.length - 1)); };

  // CSV: returns {headers, rows} with rows as arrays of strings
  function parseCSV(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
    if (!lines.length) return { headers: [], rows: [] };
    const delim = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';'
      : (lines[0].includes('\t') ? '\t' : ',');
    const split = l => {
      const out = []; let cur = '', q = false;
      for (const ch of l) {
        if (ch === '"') q = !q; else if (ch === delim && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
      }
      out.push(cur.trim()); return out;
    };
    let rows = lines.map(split);
    const first = rows[0];
    const hasHeader = first.some(c => c !== '' && isNaN(Number(c)));
    const headers = hasHeader ? first : first.map((_, i) => 'Column ' + (i + 1));
    if (hasHeader) rows = rows.slice(1);
    return { headers, rows };
  }
  function numericColumns(p) {
    return p.headers.map((h, i) => ({ h, i, n: p.rows.filter(r => r[i] !== undefined && r[i] !== '' && !isNaN(Number(r[i]))).length }))
      .filter(c => c.n >= Math.max(2, p.rows.length * 0.8));
  }
  const column = (p, i) => p.rows.map(r => Number(r[i])).filter(x => Number.isFinite(x));

  // Western Electric rules on a series with centre line and sigma (zone width). Returns [{i, rule}]
  function westernElectric(y, cl, s, rules = [1, 2, 3, 4]) {
    const flags = [];
    const z = y.map(v => (v - cl) / s);
    const add = (i, r) => { if (!flags.some(f => f.i === i && f.rule === r)) flags.push({ i, rule: r }); };
    z.forEach((v, i) => {
      if (rules.includes(1) && Math.abs(v) > 3) add(i, 1);
      if (rules.includes(2) && i >= 2) for (const sg of [1, -1]) {
        const w = z.slice(i - 2, i + 1); if (w.filter(x => x * sg > 2).length >= 2 && v * sg > 2) add(i, 2);
      }
      if (rules.includes(3) && i >= 4) for (const sg of [1, -1]) {
        const w = z.slice(i - 4, i + 1); if (w.filter(x => x * sg > 1).length >= 4 && v * sg > 1) add(i, 3);
      }
      if (rules.includes(4) && i >= 7) for (const sg of [1, -1]) {
        if (z.slice(i - 7, i + 1).every(x => x * sg > 0)) add(i, 4);
      }
    });
    return flags;
  }
  // Rule 1 only, against fixed or per-point limits
  function beyond(y, lcl, ucl) {
    const f = [];
    y.forEach((v, i) => { const L = Array.isArray(lcl) ? lcl[i] : lcl, U = Array.isArray(ucl) ? ucl[i] : ucl; if (v > U || v < L) f.push({ i, rule: 1 }); });
    return f;
  }

  // X-bar and R chart from consecutive data split into subgroups of size n (incomplete last subgroup dropped)
  function xbarR(data, n) {
    const groups = [];
    for (let i = 0; i + n <= data.length; i += n) groups.push(data.slice(i, i + n));
    return xbarRGroups(groups);
  }
  // Split values into subgroups by a label column (rows with the same label belong together, in first-seen order)
  function groupByLabel(values, labels) {
    const m = new Map();
    values.forEach((v, i) => { const k = labels[i]; if (!m.has(k)) m.set(k, []); m.get(k).push(v); });
    return [...m.values()];
  }
  function xbarRGroups(groups) {
    const n = groups[0].length;
    if (groups.some(g => g.length !== n)) throw new Error('Every subgroup needs the same number of values for an X-bar and R chart. Sizes found: ' + [...new Set(groups.map(g => g.length))].join(', ') + '.');
    if (!K[n]) throw new Error('Subgroup size must be 2 to 10 for an X-bar and R chart; this data has ' + n + '. Use I-MR for single values.');
    if (groups.length < 2) throw new Error('Need at least two subgroups.');
    const [A2, D3, D4, d2] = K[n];
    const xb = groups.map(mean), r = groups.map(g => Math.max(...g) - Math.min(...g));
    const xbb = mean(xb), rb = mean(r);
    const X = { y: xb, cl: xbb, ucl: xbb + A2 * rb, lcl: xbb - A2 * rb };
    const R = { y: r, cl: rb, ucl: D4 * rb, lcl: D3 * rb };
    X.flags = westernElectric(xb, xbb, A2 * rb / 3);
    R.flags = beyond(r, R.lcl, R.ucl);
    return { kind: 'xbar', n, k: groups.length, used: groups.flat(), A2, D3, D4, d2, X, R, sigmaWithin: rb / d2 };
  }
  // Individuals and moving range (n = 1), moving range of 2: d2 = 1.128, D4 = 3.267
  function imr(data) {
    const mr = data.slice(1).map((x, i) => Math.abs(x - data[i]));
    const xb = mean(data), mrb = mean(mr), s = mrb / 1.128;
    const I = { y: data, cl: xb, ucl: xb + 3 * s, lcl: xb - 3 * s };
    const M = { y: mr, cl: mrb, ucl: 3.267 * mrb, lcl: 0, offset: 1 };
    I.flags = westernElectric(data, xb, s);
    M.flags = beyond(mr, 0, M.ucl);
    return { kind: 'imr', n: 1, k: data.length, used: data, d2: 1.128, X: I, R: M, sigmaWithin: s };
  }
  // p chart: proportion defective with per-sample limits
  function pChart(defective, inspected) {
    const p = defective.map((d, i) => d / inspected[i]);
    const pb = sum(defective) / sum(inspected);
    const se = inspected.map(n => Math.sqrt(pb * (1 - pb) / n));
    const P = { y: p, cl: pb, ucl: se.map(s => Math.min(1, pb + 3 * s)), lcl: se.map(s => Math.max(0, pb - 3 * s)) };
    P.flags = beyond(p, P.lcl, P.ucl);
    return { kind: 'p', k: p.length, P, pbar: pb };
  }

  // standard normal cumulative distribution, from the complementary error function
  // (Numerical Recipes erfcc, fractional error below 1.2e-7 everywhere, so small tails stay accurate)
  const erfc = z => {
    const a = Math.abs(z), t = 1 / (1 + 0.5 * a);
    const r = t * Math.exp(-a * a - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return z >= 0 ? r : 2 - r;
  };
  const Phi = x => 0.5 * erfc(-x / Math.SQRT2);
  // Capability. Cp, Cpk use within-subgroup sigma; Pp, Ppk use overall sample standard deviation.
  // target defaults to the middle of the specification when both limits are given.
  function capability(data, sigmaWithin, lsl, usl, target) {
    const m = mean(data), so = sd(data);
    const has = v => v !== null && v !== undefined && Number.isFinite(v);
    const both = has(lsl) && has(usl);
    const T = has(target) ? target : both ? (lsl + usl) / 2 : null;
    const c = { mean: m, sigmaWithin, sigmaOverall: so, n: data.length, target: T, targetGiven: has(target) };
    c.Cp = both ? (usl - lsl) / (6 * sigmaWithin) : null;
    c.Pp = both ? (usl - lsl) / (6 * so) : null;
    const k = s => Math.min(has(usl) ? (usl - m) / (3 * s) : Infinity, has(lsl) ? (m - lsl) / (3 * s) : Infinity);
    c.Cpk = has(lsl) || has(usl) ? k(sigmaWithin) : null;
    c.Ppk = has(lsl) || has(usl) ? k(so) : null;
    // Taguchi index: penalises distance from target as well as spread (overall sigma)
    c.tau = T === null ? null : Math.sqrt(so * so + (m - T) ** 2);
    c.Cpm = both && T !== null ? (usl - lsl) / (6 * c.tau) : null;
    // z distances from the mean to each limit, in units of each sigma
    c.zL = has(lsl) ? { w: (m - lsl) / sigmaWithin, o: (m - lsl) / so } : null;
    c.zU = has(usl) ? { w: (usl - m) / sigmaWithin, o: (usl - m) / so } : null;
    // expected parts per million outside specification under a normal model, for each sigma
    const tail = s => ({ below: has(lsl) ? 1e6 * Phi((lsl - m) / s) : 0, above: has(usl) ? 1e6 * (1 - Phi((usl - m) / s)) : 0 });
    c.ppmW = tail(sigmaWithin); c.ppmO = tail(so);
    c.ppmW.total = c.ppmW.below + c.ppmW.above; c.ppmO.total = c.ppmO.below + c.ppmO.above;
    c.ppm = (has(lsl) || has(usl)) ? c.ppmO.total : null;
    c.observedBelow = has(lsl) ? data.filter(x => x < lsl).length : 0;
    c.observedAbove = has(usl) ? data.filter(x => x > usl).length : 0;
    c.observedOut = c.observedBelow + c.observedAbove;
    return c;
  }
  function histogram(data, bins) {
    const lo = Math.min(...data), hi = Math.max(...data);
    const b = bins || Math.max(5, Math.min(20, Math.ceil(Math.sqrt(data.length))));
    const w = (hi - lo) / b || 1, counts = Array(b).fill(0);
    data.forEach(x => counts[Math.min(b - 1, Math.floor((x - lo) / w))]++);
    return { lo, hi, w, counts };
  }
  return { K, mean, sd, parseCSV, numericColumns, column, westernElectric, beyond, xbarR, xbarRGroups, groupByLabel, imr, pChart, capability, histogram, Phi, erfc };
})();
if (typeof module !== 'undefined') module.exports = SPC;
