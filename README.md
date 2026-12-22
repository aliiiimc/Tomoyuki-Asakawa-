# Endless Tide — a tribute to Tomoyuki Asakawa

> *ゆくえなき夜に* — « vers une nuit sans destination » (1993)

Un hommage interactif à l'album **Endless Tide** de Tomoyuki Asakawa (朝川朋之).
Une seule mer de nuit, rendue en direct avec Three.js, qui change d'âme au fil des
huit morceaux. Le paysage est celui de la pochette : la colline en diagonale, les pins,
la traînée de lumière. Au large, un volcan enneigé répond à Hokusai ; au-dessus, de vrais
nuages passent devant la lune ou le soleil, et la mer les reflète.

Le concept complet (arc, partition visuelle, direction artistique) est dans
[`docs/concept.md`](docs/concept.md).

## Lancer le site

```bash
npm ci
```

```bash
npm run dev
```

Ouvrir l'URL affichée (http://localhost:5173). Pour une version de production :

```bash
npm run build
```

Le dossier `dist/` est un site statique, à héberger n'importe où (GitHub Pages, Netlify…).
Les tests de relief, de parcours et de collision se lancent avec `npm test`.

## L'image

Tout est calculé en direct, sans aucune image ni modèle importé :

- **La mer** : houle en huit bandes, rides de vent au pixel, chemin de lumière physique,
  reflets de l'île, des montagnes et des nuages, crêtes translucides, lagon et écume.
- **Le ciel** : cumulus volumétriques et cirrus, halo, Voie lactée, étoile filante de temps
  en temps. La lune devient soleil selon l'humeur (`sun`).
- **Les montagnes** : un cône à la Fuji et des chaînes sculptées par une vraie simulation
  d'érosion (`npm run bake:mountains`, une trentaine de secondes, résultat livré avec le
  site). Neige dans les couloirs, forêts sur les éperons, brume en bas, et un horizon
  laissé ouvert sous la lumière.
- **L'île** : ombres portées, herbe brin à brin où passent les rafales, pins *kuromatsu*
  en plateaux, grand cerisier en fleur, hydrangéas, falaises, mouettes et pétales au vent.
- **Le mouvement** : une caméra qui part et arrive en douceur, un regard et une foulée
  amortis en mode Explore. Le réglage système « réduire les animations » est respecté.
- **La fluidité d'abord** : si la machine peine, la résolution et la densité de l'herbe
  baissent d'elles-mêmes (sauf si `quality` est imposé dans l'URL).

## L'expérience

- **Listen with the album** : le lecteur YouTube joue l'album complet, et la mer suit
  la musique en temps réel (humeurs, caméra, titres, murmures). Si la vidéo est
  indisponible, le site bascule tout seul sur le mode sans musique.
- **Explore the coast (mode jouable)** : déambuler librement en première personne sur
  une **côte 3D continue** : criques, falaises, jetée, colline aux pins, chemin *Michi*
  (`道`), jardin et maison côtière, jusqu'aux récifs sous-marins. Le relief sur lequel
  on marche est celui que l'on voit. On peut suivre la carte dans **Places** (`P`),
  épingler une direction et rejoindre un lieu à pied, ou s'y rendre directement.
  `V` et le bouton de mode basculent entre **Explore** et **Cinema**.
- **Drift without music** : une mer, du vent, de la pluie, des pas sur le sable/bois/herbe
  et une harpe générés (Web Audio, gammes japonaises *yo*, *hirajōshi*, *insen*) remplacent l'album.
- **Interactions** : cliquer ou appuyer sur `R` pour créer un cercle de lumière et une
  note de harpe ; appuyer sur `E` près de la balançoire du jardin pour la pousser ou près
  de la chaise de la chambre pour contempler la mer par la fenêtre.
- **Morceau 5, *Tayutai*** : une lumière s'approche. Maintenir le clic pour la garder…
  jusqu'à ce qu'il faille la laisser partir.
- **Sound** (icône haut-parleur) : un curseur pour la harpe, la mer, le vent, la pluie et
  les pas, plus l'album quand il joue. Le réglage est gardé dans le navigateur.
- **Moods** : une boussole des six émotions (sombre, triste, profond, tourmenté,
  heureux, plein d'espoir) pour façonner le monde à la main.
- **Score** : écouter et marquer « ici c'est tourmenté » à la seconde près. Exporter en
  JSON (« Copy as JSON ») pour l'intégrer définitivement dans `src/data/tracks.js`.
- **Leave your tide** : écrire ce que l'album nous a fait. Le message passe pendant le
  dernier morceau (stocké dans le navigateur pour l'instant).
- **About** : l'artiste, l'album, la lignée (Whistler, Debussy, Hokusai), crédits et sources.

### Raccourcis

| Touche | Action |
|---|---|
| V | basculer **Explore** (libre) ↔ **Cinema** (guidé) ; Tab reste disponible pour la navigation au clavier hors verrouillage souris |
| ZQSD / WASD / Flèches | marcher, grimper, nager (en mode Explore) |
| Souris (glisser ou cliquer pour verrouiller) | regarder autour de soi |
| J / L · Page préc. / Page suiv. | orienter le regard au clavier |
| Espace / C (ou Ctrl) | sauter / monter et plonger sous l'eau (Explore) · lecture/pause (Cinema) |
| Shift | marcher plus vite |
| E | interagir (balançoire, siège, belvédère) |
| Début (Home) | revenir à un point de départ sûr |
| R | lancer un cercle de harpe sur l'eau |
| P · M | Places · Moods |
| S · A | Score · About en mode Cinema (boutons disponibles en mode Explore) |
| 1 … 8 | aller au morceau |
| F | plein écran |

**Sur écran tactile** : joystick pour se déplacer, glisser sur la scène pour
regarder, et commandes à l'écran pour interagir, sauter ou plonger.

### Paramètres d'URL (pratique pour vérifier une scène)

- `?mode=explore` / `&place=beach|hill|path|garden|room|deep` : démarrer en mode jouable à un lieu précis
- `?t=1960` : démarre directement à 32:40 (mode sans musique, sans écran d'accueil)
- `&still` : fige l'horloge
- `&ui=0` : masque l'interface
- `&mood=storm` / `&shot=vast` / `&shot=garden:swing` : force une humeur ou un plan
- `&quality=low` ou `&quality=high` : force la qualité

## Où modifier quoi

| Fichier | Contenu |
|---|---|
| `src/world/terrain.js` | relief continu jusque sous l'eau, surface de collision, biomes, chemin *Michi* et points de repère |
| `src/world/mountains.js` | le volcan et les chaînes à l'horizon : roche, neige, forêts, lumière |
| `tools/bake-mountains.mjs` | l'érosion qui sculpte ces chaînes ; écrit `src/data/ranges.js` |
| `src/world/grassField.js` | l'herbe autour du regard |
| `src/render/*` | nuages, ombres, reflets, adaptation à la machine |
| `src/world/foliage.js`, `botany.js`, `coastalCraft.js` | pins, cerisier, fleurs, jardin et balançoire, jetée, repères et collisions des décors |
| `src/world/house.js`, `atelier.js` | maison côtière, véranda, chambre et objets artisanaux |
| `src/player/`, `src/ui/wayfinder.js` | marche et nage, souris/clavier/tactile, orientation et carte de l'île |
| `src/data/tracks.js` | minutages, titres, textes, **partition** (humeurs, plans, murmures) |
| `src/data/moods.js` | le vocabulaire des humeurs (couleurs, soleil ou lune, nuages, vagues, pétales, pluie, neige…) |
| `src/data/shots.js` | les plans de caméra sur l'île unifiée |
| `src/data/content.js` | les textes de la section About |
| `src/scene/*` | mer, écume et profondeur, ciel, météo, lumières, vie marine, mouettes et pétales, photographies et rayons |
| `src/post/post.js` | rendu impressionniste doux, bloom, grain, larmes, flou |
| `src/audio/mix.js` | les curseurs du panneau Sound et leurs valeurs par défaut |
| `src/audio/audio.js` | mer, vent, pluie, harpe générée multi-gammes, filtre sous-marin et bruits de pas |

## Crédits

Hommage de fan, sans affiliation avec Tomoyuki Asakawa ou Eastworld. La musique n'est
jouée que via le lecteur intégré de YouTube. Aucune pochette n'est reproduite : chaque
scène est une interprétation originale, calculée en direct.

Sources : Discogs (release 11622151), Rate Your Music, Album of The Year, Last.fm,
Wikipédia (ja) « 朝川朋之 », Face Music, Akiyama Music, CDJournal.
