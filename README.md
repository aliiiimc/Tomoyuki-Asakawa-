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
- **Explore the coast (mode jouable)** : déambuler librement en première personne sur
  une **côte unifiée** reliant la plage, la colline aux pins, le chemin *Michi* (`道`),
  le jardin fleuri et sa balançoire, la maison côtière surplombant la mer, et les fonds
  sous-marins (nage et plongée libre). Bascule instantanée entre **Explore** et **Cinema**
  à tout moment (`V` ou bouton HUD), ou voyage direct via **Places** (`P`).
- **Drift without music** : une mer, des pas sur le sable/bois/herbe et une harpe
  générés (Web Audio, gammes japonaises *yo*, *hirajōshi*, *insen*) remplacent l'album.
- **Interactions** : cliquer ou appuyer sur `R` pour créer un cercle de lumière et une
  note de harpe ; appuyer sur `E` près de la balançoire du jardin pour la pousser ou près
  de la chaise de la chambre pour contempler la mer par la fenêtre.
- **Morceau 5, *Tayutai*** : une lumière s'approche. Maintenir le clic pour la garder…
  jusqu'à ce qu'il faille la laisser partir.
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
| V / Tab | basculer **Explore** (libre) ↔ **Cinema** (guidé) |
| ZQSD / WASD / Flèches | marcher, grimper, nager (en mode Explore) |
| Souris (clic pour verrouiller) | regarder autour de soi |
| Espace / C (ou Ctrl) | sauter / monter et plonger sous l'eau (Explore) · lecture/pause (Cinema) |
| Shift | marcher plus vite |
| E | interagir (balançoire, chaise devant la fenêtre) |
| R | lancer un cercle de harpe sur l'eau |
| P · M · S · A | Places · Moods · Score · About |
| 1 … 8 | aller au morceau |
| F | plein écran |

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
| `src/world/terrain.js` | île côtière unifiée, reliefs, biomes, chemin *Michi*, points de repère |
| `src/world/foliage.js` | pins noirs 3D, grand arbre & balançoire physique, herbes au vent, fleurs 3D, poteaux, lanternes, rochers |
| `src/world/house.js` | maison côtière explorable (chambre, véranda, rideaux animés, pluie sur vitre, lampe *andon*) |
| `src/player/controller.js` | contrôleur 1re personne (marche, collisions, nage/plongée, interactions) |
| `src/data/tracks.js` | minutages, titres, textes, **partition** (humeurs, plans, murmures) |
| `src/data/moods.js` | le vocabulaire des humeurs (couleurs, vagues, pluie, neige…) |
| `src/data/shots.js` | les plans de caméra sur l'île unifiée |
| `src/data/content.js` | les textes de la section About |
| `src/scene/*` | mer, ciel, météo, lumières, photographies, rayons |
| `src/post/post.js` | rendu impressionniste doux, bloom, grain, larmes, flou |
| `src/audio/audio.js` | mer, harpe générée multi-gammes, filtre sous-marin et bruits de pas |

## Crédits

Hommage de fan, sans affiliation avec Tomoyuki Asakawa ou Eastworld. La musique n'est
jouée que via le lecteur intégré de YouTube. Aucune pochette n'est reproduite : chaque
scène est une interprétation originale, calculée en direct.

Sources : Discogs (release 11622151), Rate Your Music, Album of The Year, Last.fm,
Wikipédia (ja) « 朝川朋之 », Face Music, Akiyama Music, CDJournal.
