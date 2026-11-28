'use strict';
// Turns a parsed hand into a flat record of hero-centric stats.
// Every boolean stat comes as an (opportunity, done) pair so the UI can
// aggregate any filtered subset of hands.

const { cardStr, handClass, category } = require('./cards');
const eq = require('./equity');

const STEAL_POS = new Set(['CO', 'BTN', 'SB']);
const PREMIUMS = new Set(['AA', 'KK', 'QQ', 'AKs', 'AKo']);

function formatOf(h) {
  if (/cash/i.test(h.mode)) return 'Cash';
  if (/spin/i.test(h.mode)) return 'Spin';
  if (h.tournamentType === 'SKO') return 'SKO';
  if (h.tournamentType === 'PKO' || h.tournamentType === 'KO') return 'KO';
  return 'MTT';
}

function cleanName(h) {
  let n = h.gameName || h.mode;
  n = n.replace(/^#\d+\s*-\s*/, '').replace(/ALL[ -]I[ -]NEED/i, 'ALL-I-NEED').replace(/\s+/g, ' ').trim();
  return n;
}

function middleLabels(m) {
  const all = {
    1: ['CO'], 2: ['UTG', 'CO'], 3: ['UTG', 'HJ', 'CO'], 4: ['UTG', 'MP', 'HJ', 'CO'],
    5: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'], 6: ['UTG', 'UTG+1', 'UTG+2', 'MP', 'HJ', 'CO'],
    7: ['UTG', 'UTG+1', 'UTG+2', 'MP', 'MP+1', 'HJ', 'CO'],
  };
  return all[m] || Array.from({ length: m }, (_, i) => (i === m - 1 ? 'CO' : 'MP' + i));
}

// Position name of every player, starting from the button.
function positions(players) {
  const n = players.length;
  const seats = players.slice().sort((a, b) => a.seat - b.seat);
  let b = seats.findIndex(p => p.btn);
  if (b < 0) {
    const sb = seats.findIndex(p => p.sb);
    b = sb >= 0 ? (sb - 1 + n) % n : 0;
  }
  const order = [];
  for (let i = 0; i < n; i++) order.push(seats[(b + i) % n]);
  const labels = n === 2 ? ['BTN', 'BB'] : ['BTN', 'SB', 'BB', ...middleLabels(n - 3)];
  const pos = {};
  order.forEach((p, i) => { pos[p.name] = labels[i]; });
  return pos;
}

const r1 = x => Math.round(x * 10) / 10;
const r3 = x => Math.round(x * 1000) / 1000;

function actionText(a, bb) {
  const amt = v => r1(v / bb) + 'bb';
  switch (a.type) {
    case 'fold': return 'F';
    case 'check': return 'X';
    case 'call': return 'C' + amt(a.amount) + (a.allin ? ' AI' : '');
    case 'bet': return 'B' + amt(a.amount) + (a.allin ? ' AI' : '');
    case 'raise': return 'R' + amt(a.to) + (a.allin ? ' AI' : '');
    default: return '';
  }
}

function computeFeatures(h) {
  const hero = h.hero;
  const bb = h.bbAmt;
  const pos = positions(h.players);
  const heroPos = pos[hero];
  const heroP = h.players.find(p => p.name === hero);
  const hole = h.hole[hero] || [];
  const others = h.players.filter(p => p.name !== hero);
  const maxOther = others.reduce((m, p) => Math.max(m, p.stack), 0);

  const f = {
    id: h.id, t: h.date, fmt: formatOf(h), name: cleanName(h), gid: h.gameId,
    bi: h.buyIn, mult: h.multiplier || 0, cur: h.isMoney ? '€' : '', bbv: bb,
    np: h.players.length, pos: heroPos,
    stk: r1(heroP.stack / bb), eff: r1(Math.min(heroP.stack, maxOther) / bb),
    c: hole.map(cardStr).join(''), hc: hole.length === 2 ? handClass(hole[0], hole[1]) : '',
  };

  // ---------- Preflop ----------
  const pre = h.actions.filter(a => a.street === 0 && !['sb', 'bb', 'ante'].includes(a.type));
  const voluntary = pre.filter(a => a.type === 'call' || a.type === 'raise');
  f.walk = heroPos === 'BB' && voluntary.length === 0 && pre.every(a => a.name === hero || a.type === 'fold');
  let raises = 0, callers = 0, lastRaiser = null, heroFirst = true, heroLastRaiseIdx = -1;
  const S = {};
  const flag = (k, v) => { S[k] = (S[k] || 0) | (v ? 1 : 0); };
  pre.forEach((a, i) => {
    if (a.name === hero) {
      if (heroFirst) {
        heroFirst = false;
        const kind = a.type;
        if (raises === 0) {
          if (callers === 0 && heroPos !== 'BB') { flag('rfiO', 1); flag('rfi', kind === 'raise'); }
          if (callers === 0 && STEAL_POS.has(heroPos)) { flag('stO', 1); flag('st', kind === 'raise'); }
          if (kind === 'call') flag('limp', 1);
        } else if (raises === 1) {
          flag('tbO', 1); flag('tb', kind === 'raise'); flag('cc', kind === 'call');
          if (callers > 0) { flag('sqO', 1); flag('sq', kind === 'raise'); }
          if (heroPos === 'BB' && callers === 0 && STEAL_POS.has(pos[lastRaiser])) {
            flag('bsO', 1); flag('bsF', kind === 'fold'); flag('bs3', kind === 'raise');
          }
          if (heroPos === 'SB' || heroPos === 'BB') { flag('dfO', 1); flag('dfF', kind === 'fold'); }
        } else {
          flag('fbO', 1); flag('fb', kind === 'raise');
        }
      } else if (heroLastRaiseIdx >= 0 && lastRaiser !== hero && raises === 2 && S.rfi) {
        // hero opened and faces a 3-bet
        if (!S.f3O) { flag('f3O', 1); flag('f3', a.type === 'fold'); flag('fbv3', a.type === 'raise'); }
      }
      if (a.type === 'raise') heroLastRaiseIdx = i;
    }
    if (a.type === 'raise') { raises++; lastRaiser = a.name; callers = 0; } else if (a.type === 'call') callers++;
  });
  Object.assign(f, S);
  f.vpip = pre.some(a => a.name === hero && (a.type === 'call' || a.type === 'raise')) ? 1 : 0;
  f.pfr = pre.some(a => a.name === hero && a.type === 'raise') ? 1 : 0;
  f.pfAI = h.actions.some(a => a.street === 0 && a.name === hero && a.allin) ? 1 : 0;

  // ---------- Postflop ----------
  const foldStreet = (() => {
    const a = h.actions.find(x => x.name === hero && x.type === 'fold');
    return a ? a.street : 99;
  })();
  const boardLen = h.board.length;
  f.sf = foldStreet > 0 && boardLen >= 3 ? 1 : 0;
  const aggr = lastRaiser;
  if (f.sf) {
    const flop = h.actions.filter(a => a.street === 1);
    const heroIdx = flop.findIndex(a => a.name === hero);
    if (aggr === hero && heroIdx >= 0) {
      const betBefore = flop.slice(0, heroIdx).some(a => a.type === 'bet' || a.type === 'raise');
      if (!betBefore) {
        f.cbO = 1; f.cb = flop[heroIdx].type === 'bet' ? 1 : 0;
        if (f.cb && foldStreet > 1 && boardLen >= 4) {
          const turn = h.actions.filter(a => a.street === 2);
          const ti = turn.findIndex(a => a.name === hero);
          if (ti >= 0 && !turn.slice(0, ti).some(a => a.type === 'bet' || a.type === 'raise')) {
            f.brO = 1; f.br = turn[ti].type === 'bet' ? 1 : 0;
          }
        }
      }
    } else if (aggr && aggr !== hero) {
      const firstBet = flop.findIndex(a => a.type === 'bet');
      if (firstBet >= 0 && flop[firstBet].name === aggr) {
        const resp = flop.slice(firstBet + 1).find(a => a.name === hero);
        if (resp && !flop.slice(firstBet + 1, flop.indexOf(resp)).some(a => a.type === 'raise')) {
          f.fcO = 1; f.fc = resp.type === 'fold' ? 1 : 0; f.rcb = resp.type === 'raise' ? 1 : 0;
        }
      }
    }
    let B = 0, R = 0, C = 0, F = 0, X = 0, xr = 0;
    for (let s = 1; s <= 3; s++) {
      let checked = false;
      for (const a of h.actions) {
        if (a.street !== s || a.name !== hero) continue;
        if (a.type === 'bet') B++;
        else if (a.type === 'raise') { R++; if (checked) xr = 1; }
        else if (a.type === 'call') C++;
        else if (a.type === 'fold') F++;
        else if (a.type === 'check') { X++; checked = true; }
      }
    }
    Object.assign(f, { aB: B, aR: R, aC: C, aF: F, aX: X, xr });
  }
  const collected = h.wins.filter(w => w.name === hero).reduce((s, w) => s + w.amount, 0);
  const invested = h.invested[hero] || 0;
  const sd = h.showdown.length > 0 && foldStreet === 99;
  f.wtsd = f.sf && sd ? 1 : 0;
  // same, excluding hands that were all-in before the flop (push/fold spots)
  f.sfp = f.sf && h.actions.some(a => a.street >= 1) ? 1 : 0;
  f.wtsdp = f.sfp && sd ? 1 : 0;
  f.wsdp = f.wtsdp && collected > 0 ? 1 : 0;
  f.wsd = f.wtsd && collected > 0 ? 1 : 0;
  f.wwsf = f.sf && collected > 0 ? 1 : 0;
  f.won = collected > invested ? 1 : 0;
  f.netC = Math.round((collected - invested) * 100) / 100;
  f.net = r3((collected - invested) / bb);
  f.ev = f.net; // replaced below for all-in runouts

  // ---------- All-in EV ----------
  const lastAct = h.actions.filter(a => !['sb', 'bb', 'ante'].includes(a.type)).pop();
  const lastStreet = lastAct ? lastAct.street : 0;
  const known = [0, 3, 4, 5][lastStreet];
  const folded = new Set(h.actions.filter(a => a.type === 'fold').map(a => a.name));
  const live = h.players.filter(p => !folded.has(p.name) && h.invested[p.name] > 0)
    .map(p => ({ name: p.name, cards: h.hole[p.name] }));
  if (foldStreet === 99 && boardLen === 5 && known < 5 && live.length >= 2 && live.every(p => p.cards && p.cards.length === 2)) {
    const { expected, maxWin } = eq.allinExpectation(hero, live, h.invested, h.board.slice(0, known), h.id);
    const rakeFactor = h.totalPot > 0 ? 1 - h.rake / h.totalPot : 1;
    f.ai = 1;
    f.aiSt = lastStreet;
    f.aiEq = r3(maxWin > 0 ? expected / maxWin : 0);
    f.aiAct = r3(maxWin > 0 ? collected / (maxWin * rakeFactor) : 0);
    f.ev = r3((expected * rakeFactor - invested) / bb);
  }

  // ---------- Luck events ----------
  if (hole.length === 2) {
    f.pair = (hole[0] >> 2) === (hole[1] >> 2) ? 1 : 0;
    f.prem = PREMIUMS.has(f.hc) ? 1 : 0;
    const lk = [];
    if (f.sf) {
      const flop = h.board.slice(0, 3);
      lk.push([r3(eq.flopHitProbability(hole, f.hc)), eq.improves(hole, [], flop) ? 1 : 0]);
      if (f.pair) {
        f.setO = 1;
        f.set = flop.some(c => (c >> 2) === (hole[0] >> 2)) ? 1 : 0;
      }
      const fdS = eq.flushDrawSuit(hole, flop);
      if (fdS >= 0 && category(hole.concat(flop)) < 5 && foldStreet > 1 && boardLen >= 4) {
        f.fdO = 1;
        f.fd = (h.board[3] & 3) === fdS ? 1 : 0;
      }
    }
    for (let s = 2; s <= 3; s++) {
      if (foldStreet >= s && boardLen >= s + 2) {
        const before = h.board.slice(0, s + 1);
        const after = h.board.slice(0, s + 2);
        lk.push([r3(eq.nextCardHitProbability(hole, before)), eq.improves(hole, before, after) ? 1 : 0]);
      }
    }
    if (lk.length) f.lk = lk;
  }

  // ---------- Tournament info ----------
  const fin = h.finishes.find(x => x.name === hero);
  if (fin) { f.fin = fin.place; f.prz = fin.prize; }
  const bty = h.bounties.filter(b => b.name === hero).reduce((s, b) => s + b.amount, 0);
  if (bty) f.bty = Math.round(bty * 100) / 100;
  if (h.prizePool) f.pp = h.prizePool;

  // ---------- Readable line (for drill-down and LLM export) ----------
  const who = n => (n === hero ? 'Hero' : pos[n] || n);
  const streets = ['PF', 'F', 'T', 'R'];
  const parts = [];
  for (let s = 0; s <= 3; s++) {
    const acts = h.actions.filter(a => a.street === s && !['sb', 'bb', 'ante'].includes(a.type));
    if (s > 0 && boardLen < s + 2) break;
    const boardTxt = s === 0 ? '' : ' [' + h.board.slice(0, s + 2).map(cardStr).join(' ') + ']';
    parts.push(streets[s] + boardTxt + (acts.length ? ': ' + acts.map(a => who(a.name) + ' ' + actionText(a, bb)).join(', ') : ''));
  }
  const villains = h.showdown.filter(x => x.name !== hero).map(x => who(x.name) + ' ' + x.cards.map(cardStr).join(''));
  f.line = parts.join(' | ') + (villains.length ? ' | SD: ' + villains.join(', ') : '');
  f.b = h.board.map(cardStr).join('');
  return f;
}

module.exports = { computeFeatures, positions, formatOf };
