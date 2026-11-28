// Markdown report meant to be pasted into an LLM for coaching. Shared by the
// browser UI and the Node build (UMD: window.PokerReport or module.exports).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PokerReport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const f1 = v => (v == null || isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1));
  const f2 = v => (v == null || isNaN(v) ? '–' : (Math.round(v * 100) / 100).toFixed(2));
  const sign = v => (v == null ? '–' : (v > 0 ? '+' : '') + f1(v));

  function table(headers, rows) {
    return ['| ' + headers.join(' | ') + ' |', '|' + headers.map(() => '---').join('|') + '|']
      .concat(rows.map(r => '| ' + r.join(' | ') + ' |')).join('\n');
  }

  function groupTable(title, rows) {
    return '### ' + title + '\n\n' + table(
      ['Groupe', 'Mains', 'VPIP %', 'PFR %', 'Net (bb)', 'bb/100', 'EV bb/100'],
      rows.map(r => [r.key, r.n, f1(r.vpip), f1(r.pfr), sign(r.net), sign(r.bb100), sign(r.ev100)]),
    );
  }

  function build(agg, filterText) {
    const r = agg.results, st = agg.stats, refs = agg.refs, lk = agg.luck;
    const out = [];
    out.push('# Analyse de mon jeu de poker (Betclic)');
    out.push('');
    out.push('> **Consigne pour l\'IA :** tu es un coach de poker expérimenté (NLHE, cash 6-max, Spin & Rush 3-max, MTT KO/SKO). ' +
      'À partir des statistiques ci-dessous, identifie mon profil, mes 5 plus grosses fuites (leaks) par ordre d\'impact sur mon winrate, ' +
      'et donne-moi un plan de travail concret (ranges, spots, exercices). Tiens compte de la taille d\'échantillon et du format (profondeur de tapis, nombre de joueurs). ' +
      'Les montants sont en big blinds (bb) ; « EV » = résultat ajusté de la chance aux all-in.');
    out.push('');
    out.push('## Contexte');
    out.push('');
    out.push('- Filtres appliqués : ' + (filterText || 'aucun (toutes les mains)'));
    out.push('- Période : ' + (agg.period[0] || '').slice(0, 10) + ' → ' + (agg.period[1] || '').slice(0, 10));
    out.push('- Mains : ' + r.n + (r.cashHands ? ' (dont ' + r.cashHands + ' en cash, net cash ' + f2(r.cashNet) + ' €)' : ''));
    out.push('- Répartition par taille de table : ' + Object.entries(refs.mix).map(([k, v]) => ({ HU: 'heads-up', '3': '3 joueurs', '4-6': '4–6 joueurs', '7+': '7+ joueurs' }[k] || k) + ' : ' + v + ' mains').join(', '));
    out.push('- Résultat : ' + sign(r.net) + ' bb (' + sign(r.bb100) + ' bb/100) — ajusté all-in EV : ' + sign(r.ev) + ' bb (' + sign(r.ev100) + ' bb/100)');
    out.push('');
    out.push('## Profil');
    out.push('');
    out.push('**' + agg.profile.label + '**' + (agg.profile.tags.length ? ' — ' + agg.profile.tags.join(', ') : ''));
    out.push('');
    out.push(agg.profile.desc);
    out.push('');
    out.push('## Statistiques clés');
    out.push('');
    const rows = Object.values(st).map(s => [
      s.label, s.ratio ? f2(s.v) : f1(s.v) + (s.v == null ? '' : ' %'), s.n,
      refs[s.key] ? refs[s.key][0] + '–' + refs[s.key][1] : '', s.desc,
    ]);
    out.push(table(['Stat', 'Valeur', 'Échantillon', 'Repère reg gagnant', 'Définition'], rows));
    out.push('');
    out.push('## Fuites détectées automatiquement');
    out.push('');
    if (!agg.leaks.length) out.push('Aucune stat hors des repères (avec un échantillon suffisant).');
    for (const l of agg.leaks) {
      out.push('- **' + l.label + '** ' + f1(l.value) + ' (repère ' + l.ref[0] + '–' + l.ref[1] + ', n=' + l.n + ') : ' + l.direction + '. ' + l.advice);
    }
    out.push('');
    out.push('## Résultats par segment');
    out.push('');
    out.push(groupTable('Par position', agg.byPos)); out.push('');
    out.push(groupTable('Par format', agg.byFmt)); out.push('');
    out.push(groupTable('Par nombre de joueurs à table', agg.byTable)); out.push('');
    out.push(groupTable('Par tapis effectif', agg.byStack)); out.push('');
    out.push(groupTable('Par mois', agg.byMonth)); out.push('');
    out.push(groupTable('Par jeu / tournoi', agg.byGame)); out.push('');

    const T = agg.tournaments;
    if (T.list.length) {
      out.push('## Tournois et Spins');
      out.push('');
      out.push(table(['Format', 'Parties', 'Résultat connu', 'Buy-ins €', 'Gains €', 'Bounties €', 'Profit €', 'ROI %', 'ITM %', '1re place %', 'Place moy.'],
        T.summary.concat([T.total]).map(g => [g.fmt, g.count, g.known, f2(g.buyins), f2(g.prizes), f2(g.bounties), f2(g.profit), f1(g.roi), f1(g.itmPct), f1(g.winPct), f1(g.avgFin)])));
      if (Object.keys(T.multipliers).length) out.push('\nMultiplicateurs Spin : ' + Object.entries(T.multipliers).map(([k, v]) => k + ' ×' + v).join(', '));
      out.push('');
    }

    out.push('## Indice de chance');
    out.push('');
    out.push('**Score global : ' + lk.score + '/100 (' + lk.verdict + ', z=' + f2(lk.z) + ')** — 50 = chance moyenne.');
    out.push('');
    out.push(table(['Composante', 'Occasions', 'Attendu', 'Réel', 'Indice (100 = normal)', 'z-score'],
      Object.values(lk.parts).map(p => [p.label, p.n, f1(p.expected), f1(p.actual), f1(p.index), f2(p.z)])
        .concat(Object.values(lk.extra).map(p => [p.label, p.n, f1(p.expected), f1(p.actual), f1(p.index), '']))));
    out.push('');
    out.push('Écart réel − EV sur les all-in : ' + sign(lk.parts.allin.evDiffBB) + ' bb.');
    out.push('');

    const cells = Object.values(agg.grid).filter(c => c.n > 0);
    const top = cells.filter(c => c.n >= 3).sort((a, b) => b.ev - a.ev);
    out.push('## Mains : meilleures et pires (EV ajusté, min. 3 occurrences)');
    out.push('');
    const handRow = c => [c.hc, c.n, f1(c.vpipPct), f1(c.pfrPct), sign(c.net), sign(c.ev), c.mastery];
    out.push(table(['Main', 'Reçue', 'VPIP %', 'PFR %', 'Net bb', 'EV bb', 'Maîtrise /100'], top.slice(0, 15).map(handRow)));
    out.push('');
    out.push(table(['Main', 'Reçue', 'VPIP %', 'PFR %', 'Net bb', 'EV bb', 'Maîtrise /100'], top.slice(-15).reverse().map(handRow)));
    out.push('');
    out.push('## Plus gros pots (lignes d\'action, montants en bb)');
    out.push('');
    out.push('Notation : F=fold, X=check, C=call, B=bet, R=raise (montant total), AI=all-in, SD=abattage.');
    out.push('');
    const handLine = h => '- ' + h.t.slice(0, 10) + ' ' + h.fmt + ' ' + h.np + 'j, Hero ' + h.pos + ' ' + h.c + ' (' + h.eff + 'bb eff.) → ' + sign(h.net) + ' bb' + (h.ai ? ' (EV ' + sign(h.ev) + ')' : '') + '\n  ' + h.line;
    out.push('### Plus grosses pertes');
    out.push('');
    out.push(agg.biggest.losses.map(handLine).join('\n'));
    out.push('');
    out.push('### Plus gros gains');
    out.push('');
    out.push(agg.biggest.wins.map(handLine).join('\n'));
    out.push('');
    return out.join('\n');
  }

  return { build };
});
