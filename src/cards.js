'use strict';
// Card utilities and a 5-7 card hand evaluator.
// A card is an int: rank * 4 + suit, rank 0 = '2' ... 12 = 'A'.

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';
const CATEGORIES = [
  'Hauteur', 'Paire', 'Double paire', 'Brelan', 'Quinte',
  'Couleur', 'Full', 'Carré', 'Quinte flush',
];

function parseCard(str) {
  const r = RANKS.indexOf(str[0].toUpperCase());
  const s = SUITS.indexOf(str[1].toLowerCase());
  if (r < 0 || s < 0) throw new Error('Carte invalide: ' + str);
  return r * 4 + s;
}

function cardStr(c) {
  return RANKS[c >> 2] + SUITS[c & 3];
}

// Canonical 169-grid class, e.g. "AKs", "T9o", "77".
function handClass(c1, c2) {
  let r1 = c1 >> 2, r2 = c2 >> 2;
  if (r1 < r2) [r1, r2] = [r2, r1];
  if (r1 === r2) return RANKS[r1] + RANKS[r2];
  return RANKS[r1] + RANKS[r2] + ((c1 & 3) === (c2 & 3) ? 's' : 'o');
}

// Highest card of a straight contained in a 13-bit rank mask, or -1.
function straightHigh(mask) {
  const m = (mask << 1) | ((mask >> 12) & 1); // bit 0 = ace low
  for (let h = 13; h >= 4; h--) {
    if (((m >> (h - 4)) & 31) === 31) return h - 1;
  }
  return -1;
}

function topBits(mask, n) {
  const out = [];
  for (let r = 12; r >= 0 && out.length < n; r--) if (mask & (1 << r)) out.push(r);
  return out;
}

function score(cat, kickers) {
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 16 + (kickers[i] !== undefined ? kickers[i] + 1 : 0);
  return s;
}

// Returns a comparable integer; higher is better. Works for 1 to 7 cards.
function evaluate(cards) {
  const rc = new Array(13).fill(0);
  const sc = [0, 0, 0, 0];
  const sm = [0, 0, 0, 0];
  let rankMask = 0;
  for (const c of cards) {
    const r = c >> 2, s = c & 3;
    rc[r]++; sc[s]++; sm[s] |= 1 << r; rankMask |= 1 << r;
  }
  let flushSuit = -1;
  for (let s = 0; s < 4; s++) if (sc[s] >= 5) flushSuit = s;
  if (flushSuit >= 0) {
    const sf = straightHigh(sm[flushSuit]);
    if (sf >= 0) return score(8, [sf]);
  }
  const quads = [], trips = [], pairs = [];
  for (let r = 12; r >= 0; r--) {
    if (rc[r] === 4) quads.push(r);
    else if (rc[r] === 3) trips.push(r);
    else if (rc[r] === 2) pairs.push(r);
  }
  if (quads.length) {
    return score(7, [quads[0], topBits(rankMask & ~(1 << quads[0]), 1)[0]]);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const pairRank = Math.max(trips.length > 1 ? trips[1] : -1, pairs.length ? pairs[0] : -1);
    return score(6, [trips[0], pairRank]);
  }
  if (flushSuit >= 0) return score(5, topBits(sm[flushSuit], 5));
  const st = straightHigh(rankMask);
  if (st >= 0) return score(4, [st]);
  if (trips.length) {
    return score(3, [trips[0], ...topBits(rankMask & ~(1 << trips[0]), 2)]);
  }
  if (pairs.length >= 2) {
    const rest = rankMask & ~(1 << pairs[0]) & ~(1 << pairs[1]);
    return score(2, [pairs[0], pairs[1], ...topBits(rest, 1)]);
  }
  if (pairs.length) {
    return score(1, [pairs[0], ...topBits(rankMask & ~(1 << pairs[0]), 3)]);
  }
  return score(0, topBits(rankMask, 5));
}

function category(cards) {
  return Math.floor(evaluate(cards) / 1048576); // 16^5
}

module.exports = {
  RANKS, SUITS, CATEGORIES, parseCard, cardStr, handClass, evaluate, category,
};
