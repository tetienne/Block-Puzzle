# Block Puzzle

Jeu de puzzle web : glissez trois pièces à la fois sur une grille 8×8, complétez lignes et colonnes, enchaînez les combos.

HTML/CSS/JS sans dépendance ni build.

```sh
npm start   # http://localhost:8080
npm test    # règles du jeu
```

- `js/logic.js` : règles pures (pièces, placement, score, tirage)
- `js/main.js` : rendu canvas, glisser-déposer, animations, écrans
- `js/audio.js` : sons synthétisés (WebAudio)

Le dossier se déploie tel quel (GitHub Pages, Netlify, S3…).

## Score

- +1 par case posée
- lignes effacées en un coup : 20 / 80 / 220 / 440 / 720 / 1050, multiplié par le combo
- le combo tient tant qu'une ligne est effacée tous les 4 coups au plus
- plateau vidé : +300

Polices : League Spartan et Lilita One (SIL Open Font License, voir `fonts/`).
