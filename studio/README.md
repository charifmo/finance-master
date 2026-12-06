# Budget du studio (Mes applis)

Le budget d'aménagement du studio, poste par poste, face à un plafond (80 000 MAD au départ, modifiable).
Ouvrir : `https://<site>/finance/studio/` ou la tuile 🛋️ « Studio » de « Mes applis ».

## Ce que fait l'appli

- Pour chaque article : bas / moyen / haut (fourchettes du marché à Marrakech), ton montant, ou « je ne prends pas ».
- **Acheté** : le prix réellement payé (et où) remplace l'estimation ; la barre montre le payé et le reste à payer.
- **Reste à choisir** : où le total final peut tomber (tout en bas, au moyen, tout en haut) et s'il dépassera.
- **Pistes d'économie** : quels articles passer au prix bas pour rentrer dans le plafond (jamais un poste « à ne pas
  sacrifier », jamais un article déjà acheté), un bouton par article.
- **Articles à soi** : ajoutés dans une pièce, rangés avec elle, supprimables.
- **Offres** : liens de recherche (Kitea, IKEA Maroc, Jumia, Avito, Electroplanet…) et la meilleure offre notée.
- **Exports** : Excel (CSV `;`), impression, sauvegarde / restauration `.json`.

## v1.1 — Audit d'ergonomie

- **Téléphone** : le bandeau collé en haut passe de ~320 px à ~165 px (total, jauge, marge, plafond). Le détail par pièce et
  « reste à choisir » s'ouvrent avec « ▾ détail par pièce ».
- **Pièces cliquables** : chaque pièce du bandeau est un bouton qui ouvre son premier article encore à choisir.
- **« Prochain à choisir »** : saute au prochain article sans choix ni achat (caché quand tout est choisi).
- Les raccourcis clavier (← → et 1 2 3) sont écrits sous les boutons (ordinateur).

## v1.2 — Atelier appt 5

- **📐 Atelier appt 5** (`studio/atelier.html`, bouton en haut du Budget) : le relevé des mesures de l'appartement 5, une
  mesure à la fois (valeur attendue du plan, écart orange au-delà de 3 cm, rouge au-delà de 10 cm), puis les onglets Plan,
  Chambre, Salon et Fiche de fabrication qui se recalculent avec les mesures saisies.
- Gardé sur le **serveur** (`studio/atelier_api.php` → `studio/atelier_data.json`, sinon `pending/`), le même sur le PC et
  le téléphone ; copie sur l'appareil pour travailler hors ligne ; 409 si un autre appareil a écrit entre-temps (fusion
  automatique) ; 30 copies dans `atelier_backups/` ; inclus dans la sauvegarde Telegram. Jamais commité.
- « ‹ Budget du studio » ramène au budget ; « 🧩 Mes applis » ouvre le lanceur.

## Où sont les données

- `studio/studio_api.php` : GET l'état, POST l'état complet (normalisé, borné). Une version empêche un appareil d'écraser ce
  qu'un autre vient d'écrire (409 → la page recharge et le dit).
- Fichier : `studio/studio_data.json`, sinon `pending/studio_data.json` (si PHP ne peut pas écrire dans `studio/`) ;
  30 copies dans `studio_backups/`. **Jamais commité** (`.gitignore`). Inclus dans la sauvegarde quotidienne Telegram
  (`sauvegarde.php`).
- Une copie sur l'appareil (localStorage) permet de travailler hors ligne ; elle est renvoyée dès que le serveur répond.
- `/finance/` est protégé par Caddy (basic_auth).

## Tests

`node test_cfo_engine_parity/test_studio.mjs` (stockage, normalisation, conflit, page, achats, économies, export, téléphone).
`node test_cfo_engine_parity/test_studio_atelier.mjs` (atelier : stockage, conflit, synchronisation entre deux navigateurs, onglets, téléphone).
