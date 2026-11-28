#!/usr/bin/env node
'use strict';
// Parses every hand history in history/, computes per-hand features and writes:
//   dist/index.html  self-contained dashboard (data inlined, works offline)
//   dist/hands.json  per-hand features
//   dist/stats.json  aggregated stats (all hands)
//   dist/report.md   LLM-ready report (all hands)
// When run in GitHub Actions, also writes the job summary.

const fs = require('fs');
const path = require('path');
const { parseText } = require('../src/parser');
const { computeFeatures } = require('../src/features');
const PokerStats = require('../src/stats');
const PokerReport = require('../src/report');

const ROOT = path.join(__dirname, '..');
const HISTORY = process.env.HISTORY_DIR || path.join(ROOT, 'history');
const DIST = path.join(ROOT, 'dist');

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listFiles(p);
    return /\.txt$/i.test(e.name) ? [p] : [];
  });
}

function main() {
  const t0 = Date.now();
  const files = listFiles(HISTORY);
  const seen = new Set();
  const features = [];
  let skipped = 0;
  for (const file of files) {
    for (const hand of parseText(fs.readFileSync(file, 'utf8'))) {
      if (seen.has(hand.id)) continue;
      seen.add(hand.id);
      try {
        features.push(computeFeatures(hand));
      } catch (e) {
        skipped++;
        console.warn('Main ' + hand.id + ' ignorée : ' + e.message);
      }
    }
  }
  features.sort((a, b) => (a.t < b.t ? -1 : 1));
  console.log(files.length + ' fichiers, ' + features.length + ' mains uniques' + (skipped ? ', ' + skipped + ' ignorées' : ''));

  const agg = PokerStats.aggregate(features);
  const report = PokerReport.build(agg, 'aucun (toutes les mains)');
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, 'hands.json'), JSON.stringify(features));
  fs.writeFileSync(path.join(DIST, 'stats.json'), JSON.stringify(agg, null, 1));
  fs.writeFileSync(path.join(DIST, 'report.md'), report);

  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const meta = { built: new Date().toISOString(), files: files.length, hands: features.length };
  const html = read('web/index.html')
    .replace('/*__STYLE__*/', () => read('web/style.css'))
    .replace('/*__DATA__*/', () => 'window.HANDS=' + JSON.stringify(features).replace(/</g, '\\u003c') + ';window.META=' + JSON.stringify(meta) + ';')
    .replace('/*__STATS__*/', () => read('src/stats.js'))
    .replace('/*__REPORT__*/', () => read('src/report.js'))
    .replace('/*__APP__*/', () => read('web/app.js'));
  fs.writeFileSync(path.join(DIST, 'index.html'), html);

  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  console.log('Build terminé en ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s → dist/');
}

main();
