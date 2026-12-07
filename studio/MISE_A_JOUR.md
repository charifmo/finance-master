# Budget du studio — fichier de mise à jour (format v1)

Ce fichier sert à mettre à jour l'appli **Budget du studio** sans tout retaper : fiches des articles (« spec »),
choix, offres, engagements, paiements et livraisons. Claude (ou toi) le prépare, puis tu l'importes.

## Le parcours

1. Dans l'appli : **« Fichier pour Claude (.json) »** télécharge l'état actuel dans ce format.
2. Tu donnes ce fichier à Claude, avec tes devis, factures, reçus ou nouvelles mesures. Claude change les valeurs.
3. Dans l'appli : **« Importer une mise à jour (.json) »** ouvre le fichier rendu par Claude.
4. La liste des changements s'affiche. Rien n'est modifié tant que tu n'as pas appuyé sur **Appliquer**.
5. Après « Appliquer », c'est enregistré sur le serveur. Finance Master voit les nouveaux totaux au prochain appui sur
   « ↻ Reporter l'état depuis l'appli Studio ».

## Le format

```json
{
  "appli": "budget-studio",
  "type": "mise-a-jour",
  "version": 1,
  "date": "2026-12-07",
  "note": "Devis du menuisier et facture Kitea",
  "plafond": 85000,
  "articles": [
    { "id": "0", "engage": { "montant": 9500, "paye": 3000, "ou": "Kitea", "date": "2026-12-01", "livraison": "2026-12-20", "livre": false } },
    { "id": "6", "note": "180 × 38 × 34, 3 tiroirs, noir mat, poignées laiton", "bas": 2800, "haut": 4200, "choix": { "montant": 3600 } },
    { "id": "3", "choix": "moyen", "offre": { "prix": 1650, "vendeur": "IKEA Maroc" } },
    { "piece": "Balcon", "nom": "Olivier en pot", "bas": 400, "haut": 700, "choix": "bas" }
  ]
}
```

| Champ | Sens |
|---|---|
| `appli`, `type` | Obligatoires, toujours `"budget-studio"` et `"mise-a-jour"`. |
| `note` | Facultatif : une phrase affichée dans l'aperçu. |
| `plafond` | Facultatif : le plafond du budget (MAD, au moins 1 000). |
| `articles[].id` | L'identifiant d'un article existant : garde-le tel quel. Pour un **nouvel article**, ne mets pas d'`id`. |
| `piece`, `nom`, `note`, `bas`, `haut` | La fiche (« spec ») : pièce, nom, description, fourchette de prix en MAD. Pour un nouvel article, `nom` et `bas` sont obligatoires. |
| `choix` | `"bas"`, `"moyen"`, `"haut"`, `"exclu"`, `"aucun"` (à choisir) ou `{ "montant": 3600 }` (ton montant). |
| `offre` | `{ "prix": 1650, "vendeur": "…" }`, ou `null` pour l'effacer. |
| `engage` | `null` = rien d'engagé (annule), ou un objet : |
| `engage.montant` | Le montant engagé (commandé ou acheté) en MAD. Il remplace l'estimation. |
| `engage.paye` | Ce qui est **déjà payé** (acompte). Absent ou égal au montant = tout payé. |
| `engage.ou` | Le magasin ou l'artisan. |
| `engage.date` | La date de l'engagement (AAAA-MM-JJ). |
| `engage.livraison` | La date de livraison prévue (AAAA-MM-JJ), ou `""` pour l'effacer. |
| `engage.livre` | `true` si c'est livré. |

## Règles

- **Un champ absent n'est pas modifié.** Pour l'engagement, on part de l'engagement actuel : `{ "paye": 5000 }` change
  seulement le déjà payé.
- Sans `id`, l'article est cherché par son `nom` (et sa `piece` si elle est donnée), sans tenir compte des majuscules ni des
  accents. S'il n'existe pas, il est ajouté.
- Un `id` inconnu est signalé dans l'aperçu et ignoré.
- Montants : des nombres en MAD (pas de texte « 9 500 MAD »). Dates : `AAAA-MM-JJ`.
- Aucune donnée personnelle ni mot de passe dans ce fichier.
