'use strict';
// Equity / probability helpers used for the all-in EV and luck indices.

const { evaluate, category } = require('./cards');

// Deterministic PRNG so builds are reproducible.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function deckWithout(used) {
  const set = new Set(used);
  const d = [];
  for (let c = 0; c < 52; c++) if (!set.has(c)) d.push(c);
  return d;
}

// Calls fn(cards) for every k-combination of deck (k <= 2) or for `samples`
// random k-subsets when the exhaustive enumeration is too big.
function forEachRunout(deck, k, seedStr, samples, fn) {
  if (k === 0) { fn([]); return 1; }
  if (k === 1) { for (const c of deck) fn([c]); return deck.length; }
  if (k === 2) {
    let n = 0;
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) { fn([deck[i], deck[j]]); n++; }
    return n;
  }
  const rnd = mulberry32(hashSeed(seedStr));
  const d = deck.slice();
  for (let s = 0; s < samples; s++) {
    for (let i = 0; i < k; i++) {
      const j = i + Math.floor(rnd() * (d.length - i));
      const t = d[i]; d[i] = d[j]; d[j] = t;
    }
    fn(d.slice(0, k));
  }
  return samples;
}

// Expected chips collected by `hero` at an all-in, splitting side pots exactly.
// live: [{name, cards}], contrib: {name: totalInvested} (folded players included).
function allinExpectation(hero, live, contrib, board, seedStr) {
  const levels = [...new Set(live.map(p => contrib[p.name] || 0))].sort((a, b) => a - b);
  const layers = [];
  let prev = 0;
  for (const lvl of levels) {
    let amount = 0;
    for (const v of Object.values(contrib)) amount += Math.max(0, Math.min(v, lvl) - prev);
    const elig = live.filter(p => (contrib[p.name] || 0) >= lvl).map(p => p.name);
    if (amount > 0) layers.push({ amount, elig });
    prev = lvl;
  }
  const maxWin = layers.filter(l => l.elig.includes(hero)).reduce((s, l) => s + l.amount, 0);
  const used = board.slice();
  for (const p of live) used.push(...p.cards);
  const deck = deckWithout(used);
  let total = 0;
  const n = forEachRunout(deck, 5 - board.length, seedStr, 20000, runout => {
    const full = board.concat(runout);
    const scores = {};
    for (const p of live) scores[p.name] = evaluate(p.cards.concat(full));
    for (const l of layers) {
      if (!l.elig.includes(hero)) continue;
      let best = -1, winners = 0;
      for (const nm of l.elig) {
        if (scores[nm] > best) { best = scores[nm]; winners = 1; } else if (scores[nm] === best) winners++;
      }
      if (scores[hero] === best) total += l.amount / winners;
    }
  });
  return { expected: total / n, maxWin };
}

// "Hit" = the new card(s) widen the gap between hero's hand category and the
// board's own category, so improvements that only pair the board don't count
// (77 on KK2 is not a hit, 77 on K72 is).
function improves(hole, before, after) {
  const edgeBefore = category(hole.concat(before)) - (before.length ? category(before) : 0);
  const edgeAfter = category(hole.concat(after)) - category(after);
  return edgeAfter > edgeBefore;
}

const flopCache = new Map();
// Exact probability that the flop is a "hit" for these hole cards.
function flopHitProbability(hole, hc) {
  if (flopCache.has(hc)) return flopCache.get(hc);
  const deck = deckWithout(hole);
  let hits = 0, n = 0;
  for (let i = 0; i < deck.length; i++)
    for (let j = i + 1; j < deck.length; j++)
      for (let k = j + 1; k < deck.length; k++) {
        if (improves(hole, [], [deck[i], deck[j], deck[k]])) hits++;
        n++;
      }
  const p = hits / n;
  flopCache.set(hc, p);
  return p;
}

// Exact probability that the next card is a hit (turn or river).
function nextCardHitProbability(hole, board) {
  const deck = deckWithout(hole.concat(board));
  let hits = 0;
  for (const c of deck) if (improves(hole, board, board.concat([c]))) hits++;
  return hits / deck.length;
}

// Flush draw made of hero's hole cards (at least one) with 4 cards of a suit.
function flushDrawSuit(hole, board) {
  const cards = hole.concat(board);
  for (let s = 0; s < 4; s++) {
    const n = cards.filter(c => (c & 3) === s).length;
    if (n === 4 && hole.some(c => (c & 3) === s)) return s;
  }
  return -1;
}

module.exports = {
  allinExpectation, improves, flopHitProbability, nextCardHitProbability, flushDrawSuit, deckWithout,
};
