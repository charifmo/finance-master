# Budget du studio (Mes applis)

Le budget d'aménagement du studio, poste par poste, face à un plafond (80 000 MAD au départ, modifiable).
Ouvrir : `https://<site>/finance/studio/` ou la tuile 🛋️ « Studio » de « Mes applis ».

## Ce que fait l'appli

- Pour chaque article : bas / moyen / haut (fourchettes du marché à Marrakech), ton montant, ou « je ne prends pas ».
- **Engagé** : le montant commandé ou payé (et où) remplace l'estimation ; voir v1.6 pour l'acompte et les livraisons.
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

## v1.3 — Look & feel et audit des bugs

- **Une barre Studio commune** en haut des deux pages : « 💰 Budget ⇄ 📐 Atelier » (un interrupteur) et « 🧩 Mes applis ».
- **Budget** : récapitulatif filtrable (Tous / À choisir / Choisis / Achetés, avec les nombres) ; « Chercher les offres »
  replié sur téléphone (ouvert s'il y a une offre notée) ; bas / moyen / haut sur une seule ligne au téléphone ; un achat
  se **corrige** (prix, magasin) sans l'annuler, et l'annulation demande confirmation.
- **Atelier** : saisie avec la **virgule** des claviers français (avant : refusée sans rien dire) ; bouton « = plan » (la
  mesure tombe juste → valeur du plan notée, mesure suivante) ; liste filtrable (Toutes / À prendre / Écarts) avec les
  remarques ; « Oui / Non » se désélectionne ; Entrée dans la remarque passe à la suivante ; décimales affichées « 201,5 ».
- **Bugs corrigés**
  - Conflit entre deux appareils : la page **fusionne** (ce que cet appareil a changé depuis le dernier échange, effacements
    compris, plus ce que l'autre a écrit) au lieu de jeter ses changements (Budget) ou de faire revenir une mesure effacée
    (Atelier).
  - Atelier : après 3 conflits de suite, il affichait « Enregistré sur le serveur » à tort ; serveur injoignable au
    chargement → plus jamais de nouvel essai ; dernière frappe perdue en fermant l'onglet (envoi « keepalive » maintenant).
  - Atelier : couleurs écrites avec une fonction CSS récente (page sans couleurs sur les téléphones de plus de 2 ans) ;
    position de mesure abîmée dans la copie locale → page cassée ; valeur affichée sans échappement.
  - Budget : la page s'affichait vide (0 MAD) jusqu'à la réponse du serveur, et un clic pendant ce temps était écrasé →
    la copie de l'appareil s'affiche tout de suite ; deux clics rapides sur un choix sautaient deux articles ; un fichier
    restauré avec un article abîmé donnait « NaN » ; Ctrl+1 changeait un choix.
  - Copier (relevé, fiche) marche aussi sans le presse-papiers moderne ; le message ne parle plus de « la conversation ».
  - Onglets accessibles (role="tab"), contours de focus visibles au clavier.

## v1.4 — Exporter le relevé (JSON)

- Atelier › 1. Relevé : bouton **« ⬇️ Exporter le relevé »** en haut de « Toutes les mesures ». Il envoie d'abord ce qui
  attend, puis **relit le serveur** et construit le JSON depuis l'état enregistré (si le serveur ne répond pas, il le dit et
  exporte la copie de l'appareil). Deux actions : **Copier** et **Télécharger** (`releve-appt5-AAAAMMJJ-HHMM.json`).
- Format figé :

  ```json
  { "projet": "Appt 5 - Gueliz", "version": 1, "unite": "cm", "exporte_le": "2026-12-06T15:08:32.447Z",
    "resume": { "total": 55, "mesurees": 12, "a_verifier": 2 },
    "mesures": [ { "id": "ch_mur_tv", "piece": "Chambre", "libelle": "Mur TV de la chambre", "valeur": 361.5,
                   "plan": 360, "ecart": 1.5, "remarque": "", "maj": "2026-12-06T09:30:00.000Z" } ] }
  ```

  - les 55 mesures, vides comprises (`valeur: null`), dans l'ordre de la liste ; identifiants internes tels quels ;
  - `valeur` : nombre au point décimal sans unité, `"oui"` / `"non"` pour les questions oui/non, `null` si vide ;
    `plan` et `ecart` (valeur − plan, au dixième) : `null` s'il n'y a pas de plan ou pas de valeur ;
  - `a_verifier` : les alertes affichées dans la barre (blocages + « à vérifier »), calculées sur l'état du serveur ;
  - `maj` : la date de la dernière saisie de la mesure (nouveau : gardée par le serveur pour chaque mesure ; `null` pour les
    mesures saisies avant la v1.4).

## v1.5 — Onglet « Meubles » (dimensions réglables)

- Nouvel onglet **« 2. Meubles »** (après « 1. Relevé ») : un champ par dimension (cm, au demi-centimètre, la virgule
  est acceptée), rangé par groupe — Coiffeuse, Meuble TV, TV, Lit (sommier coffre), Matelas, Tête de lit, Chevets,
  Moulures, Suspension, Canapé, Table (39 valeurs). Une valeur modifiée a une **pastille** et « par défaut … cm » en petit ;
  **↺** la remet au défaut ; **« Tout remettre »** remet tout (après confirmation).
- Seules les valeurs **modifiées** sont gardées, sur le **serveur** comme les mesures (`k` dans `atelier_data.json`,
  fusionnées entre appareils de la même façon).
- **Plus de constantes en dur** : Plan, Chambre, Salon, Fiche fabrication, alertes et plan de coupe des barres lisent ces
  valeurs et se recalculent aussitôt. Placement sur le mur TV de la chambre (depuis l'angle de la baie) : **TV centrée sur
  l'axe du lit**, **meuble TV** qui finit `tv_dep` cm après le bord droit de la TV, **coiffeuse collée à gauche** du meuble
  TV ; si la coiffeuse arrive à moins de `coif_d` cm de la baie, l'ensemble glisse vers la porte et une alerte le dit.
  L'onglet Meubles montre ce placement et les points à surveiller.
- **Export JSON v2** : `"version": 2` et, après `"mesures"`, un bloc `"meubles"` (les 39 entrées, modifiées ou non) :
  `{ "id": "coif_L", "groupe": "Coiffeuse", "libelle": "Longueur", "valeur": 70, "defaut": 70, "modifie": false }`.

## v1.6 — Engagé / reste à engager, acompte et livraisons (Budget)

- **Engagé ?** (remplace « Acheté ? ») sur chaque fiche : montant engagé, **versé** (acompte ; vide = tout versé),
  magasin, **date de livraison prévue**. Boutons « Tout est versé » et « Marquer livré ».
- Bandeau : total prévu, **Engagé** et **reste à engager** ; à droite la marge et **à verser** ; la jauge montre l'engagé en foncé.
  Un rappel « 🚚 n livraisons à venir » (rouge s'il y a du retard) ouvre la liste « À livrer ».
- **Suivi des engagements** en haut du récapitulatif : engagé, reste à engager, déjà versé, reste à verser,
  puis les livraisons à venir triées par date avec un bouton « ✓ Livré ».
- Récapitulatif : la livraison sous chaque article (en retard en rouge), filtres **Engagés** et **À livrer**.
- Export Excel : colonnes Engagé, Versé, Reste à verser, Livraison, Livré ; lignes « Total prévu » et « Reste à engager ».
- Serveur : `paye[id]` garde aussi `a` (versé, borné au montant engagé), `l` (date AAAA-MM-JJ), `ok` (livré). Les anciens achats
  restent valables (sans `a` = tout versé).

## v1.6.1 — Engagé, déjà payé, reste à payer en gros

- Dans le bandeau (toujours visible, PC et téléphone) : trois cases **Engagé**, **Déjà payé**, **Reste à payer**.
  Reste à payer = total prévu − déjà payé (ce qui reste sur l'engagé + ce qui n'est pas encore engagé).
- Partout, « versé » devient « payé » (fiche, liste, suivi, export Excel avec une ligne « Reste à payer (total) »).

## v1.7 — Finance reporte le Studio, mise à jour par fichier

- **Finance Master (v37.188)** : dans l'onglet Studio, la carte « 🛋️ Ameublement (appli Studio) » et son bouton
  « ↻ Reporter l'état depuis l'appli Studio » recopient d'un appui l'engagé, le déjà payé, le reste à payer, ce qui reste à
  engager, les livraisons, et calculent le reliquat cash après ameublement. C'est un instantané daté : aucun flux n'est créé.
- Pour ça, la page Budget écrit ses totaux avec l'état à chaque enregistrement (`resume`) ; `studio_api.php?resume=1` les rend.
  À l'ouverture, si les totaux du serveur sont absents ou dépassés, la page les réécrit.
- **Mise à jour par fichier** (format dans [MISE_A_JOUR.md](MISE_A_JOUR.md)) :
  - « Fichier pour Claude (.json) » : l'état actuel, article par article, avec une aide intégrée ;
  - « Importer une mise à jour (.json) » : aperçu des changements (fiches, choix, offres, engagements, paiements, livraisons,
    nouveaux articles, erreurs signalées), puis **Appliquer** ou Annuler. Le même fichier deux fois : « Rien à changer ».
- Les fiches de la liste peuvent être corrigées (nom, note, pièce, prix bas / haut) : gardées dans `mod` sur le serveur,
  étiquette « mis à jour » sur la fiche.
- Téléphone : le champ Plafond passe dans « ▾ détail par pièce » (le plafond reste écrit sous la marge).

## v2.0 — Sous-module de Finance, rangé par pièce, sans saut de page

- **Dans Finance (v37.192)** : l'onglet Studio a trois sous-onglets — 🏢 Projet & crédit, 🛋️ Ameublement (cette page),
  📐 Mesures & plans (l'Atelier). Les pages s'ouvrent dans Finance (`?embed=1` ou iframe : en-tête masqué), chargées à la demande.
  « Plein écran ↗ » ouvre la page seule.
- **Report automatique** : après chaque enregistrement réussi, la page envoie ses totaux à Finance (`postMessage`
  `{type:'studio-resume', resume}`, même origine) ; Finance met à jour la carte Ameublement et la dépense liée, sans question.
- **Rangé par pièce / par zone** : des onglets de pièces (Budget) et de zones (Atelier) au-dessus de la liste ; une pièce à la fois
  (gardée sur l'appareil, « Toutes » possible). Fini la liste interminable.
- **La fiche s'ouvre sous sa ligne** : toucher un article (ou une mesure) ouvre sa fiche juste en dessous ; le retoucher la replie.
  La ligne touchée ne bouge pas à l'écran ; « Précédent / Suivant » font glisser la fiche à la ligne voisine, au même endroit.
  Plus aucun `scrollIntoView` qui ramène en haut, plus de passage automatique à l'article suivant après un choix (ni après « = plan »).
  Le code commun est dans `inline.js` (`ancrer`, `montrer`, `prevenirFinance`).
- **Téléphone** : trois vues — Articles, Suivi (engagements, livraisons, pistes d'économie), Outils (ajouter, remplir d'un coup,
  exports, fichier pour Claude). Sur ordinateur : la liste à gauche, le suivi et les outils à droite.

## Où sont les données

- `studio/studio_api.php` : GET l'état, POST l'état complet (normalisé, borné). Une version empêche un appareil d'écraser ce
  qu'un autre vient d'écrire (409 → la page fusionne ses changements avec ceux de l'autre appareil, renvoie et le dit).
- Fichier : `studio/studio_data.json`, sinon `pending/studio_data.json` (si PHP ne peut pas écrire dans `studio/`) ;
  30 copies dans `studio_backups/`. **Jamais commité** (`.gitignore`). Inclus dans la sauvegarde quotidienne Telegram
  (`sauvegarde.php`).
- Une copie sur l'appareil (localStorage) permet de travailler hors ligne ; elle est renvoyée dès que le serveur répond.
- `/finance/` est protégé par Caddy (basic_auth).

## Tests

`node test_cfo_engine_parity/test_studio.mjs` (stockage, normalisation, conflit, page, achats, économies, export, téléphone).
`node test_cfo_engine_parity/test_studio_atelier.mjs` (atelier : stockage, conflit, synchronisation et fusion entre deux navigateurs, effacement, virgule, « = plan », filtre, export JSON, meubles réglables, onglets, téléphone).

## v2.1 — le Studio, module natif de Finance (Finance 37.193)

- Dans Finance (onglet Studio › Ameublement et Mesures & plans), le Studio n'est plus une page glissée dans un cadre : Finance dessine
  elle-même l'ameublement et les mesures, avec son thème clair. Le bandeau fixe de Finance y est masqué (seul le ruban du voyage reste).
- `core.js` : les données et les calculs communs (articles, totaux, résumé, mesures, plans en SVG) sous `window.StudioCore`,
  chargés par Finance. Les données restent sur `studio_api.php` et `atelier_api.php` : les mêmes que les pages seules.
- `atelier.html?embed=1&vue=plans` : seulement les plans et la fiche de fabrication (utilisé par la vue Plans de Finance).
- Intégrées (iframe ou `?embed=1`), les pages prennent toujours le thème clair.

## v2.2 — le plan coté (Finance 37.194)

- `StudioCore.atelier.planGeneral(cotes, sel, petit)` : le plan d'une pièce (ou de tout l'appartement) avec toutes ses cotes,
  colorées selon l'écart, décalées en couloirs quand elles se chevauchent, cliquables (`data-cote`).
- Finance › Studio › Mesures : grand plan par pièce + fiche de la cote choisie + liste courte (PC : côte à côte ; téléphone : plan et fiche collés en haut).
