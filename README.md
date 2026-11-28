# Poker Analysis

Analyse automatique de mes historiques de mains **Betclic** (Cash Game, Spin & Rush, tournois SKO / KO / classiques).
À chaque `git push`, une GitHub Action recalcule toutes les statistiques et publie un dashboard filtrable.

## Utilisation

1. Exporter l'historique depuis Betclic (fichiers `xxxx_ExportHH_AAAA-M-J.txt`).
2. Déposer les fichiers dans [`history/`](history/) (les sous-dossiers sont acceptés, les mains en double sont ignorées).
3. `git add history && git commit -m "Nouvelles mains" && git push`

L'Action **Analyse poker** produit alors :

| Où | Quoi |
|---|---|
| Onglet *Actions* → le run → *Summary* | Le rapport complet (profil, stats, fuites, chance, tournois, plus gros pots) directement lisible |
| GitHub Pages (`https://<user>.github.io/poker-analysis/`) | Le dashboard interactif (voir plus bas pour l'activer) |
| Artefact `poker-dashboard` du run | Le même dashboard en `index.html` autonome (s'ouvre hors ligne) + `report.md`, `stats.json`, `hands.json` |

## Le dashboard

- **Filtres multi-sélection** cumulables : format (Cash, Spin, **SKO + KO**…), jeu / tournoi, buy-in, mois, nombre de joueurs, position, tapis effectif, période. « ou » à l'intérieur d'un groupe, « et » entre groupes. Les filtres sont dans l'URL : un lien garde la sélection.
- **Vue d'ensemble** : profil de joueur (TAG, LAG, Nit, Calling station, Maniac…), fuites détectées avec conseil, courbe de gains réelle vs EV, plus de 20 statistiques avec repères de régulier gagnant (pondérés selon HU / 3-max / 6-max / full ring).
- **Grille des mains** 13×13 : maîtrise (0–100), EV et net par main, VPIP / PFR, % gagné, fréquence ; clic sur une case = liste des coups joués.
- **Chance** : indice global 0–100 (50 = chance normale) qui combine
  - les all-in : équités exactes au moment du tapis (side pots inclus) comparées au résultat réel,
  - les mains touchées au flop/turn/river vs probabilités exactes,
  - les mains premium reçues vs 2,56 % attendus ;
  - plus le détail des paires, brelans au flop, tirages couleur.
- **Tournois & Spins** : ROI, ITM, bounties, multiplicateurs, place de chaque partie.
- **Segments** : résultats par position, format, taille de table, profondeur, mois, jeu.
- **Mains jouées** : recherche (`AKs`, `77`, `Ah`), tri par pertes / gains / bad beats.
- **Exports** des données *filtrées* : `Copier pour LLM` (rapport Markdown avec consigne de coaching incluse), `Rapport .md`, `Stats .json`, `Mains .csv`.

Montants en big blinds (bb) pour comparer cash, spins et tournois ; « EV » = résultat ajusté de la chance aux all-in.

## Activer GitHub Pages

*Settings → Pages → Build and deployment → Source : **GitHub Actions***, puis relancer l'Action.

- Repo **public** : le déploiement est automatique. ⚠️ Le site est alors public et contient les pseudos des adversaires.
- Repo **privé** : Pages n'est disponible qu'avec un plan payant. Dans ce cas, créer la variable `ENABLE_PAGES = true` (*Settings → Secrets and variables → Actions → Variables*). Sans elle, utiliser l'artefact `poker-dashboard` et le résumé du run.

## En local

```bash
npm test        # vérifie l'évaluateur, les équités et la cohérence des pots
npm run build   # génère dist/index.html, dist/report.md, dist/stats.json
```

Aucune dépendance : Node 18+ suffit.

## Structure

```
history/            exports Betclic (.txt)
src/parser.js       lecture du format Betclic (blindes mortes, mises non suivies…)
src/features.js     stats par main : positions, préflop, postflop, EV all-in, événements de chance
src/equity.js       équités (exact flop/turn, Monte-Carlo 20 000 tirages préflop) et probabilités
src/cards.js        évaluateur de mains 5 à 7 cartes
src/stats.js        agrégation, profil, repères, fuites, grille, indice de chance (partagé UI + Action)
src/report.js       rapport Markdown pour LLM (partagé UI + Action)
web/                interface (HTML/CSS/JS sans dépendance)
scripts/build.js    génère dist/
scripts/test.js     tests
```
