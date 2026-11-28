'use strict';
// Parser for Betclic.fr hand history exports (Cash Game, Spin & Rush, tournaments).

const { parseCard } = require('./cards');

const STREETS = { 'PRE-FLOP': 0, 'FLOP': 1, 'TURN': 2, 'RIVER': 3 };
const ACTION_RE = /^\d\d:\d\d:\d\d - (.+?): (Folds|Checks|Calls|Bets|Raises to|Posts SB|Posts BB|Posts Ante|Sits in|Sits out|Reconnected|Disconnected)(?: €?([\d.,]+))?( and is all-in)?\s*$/;

function num(s) {
  if (s === undefined || s === null) return 0;
  return parseFloat(String(s).replace(/[€\s]/g, '').replace(',', '.')) || 0;
}

function cardsOf(s) {
  return s.trim().split(/\s+/).filter(Boolean).map(parseCard);
}

function splitHands(text) {
  return text.replace(/\r/g, '').split(/^\*\*\* HEADER \*\*\*$/m).map(s => s.trim()).filter(Boolean);
}

function parseHand(block) {
  const lines = block.split('\n');
  const h = {
    header: {}, players: [], hole: {}, actions: [], board: [],
    showdown: [], wins: [], finishes: [], bounties: [], hero: null,
  };
  let section = 'HEADER';
  let street = 0;
  const contrib = {}; // per-street contribution, used to turn "Raises to X" into increments

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line || /^-{4,}$/.test(line)) continue;
    const sec = line.match(/^\*\*\* ([A-Z -]+) \*\*\*(?: \[(.*)\])?$/);
    if (sec) {
      section = sec[1];
      if (section in STREETS) {
        street = STREETS[section];
        for (const k of Object.keys(contrib)) contrib[k] = 0;
        if (sec[2]) h.board = cardsOf(sec[2]);
      }
      continue;
    }
    if (section === 'HEADER') {
      const m = line.match(/^([^:]+):\s?(.*)$/);
      if (m) h.header[m[1].trim()] = m[2].trim();
    } else if (section === 'PLAYERS') {
      const m = line.match(/^Seat (\d+): (.+?) \(([^,)]+)(?:, €?([\d.,]+)€? bounty)?\)(?: \[([^\]]+)\])?$/);
      if (!m) continue;
      const tags = (m[5] || '').split(/\s+/);
      const p = {
        seat: +m[1], name: m[2], stack: num(m[3]), bounty: m[4] ? num(m[4]) : null,
        btn: tags.includes('BTN'), sb: tags.includes('SB'), bb: tags.includes('BB'),
        hero: tags.includes('Hero'),
      };
      if (p.hero) h.hero = p.name;
      h.players.push(p);
    } else if (section === 'HOLE CARDS') {
      const m = line.match(/^(.+): \[([^\]]+)\]$/);
      if (m) h.hole[m[1]] = cardsOf(m[2]);
    } else if (section in STREETS) {
      const m = line.match(ACTION_RE);
      if (!m) continue;
      const [, name, verb, amt, allin] = m;
      let type, amount = num(amt);
      switch (verb) {
        case 'Folds': type = 'fold'; break;
        case 'Checks': type = 'check'; break;
        case 'Calls': type = 'call'; break;
        case 'Bets': type = 'bet'; break;
        case 'Raises to': type = 'raise'; break;
        case 'Posts SB': type = 'sb'; break;
        case 'Posts BB': type = 'bb'; break;
        case 'Posts Ante': type = 'ante'; break;
        default: continue; // seat status changes
      }
      const a = { street, name, type, amount, allin: !!allin };
      if (type === 'raise') {
        a.to = amount;
        a.amount = Math.max(0, amount - (contrib[name] || 0));
      }
      // A SB posted by someone who isn't the small blind (new player) is dead money.
      const deadSb = type === 'sb' && h.players.some(p => p.sb) && !h.players.some(p => p.sb && p.name === name);
      if (type !== 'ante' && !deadSb) contrib[name] = (contrib[name] || 0) + a.amount;
      h.actions.push(a);
    } else if (section === 'SHOWDOWN') {
      const m = line.match(/^(.+) shows \[([^\]]+)\](?: \(([^)]*)\))?/);
      if (m) {
        const cards = cardsOf(m[2]);
        h.showdown.push({ name: m[1], cards, desc: m[3] || '' });
        if (!h.hole[m[1]]) h.hole[m[1]] = cards;
      }
    } else if (section === 'SUMMARY') {
      let m;
      if ((m = line.match(/^(.+) wins (main pot|\d+\w* side pot) of €?([\d.,]+)/))) {
        h.wins.push({ name: m[1], amount: num(m[3]), pot: m[2] });
      } else if ((m = line.match(/^(.+) wins €?([\d.,]+)€? for eliminating (.+?) \(x([\d.,]+)\)/))) {
        h.bounties.push({ name: m[1], amount: num(m[2]), victim: m[3], mult: num(m[4]) });
      } else if ((m = line.match(/^(.+) finished (\d+)\w*(?: and wins €?([\d.,]+) ?(?:EUR|€)?)?/))) {
        h.finishes.push({ name: m[1], place: +m[2], prize: m[3] ? num(m[3]) : 0 });
      }
    }
  }

  const H = h.header;
  const blinds = (H['Blinds'] || '').replace(/€/g, '').split('/');
  h.id = H['Hand ID'];
  h.gameId = H['Game ID'] || H['Table ID'];
  h.mode = H['Game Mode'] || '';
  h.tournamentType = H['Tournament Type'] || '';
  h.gameName = (H['Game Name'] || '').trim();
  h.date = (H['Date & Time'] || '').replace(' (UTC)', '').replace(' ', 'T') + 'Z';
  h.sbAmt = num(blinds[0]);
  h.bbAmt = num(blinds[1]);
  h.ante = num(H['Ante']);
  h.totalPot = num(H['Total Pot']);
  h.rake = num(H['Rake']);
  h.buyIn = num(H['Buy In']);
  h.prizePool = num(H['Prize pool']);
  h.multiplier = num((H['Multiplier'] || '').replace('x', ''));
  h.isMoney = /€/.test(H['Blinds'] || '');

  // Uncalled bets: some formats leave them in the pot (and in the winner's
  // "wins" line), others return them silently. Detect which by comparing the
  // reported total pot with the sum of contributions.
  const invested = {};
  for (const a of h.actions) invested[a.name] = (invested[a.name] || 0) + a.amount;
  const sorted = Object.entries(invested).sort((x, y) => y[1] - x[1]);
  h.refund = {};
  if (sorted.length >= 2) {
    const excess = sorted[0][1] - sorted[1][1];
    const total = sorted.reduce((s, e) => s + e[1], 0);
    if (excess > 1e-9 && Math.abs(total - excess - h.totalPot) < Math.abs(total - h.totalPot)) {
      h.refund[sorted[0][0]] = excess;
    }
  }
  h.invested = {};
  for (const [name, v] of sorted) h.invested[name] = v - (h.refund[name] || 0);
  return h;
}

function parseText(text) {
  const out = [];
  for (const block of splitHands(text)) {
    try {
      const h = parseHand(block);
      if (h.id && h.hero && h.bbAmt > 0) out.push(h);
    } catch (e) {
      console.warn('Main ignorée (' + e.message + ')');
    }
  }
  return out;
}

module.exports = { parseText, parseHand };
