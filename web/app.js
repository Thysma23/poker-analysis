/* global PokerStats, PokerReport */
(function () {
  'use strict';

  const HANDS = window.HANDS || [];
  const META = window.META || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = v => (v == null || isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1));
  const f2 = v => (v == null || isNaN(v) ? '–' : (Math.round(v * 100) / 100).toFixed(2));
  const sgn = (v, f) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + (f || f1)(Math.abs(v)));
  const cls = v => (v > 0.0001 ? 'good' : v < -0.0001 ? 'bad' : '');
  const pctTxt = v => (v == null ? '–' : f1(v) + ' %');
  const eur = v => (v == null ? '–' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace('.', ',') + ' €');

  const FMT_LABELS = { Cash: 'Cash Game', Spin: 'Spin & Rush', SKO: 'SKO', KO: 'KO (PKO)', MTT: 'MTT classique' };
  const TABLE_LABELS = { HU: 'Heads-up', '3': '3 joueurs', '4-6': '4–6 joueurs', '7+': '7+ joueurs' };
  const POS_ORDER = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const STACK_ORDER = ['<10bb', '10-20bb', '20-40bb', '40-80bb', '80bb+'];
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const monthLabel = m => MONTHS[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);

  // ---------------------------------------------------------------- filters
  // Game-level filters also apply to the tournament table; hand-level ones don't.
  const FILTERS = [
    { key: 'fmt', label: 'Format', game: true, get: h => h.fmt, label2: v => FMT_LABELS[v] || v },
    { key: 'name', label: 'Jeu / tournoi', game: true, get: h => h.name },
    { key: 'bi', label: 'Buy-in', game: true, get: h => (h.fmt === 'Cash' ? 'Cash' : h.bi.toFixed(2) + ' €'), sort: (a, b) => (a === 'Cash' ? -1 : b === 'Cash' ? 1 : parseFloat(a) - parseFloat(b)) },
    { key: 'month', label: 'Mois', game: true, get: h => h.t.slice(0, 7), label2: monthLabel },
    { key: 'table', label: 'Joueurs', game: false, get: h => PokerStats.tableBucket(h.np), order: ['HU', '3', '4-6', '7+'], label2: v => TABLE_LABELS[v] },
    { key: 'pos', label: 'Position', game: false, get: h => h.pos, order: POS_ORDER },
    { key: 'stack', label: 'Tapis effectif', game: false, get: h => PokerStats.stackBucket(h), order: STACK_ORDER },
  ];
  const state = { sel: {}, from: '', to: '', tab: 'overview', metric: 'mastery', cell: null, page: 0, sort: 'date', q: '' };
  FILTERS.forEach(f => { state.sel[f.key] = new Set(); });

  function readHash() {
    try {
      const p = new URLSearchParams(location.hash.slice(1));
      FILTERS.forEach(f => { const v = p.get(f.key); if (v) state.sel[f.key] = new Set(v.split('|')); });
      state.from = p.get('from') || ''; state.to = p.get('to') || '';
      if (p.get('tab')) state.tab = p.get('tab');
    } catch (e) { /* ignore malformed hash */ }
  }
  function writeHash() {
    const p = new URLSearchParams();
    FILTERS.forEach(f => { if (state.sel[f.key].size) p.set(f.key, [...state.sel[f.key]].join('|')); });
    if (state.from) p.set('from', state.from);
    if (state.to) p.set('to', state.to);
    if (state.tab !== 'overview') p.set('tab', state.tab);
    history.replaceState(null, '', '#' + p.toString());
  }

  function match(h, gameOnly, except) {
    for (const f of FILTERS) {
      if (gameOnly && !f.game) continue;
      if (f.key === except) continue;
      const s = state.sel[f.key];
      if (s.size && !s.has(f.get(h))) return false;
    }
    const d = h.t.slice(0, 10);
    if (state.from && d < state.from) return false;
    if (state.to && d > state.to) return false;
    return true;
  }

  function filterText() {
    const parts = [];
    FILTERS.forEach(f => {
      const s = state.sel[f.key];
      if (s.size) parts.push(f.label + ' = ' + [...s].map(v => (f.label2 ? f.label2(v) : v)).join(' + '));
    });
    if (state.from || state.to) parts.push('Dates ' + (state.from || '…') + ' → ' + (state.to || '…'));
    return parts.join(' ; ');
  }

  function renderFilters() {
    const box = $('#filters');
    box.innerHTML = '';
    FILTERS.forEach(f => {
      // counts reflect every other active filter, so chips show what you'd get
      const counts = new Map();
      const all = new Set();
      for (const h of HANDS) {
        const v = f.get(h);
        all.add(v);
        if (match(h, false, f.key)) counts.set(v, (counts.get(v) || 0) + 1);
      }
      let values = [...all];
      if (f.order) values.sort((a, b) => f.order.indexOf(a) - f.order.indexOf(b));
      else if (f.sort) values.sort(f.sort);
      else values.sort();
      const g = document.createElement('div');
      g.className = 'fgroup';
      g.innerHTML = '<span class="flabel">' + esc(f.label) + '</span><div class="chips"></div>';
      const chips = g.querySelector('.chips');
      values.forEach(v => {
        const b = document.createElement('button');
        const on = state.sel[f.key].has(v);
        const c = counts.get(v) || 0;
        b.className = 'chip' + (on ? ' on' : '') + (!on && c === 0 ? ' dim' : '');
        b.setAttribute('aria-pressed', on);
        b.innerHTML = esc(f.label2 ? f.label2(v) : v) + '<span class="cnt">' + c + '</span>';
        b.onclick = () => {
          const s = state.sel[f.key];
          if (s.has(v)) s.delete(v); else s.add(v);
          state.cell = null; state.page = 0;
          update();
        };
        chips.appendChild(b);
      });
      box.appendChild(g);
    });
    const d = document.createElement('div');
    d.className = 'fgroup';
    const min = HANDS.length ? HANDS[0].t.slice(0, 10) : '', max = HANDS.length ? HANDS[HANDS.length - 1].t.slice(0, 10) : '';
    d.innerHTML = '<span class="flabel">Période</span><div class="dates">du <input type="date" id="f-from" min="' + min + '" max="' + max + '" value="' + state.from + '"> au <input type="date" id="f-to" min="' + min + '" max="' + max + '" value="' + state.to + '"></div>';
    box.appendChild(d);
    $('#f-from').onchange = e => { state.from = e.target.value; update(); };
    $('#f-to').onchange = e => { state.to = e.target.value; update(); };
  }

  // ---------------------------------------------------------------- helpers
  function cardsHtml(s) {
    if (!s) return '';
    let out = '<span class="pc">';
    for (let i = 0; i < s.length; i += 2) {
      const suit = s[i + 1];
      out += '<span class="' + suit + '">' + s[i].replace('T', '10') + { s: '♠', h: '♥', d: '♦', c: '♣' }[suit] + '</span>';
    }
    return out + '</span>';
  }
  function tile(k, v, s, c) {
    return '<div class="tile"><div class="k">' + k + '</div><div class="v ' + (c || '') + '">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  }
  function tooltip(html, ev) {
    const t = $('#tooltip');
    if (!html) { t.style.display = 'none'; return; }
    t.innerHTML = html;
    t.style.display = 'block';
    const r = t.getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = Math.max(8, y) + 'px';
  }
  const ttRow = (k, v) => '<div class="tt-r"><span>' + k + '</span><span>' + v + '</span></div>';
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 1800);
  }
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function hexToRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  function mix(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    return 'rgb(' + A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',') + ')';
  }
  function lum(rgbStr) {
    const m = rgbStr.match(/\d+/g).map(Number);
    return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
  }

  // ---------------------------------------------------------------- render
  let agg = null, filtered = [], gameFiltered = [];

  function update() {
    filtered = HANDS.filter(h => match(h, false));
    gameFiltered = HANDS.filter(h => match(h, true));
    agg = PokerStats.aggregate(filtered, gameFiltered);
    writeHash();
    renderFilters();
    const ft = filterText();
    $('#filter-summary').textContent = filtered.length + ' mains sélectionnées sur ' + HANDS.length + (ft ? ' — ' + ft : '');
    renderTab();
  }

  function renderTab() {
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + state.tab));
    const el = $('#tab-' + state.tab);
    if (!filtered.length) { el.innerHTML = '<div class="panel empty-state">Aucune main ne correspond à ces filtres.</div>'; return; }
    ({ overview, grid, luck, tourn, segments, hands })[state.tab](el);
  }

  function rangeBar(v, ref, isRatio) {
    if (v == null || !ref) return '';
    const max = isRatio ? Math.max(5, ref[1] * 1.6, v) : 100;
    const p = x => Math.max(0, Math.min(100, x / max * 100));
    const out = v < ref[0] || v > ref[1];
    return '<div class="range" title="Repère ' + ref[0] + '–' + ref[1] + '"><div class="track"></div><div class="band" style="left:' + p(ref[0]) + '%;width:' + (p(ref[1]) - p(ref[0])) + '%"></div><div class="mark' + (out ? ' out' : '') + '" style="left:' + p(v) + '%"></div></div>';
  }

  function overview(el) {
    const r = agg.results, st = agg.stats, pr = agg.profile, lk = agg.luck;
    let h = '<div class="cards">';
    h += tile('Mains', r.n.toLocaleString('fr-FR'), (agg.period[0] || '').slice(0, 10) + ' → ' + (agg.period[1] || '').slice(0, 10));
    h += tile('Résultat', sgn(r.net) + ' bb', 'EV all-in : ' + sgn(r.ev) + ' bb', cls(r.net));
    h += tile('Winrate', sgn(r.bb100) + ' bb/100', 'EV : ' + sgn(r.ev100) + ' bb/100', cls(r.bb100));
    if (r.cashHands) h += tile('Cash game', eur(r.cashNet), r.cashHands + ' mains', cls(r.cashNet));
    const T = agg.tournaments.total;
    if (T.count) h += tile('Tournois / Spins', eur(T.profit), T.count + ' parties · ROI ' + (T.roi == null ? '–' : f1(T.roi) + ' %'), cls(T.profit));
    h += tile('Indice de chance', lk.score + '/100', lk.verdict);
    h += '</div>';

    h += '<div class="row">';
    h += '<div class="panel profile"><h2>Ton profil</h2><div class="label">' + esc(pr.label) + '</div><p class="ink2">' + esc(pr.desc) + '</p>';
    h += '<div class="tags">' + pr.tags.map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>';
    h += '<p class="note">VPIP ' + f1(st.vpip.v) + ' · PFR ' + f1(st.pfr.v) + ' · 3-bet ' + f1(st.threeBet.v) + ' · AF ' + f2(st.af.v) + ' · WTSD ' + f1(st.wtsd.v) + '. Repères pondérés selon la taille des tables jouées (' + Object.entries(agg.refs.mix).map(([k, v]) => (TABLE_LABELS[k] || k) + ' : ' + v).join(', ') + ').</p></div>';
    h += '<div class="panel"><h2>Fuites détectées</h2>';
    if (!agg.leaks.length) h += '<p class="muted">Aucune stat hors des repères avec un échantillon suffisant.</p>';
    agg.leaks.forEach(l => {
      h += '<div class="leak"><span class="sev' + (l.severity > 0.5 ? ' hi' : '') + '"></span><b>' + esc(l.label) + ' ' + f1(l.value) + '</b> <span class="muted">(repère ' + l.ref[0] + '–' + l.ref[1] + ', n=' + l.n + ', ' + l.direction + ')</span><div class="ink2">' + esc(l.advice) + '</div></div>';
    });
    h += '</div></div>';

    h += '<div class="panel" style="margin-top:16px"><h2>Courbe de gains (bb cumulés)</h2><div class="key"><span><i style="background:var(--series-1)"></i>Réel</span><span><i class="dash"></i>EV all-in (sans la chance)</span></div><div class="chart" id="chart-tl"></div></div>';

    h += '<div class="panel"><h2>Toutes les statistiques</h2><div class="tbl-wrap"><table><thead><tr><th>Stat</th><th class="num">Valeur</th><th class="num">Occasions</th><th>Repère reg gagnant</th><th></th><th>Définition</th></tr></thead><tbody>';
    Object.values(st).forEach(s => {
      const ref = agg.refs[s.key];
      h += '<tr><td><b>' + esc(s.label) + '</b></td><td class="num">' + (s.ratio ? f2(s.v) : pctTxt(s.v)) + '</td><td class="num">' + s.n + '</td><td class="num">' + (ref ? ref[0] + '–' + ref[1] : '') + '</td><td>' + rangeBar(s.v, ref, s.ratio) + '</td><td class="desc">' + esc(s.desc) + '</td></tr>';
    });
    h += '</tbody></table></div><p class="note">Les repères sont indicatifs (régulier gagnant aux micro-limites) et pondérés selon ta répartition HU / 3-max / 6-max / full ring.</p></div>';
    el.innerHTML = h;
    lineChart($('#chart-tl'), agg.timeline);
  }

  function lineChart(box, pts) {
    if (!pts.length) return;
    const W = Math.max(320, box.clientWidth || 800), H = 260, L = 48, R = 12, T = 10, B = 26;
    const xs = pts.map(p => p[0]);
    const ys = pts.flatMap(p => [p[1], p[2]]).concat([0]);
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad;
    const xMax = Math.max(...xs);
    const X = x => L + (x / xMax) * (W - L - R);
    const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
    const step = niceStep((y1 - y0) / 5);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gains cumulés réels et EV en big blinds">';
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) {
      s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>';
    }
    s += '<line class="ax" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    const xStep = niceStep(xMax / 6);
    for (let v = 0; v <= xMax; v += xStep) s += '<text x="' + X(v) + '" y="' + (H - 8) + '" text-anchor="middle">' + v + '</text>';
    const path = i => 'M' + pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[i]).toFixed(1)).join('L');
    s += '<path class="l2" d="' + path(2) + '"/><path class="l1" d="' + path(1) + '"/>';
    s += '<line class="cross" id="tl-cross" y1="' + T + '" y2="' + (H - B) + '" style="display:none"/>';
    s += '<circle id="tl-d1" r="4" fill="var(--series-1)" stroke="var(--surface)" stroke-width="2" style="display:none"/><circle id="tl-d2" r="4" fill="var(--series-2)" stroke="var(--surface)" stroke-width="2" style="display:none"/>';
    s += '<rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '" fill="transparent" id="tl-hit"/></svg>';
    box.innerHTML = s;
    const svg = box.querySelector('svg'), hit = box.querySelector('#tl-hit');
    const cross = box.querySelector('#tl-cross'), d1 = box.querySelector('#tl-d1'), d2 = box.querySelector('#tl-d2');
    hit.addEventListener('mousemove', ev => {
      const rect = svg.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * W / rect.width;
      const n = (x - L) / (W - L - R) * xMax;
      let best = pts[0];
      for (const p of pts) if (Math.abs(p[0] - n) < Math.abs(best[0] - n)) best = p;
      [cross, d1, d2].forEach(e => { e.style.display = ''; });
      cross.setAttribute('x1', X(best[0])); cross.setAttribute('x2', X(best[0]));
      d1.setAttribute('cx', X(best[0])); d1.setAttribute('cy', Y(best[1]));
      d2.setAttribute('cx', X(best[0])); d2.setAttribute('cy', Y(best[2]));
      tooltip('<div class="tt-h">Main n°' + best[0] + '</div>' + ttRow('Date', best[3].slice(0, 10)) + ttRow('Réel', sgn(best[1]) + ' bb') + ttRow('EV all-in', sgn(best[2]) + ' bb') + ttRow('Chance', sgn(best[1] - best[2]) + ' bb'), ev);
    });
    hit.addEventListener('mouseleave', () => { [cross, d1, d2].forEach(e => { e.style.display = 'none'; }); tooltip(null); });
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
    const n = raw / p;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
  }

  // ------------------------------------------------------------ hand grid
  const METRICS = {
    mastery: { label: 'Maîtrise', kind: 'div', center: 50, val: c => c.mastery, fmt: v => v, help: 'Score 0–100 : 50 = neutre. Basé sur ton gain ajusté de la chance (EV all-in) par main reçue, lissé sur les petits échantillons (comme si tu avais 8 mains de plus à 0 bb) : ±8 bb/main ≈ 12 ou 88.' },
    ev: { label: 'EV bb/main', kind: 'div', center: 0, val: c => c.evPerHand, fmt: v => sgn(v), help: 'Gain moyen par main reçue, ajusté de la chance aux all-in.' },
    net: { label: 'Net bb/main', kind: 'div', center: 0, val: c => c.bbPerHand, fmt: v => sgn(v), help: 'Gain réel moyen par main reçue.' },
    total: { label: 'Net total bb', kind: 'div', center: 0, val: c => c.net, fmt: v => sgn(v, x => Math.round(x)), help: 'Gain réel cumulé sur cette main.' },
    vpip: { label: 'VPIP %', kind: 'seq', val: c => c.vpipPct, fmt: v => Math.round(v), help: 'Part des fois où tu joues cette main (call ou relance).' },
    pfr: { label: 'PFR %', kind: 'seq', val: c => c.pfrPct, fmt: v => Math.round(v), help: 'Part des fois où tu relances cette main.' },
    win: { label: '% gagné', kind: 'seq', val: c => c.winPct, fmt: v => Math.round(v), help: 'Quand tu joues la main, part des coups gagnés.' },
    n: { label: 'Fréquence', kind: 'seq', val: c => c.n, fmt: v => v, help: 'Nombre de fois où tu as reçu la main.' },
  };

  function grid(el) {
    const m = METRICS[state.metric];
    const cells = agg.grid;
    let h = '<div class="panel"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><h2 style="margin:0">Grille des mains</h2><div class="seg" id="metric">';
    Object.entries(METRICS).forEach(([k, v]) => { h += '<button data-m="' + k + '" class="' + (k === state.metric ? 'on' : '') + '">' + v.label + '</button>'; });
    h += '</div></div><div class="grid-wrap"><div><div class="hgrid" id="hgrid"></div><div class="legend" id="legend"></div><p class="note">' + esc(m.help) + ' Haut-droite : suitées, bas-gauche : offsuit. Clique une case pour voir les mains.</p></div><div class="side" id="cell-detail"></div></div></div>';
    el.innerHTML = h;
    el.querySelectorAll('#metric button').forEach(b => { b.onclick = () => { state.metric = b.dataset.m; grid(el); }; });

    const vals = Object.values(cells).filter(c => c.n > 0).map(m.val).filter(v => v != null);
    const pos = cssVar('--pos'), neg = cssVar('--neg'), neu = cssVar('--neutral');
    let colorOf, legend;
    if (m.kind === 'div') {
      const dev = vals.map(v => Math.abs(v - m.center)).sort((a, b) => a - b);
      const span = m.center === 50 ? 50 : (dev[Math.floor(dev.length * 0.9)] || 1);
      colorOf = v => { const t = Math.max(-1, Math.min(1, (v - m.center) / span)); return t >= 0 ? mix(neu, pos, t) : mix(neu, neg, -t); };
      legend = '<span>' + (m.center === 50 ? '0' : sgn(-span)) + '</span><span class="ramp" style="background:linear-gradient(90deg,' + neg + ',' + neu + ',' + pos + ')"></span><span>' + (m.center === 50 ? '100' : sgn(span)) + '</span>';
    } else {
      const max = Math.max(...vals, 1);
      colorOf = v => mix(neu, pos, Math.min(1, v / max));
      legend = '<span>0</span><span class="ramp" style="background:linear-gradient(90deg,' + neu + ',' + pos + ')"></span><span>' + m.fmt(max) + '</span>';
    }
    $('#legend').innerHTML = legend + '<span class="muted">· case grise = jamais reçue</span>';
    const R = PokerStats.RANKS;
    const g = $('#hgrid');
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      const k = i === j ? R[i] + R[j] : R[Math.min(i, j)] + R[Math.max(i, j)] + (i < j ? 's' : 'o');
      const c = cells[k];
      const b = document.createElement('button');
      const v = c.n ? m.val(c) : null;
      b.className = 'hcell' + (c.n ? '' : ' empty') + (state.cell === k ? ' sel' : '');
      if (c.n && v != null) {
        const bg = colorOf(v);
        b.style.background = bg;
        b.style.color = lum(bg) > 0.55 ? '#0b0b0b' : '#ffffff';
      }
      b.innerHTML = k + (c.n && v != null ? '<small>' + m.fmt(v) + '</small>' : '');
      b.setAttribute('aria-label', k + (c.n ? ', ' + m.label + ' ' + m.fmt(v) : ', jamais reçue'));
      b.onmousemove = ev => tooltip('<div class="tt-h">' + k + '</div>' + (c.n ? ttRow('Reçue', c.n + ' fois') + ttRow('VPIP / PFR', f1(c.vpipPct) + ' / ' + f1(c.pfrPct) + ' %') + ttRow('Net', sgn(c.net) + ' bb') + ttRow('EV all-in', sgn(c.ev) + ' bb') + ttRow('% gagné (jouée)', c.vpip ? f1(c.winPct) + ' %' : '–') + ttRow('Maîtrise', c.mastery + '/100') : '<span class="muted">Jamais reçue avec ces filtres</span>'), ev);
      b.onmouseleave = () => tooltip(null);
      b.onclick = () => { if (!c.n) return; state.cell = state.cell === k ? null : k; grid(el); };
      g.appendChild(b);
    }
    renderCellDetail();
  }

  function renderCellDetail() {
    const box = $('#cell-detail');
    if (!state.cell) {
      const cells = Object.values(agg.grid).filter(c => c.n >= 3).sort((a, b) => b.ev - a.ev);
      const row = c => '<tr><td><b>' + c.hc + '</b></td><td class="num">' + c.n + '</td><td class="num ' + cls(c.ev) + '">' + sgn(c.ev) + '</td><td class="num">' + c.mastery + '</td></tr>';
      const head = '<thead><tr><th>Main</th><th class="num">Reçue</th><th class="num">EV bb</th><th class="num">Maîtrise</th></tr></thead>';
      box.innerHTML = '<h3>Mains les plus rentables</h3><table>' + head + '<tbody>' + cells.slice(0, 8).map(row).join('') + '</tbody></table><h3 style="margin-top:16px">Mains les plus coûteuses</h3><table>' + head + '<tbody>' + cells.slice(-8).reverse().map(row).join('') + '</tbody></table><p class="note">Minimum 3 occurrences.</p>';
      return;
    }
    const c = agg.grid[state.cell];
    const list = filtered.filter(h => h.hc === state.cell).sort((a, b) => (a.t < b.t ? 1 : -1));
    let h = '<h3>' + state.cell + ' — ' + c.n + ' mains, ' + sgn(c.net) + ' bb (EV ' + sgn(c.ev) + ')</h3><div class="tbl-wrap" style="max-height:560px;overflow:auto"><table><thead><tr><th>Date</th><th>Pos</th><th>Cartes</th><th class="num">Net bb</th><th>Action</th></tr></thead><tbody>';
    list.slice(0, 200).forEach(x => {
      h += '<tr><td class="num">' + x.t.slice(0, 10) + '</td><td>' + x.pos + '</td><td>' + cardsHtml(x.c) + '</td><td class="num ' + cls(x.net) + '">' + sgn(x.net) + '</td><td class="line">' + esc(x.line) + '</td></tr>';
    });
    box.innerHTML = h + '</tbody></table></div>';
  }

  // ------------------------------------------------------------ luck
  function luck(el) {
    const lk = agg.luck;
    let h = '<div class="panel"><h2>Indice de chance</h2><div class="gauge"><div><div class="big">' + lk.score + '<span class="muted" style="font-size:20px">/100</span></div><div class="ink2"><b>' + lk.verdict + '</b> · z = ' + f2(lk.z) + '</div></div>';
    h += '<div style="flex:1;min-width:240px"><div class="meter"><div class="needle" style="left:' + lk.score + '%"></div></div><div class="meter-scale"><span>0 · malchanceux</span><span>50 · normal</span><span>100 · chanceux</span></div>';
    h += '<p class="note">Le score combine tes résultats aux all-in (60 %), la fréquence à laquelle tu touches ton jeu au flop/turn/river (30 %) et les mains premium reçues (10 %), chacun comparé aux probabilités exactes. 50 = exactement la chance attendue ; ' + lk.score + ' signifie que ' + (lk.score >= 50 ? lk.score : 100 - lk.score) + ' % des joueurs auraient été ' + (lk.score >= 50 ? 'moins' : 'plus') + ' chanceux sur le même échantillon.</p></div></div></div>';
    h += '<div class="panel"><h2>Détail</h2><div class="tbl-wrap"><table><thead><tr><th>Composante</th><th class="num">Occasions</th><th class="num">Attendu</th><th class="num">Réel</th><th class="num">Indice</th><th></th><th class="num">z-score</th></tr></thead><tbody>';
    const row = (p, z) => {
      const idx = p.index;
      const w = idx == null ? 0 : Math.min(100, Math.abs(idx - 100));
      const bar = idx == null ? '' : '<span class="bar" style="width:' + w + 'px;background:' + (idx >= 100 ? 'var(--pos)' : 'var(--neg)') + '"></span>';
      return '<tr><td>' + esc(p.label) + '</td><td class="num">' + p.n + '</td><td class="num">' + f1(p.expected) + '</td><td class="num">' + f1(p.actual) + '</td><td class="num"><b>' + f1(idx) + '</b></td><td>' + bar + '</td><td class="num">' + (z ? f2(p.z) : '') + '</td></tr>';
    };
    Object.values(lk.parts).forEach(p => { h += row(p, true); });
    Object.values(lk.extra).forEach(p => { h += row(p, false); });
    h += '</tbody></table></div><p class="note">Indice 100 = conforme aux probabilités ; 120 = 20 % de réussite en plus que prévu. Écart réel − EV sur les all-in : <b class="' + cls(lk.parts.allin.evDiffBB) + '">' + sgn(lk.parts.allin.evDiffBB) + ' bb</b>. « Attendu » des all-in = somme de tes équités au moment du tapis (calcul exact flop/turn, Monte-Carlo 20 000 tirages préflop, side pots inclus).</p></div>';

    const ai = filtered.filter(x => x.ai).sort((a, b) => (a.t < b.t ? 1 : -1));
    h += '<div class="panel"><h2>Tes all-in (' + ai.length + ')</h2><div class="tbl-wrap" style="max-height:520px;overflow:auto"><table><thead><tr><th>Date</th><th>Format</th><th>Cartes</th><th>Board</th><th class="num">Équité</th><th class="num">Net bb</th><th class="num">EV bb</th><th class="num">Chance bb</th><th>Action</th></tr></thead><tbody>';
    ai.forEach(x => {
      h += '<tr><td class="num">' + x.t.slice(0, 10) + '</td><td>' + x.fmt + '</td><td>' + cardsHtml(x.c) + '</td><td>' + cardsHtml(x.b) + '</td><td class="num">' + Math.round(x.aiEq * 100) + ' %</td><td class="num ' + cls(x.net) + '">' + sgn(x.net) + '</td><td class="num">' + sgn(x.ev) + '</td><td class="num ' + cls(x.net - x.ev) + '">' + sgn(x.net - x.ev) + '</td><td class="line">' + esc(x.line) + '</td></tr>';
    });
    el.innerHTML = h + '</tbody></table></div></div>';
  }

  // ------------------------------------------------------------ tournaments
  function tourn(el) {
    const T = agg.tournaments;
    if (!T.list.length) { el.innerHTML = '<div class="panel empty-state">Aucun tournoi ni Spin dans la sélection.</div>'; return; }
    let h = '<div class="panel"><h2>Résultats par format</h2><div class="tbl-wrap"><table><thead><tr><th>Format</th><th class="num">Parties</th><th class="num">Résultat connu</th><th class="num">Buy-ins</th><th class="num">Gains</th><th class="num">Bounties</th><th class="num">Profit</th><th class="num">ROI</th><th class="num">ITM</th><th class="num">1re place</th><th class="num">Place moy.</th></tr></thead><tbody>';
    T.summary.concat([T.total]).forEach(g => {
      h += '<tr' + (g.fmt === 'Total' ? ' style="font-weight:600"' : '') + '><td>' + esc(FMT_LABELS[g.fmt] || g.fmt) + '</td><td class="num">' + g.count + '</td><td class="num">' + g.known + '</td><td class="num">' + eur(g.buyins) + '</td><td class="num">' + eur(g.prizes) + '</td><td class="num">' + eur(g.bounties) + '</td><td class="num ' + cls(g.profit) + '">' + eur(g.profit) + '</td><td class="num ' + cls(g.roi) + '">' + (g.roi == null ? '–' : sgn(g.roi) + ' %') + '</td><td class="num">' + pctTxt(g.itmPct) + '</td><td class="num">' + pctTxt(g.winPct) + '</td><td class="num">' + f1(g.avgFin) + '</td></tr>';
    });
    h += '</tbody></table></div><p class="note">ROI calculé sur les parties dont ta place finale figure dans l\'historique (« résultat connu »). Les bounties KO/SKO sont ajoutés aux gains.' + (Object.keys(T.multipliers).length ? ' Multiplicateurs Spin rencontrés : ' + Object.entries(T.multipliers).sort((a, b) => parseFloat(a[0].slice(1)) - parseFloat(b[0].slice(1))).map(([k, v]) => k + ' (' + v + ')').join(', ') + '.' : '') + '</p></div>';
    h += '<div class="panel"><h2>Toutes les parties (' + T.list.length + ')</h2><div class="tbl-wrap" style="max-height:640px;overflow:auto"><table><thead><tr><th>Date</th><th>Format</th><th>Jeu</th><th class="num">Buy-in</th><th class="num">Mult.</th><th class="num">Mains</th><th class="num">Place</th><th class="num">Gain</th><th class="num">Bounties</th><th class="num">Profit</th></tr></thead><tbody>';
    T.list.forEach(t => {
      const profit = t.fin != null ? t.prz + t.bty - t.bi : null;
      h += '<tr><td class="num">' + t.start.slice(0, 16).replace('T', ' ') + '</td><td>' + esc(FMT_LABELS[t.fmt] || t.fmt) + '</td><td>' + esc(t.name) + '</td><td class="num">' + eur(t.bi) + '</td><td class="num">' + (t.mult ? 'x' + t.mult : '') + '</td><td class="num">' + t.hands + '</td><td class="num">' + (t.fin != null ? t.fin : '<span class="muted">?</span>') + '</td><td class="num">' + (t.prz ? eur(t.prz) : '') + '</td><td class="num">' + (t.bty ? eur(t.bty) : '') + '</td><td class="num ' + cls(profit) + '">' + (profit == null ? '–' : eur(profit)) + '</td></tr>';
    });
    el.innerHTML = h + '</tbody></table></div></div>';
  }

  // ------------------------------------------------------------ segments
  function segTable(title, rows, labelFn) {
    const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.bb100)));
    let h = '<div class="panel"><h2>' + title + '</h2><div class="tbl-wrap"><table><thead><tr><th>Groupe</th><th class="num">Mains</th><th class="num">VPIP</th><th class="num">PFR</th><th class="num">Net bb</th><th class="num">EV bb</th><th class="num">bb/100</th><th style="width:130px"></th></tr></thead><tbody>';
    rows.forEach(r => {
      const w = Math.round(Math.abs(r.bb100) / maxAbs * 60);
      const bar = '<div style="display:flex;width:124px"><div style="width:62px;display:flex;justify-content:flex-end">' + (r.bb100 < 0 ? '<span class="bar" style="width:' + w + 'px;background:var(--neg)"></span>' : '') + '</div><div style="width:2px;background:var(--axis);height:12px"></div><div style="width:62px">' + (r.bb100 > 0 ? '<span class="bar" style="width:' + w + 'px;background:var(--pos)"></span>' : '') + '</div></div>';
      h += '<tr><td>' + esc(labelFn ? labelFn(r.key) : r.key) + '</td><td class="num">' + r.n + '</td><td class="num">' + pctTxt(r.vpip) + '</td><td class="num">' + pctTxt(r.pfr) + '</td><td class="num ' + cls(r.net) + '">' + sgn(r.net) + '</td><td class="num">' + sgn(r.ev) + '</td><td class="num ' + cls(r.bb100) + '">' + sgn(r.bb100) + '</td><td>' + bar + '</td></tr>';
    });
    return h + '</tbody></table></div></div>';
  }
  function segments(el) {
    el.innerHTML = '<div class="row">' + segTable('Par position', agg.byPos) + segTable('Par format', agg.byFmt, v => FMT_LABELS[v] || v) + '</div><div class="row" style="margin-top:16px">' +
      segTable('Par nombre de joueurs', agg.byTable, v => TABLE_LABELS[v] || v) + segTable('Par tapis effectif', agg.byStack) + '</div><div class="row" style="margin-top:16px">' +
      segTable('Par mois', agg.byMonth, monthLabel) + segTable('Par jeu / tournoi', agg.byGame) + '</div>';
  }

  // ------------------------------------------------------------ hand list
  function hands(el) {
    const q = state.q.trim().toUpperCase().replace(/\s+/g, '');
    let list = filtered.filter(h => !q || q.split(',').some(t => t && (h.hc.toUpperCase() === t || h.c.toUpperCase().includes(t))));
    const sorts = { date: (a, b) => (a.t < b.t ? 1 : -1), loss: (a, b) => a.net - b.net, win: (a, b) => b.net - a.net, luck: (a, b) => (a.net - a.ev) - (b.net - b.ev) };
    list = list.slice().sort(sorts[state.sort]);
    const per = 100, pages = Math.max(1, Math.ceil(list.length / per));
    state.page = Math.min(state.page, pages - 1);
    let h = '<div class="panel"><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><h2 style="margin:0">Mains jouées (' + list.length + ')</h2>';
    h += '<input class="search" id="q" placeholder="Filtrer : AKs, 77, Ah…" value="' + esc(state.q) + '">';
    h += '<div class="seg" id="sort">' + [['date', 'Récentes'], ['loss', 'Plus grosses pertes'], ['win', 'Plus gros gains'], ['luck', 'Bad beats']].map(([k, l]) => '<button data-s="' + k + '" class="' + (state.sort === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>';
    h += '<div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Format</th><th class="num">Joueurs</th><th>Pos</th><th>Cartes</th><th class="num">Tapis eff.</th><th class="num">Net bb</th><th class="num">EV bb</th><th>Action (bb)</th></tr></thead><tbody>';
    list.slice(state.page * per, state.page * per + per).forEach(x => {
      h += '<tr><td class="num">' + x.t.slice(0, 16).replace('T', ' ') + '</td><td>' + esc(x.name) + '</td><td class="num">' + x.np + '</td><td>' + x.pos + '</td><td>' + cardsHtml(x.c) + '</td><td class="num">' + x.eff + '</td><td class="num ' + cls(x.net) + '">' + sgn(x.net) + '</td><td class="num">' + (x.ai ? sgn(x.ev) : '') + '</td><td class="line">' + esc(x.line) + '</td></tr>';
    });
    h += '</tbody></table></div><div class="pager"><button class="btn small" id="prev"' + (state.page ? '' : ' disabled') + '>←</button><span>Page ' + (state.page + 1) + ' / ' + pages + '</span><button class="btn small" id="next"' + (state.page < pages - 1 ? '' : ' disabled') + '>→</button></div>';
    h += '<p class="note">Notation : F fold, X check, C call, B bet, R raise (montant total), AI all-in, SD abattage. Positions des adversaires à la place de leurs pseudos.</p></div>';
    el.innerHTML = h;
    const qi = $('#q');
    qi.oninput = () => { state.q = qi.value; state.page = 0; hands(el); const n = $('#q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    el.querySelectorAll('#sort button').forEach(b => { b.onclick = () => { state.sort = b.dataset.s; state.page = 0; hands(el); }; });
    $('#prev').onclick = () => { state.page--; hands(el); };
    $('#next').onclick = () => { state.page++; hands(el); };
  }

  // ------------------------------------------------------------ exports
  function reportMd() { return PokerReport.build(agg, filterText()); }
  function slug() {
    const ft = FILTERS.flatMap(f => [...state.sel[f.key]]).join('-').replace(/[^\w.-]+/g, '_').slice(0, 60);
    return 'poker-' + new Date().toISOString().slice(0, 10) + (ft ? '-' + ft : '');
  }
  function csv() {
    const cols = ['id', 't', 'fmt', 'name', 'bi', 'np', 'pos', 'c', 'hc', 'stk', 'eff', 'vpip', 'pfr', 'tb', 'sf', 'cb', 'wtsd', 'wsd', 'net', 'ev', 'netC', 'ai', 'aiEq', 'b', 'line'];
    const q = v => { const s = v == null ? '' : String(v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [cols.join(',')].concat(filtered.map(h => cols.map(c => q(h[c])).join(','))).join('\n');
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    }
  }

  // ------------------------------------------------------------ boot
  function applyTheme(t) {
    if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
  }
  try { applyTheme(localStorage.getItem('theme')); } catch (e) { /* storage unavailable */ }
  $('#btn-theme').onclick = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.hasAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('theme', next); } catch (e) { /* ignore */ }
    renderTab();
  };
  document.querySelectorAll('.tabs button').forEach(b => { b.onclick = () => { state.tab = b.dataset.tab; writeHash(); renderTab(); }; });
  $('#btn-reset').onclick = () => { FILTERS.forEach(f => state.sel[f.key].clear()); state.from = state.to = ''; state.cell = null; update(); };
  $('#btn-copy').onclick = async () => { toast((await copyText(reportMd())) ? 'Rapport copié — colle-le dans ton LLM' : 'Copie impossible, utilise « Rapport .md »'); };
  $('#btn-md').onclick = () => download(slug() + '.md', reportMd(), 'text/markdown;charset=utf-8');
  $('#btn-json').onclick = () => download(slug() + '.json', JSON.stringify({ filters: filterText() || 'aucun', ...agg }, null, 1), 'application/json');
  $('#btn-csv').onclick = () => download(slug() + '.csv', '﻿' + csv(), 'text/csv;charset=utf-8');
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (state.tab === 'overview') renderTab(); }, 200); });

  $('#meta').textContent = HANDS.length + ' mains · ' + (META.files || 0) + ' fichiers · généré le ' + (META.built ? new Date(META.built).toLocaleString('fr-FR') : '?');
  readHash();
  update();
})();
