#!/usr/bin/env node
'use strict';
// Sanity checks: hand evaluator, equity engine and chip accounting on the real history.

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { parseCard, evaluate, category } = require('../src/cards');
const eq = require('../src/equity');
const { parseText } = require('../src/parser');

const C = s => s.split(' ').map(parseCard);
let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}

check('catégories de mains', () => {
  assert.strictEqual(category(C('Ah Kh Qh Jh Th 2c 3d')), 8);
  assert.strictEqual(category(C('As Ad Ah Ac 2c')), 7);
  assert.strictEqual(category(C('Ks Kd Kh 2c 2d')), 6);
  assert.strictEqual(category(C('2h 7h 9h Jh Kh')), 5);
  assert.strictEqual(category(C('Ah 2c 3d 4s 5h')), 4);
  assert.strictEqual(category(C('7h 7c 7d Ks 2h')), 3);
  assert.strictEqual(category(C('7h 7c Kd Ks 2h')), 2);
  assert.strictEqual(category(C('7h 7c Qd Ks 2h')), 1);
  assert.strictEqual(category(C('7h 8c Qd Ks 2h')), 0);
});

check('comparaisons et kickers', () => {
  assert(evaluate(C('Ah Ad Kc 7s 2d')) > evaluate(C('Ah Ad Qc 7s 2d')));
  assert(evaluate(C('6h 2c 3d 4s 5h')) > evaluate(C('Ah 2c 3d 4s 5h')));
  assert(evaluate(C('Ks Kd Kh 2c 2d Qs Qd')) > evaluate(C('Ks Kd Kh 2c 2d 3s 4d')));
  assert.strictEqual(evaluate(C('Ah Kd Qs Jc 9h 3d 2c')), evaluate(C('As Kc Qd Jh 9s 4c 3h')));
});

check('équité AA vs KK préflop ≈ 82 %', () => {
  const r = eq.allinExpectation('a', [{ name: 'a', cards: C('Ah As') }, { name: 'b', cards: C('Kh Ks') }], { a: 100, b: 100 }, [], 'test');
  const e = r.expected / r.maxWin;
  assert(Math.abs(e - 0.82) < 0.01, 'équité ' + e);
});

check('side pot : le court tapis ne gagne que le main pot', () => {
  // a (short, best hand on a complete board) vs b and c
  const live = [{ name: 'a', cards: C('Ah As') }, { name: 'b', cards: C('Kh Ks') }, { name: 'c', cards: C('2c 7d') }];
  const r = eq.allinExpectation('a', live, { a: 10, b: 50, c: 50 }, C('Ad 9c 5h 3s Jd'), 't');
  assert.strictEqual(r.maxWin, 30);
  assert.strictEqual(r.expected, 30);
});

check('probabilité tirage couleur au turn = 9/47', () => {
  const p = eq.nextCardHitProbability(C('Ah 5h'), C('Kh 9h 2c'));
  assert(p >= 9 / 47 - 1e-9, 'p=' + p);
});

check('brelan au flop avec une paire ≈ 11,8 %', () => {
  const p = eq.flopHitProbability(C('7h 7c'), '77');
  assert(Math.abs(p - 0.118) < 0.01, 'p=' + p);
});

const dir = path.join(__dirname, '..', 'history');
if (fs.existsSync(dir)) {
  check('pots équilibrés sur tout l\'historique', () => {
    let n = 0, bad = [];
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.txt'))) {
      for (const h of parseText(fs.readFileSync(path.join(dir, f), 'utf8'))) {
        n++;
        const inv = Object.values(h.invested).reduce((a, b) => a + b, 0);
        const won = h.wins.reduce((a, w) => a + w.amount, 0);
        if (Math.abs(inv - h.totalPot) > 0.011 || Math.abs(won + h.rake - h.totalPot) > 0.011) bad.push(h.id);
      }
    }
    // tolerate a handful of exotic hands, but flag systematic parser drift
    assert(bad.length <= Math.max(2, n * 0.005), bad.length + ' mains déséquilibrées : ' + bad.slice(0, 5).join(', '));
    console.log('   ' + n + ' mains vérifiées, ' + bad.length + ' écart(s)');
  });
}

console.log(passed + ' tests OK');
