# Endless Tide — a tribute to Tomoyuki Asakawa

> *ゆくえなき夜に* — « vers une nuit sans destination » (1993)

Un hommage interactif à l'album **Endless Tide** de Tomoyuki Asakawa (朝川朋之).
Une seule mer de nuit, rendue en direct avec Three.js, qui change d'âme au fil des
huit morceaux. Le paysage est celui de la pochette : la colline en diagonale, les pins,
la traînée de lumière.

Le concept complet (arc, partition visuelle, direction artistique) est dans
[`docs/concept.md`](docs/concept.md).

## Lancer le site

```bash
npm install
```

```bash
npm run dev
```

Ouvrir l'URL affichée (http://localhost:5173). Pour une version de production :

```bash
npm run build
```

Le dossier `dist/` est un site statique, à héberger n'importe où (GitHub Pages, Netlify…).

## L'expérience

- **Listen with the album** : le lecteur YouTube joue l'album complet, et la mer suit
  la musique en temps réel (humeurs, caméra, titres, murmures). Si la vidéo est
  indisponible, le site bascule tout seul sur le mode sans musique.
- **Drift without music** : une mer et une harpe générées (Web Audio) remplacent l'album.
- **Cliquer sur l'eau** : un cercle de lumière et une note de harpe (gamme *yo*).
- **Morceau 5, *Tayutai*** : une lumière s'approche. Maintenir le clic pour la garder…
  jusqu'à ce qu'il faille la laisser partir.
- **Montage et souvenirs** : la plage, la colline, les pins, et trois mondes de souvenirs
  (un jardin, un chemin dans la brume, une chambre) qui apparaissent en fondu ou en images
  subliminales. Leur météo suit l'humeur du morceau.
- **Moods** : une boussole des six émotions (sombre, triste, profond, tourmenté,
  heureux, plein d'espoir) pour façonner la mer à la main.
- **Score** : écouter et marquer « ici c'est tourmenté » à la seconde près. La mer suit
  alors *ta* lecture de l'album. Exporter en JSON (« Copy as JSON ») pour l'intégrer
  définitivement dans `src/data/tracks.js`.
- **Leave your tide** : écrire ce que l'album nous a fait. Le message passe pendant le
  dernier morceau (stocké dans le navigateur pour l'instant).
- **About** : l'artiste, l'album, la lignée (Whistler, Debussy, Hokusai), crédits et sources.

### Raccourcis

| Touche | Action |
|---|---|
| Espace | lecture / pause |
| ← / → | −10 s / +10 s |
| 1 … 8 | aller au morceau |
| M · S · A | Moods · Score · About |
| F | plein écran |

### Paramètres d'URL (pratique pour vérifier une scène)

- `?t=1960` : démarre directement à 32:40 (mode sans musique, sans écran d'accueil)
- `&still` : fige l'horloge
- `&ui=0` : masque l'interface
- `&mood=storm` / `&shot=vast` / `&shot=garden:swing` : force une humeur ou un plan
- `&quality=low` ou `&quality=high` : force la qualité (le filtre « peinture » est
  désactivé sur mobile)

## Où modifier quoi

| Fichier | Contenu |
|---|---|
| `src/data/tracks.js` | minutages, titres, textes, **partition** (humeurs, plans, murmures) |
| `src/data/moods.js` | le vocabulaire des humeurs (couleurs, vagues, pluie, neige…) |
| `src/data/shots.js` | les plans de caméra (mer et mondes de souvenirs) |
| `src/worlds/*` | le jardin, le chemin, la chambre |
| `src/data/content.js` | les textes de la section About |
| `src/scene/*` | mer, ciel, colline et pins, météo, lumières, photographies, rayons |
| `src/post/post.js` | rendu « peint » (Kuwahara), bloom, grain, larmes, flou |
| `src/audio/audio.js` | mer et harpe générées |

## Crédits

Hommage de fan, sans affiliation avec Tomoyuki Asakawa ou Eastworld. La musique n'est
jouée que via le lecteur intégré de YouTube. Aucune pochette n'est reproduite : chaque
scène est une interprétation originale, calculée en direct.

Sources : Discogs (release 11622151), Rate Your Music, Album of The Year, Last.fm,
Wikipédia (ja) « 朝川朋之 », Face Music, Akiyama Music, CDJournal.
