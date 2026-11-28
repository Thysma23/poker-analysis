// Aggregation of per-hand features. Shared by the browser UI and the Node build
// (UMD: exposes window.PokerStats or module.exports).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PokerStats = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RANKS = 'AKQJT98765432';

  // [key, label, opportunity field, done field, description]
  const RATIO_STATS = [
    ['vpip', 'VPIP', null, 'vpip', 'Mains où tu mets volontairement de l\'argent préflop'],
    ['pfr', 'PFR', null, 'pfr', 'Mains où tu relances préflop'],
    ['rfi', 'Open (RFI)', 'rfiO', 'rfi', 'Ouverture quand tout le monde a passé avant toi'],
    ['steal', 'Vol de blindes', 'stO', 'st', 'Open depuis CO/BTN/SB quand ça passe jusqu\'à toi'],
    ['limp', 'Limp', 'rfiO', 'limp', 'Entrée en limp (call de la BB sans relance)'],
    ['threeBet', '3-Bet', 'tbO', 'tb', '3-bet face à une relance'],
    ['coldCall', 'Cold call', 'tbO', 'cc', 'Call d\'une relance sans avoir investi'],
    ['squeeze', 'Squeeze', 'sqO', 'sq', '3-bet face à relance + caller(s)'],
    ['foldTo3Bet', 'Fold vs 3-Bet', 'f3O', 'f3', 'Couché après avoir ouvert puis subi un 3-bet'],
    ['fourBet', '4-Bet', 'fbO', 'fb', 'Sur-relance face à 2 relances'],
    ['bbFoldSteal', 'BB fold vs vol', 'bsO', 'bsF', 'Couché en BB face à un open CO/BTN/SB'],
    ['bb3Steal', 'BB 3-bet vs vol', 'bsO', 'bs3', '3-bet en BB face à un open CO/BTN/SB'],
    ['blindFold', 'Blindes fold vs open', 'dfO', 'dfF', 'Couché en SB/BB face à une relance'],
    ['cbet', 'C-Bet flop', 'cbO', 'cb', 'Continuation bet au flop en tant qu\'agresseur'],
    ['barrel', 'Double barrel', 'brO', 'br', 'C-bet turn après c-bet flop'],
    ['foldToCbet', 'Fold vs C-Bet', 'fcO', 'fc', 'Couché face au c-bet flop'],
    ['raiseCbet', 'Raise vs C-Bet', 'fcO', 'rcb', 'Relance du c-bet flop'],
    ['wtsd', 'WTSD', 'sfp', 'wtsdp', 'Abattage quand tu as vu le flop (hors all-in préflop)'],
    ['wsd', 'W$SD', 'wtsdp', 'wsdp', 'Abattages gagnés (hors all-in préflop)'],
    ['wtsdAll', 'WTSD (tout compris)', 'sf', 'wtsd', 'Abattage quand tu as vu le flop, all-in préflop inclus'],
    ['wsdAll', 'W$SD (tout compris)', 'wtsd', 'wsd', 'Abattages gagnés, all-in préflop inclus'],
    ['wwsf', 'WWSF', 'sf', 'wwsf', 'Pots gagnés quand tu as vu le flop'],
    ['checkRaise', 'Check-raise', 'sf', 'xr', 'Mains avec check-raise postflop'],
    ['pfAllin', 'All-in préflop', null, 'pfAI', 'Mains où tu pars à tapis préflop'],
  ];

  // Indicative ranges for a solid winning regular, by table size.
  const REFS = {
    HU: { vpip: [65, 85], pfr: [50, 75], rfi: [70, 92], steal: [70, 92], limp: [0, 15], threeBet: [12, 25], foldTo3Bet: [25, 45], bbFoldSteal: [25, 45], blindFold: [25, 45], cbet: [55, 80], barrel: [40, 60], foldToCbet: [30, 50], wtsd: [30, 42], wsd: [48, 56], wwsf: [48, 58], af: [2, 4], afq: [40, 60] },
    '3': { vpip: [38, 55], pfr: [28, 45], rfi: [45, 70], steal: [45, 70], limp: [0, 10], threeBet: [9, 18], foldTo3Bet: [30, 50], bbFoldSteal: [30, 50], blindFold: [35, 55], cbet: [55, 75], barrel: [40, 60], foldToCbet: [30, 50], wtsd: [28, 38], wsd: [48, 56], wwsf: [46, 56], af: [2, 4], afq: [40, 58] },
    '4-6': { vpip: [21, 28], pfr: [17, 23], rfi: [28, 40], steal: [38, 52], limp: [0, 5], threeBet: [6, 10], foldTo3Bet: [40, 60], bbFoldSteal: [35, 55], blindFold: [55, 75], cbet: [55, 75], barrel: [45, 60], foldToCbet: [35, 55], wtsd: [25, 32], wsd: [48, 56], wwsf: [44, 52], af: [2, 3.5], afq: [40, 55] },
    '7+': { vpip: [15, 22], pfr: [12, 18], rfi: [18, 30], steal: [30, 45], limp: [0, 5], threeBet: [4, 8], foldTo3Bet: [45, 65], bbFoldSteal: [40, 60], blindFold: [60, 80], cbet: [55, 75], barrel: [45, 60], foldToCbet: [35, 55], wtsd: [23, 30], wsd: [50, 58], wwsf: [42, 50], af: [2, 3.5], afq: [38, 52] },
  };

  const ADVICE = {
    vpip: ['Tu joues trop peu de mains : élargis tes ranges d\'open en position (CO/BTN) et défends plus ta BB.', 'Tu joues trop de mains : resserre tes ranges, surtout hors position et en early position.'],
    pfr: ['Tu relances trop peu : remplace les limps/calls par des relances, l\'initiative fait gagner des pots.', 'Tu relances énormément : vérifie que tes opens hors position ne sont pas trop larges.'],
    rfi: ['Ouvre plus souvent quand on te passe la main, en particulier BTN et CO.', 'Tes opens sont trop larges pour la table : retire les mains faibles hors position.'],
    steal: ['Vole plus les blindes depuis CO/BTN/SB : ce sont les spots les plus rentables.', 'Tu voles très large : si les blindes défendent/3-bet beaucoup, ajuste.'],
    limp: [null, 'Trop de limps : sauf stratégie SB précise, privilégie raise ou fold.'],
    threeBet: ['Pas assez de 3-bets : ajoute des 3-bets value (TT+, AQ+) et quelques bluffs (A5s, K9s…).', 'Trop de 3-bets : garde des mains jouables et évite de 3-bet light hors position face aux joueurs serrés.'],
    foldTo3Bet: ['Tu ne te couches pas assez face aux 3-bets : ton range d\'open s\'y prête rarement.', 'Tu te couches trop face aux 3-bets : défends plus (call en position, 4-bet de temps en temps) sinon tu es exploitable.'],
    bbFoldSteal: ['Tu défends très large en BB : attention aux mains dominées hors position.', 'Tu abandonnes trop ta BB face aux vols : défends plus large, tu as déjà investi 1bb.'],
    blindFold: ['Tu défends beaucoup tes blindes : assure-toi d\'avoir des mains jouables postflop.', 'Tu lâches trop tes blindes face aux opens.'],
    cbet: ['C-bet plus souvent, surtout sur boards secs et en heads-up.', 'Tu c-bet presque toujours : check certains boards qui touchent le range adverse.'],
    barrel: ['Tu abandonnes trop au turn : double-barrel les bonnes cartes (overcards, tirages).', 'Tu barrels beaucoup : choisis mieux les cartes turn et tes bluffs.'],
    foldToCbet: ['Tu ne lâches pas assez face aux c-bets : arrête de payer sans équité.', 'Tu te couches trop face aux c-bets : flotte plus en position, check-raise parfois.'],
    wtsd: ['Tu vas peu à l\'abattage : tu te fais peut-être bluffer, paye plus avec tes mains moyennes.', 'Tu vas trop à l\'abattage : réduis les calls légers aux turn/river (calling station).'],
    wsd: ['Tu perds souvent à l\'abattage : tu paies trop avec des mains faibles.', 'Tu gagnes très souvent à l\'abattage : tu pourrais payer / bluffer un peu plus.'],
    wwsf: ['Tu gagnes peu de pots après le flop : manque d\'agression postflop.', null],
    af: ['Jeu postflop passif : plus de mises et relances, moins de calls.', 'Facteur d\'agression très élevé : vérifie tes bluffs, ils sont peut-être trop fréquents.'],
    afq: ['Pas assez agressif postflop.', 'Très agressif postflop : attention aux spots de bluff marginaux.'],
  };

  function tableBucket(np) {
    if (np <= 2) return 'HU';
    if (np === 3) return '3';
    if (np <= 6) return '4-6';
    return '7+';
  }

  function sum(arr, f) { let s = 0; for (const x of arr) s += f(x) || 0; return s; }
  function pct(d, n) { return n > 0 ? (100 * d) / n : null; }

  // Normal CDF (Abramowitz-Stegun approximation).
  function phi(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }

  function weightedRefs(hands) {
    const counts = {};
    for (const h of hands) { const b = tableBucket(h.np); counts[b] = (counts[b] || 0) + 1; }
    const total = hands.length || 1;
    const out = {};
    for (const key of Object.keys(REFS['4-6'])) {
      let lo = 0, hi = 0;
      for (const [b, c] of Object.entries(counts)) { lo += REFS[b][key][0] * c; hi += REFS[b][key][1] * c; }
      out[key] = [Math.round(lo / total * 10) / 10, Math.round(hi / total * 10) / 10];
    }
    out.mix = counts;
    return out;
  }

  function ratioStats(hands) {
    const nw = hands.filter(h => !h.walk);
    const out = {};
    for (const [key, label, opp, done, desc] of RATIO_STATS) {
      const base = opp ? hands.filter(h => h[opp]) : nw;
      const d = sum(base, h => h[done]);
      out[key] = { key, label, desc, n: base.length, d, v: pct(d, base.length) };
    }
    const B = sum(hands, h => h.aB), R = sum(hands, h => h.aR), C = sum(hands, h => h.aC), F = sum(hands, h => h.aF);
    out.af = { key: 'af', label: 'AF', desc: 'Facteur d\'agression postflop (mises+relances)/calls', n: B + R + C, v: C > 0 ? (B + R) / C : null, ratio: true };
    out.afq = { key: 'afq', label: 'AFq', desc: 'Fréquence d\'agression postflop', n: B + R + C + F, d: B + R, v: pct(B + R, B + R + C + F) };
    return out;
  }

  function results(hands) {
    const n = hands.length;
    const net = sum(hands, h => h.net), ev = sum(hands, h => h.ev);
    const cash = hands.filter(h => h.cur === '€');
    return {
      n, net, ev, bb100: n ? net / n * 100 : 0, ev100: n ? ev / n * 100 : 0,
      cashNet: sum(cash, h => h.netC), cashHands: cash.length,
    };
  }

  function profile(st, refs) {
    const vpip = st.vpip.v, pfr = st.pfr.v, af = st.af.v;
    if (vpip == null || st.vpip.n < 30) return { label: 'Échantillon insuffisant', desc: 'Il faut au moins 30 mains pour établir un profil.', tags: [] };
    const [lo, hi] = refs.vpip;
    const ratio = vpip > 0 ? pfr / vpip : 0;
    let loose = 'normal';
    if (vpip < lo - 3) loose = 'tight';
    if (vpip > hi + 15) loose = 'veryloose'; else if (vpip > hi + 4) loose = 'loose';
    const aggr = ratio >= 0.72 ? 'agg' : ratio >= 0.55 ? 'mid' : 'passive';
    let label, desc;
    if (loose === 'tight') {
      label = aggr === 'passive' ? 'Rock (serré-passif)' : 'Nit / TAG serré';
      desc = 'Tu joues peu de mains. Solide mais prévisible : les bons adversaires volent tes blindes et se couchent quand tu mises.';
    } else if (loose === 'normal') {
      if (aggr === 'agg') { label = 'TAG (serré-agressif)'; desc = 'Profil de régulier gagnant : sélection de mains correcte et jeu en relance.'; }
      else if (aggr === 'mid') { label = 'TAG un peu passif'; desc = 'Bonne sélection de mains mais trop de calls préflop : transforme une partie de tes calls en relances.'; }
      else { label = 'Serré-passif'; desc = 'Sélection correcte mais tu limpes/payes trop : manque d\'initiative.'; }
    } else if (loose === 'loose') {
      if (aggr === 'agg') { label = 'LAG (large-agressif)'; desc = 'Tu joues beaucoup de mains en relançant. Rentable si ton postflop suit, sinon coûteux.'; }
      else { label = 'Loose-passif (Calling station)'; desc = 'Trop de mains jouées en payant : le profil le plus exploitable, à corriger en priorité.'; }
    } else {
      if (aggr === 'agg' && (af == null || af > 3)) { label = 'Maniac'; desc = 'Énormément de mains et d\'agression : variance extrême, très exploitable par des joueurs patients.'; }
      else if (aggr === 'agg') { label = 'LAG très large'; desc = 'Tu ouvres énormément : resserre les spots hors position.'; }
      else { label = 'Fish (très large-passif)'; desc = 'Tu joues beaucoup trop de mains en payant : resserre fortement et relance plus.'; }
    }
    const tags = [];
    if (af != null && st.af.n >= 30) {
      if (af < 1.5) tags.push('Passif postflop');
      else if (af > 3.5) tags.push('Très agressif postflop');
    }
    if (st.wtsd.v != null && st.wtsd.n >= 30 && st.wtsd.v > refs.wtsd[1] + 4) tags.push('Va trop à l\'abattage');
    if (st.foldToCbet.v != null && st.foldToCbet.n >= 15 && st.foldToCbet.v > refs.foldToCbet[1] + 5) tags.push('Fit-or-fold');
    if (st.threeBet.v != null && st.threeBet.n >= 30 && st.threeBet.v < refs.threeBet[0] - 2) tags.push('3-bet trop rare');
    if (st.limp.v != null && st.limp.n >= 30 && st.limp.v > 10) tags.push('Limpeur');
    return { label, desc, tags, looseness: loose, aggression: aggr, pfrVpipRatio: ratio };
  }

  function leaks(st, refs) {
    const out = [];
    for (const key of Object.keys(ADVICE)) {
      const s = st[key], r = refs[key];
      if (!s || !r || s.v == null) continue;
      const minN = key === 'vpip' || key === 'pfr' || key === 'af' || key === 'afq' ? 50 : 20;
      if (s.n < minN) continue;
      const dir = s.v < r[0] ? 0 : s.v > r[1] ? 1 : -1;
      if (dir < 0 || !ADVICE[key][dir]) continue;
      const width = r[1] - r[0] || 1;
      const gap = dir === 0 ? (r[0] - s.v) / width : (s.v - r[1]) / width;
      out.push({ key, label: s.label, value: s.v, ref: r, n: s.n, direction: dir === 0 ? 'trop bas' : 'trop haut', severity: gap, advice: ADVICE[key][dir] });
    }
    return out.sort((a, b) => b.severity - a.severity);
  }

  function groupBy(hands, keyFn, order) {
    const m = new Map();
    for (const h of hands) {
      const k = keyFn(h);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(h);
    }
    const keys = [...m.keys()];
    if (order) keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    else keys.sort();
    return keys.map(k => {
      const g = m.get(k);
      const nw = g.filter(h => !h.walk);
      const r = results(g);
      return {
        key: k, n: g.length, vpip: pct(sum(nw, h => h.vpip), nw.length), pfr: pct(sum(nw, h => h.pfr), nw.length),
        net: r.net, ev: r.ev, bb100: r.bb100, ev100: r.ev100,
      };
    });
  }

  function stackBucket(h) {
    const e = h.eff;
    if (e < 10) return '<10bb';
    if (e < 20) return '10-20bb';
    if (e < 40) return '20-40bb';
    if (e < 80) return '40-80bb';
    return '80bb+';
  }

  function masteryScore(n, ev) {
    // Shrink toward 0 on small samples, then squash: ±8 bb/hand ≈ 12/88.
    const shrunk = ev / (n + 8);
    return Math.round(50 + 50 * Math.tanh(shrunk / 6));
  }

  function handGrid(hands) {
    const cells = {};
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      const hi = RANKS[Math.min(i, j)], lo = RANKS[Math.max(i, j)];
      const k = i === j ? hi + lo : hi + lo + (i < j ? 's' : 'o');
      cells[k] = { hc: k, n: 0, vpip: 0, pfr: 0, net: 0, ev: 0, playedWon: 0, ai: 0 };
    }
    for (const h of hands) {
      const c = cells[h.hc];
      if (!c) continue;
      c.n++; c.vpip += h.vpip; c.pfr += h.pfr; c.net += h.net; c.ev += h.ev; c.ai += h.ai || 0;
      if (h.vpip && h.won) c.playedWon++;
    }
    for (const c of Object.values(cells)) {
      c.mastery = c.n ? masteryScore(c.n, c.ev) : null;
      c.vpipPct = pct(c.vpip, c.n);
      c.pfrPct = pct(c.pfr, c.n);
      c.winPct = pct(c.playedWon, c.vpip);
      c.bbPerHand = c.n ? c.net / c.n : null;
      c.evPerHand = c.n ? c.ev / c.n : null;
    }
    return cells;
  }

  function zTest(actual, expected, variance) {
    return variance > 0 ? (actual - expected) / Math.sqrt(variance) : 0;
  }

  function luck(hands) {
    const ai = hands.filter(h => h.ai);
    const aiExp = sum(ai, h => h.aiEq), aiAct = sum(ai, h => h.aiAct);
    const aiVar = sum(ai, h => h.aiEq * (1 - h.aiEq));
    const evDiff = sum(ai, h => h.net - h.ev);
    const lk = [];
    for (const h of hands) if (h.lk) lk.push(...h.lk);
    const hitExp = sum(lk, x => x[0]), hitAct = sum(lk, x => x[1]), hitVar = sum(lk, x => x[0] * (1 - x[0]));
    const dealt = hands.filter(h => h.hc);
    const pPrem = 34 / 1326, pPair = 78 / 1326;
    const prem = sum(dealt, h => h.prem), pairs = sum(dealt, h => h.pair);
    const setO = hands.filter(h => h.setO), sets = sum(setO, h => h.set);
    const fdO = hands.filter(h => h.fdO), fds = sum(fdO, h => h.fd);
    const parts = {
      allin: { label: 'All-in (équité)', n: ai.length, expected: aiExp, actual: aiAct, z: zTest(aiAct, aiExp, aiVar), index: aiExp > 0 ? 100 * aiAct / aiExp : null, evDiffBB: evDiff, weight: 0.6 },
      hits: { label: 'Mains touchées (flop/turn/river)', n: lk.length, expected: hitExp, actual: hitAct, z: zTest(hitAct, hitExp, hitVar), index: hitExp > 0 ? 100 * hitAct / hitExp : null, weight: 0.3 },
      premiums: { label: 'Mains premium servies (QQ+, AK)', n: dealt.length, expected: dealt.length * pPrem, actual: prem, z: zTest(prem, dealt.length * pPrem, dealt.length * pPrem * (1 - pPrem)), index: dealt.length ? 100 * prem / (dealt.length * pPrem) : null, weight: 0.1 },
    };
    const extra = {
      pairs: { label: 'Paires servies', n: dealt.length, expected: dealt.length * pPair, actual: pairs, index: dealt.length ? 100 * pairs / (dealt.length * pPair) : null, pExpected: pPair },
      sets: { label: 'Brelan au flop avec une paire servie', n: setO.length, expected: setO.length * 0.1176, actual: sets, index: setO.length ? 100 * sets / (setO.length * 0.1176) : null, pExpected: 0.1176 },
      flushDraws: { label: 'Tirage couleur complété au turn', n: fdO.length, expected: fdO.length * 9 / 47, actual: fds, index: fdO.length ? 100 * fds / (fdO.length * 9 / 47) : null, pExpected: 9 / 47 },
    };
    let num = 0, den = 0;
    for (const p of Object.values(parts)) if (p.n > 0) { num += p.weight * p.z; den += p.weight * p.weight; }
    const z = den > 0 ? num / Math.sqrt(den) : 0;
    const score = Math.round(phi(z) * 100);
    const verdict = score < 15 ? 'Très malchanceux' : score < 35 ? 'Malchanceux' : score <= 65 ? 'Dans la normale' : score <= 85 ? 'Chanceux' : 'Très chanceux';
    return { score, z, verdict, parts, extra };
  }

  function timeline(hands, maxPoints) {
    const sorted = hands.slice().sort((a, b) => (a.t < b.t ? -1 : 1));
    const pts = [];
    let net = 0, ev = 0;
    const step = Math.max(1, Math.ceil(sorted.length / (maxPoints || 600)));
    sorted.forEach((h, i) => {
      net += h.net; ev += h.ev;
      if (i % step === 0 || i === sorted.length - 1) pts.push([i + 1, Math.round(net * 10) / 10, Math.round(ev * 10) / 10, h.t]);
    });
    return pts;
  }

  // Tournament / spin results. `hands` should be filtered on game-level criteria only.
  function tournaments(hands) {
    const m = new Map();
    for (const h of hands) {
      if (h.fmt === 'Cash') continue;
      let t = m.get(h.gid);
      if (!t) {
        t = { gid: h.gid, fmt: h.fmt, name: h.name, bi: h.bi, mult: h.mult, pp: h.pp || 0, start: h.t, hands: 0, fin: null, prz: 0, bty: 0, net: 0 };
        m.set(h.gid, t);
      }
      t.hands++; t.net += h.net;
      if (h.t < t.start) t.start = h.t;
      if (h.fin) { t.fin = h.fin; t.prz = h.prz || 0; }
      if (h.bty) t.bty += h.bty;
    }
    const list = [...m.values()].sort((a, b) => (a.start < b.start ? 1 : -1));
    const byFmt = {};
    for (const t of list) {
      const g = byFmt[t.fmt] || (byFmt[t.fmt] = { fmt: t.fmt, count: 0, known: 0, buyins: 0, prizes: 0, bounties: 0, itm: 0, wins: 0, finSum: 0 });
      g.count++;
      g.bounties += t.bty;
      if (t.fin != null) {
        g.known++; g.buyins += t.bi; g.prizes += t.prz;
        if (t.prz > 0) g.itm++;
        if (t.fin === 1) g.wins++;
        g.finSum += t.fin;
      }
    }
    const all = { fmt: 'Total', count: 0, known: 0, buyins: 0, prizes: 0, bounties: 0, itm: 0, wins: 0, finSum: 0 };
    const rows = Object.values(byFmt);
    for (const g of rows) for (const k of Object.keys(all)) if (k !== 'fmt') all[k] += g[k];
    for (const g of rows.concat([all])) {
      g.profit = g.prizes + g.bounties - g.buyins;
      g.roi = g.buyins > 0 ? 100 * g.profit / g.buyins : null;
      g.itmPct = pct(g.itm, g.known);
      g.winPct = pct(g.wins, g.known);
      g.avgFin = g.known ? g.finSum / g.known : null;
    }
    const spins = list.filter(t => t.fmt === 'Spin');
    const multipliers = {};
    for (const t of spins) multipliers['x' + t.mult] = (multipliers['x' + t.mult] || 0) + 1;
    return { list, summary: rows, total: all, multipliers };
  }

  function biggest(hands, n) {
    const s = hands.slice().sort((a, b) => a.net - b.net);
    return { losses: s.slice(0, n), wins: s.slice(-n).reverse() };
  }

  function aggregate(hands, gameHands) {
    const st = ratioStats(hands);
    const refs = weightedRefs(hands);
    const POS_ORDER = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const t0 = hands.reduce((m, h) => (!m || h.t < m ? h.t : m), null);
    const t1 = hands.reduce((m, h) => (!m || h.t > m ? h.t : m), null);
    return {
      period: [t0, t1],
      results: results(hands),
      stats: st,
      refs,
      profile: profile(st, refs),
      leaks: leaks(st, refs),
      byPos: groupBy(hands, h => h.pos, POS_ORDER),
      byFmt: groupBy(hands, h => h.fmt),
      byGame: groupBy(hands, h => h.name),
      byTable: groupBy(hands, h => tableBucket(h.np), ['HU', '3', '4-6', '7+']),
      byStack: groupBy(hands, stackBucket, ['<10bb', '10-20bb', '20-40bb', '40-80bb', '80bb+']),
      byMonth: groupBy(hands, h => h.t.slice(0, 7)),
      grid: handGrid(hands),
      luck: luck(hands),
      timeline: timeline(hands),
      tournaments: tournaments(gameHands || hands),
      biggest: biggest(hands, 10),
    };
  }

  return { aggregate, RATIO_STATS, REFS, RANKS, tableBucket, stackBucket, phi };
});
