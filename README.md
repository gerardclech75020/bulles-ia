# Bulles d'IA

Annuaire libre et bilingue (FR/EN) des applications d'IA générative. PWA sans dépendance ni compilation.

## Lancer en local

```
node tools/serve.mjs
```

Puis ouvrir http://localhost:8080. Avec ce serveur, le bouton « Analyser » contrôle aussi chaque site en direct.

## Mettre à jour le contenu

1. Modifier `tools/catalogue.txt` (une plateforme par ligne, format expliqué en tête de fichier). Les catégories et leurs couleurs sont dans `data/categories.json`.
2. `node tools/build.mjs` contrôle les erreurs et régénère `data/platforms.json`.
3. `node tools/analyse.mjs` repère les sites disparus, redirigés ou dont le titre a changé, et écrit `data/health.json`.

L'analyse automatique ne trouve ni les nouvelles plateformes ni les nouvelles notes : les sites d'avis bloquent les robots. Ces ajouts demandent une recherche.

## Mettre en ligne

Le dossier contient `.github/workflows/pages.yml` : poussé sur la branche `main` d'un dépôt GitHub (Settings > Pages > Source : GitHub Actions), il publie le site et relance l'analyse chaque lundi. Tout autre hébergement statique en HTTPS convient aussi ; le dossier `tools/` n'y est pas nécessaire. En ligne, le bouton « Analyser » récupère le dernier catalogue publié et affiche les changements.

## Don

Renseigner `don.paypal` et/ou `don.cagnotte` dans `config.js`.

## Propositions de plateformes

Renseigner `githubRepo` dans `config.js` : le formulaire ouvre alors un ticket prérempli dans ce dépôt.
