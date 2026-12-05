# Santé Master

Application sœur de Finance Master, même architecture : une page Vue 3 + Tailwind + Chart.js, un backend PHP
déterministe, l'état dans PostgreSQL (JSONB) avec un fichier de secours, et un agent IA (n8n) qui n'agit que par
un catalogue strict.

Adresse : **`/finance/sante/`** (même protection `basic_auth` Caddy que Finance Master, aucune configuration à ajouter).

## Données personnelles

Le dépôt est **public** : aucune donnée de santé réelle n'y est écrite. L'appli démarre vide ; le dossier
initial (profil, bilans, protocole) se charge par **« 📂 Importer mon dossier »** (fichier `.json` fourni à part).
`sante_data.json`, `sante/backups/` et tout fichier `*prive*` / `*dossier*.json` sont ignorés par git.
`seed_demo.json` est un profil **fictif** pour essayer l'appli.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | l'appli (6 onglets : Pilotage, Analyses, Nutrition, Plans, Samsung & Poids, Médecin-Chef IA) |
| `sante_calculs.js` / `sante_lib.php` | les calculs, identiques en JS et en PHP (test de parité) : TG/HDL, non-HDL, HOMA-IR, TyG, SCORE2, règle de Gilbert, Mifflin-St Jeor, bilan énergétique, projection de poids, score de séquençage, suivi d'un plan (prévu / réalisé de la semaine) |
| `sante_import.js` | lecture d'un compte rendu (texte, PDF, image) : biomarqueurs, bornes, date du bilan (prélèvement d'abord) ; lecture d'un plan nutrition / exercice en texte libre |
| `sante_integrity.php` | forme de l'état, dates, nombres : tout ce qui entre y passe |
| `sante_intent_engine.php` | le catalogue du Médecin-Chef IA : `add_lab_panel`, `update_biomarker`, `log_daily_nutrition`, `log_workout_activity`, `sync_samsung_health`, `update_supplement_protocol`, `update_health_goal` |
| `sante_store.php`, `save_sante.php` | stockage : table `sante_state` (créée seule), fichier de secours, 30 sauvegardes, refus 409 d'un onglet périmé |
| `sante_api.php` | l'API du Médecin-Chef IA : `GET ?lecture=1` (ce qu'il lit), `POST {calls, mode: simulate|commit}` |
| `sync_samsung.php` | webhook Health Connect / Samsung Health (jeton obligatoire) |
| `biomarqueurs.json`, `aliments.json`, `explications.json` | catalogue des biomarqueurs, table des aliments (valeurs indicatives / 100 g), explications de Merlin |
| `sql/sante_state.sql`, `sql/sante_vectors.sql` | tables PostgreSQL (`sante_vectors` est séparée de `finance_vectors`) |

## Analyses : import, provenance, corrections (v1.4)

- **Plusieurs fichiers d'un coup** (glisser-déposer ou choix multiple) : PDF texte, PDF scanné (OCR page par page), photos
  (OCR), texte. Tout est lu dans le navigateur. Chaque fichier donne un aperçu : date trouvée (la date de **prélèvement**
  passe avant l'ouverture du dossier et l'édition ; jamais une date de naissance, d'antériorité ou future), valeurs
  reconnues modifiables, lignes non reconnues à vérifier.
- **Chaque valeur garde son document** (`valeurs[k].doc` → `bilan.documents[]`) : le tableau l'indique au survol,
  « 🔦 » surligne les valeurs d'un document, « 🗑 » supprime le document **et ses valeurs** (second clic de confirmation).
- **Corriger** : « ✏️ Modifier les valeurs » dans le tableau, ou « ▾ Lignes » d'un document ; une valeur corrigée est
  marquée `edite` (✎). Vider la case la supprime.
- **🧹 Tout effacer** : les analyses seules, ou toute l'appli ; confirmé en tapant `EFFACER`. Le serveur garde ses
  30 sauvegardes tournantes.

## Le mini-pont Android, à la place de HC Webhook (v1.32)

Un navigateur ne peut pas lire Health Connect (base locale du téléphone, sans API web) : il faut un petit bout d'Android.
Plutôt que HC Webhook (des morceaux que le serveur devait recoller et dédoublonner), le **Pont Santé** (`android-pont/`)
demande à Health Connect les **totaux par jour déjà dédoublonnés par Android** (`aggregate()`) et les envoie, 30 jours à la
fois, toutes les heures. `sante/sante_pont.php` (format `fm_pont_1`, reçu par `sync_samsung.php`) : un jour reçu **remplace**
le jour ; la case « pas » de la saisie suit si elle portait l'ancien total synchronisé (jamais une saisie à la main) ; tant
que le pont a envoyé dans les 48 h, HC Webhook est ignoré. L'APK est compilé par GitHub Actions et publié dans la version
« pont-sante » ; installation : `android-pont/README.md`. Preuve serveur : `test_cfo_engine_parity/test_sante_pont.php`.

## La synchro ne perd plus de pas (v1.31)

L'audit de « 1 000 pas affichés pour 10 000 comptés » a trouvé la cause côté serveur (`sante_hc.php`) :

- **La règle des 20 h** : un enregistrement d'au moins 20 h (un « total de journée », souvent celui du téléphone seul) **vidait**
  tous les morceaux déjà reçus du jour (la montre, les envois précédents) ; à l'inverse, une tranche supprimait le total du jour.
  Les envois étant incrémentaux, rien ne revenait. Désormais le total de journée est rangé **à côté** (`jour|<source>`, un par
  source, un renvoi le remplace) et le total retenu est **le plus grand** des deux : les tranches comparées minute par minute, ou
  le plus grand total de journée.
- **Deux appareils** (montre, téléphone) passés par Samsung Health : quand l'envoi indique l'appareil, ce sont deux sources,
  comparées minute par minute (jamais additionnées, jamais l'une qui écrase l'autre).
- Reste connu : comparer les sources minute par minute peut **surcompter** quand elles sont décalées (une montre qui pousse par
  blocs d'une heure, un téléphone minute par minute). C'est le mini-pont Android (Health Connect `aggregate()`, totaux déjà
  dédoublonnés par Android) qui le règle.

Preuve : `test_cfo_engine_parity/test_sante_hc_correctif.php`.

## Pourquoi des pas ou des mesures manquent : le diagnostic (v1.24)
La chaîne est Samsung Health (et la montre) → **Health Connect** → l'appli webhook du téléphone → `sync_samsung.php`. Chaque maillon
peut perdre des mesures :
- **Samsung Health n'écrit pas dans Health Connect** (autorisation d'écriture absente) : seuls les pas comptés par Android
  (`com.android.healthconnect.phone…`, « téléphone ») arrivent, avec calories actives et distance ; ni la montre, ni le sommeil,
  ni la FC. Réglage : Samsung Health › Paramètres › Health Connect › Autorisations des applis › Samsung Health › tout autoriser.
  Samsung recopie ses données avec du retard (minutes à heures) et ne partage pas la FC au repos (Santé l'estime d'après la FC).
- **L'appli webhook endormie par Android** (« Synchro il y a 3 h ») : Batterie › Non restreinte ; chaque type coché dans l'appli.
- **Côté serveur** : deux mesures d'une même appli sur le même intervalle dans un envoi s'écrasaient ; on garde la plus grande.

Le serveur relève, à chaque envoi, quels types arrivent et de quelles applis (`sync_auto.vus`) : Pilotage signale ce qui manque
(`data-manque="hc_samsung" | "hc_types" | "hc_veille"`). Il garde aussi le résumé des 30 derniers envois dans `backups/hc_envois.json`
(derrière le mot de passe du site). Sur le serveur : `sudo php /var/www/finance/sante/hc_diagnostic.php` (ajoutez `--brut` pour des
exemples de mesures) dit ce qui arrive, d'où, ce qui arrive en retard, et où chercher. Le script répond 404 par le web.
v1.25 : chaque tentative du téléphone est notée, même refusée (`backups/hc_tentatives.json`, 60 dernières : heure, code HTTP,
mode d'authentification, taille, types reçus, message). Une synchro forcée qui ne laisse aucune ligne s'est arrêtée avant PHP
(mot de passe refusé par Caddy, mauvaise adresse, pas de réseau). Avant tout relevé, le diagnostic lit aussi l'appli d'origine
des pas déjà stockés.

## Une vraie journée de mesures (v1.23)
Montre + téléphone écrivent des pas presque à chaque minute : une journée dépasse vite 1 500 mesures par type. Jusqu'à la v1.22,
seules les 1 500 **premières** étaient gardées et le reste de la journée était jeté à chaque synchro (les pas s'arrêtaient vers 9 h).
Désormais (`sante_hc_compacter`, dans `sante_integrity.php`), au-delà de 1 200 mesures, les plus anciennes sont regroupées en une
valeur par minute (source `s000000`) : pour les pas, kcal, distance, eau, la source qui compte le plus dans la minute — la règle même
du total, qui ne change donc pas, et un renvoi ne compte pas double ; pour la FC, la moyenne de la minute. Les 300 plus récentes
restent telles quelles ; plafond 2 000 (les plus anciennes partent). La courbe « heure par heure » compte aussi minute par minute.
Les mesures déjà jetées avant la mise à jour ne reviennent que si le téléphone les renvoie.

## Lecture des comptes rendus, « à vérifier », validation par l'IA (v1.21)
- **Le lecteur** (`sante_import.js`) a été mis au point sur de vrais PDF de trois laboratoires (aucune donnée réelle n'est dans le dépôt : les tests
  utilisent des textes fictifs de même mise en page). Il lit : les **bornes entre parenthèses** sans coller la valeur d'un résultat antérieur ; la
  **valeur absolue** de la ligne « Soit : 2 206 /mm3 » d'une formule leucocytaire (à défaut : leucocytes × %) ; le **nom sur une ligne et la valeur
  quelques lignes plus bas** (Cerba : « 1,42 g/l   N : 0,66 à 1,33 », « Résultat : 0,46 ng/ml », y compris coupé en trois lignes) ; les noms à
  tirets, parenthèses ou « / » (« Cholestérol − HDL », « ALAT(GPT) ») ; « à 8 heures » n'est pas une valeur ; une numération en G/L est ramenée à /mm³.
  Chaque valeur garde sa **ligne source** (survol dans l'aperçu et dans la liste des documents).
- **Le catalogue** passe à 53 biomarqueurs : CRP, urée, créatinine, DFG, acide urique, albumine, VS, ionogramme (sodium, potassium, chlore,
  bicarbonates, protéines totales, calcium), CPK, LDH, PTH, SHBG, prolactine, estradiol ; nouveau système « Rein, ionogramme & inflammation ».
- **« ❓ à vérifier »** : une valeur dix fois sous le bas de la norme ou dix fois au-dessus du haut (un pourcentage lu pour un nombre, une autre
  unité) n'est plus affichée comme une alerte médicale ▲▼ : repère violet, encadré récapitulatif au-dessus du tableau. Même règle en JS
  (`sante_calculs.js`) et en PHP (`sante_lib.php`) ; un vrai résultat très bas (hémoglobine 4,6) reste « bas ».
- **« 🧠 Faire valider par l'IA »** (dans l'aperçu d'import) : le Médecin-Chef IA relit le texte du document et les valeurs lues et propose des
  corrections (valeur, bornes, ajout d'un résultat oublié, retrait d'une fausse valeur). Mode `verifier_bilan` du relais `sante_cmo.php` → même
  branche n8n que la vérification du protocole (modèle sans outils ni mémoire, consignes `verif_bilan_prompt.md`). **Garde-fou** : toute
  proposition doit citer une ligne copiée du document qui contient le nombre proposé — sinon elle est écartée d'office. Chaque proposition
  s'accepte ou se refuse ; rien ne s'applique seul. Après une mise à jour du dépôt : `sudo bash install.sh sante` republie l'agent.
- La liste « Bilans et documents » se réduit (repliée par défaut, l'état est retenu sur l'appareil).

## Plans nutrition et exercice (v1.4 — remplacés en v1.18 par un seul « Mon plan santé »)

v1.18 : on ne crée plus de plan nutrition ou exercice séparé. Un plan séparé d'avant reste affiché et se fond d'un clic
(« Les réunir dans mon plan santé ») dans le plan santé, en gardant ses identifiants, donc l'historique du réalisé.


Onglet **Plans** : le plan de la nutritionniste ou du coach s'importe d'un PDF, d'un Word `.docx`, d'une photo ou d'un
texte. Les jours (« Lundi », « Tous les jours ») et, pour la nutrition, les repas (« Petit-déjeuner »…) servent de titres ;
chaque autre ligne devient un élément, corrigeable avant d'enregistrer. Chaque jour, on coche ce qui est **réalisé**
(`journal[date].plan_fait`) ; la semaine affiche prévu / réalisé, le taux et, pour l'exercice, les minutes. Le
Médecin-Chef IA lit le plan du jour et la semaine (`sante_api.php?lecture=1` → `plans`).

## Export Samsung Health (v1.5)

Samsung Health → ≡ → Paramètres → « Télécharger les données personnelles ». L'export arrive dans
`Download/Samsung Health/samsunghealth_<compte>_<horodatage>/` : **un CSV par mesure à la racine**
(`<type>.<horodatage>.csv`), `jsons/` (détail minute / 10 min) et `files/` (photos). Samsung ne publie pas de
spécification ; le format suivi ici est celui vérifié sur des exports réels 2025-2026 (outil
[v-2841/samsung-health-export](https://github.com/v-2841/samsung-health-export)).

L'onglet Samsung & Poids prend **tout l'export d'un geste** : le dossier compressé (`.zip`, « Mes fichiers » → appui
long → Compresser), le dossier entier, ou ses fichiers (`sante_samsung.js`, sans bibliothèque ; zip64 compris). Seuls
sont lus : `tracker.pedometer_day_summary` (pas : la ligne **combinée** de Samsung, `device_profile.device_group = 0`),
`calories_burned.details` (kcal actives), `health.weight` (poids, UTC + `time_offset` → jour local),
`tracker.heart_rate` (FC moyenne du jour), `sleep` / `sleep_combined` (minutes par jour de réveil, siestes écartées,
une nuit en morceaux comptée une fois). Secours : sans CSV de pas, le détail par 10 min de `jsons/`. Le journal reprend
la dernière année ; les pesées, tout l'historique. Un CSV « maison » (colonne `date` + `steps` / `weight`…) reste accepté.

## L'export Samsung Health complet : composition, séances, historique (v1.26)
La synchro automatique (Health Connect) ne transmet ni le muscle squelettique, ni le détail des séances, ni l'historique ancien.
L'**export Samsung Health** (Samsung Health › Paramètres › Télécharger les données personnelles) les contient : on choisit le
**dossier** `samsunghealth_…` (ou son `.zip`) dans l'onglet Samsung & Poids, et tout est lu d'un coup, où que soient les fichiers :
- **composition corporelle** (table des pesées ou `body_composition`) : poids, % et kg de graisse, muscle squelettique, masse maigre,
  eau, métabolisme de base, graisse viscérale — vues Jours / Semaines / Mois avec moyenne, min, max ;
- **séances** (`com.samsung.shealth.exercise`) : type, durée, distance, vitesse, FC moyenne et max, calories, pas, dénivelé, VO₂ max ;
  à partir du détail `<uuid>…live_data.json` (et du tracé `…location_data.json`) : **zones de FC** (en % de la FC max = 220 − âge du
  profil) et **temps par km** ;
- **tout l'historique** (10 ans au plus).

Samsung ne publie pas le format de l'export : il est rétro-documenté, et la lecture est tolérante — CSV à n'importe quelle profondeur,
détail de séance sous `jsons/` ou `files/`, compressé en gzip ou non, distance tirée de la clé `distance`, sinon du tracé GPS, sinon
de la vitesse ; sans aucune des trois, pas de temps par km (rien n'est inventé). Un code de séance inconnu est affiché tel quel.

**v1.27 — un export de plusieurs années sans bloquer le téléphone** : chaque fichier est lu à son tour, les gros CSV (la fréquence
cardiaque pèse des centaines de Mo) en flux par morceaux, le `.zip` parcouru sans être chargé ; seul ce que l'appli garde (un total
par jour, une mesure, une séance) reste en mémoire. La page affiche sa progression (« ⏳ N fichier(s) Samsung lu(s) sur M parcourus »).

## Synchro automatique depuis le téléphone (v1.5)

Une page web ne peut pas lire Samsung Health (Android ne donne pas accès aux fichiers ni à Health Connect aux sites).
Le relais : l'appli Android **Health Connect Webhook** de Naveen MC ([mcnaveen/health-connect-webhook](https://github.com/mcnaveen/health-connect-webhook),
libre ; sur le Play Store `com.hcwebhook.app` en paiement unique d'environ 52 MAD, ou gratuite via l'APK des versions GitHub / Obtainium) lit Samsung Health via Health Connect et POSTe sur `sync_samsung.php` — à intervalle,
à heure fixe, ou d'un appui sur son widget « Synchroniser ».

- Réglage depuis l'onglet Samsung & Poids → « 🔑 Préparer ma synchro automatique » : `sante_jeton.php` (réservé à une
  requête authentifiée par Caddy) crée le jeton dans `sante_jeton_samsung.php`, à côté des données (ignoré par git) ;
  la page donne l'adresse et les en-têtes JSON à coller dans l'appli (`Authorization: Basic …` fabriqué dans le
  navigateur à partir du mot de passe du site, jamais envoyé ; `X-Sante-Token`).
- `sante_hc.php` lit le format de l'appli (`steps`, `active_calories`, `weight`, `sleep`, `heart_rate`,
  `resting_heart_rate`), envois incrémentaux et renvois : les morceaux sont rangés par clé (id Health Connect ou heure)
  dans `journal[date].hc` (8 jours), puis les totaux du jour refaits — un renvoi remplace, ne s'additionne pas.
  Pas / kcal « Quotidien » (défaut de l'appli) : le total du jour remplace. Siestes écartées. Dates locales (décalage
  de la mesure, sinon Africa/Casablanca).
- `sync_auto` (dernière synchro reçue) s'affiche dans l'onglet ; revenir sur la page relit l'état.
- v1.17 : les pas de plusieurs sources se comparent **minute par minute** (chaque mesure répartie sur ses minutes, la source la plus haute par minute) ; détail par source affiché sous « Mesures du jour » ; VO2 max, glycémie, fréquence respiratoire, température, masse maigre, tour de taille, énergie au repos lus.
- v1.16 : une synchro sans nouveauté (`"data": {}`) répond 200 (plus de 422). Plusieurs sources (téléphone, montre) :
  comparées **heure par heure** (la plus complète de chaque heure, puis somme des heures). Mesures en plus :
  distance, calories totales, séances d'exercice, SpO2, tension, hydratation, masse grasse, VFC, FC min/max ; la
  **taille** remplit `profil.taille_cm` (métabolisme de base). `sync_auto.recu` garde le nombre de mesures par type du
  dernier envoi. L'appli n'envoie que le nouveau : une pesée antérieure à la première synchro se note à la main.

## Pilotage (v1.16)

Même esprit que le cockpit de Finance : en tête l'état de la synchro, le choix de la période (7 / 30 / 90 j) et ce qui
manque (taille, pesée ancienne) ; puis les indicateurs clés (pas, calories actives, bilan net, poids, sommeil,
FC au repos, protocole, exercice, et SpO2 / tension / eau / VFC / masse grasse quand le téléphone les envoie), chacun
avec sa tendance sur 7 jours et une mini-courbe ; puis 4 graphiques (activité, poids, sommeil + FC repos, bilan
énergétique + protocole suivi). La journée (plan, en liste bornée et défilante, avec « À faire ensuite »), les
mesures du jour, la saisie et le bilan énergétique viennent après.
- L'ancien format « un jour » (`{"date", "steps", …}`) reste accepté ; jeton aussi possible dans `db_config.php`
  (`sante_samsung_token`).

## Importer un protocole (v1.8) — « Mon plan santé »

v1.18 :
- documents **sans sections numérotées** : les rubriques se reconnaissent à leur nom (« Compléments — vue d'ensemble »,
  « Activité physique », « Vigilance », « KPI — bilan à 3 mois », « Médecins »…) ; avant la première, les **blocs
  horaires** (« ~9h00   PETIT-DÉJEUNER », « RÉVEIL   Marche à jeun ») fixent le moment ; « À MANGER » = une case repas
  (menu en détail), « À PRENDRE » = une case « Prendre : … » ; « puis » et « · » séparent deux gestes ; un jour seul
  sur sa ligne (« Mercredi ») fixe les jours des lignes suivantes ;
- **garde-fou** `pasUneAction` : un coût, une durée de cure, une mise en garde, un palier de progression, un conseil,
  une question ne deviennent jamais une case — ni par les règles, ni par une leçon, ni par une proposition de l'IA
  (refusée d'office) ; un plan enregistré avant propose « Les ranger dans les règles à relire » (les leçons fautives
  sont corrigées) ; le prompt de vérification liste ces cas.


Onglet **Plans → 📥 Importer mon protocole** : PDF, Word, photo ou texte, de n'importe quelle forme. `sante_protocole.js`
range chaque ligne **par règles** (pas d'IA) :

- **cases du jour**, par moment (réveil … coucher, toute la journée), avec heure, jours précis ou rythme
  (1×/semaine, 1×/mois) ; les aliments d'un repas forment UNE case, le menu en détail ; les explications d'une action
  en détail ;
- **suppléments** (fiches POURQUOI / COMBIEN / QUAND, tableau de synthèse), **règles** à relire (interdits,
  avertissements, conseils), **objectifs** (tableau Marqueur / Départ / Cible → cibles des biomarqueurs dans Analyses),
  **ignoré** (titres, sommaire, explications « Pourquoi »).

Indices utilisés, valables pour tout document : phrases coupées recollées (minuscule, ligne non finie, suite de puce ;
une ligne vide termine un paragraphe), titres numérotés / à emoji / en capitales / courts, heures et mots de moment,
partie en gras d'une puce, quantités et gestes, « jamais / éviter / zéro / si », colonnes des tableaux, doublons.

**Écran de tri** : chaque ligne peut changer de catégorie, de moment, de texte, ou être supprimée avant d'enregistrer.
Chaque correction devient une **leçon** (`lecons_plan`), appliquée d'office aux imports suivants (🧠) ; le compteur
de corrections montre le progrès d'un import à l'autre. Le protocole remplace la checklist fixe de Pilotage.

**✨ Vérifier avec l'IA** (facultatif, v1.9) : le rangement (texte des lignes seulement) part par `sante_cmo.php` au
webhook de l'agent (`mode: verifier_protocole`) ; une branche dédiée du workflow (modèle sans outils ni mémoire,
consignes `sante/verif_protocole_prompt.md`, JSON contrôlé) rend des corrections : catégorie, moment, libellé, rythme,
fusion, ajout. L'appli écarte celles qui sont inapplicables, vous acceptez ou refusez chacune ; une correction acceptée
devient une leçon comme les autres.

## L'agent Telegram « Médecin-Chef IA » (v1.7)

Workflow n8n `[SANTÉ] - Médecin-Chef IA`, modèle dans `n8n/agent_sante.json`, consignes dans `sante/cmo_system_prompt.md`.
Publication (et republication après un `git pull`) : `sudo bash install.sh sante` — sauvegarde des workflows, puis
`n8n/maj_workflow_sante.php` reprend l'id du workflow Santé existant (l'agent maître l'appelle par cet id), le bot
**« Telegram santé account »** (jamais un autre), les identifiants Postgres / Gemini / OpenAI / Deepseek, les tables et
modèles déjà choisis, et y injecte les consignes et le catalogue des fonctions (`sante_catalogue_fonctions()`).
Retour arrière : `sudo bash install.sh sante-retour`.

- Entrées : Telegram (texte, vocal transcrit), la page (onglet Médecin-Chef IA → `sante_cmo.php`, qui relaie avec
  l'authentification du site ; le webhook `sante-cmo` refuse tout autre appel), l'agent maître (sous-workflow).
- Outils : `sante_lire` (GET `sante_api.php?lecture=1`), `sante_simuler` puis `sante_enregistrer` après « OUI »
  (POST `sante_api.php`, mode simulate / commit), `memoire_sante` (mémoire vectorielle existante).
- Les appels au VPS s'authentifient avec `FINANCE_USER` / `FINANCE_PASS` de n8n (voir `N8N_AUTH_CADDY.md`) ;
  `install.sh sante` vérifie leur présence.
- Réponses : texte (mise en forme Telegram du CFO, repli en texte brut), voix si la question était vocale.

## Phase 2

Workflow n8n du Médecin-Chef IA (Telegram « Telegram santé account », lecture `sante_api.php`, mémoire `sante_vectors`),
indexation des fichiers Santé de Google Drive, lecture des captures Samsung Health.

Les calculs aident au suivi ; ils ne remplacent pas l'avis du médecin.

## v1.33 — Tout Health Connect, avec l'historique ; la synchro pilotée depuis le PC

- **Pont Santé 1.1** (android-pont/) : bouton « Récupérer tout l'historique » (tranches de 30 jours, du plus récent au
  plus ancien, jusqu'à 120 jours vides d'affilée ou 10 ans ; reprend où il s'était arrêté). Autorisation Health Connect
  « Accès à l'historique » demandée (sans elle, Android limite à 30 jours avant l'installation).
- **Sommeil détaillé** : phases (profond, léger, paradoxal, éveil), heure de coucher et de réveil.
- **Alimentation** : ce qui est noté dans Samsung Health (NutritionRecord) — totaux du jour (kcal, P/G/L, fibres, sucres)
  et la liste des aliments par heure (`journal[date].nutrition_hc`, remplacée à chaque envoi).
- **Demandes du PC** (`sante_pont_commande.php`, `sante_pont_commande.json` à côté des données) : « Synchroniser
  maintenant », « Récupérer tout l'historique », intervalle (15 min à 24 h). Le téléphone vérifie toutes les 15 min
  (minimum d'Android en tâche de fond).
- Onglet Samsung : bloc « Pont Santé » (HC Webhook replié dessous), tableau « Historique reçu du téléphone ».

## v1.34 — La base d'aliments marocaine, les unités, mes plats composés

- `aliments.json` v2 : **259 aliments, dont 118 marocains** (harira, bissara, msemen, baghrir, rghaif, khobz, tajines,
  couscous, pastilla, rfissa, seffa, tanjia, chebakia, sellou, cornes de gazelle, amlou, atay, panaché…), valeurs pour
  100 g (tables usuelles ; `estime` = plat maison, recette moyenne). Chaque aliment a un `type` et une `cuisine`
  (filtres), des `portions` (bol, verre, pièce, cuillère…) et une `densite` pour les liquides (saisie en ml).
- Saisie d'un repas : « harira 1 bol, atay 2 verre, lben 250 ml, poulet 120 » (grammes par défaut). Une unité
  inconnue pour l'aliment est signalée.
- Base consultable dans l'onglet Nutrition : recherche (darija en lettres latines), filtres type / cuisine / mes plats,
  boutons « + 1 bol », « + 100 g ».
- **Mes plats composés** (`etat.mes_plats`) : ingrédients de la base, nombre de portions → valeurs par portion ;
  « ➕ Noter » ajoute 1 portion au repas du moment en un clic.

## v1.35 — Open Food Facts : les produits de marque (des millions), le code-barres

- `sante_off.php` : recherche texte ou code-barres dans Open Food Facts (base ouverte, des millions de produits dont
  beaucoup vendus au Maroc). Seul le mot cherché part, avec un nom d'appli générique ; réponses gardées 7 jours
  (`backups/off_cache/`). Produits sans calories écartés ; énergie en kJ convertie ; produits du Maroc en tête.
- Un produit ajouté est gardé dans `etat.mes_aliments` : il devient cherchable dans la base (type « Produits du
  commerce »), par son nom ou son code-barres, même hors ligne.
- Base locale : + 20 fromages (279 aliments).

## v1.36 — Les séances avec leur détail ; la recherche de marques automatique et plus fiable

- **Pont 1.2** : chaque séance (marche, course, vélo…) de Health Connect → distance, durée, pas, calories, FC
  moyenne / min / max, vitesse max, dénivelé et la **courbe de FC** (un point par minute, 300 au plus). Côté serveur
  (`sante_pont_seances`) : même forme que les séances du .zip, zones de FC calculées (FC max = 220 − âge) ; une séance
  déjà lue dans le .zip est complétée, pas doublée. La carte du parcours n'est pas lue (Health Connect demande un
  accord séance par séance).
- **Open Food Facts** : moteur rapide (search.openfoodfacts.org) d'abord, recherche classique ensuite ; curl ;
  l'erreur exacte est dite. La recherche part toute seule dès 3 lettres quand la base locale a moins de 8 résultats.

## v1.37 — Séances complètes (Pont 1.3)

- Pont 1.3 : chaque mesure d'une séance demandée à part (une autorisation manquante ne vide plus toute la séance),
  courbe de vitesse, appli source.
- Serveur : FC moyenne / min / max et vitesse max déduites des courbes quand elles manquent.
- Détail : vitesse max, kcal/h, cadence, longueur de pas, double courbe FC + vitesse avec axes, « FC non mesurée »
  pour une séance sans montre, source.

## v1.38 — Les courbes interactives du Pilotage

- Périodes : 7 j, 30 j, 3 mois, 6 mois, 1 an, tout l'historique, ou des dates choisies.
- Regroupement jour / semaine / mois (auto : semaine au-delà de 120 jours, mois au-delà de 540) — moyenne par jour.
- Zoom : glisser sur un graphique (tous les graphiques suivent), +, −, ◀ ▶, double-clic ou « Toute la période ».
- Résumé de chaque graphique sur la fenêtre affichée ; explorateur : jusqu'à 3 mesures au choix (20 disponibles), un axe chacune.

## v1.39 — Refonte : tableau de bord par thèmes, onglets clairs, séances lisibles ; Pont 1.4

- **Tableau de bord** : 6 panneaux (Activité, Sommeil, Cœur, Nutrition, Corps, Protocole) qui regroupent tout le détail
  du jour (phases du sommeil, macros, FC min–max, IMC, reste à perdre…), tendance sur 7 jours, mini-courbe, 📈 ouvre
  l'explorateur sur ce thème ; « ⚙️ Personnaliser » : ordre et panneaux masqués (retenus sur l'appareil). Période,
  regroupement et zoom dans une seule barre collée aux graphiques. ◀ ▶ pour changer de jour, « Aujourd'hui ».
- **Onglets** : « Samsung & Poids » séparé en Activité (séances), Corps (poids, composition), Synchro & imports.
  Téléphone : barre d'onglets en bas. Contenu élargi sur PC.
- **Séances** : bilan de la période (séances, durée, distance, calories, pas, FC), graphique des minutes, séances
  groupées par semaine (comme Samsung Health), recherche, filtres période / type, lignes alignées avec mini-courbe de FC.
- **Vraisemblance** (`sante_seance_vraisemblance`) : calories ou pas reçus sous 40 % de l'attendu (ACSM, foulée) →
  estimation marquée « ≈ … estimé », valeur reçue gardée.
- **Pont 1.4** : historique jusqu'à la plus ancienne donnée de Health Connect (plus d'arrêt sur les trous), tâche
  longue au premier plan avec notification (plus de coupure à 10 min / JobCancellationException), reprise propre ;
  FC au repos estimée sur le téléphone (10 % des mesures les plus basses du jour). Serveur : jours jusqu'à 20 ans.

## v1.40 — Audit des valeurs Samsung, zones de FC lisibles, recherche tolérante

- **Audit** : Samsung Health n'écrit dans Health Connect les pas et calories actives qu'en totaux par journée ; pour une
  séance, Health Connect renvoie la part de la journée au prorata du temps (« 211 pas, 33 kcal » pour 52 min). Le serveur
  reconnaît ce prorata (total du jour connu, à 15 % près) et le remplace par une estimation marquée : calories d'après
  la FC moyenne (formule de Keytel : FC, âge, poids, sexe — proche de Samsung), sinon d'après la vitesse (ACSM) ; pas
  d'après la distance et la taille. Distance, durée, FC, vitesse, dénivelé de la séance sont des mesures réelles.
- **Zones de FC** : une ligne par zone en colonnes (nom sans retour à la ligne, barre, temps passé, %, bornes).
- **Recherche d'aliments tolérante** (sans IA ni dictionnaire) : squelette de consonnes (msemen = msmen = mssemen), 1-2
  fautes de frappe, lettres dans l'ordre ; dans la saisie d'un repas, « msmen » est compris comme msemen, et c'est dit.

## v1.41 — Les vraies valeurs de chaque séance (Pont 1.6, export .zip prioritaire)

- **Pont 1.6, lecture fine** : pas et calories d'une séance lus dans les enregistrements CONTENUS dans la séance (par
  appli d'origine, couverture ≥ 50 %) — plus jamais la part d'un total de la journée. Calories actives, sinon totales
  (`kcal_type`). Si Samsung n'a écrit que des totaux par jour : `detail_grossier`, et le serveur estime (marqué).
- **Diagnostic** dans le Pont : pour la dernière séance, ce que Health Connect contient (enregistrements, appli, part de
  la séance couverte).
- **Export Samsung (.zip) prioritaire** : c'est l'entité séance complète (vraies calories, vrais pas, temps par km,
  zones). Importée, elle REMPLACE la même séance reçue par le Pont (même jour, début et durée à 2 min près) et garde les
  courbes de FC et de vitesse du Pont ; côté serveur, une séance du .zip complétée par le pont garde ses vraies valeurs.

## v1.42 — Pont 1.7 : les calories de l'entité séance Samsung

- Diagnostic sur le téléphone : Samsung écrit pour chaque séance les pas (minute par minute) et UN enregistrement de
  calories totales couvrant toute la séance (« Calories entraînement »). Le Pont 1.7 prend ce chiffre en priorité
  (`kcal_type` = seance), puis les calories actives, puis les totales ; `pas_seance` pour des pas lus dans la séance.
- Serveur : une valeur lue pour la séance n'est jamais remplacée par une estimation.
- L'identifiant d'appareil (« j4fe4b7… ») est affiché comme « l'appareil Samsung (montre ou téléphone) ».

## v1.43 — Parcours GPS, altitude, tours, appareil (Pont 1.8)

- Pont 1.8 : parcours GPS de chaque séance (autorisation « Itinéraires d'exercice » : choisir « Toujours autoriser »),
  lu séance par séance, allégé à 400 points ; tours (longueur, durée) ; temps actif sans les pauses ; appareil (montre / téléphone).
- Serveur : le parcours est rangé à part (`sante_parcours/<id>.json`, ignoré par git, relu par `sante_parcours.php`) ;
  la séance garde altitude min / max, dénivelés positif et négatif (altitude lissée), tours d'1 km → « temps par km ».
- Page : tracé du parcours (SVG, rien n'est envoyé ailleurs), profil d'altitude, carte OpenStreetMap à la demande,
  « Enregistrée par ⌚ la montre / 📱 le téléphone », temps actif et pauses.

## v1.44 — Pont 2.0 : tous les types de Samsung Health

- Le Pont lit aussi : VO2 max, masse grasse, masse maigre, masse osseuse, eau corporelle, métabolisme de base, taille
  (au profil), tension (moyenne du jour), glycémie (mg/dL), eau bue (total du jour), fréquence respiratoire, température,
  étages montés. Ils s'affichent dans les panneaux (Corps, Cœur, Activité) et l'explorateur.
- Diagnostic : un enregistrement écrit par l'appareil lui-même (« S24+ », montre) est nommé par son modèle.

## v1.45 — Audit des séances et de l'activité (Pont 2.1)

Audit demandé à partir de captures de Samsung Health (une marche avec la montre, une marche avec le téléphone seul,
l'activité du jour). Constats, puis corrections.

**Constats**
- *Moyennes incohérentes* : la vitesse, le rythme, les kcal/h et les pas/min d'une séance du Pont étaient calculés sur la
  DURÉE TOTALE (pauses comprises). Samsung Health les calcule sur le TEMPS D'ENTRAÎNEMENT : 4,54 km en 52:07 donnaient
  5,2 km/h ici contre 5,7 km/h dans Samsung Health (47:18 d'entraînement).
- *Vitesse max absurde* : la vitesse max brute de Health Connect peut être un pic du GPS (24,8 km/h en marchant).
- *Pas de KPI sans la montre* : une séance enregistrée par le téléphone seul n'a, dans Health Connect, ni distance, ni
  courbe de vitesse, ni tours, ni pauses ; ses pas sont écrits par tranches courtes qui débordent la séance (la lecture
  « contenue dans la séance » n'en gardait presque rien). En revanche, son parcours GPS est là.
- *Libellé faux* : « Séances (montre) » additionnait aussi les séances du téléphone.
- *Limite de Samsung* : le « temps d'activité » de Samsung Health (marche détectée hors séance, 125 / 90 min) n'est pas
  écrit dans Health Connect ; aucune appli tierce ne peut l'afficher. La météo et le VO2 max du jour ne sont pas non plus
  dans la séance (le VO2 max arrive à part, la météo est demandée à Open-Meteo).

**Corrections**
- Serveur (`sante_seance_enrichir`, `sante_parcours_mesures`) : depuis le parcours GPS, distance, temps d'entraînement
  (arrêts d'une minute ou plus retirés), vitesse minute par minute (distance ÷ temps couvert, sans dents de scie), vitesse
  max sur 60 s glissantes, altitude dans le temps, distance en montée / descente (pente > 2 %), temps par km (arrêts retirés).
  Tout ce qui vient du GPS est marqué « d'après le GPS » ; Health Connect reste prioritaire quand il a la valeur.
- Moyennes sur le temps d'entraînement ; cadence moyenne (pas ÷ temps d'entraînement) et max (pas minute par minute).
- Contrôles affichés sous la séance (« 🔎 Ce que l'appli a vérifié ») : temps ou distance tirés du GPS, écart de distance
  > 20 %, pic de vitesse remplacé, longueur de pas, dépense > 1 500 kcal/h, FC moyenne > FC max. Jamais en silence.
- Les séances déjà reçues sont recalculées à la synchro suivante (à partir du parcours rangé sur le serveur).
- Page : en-tête et six grandes tuiles (durée d'entraînement, vitesse et rythme, FC, calories, pas et cadence, dénivelé),
  rubriques façon Samsung (Durée, Distance, Calories, Pas, Vitesse, Rythme, Altitude, Pente, FC, Cadence, VO2 max),
  graphique aux séries au choix (vitesse, FC, altitude, cadence), tours avec le rythme, météo à la demande (Open-Meteo :
  position arrondie à ~1 km et date, rien d'autre), avertissement en tête si l'autorisation « Itinéraires d'exercice » manque.
- Panneau Activité : objectifs du jour (pas, temps de séances, calories actives) ; « Temps de séances » au lieu de
  « Séances (montre) ».
- Pont 2.1 : les pas d'une séance au téléphone sont lus en part des tranches courtes (≤ 30 min) qui la chevauchent
  (couverture ≥ 70 %, jamais un total de la journée) ; idem pour les calories actives ; envoi des pas minute par minute
  (`pas_courbe`) pour la cadence max.

Sources : Android Developers (Health Connect, ExerciseSessionRecord : segments, tours, itinéraire), Samsung Developers
(Samsung Health et Health Connect : données synchronisées).

## v1.46 — La séance au téléphone qui arrivait vide (Pont 2.2)

Constat (marche du 3 décembre au téléphone seul : Samsung Health affiche 3,30 km, 311 kcal, 4 290 pas, la carte et les tours ;
l'appli n'avait que la durée) :
- **Quota de Health Connect** : Health Connect limite le nombre de lectures d'une appli. Le Pont relisait EN DÉTAIL toutes les
  séances des 30 derniers jours à chaque synchro (6 à 15 lectures par séance, toutes les 15 à 30 min), de la plus ancienne à
  la plus récente ; une lecture refusée était avalée en silence. La séance la plus récente, lue en dernier, arrivait vide.
- **Effacement** : le serveur REMPLAÇAIT la séance à chaque envoi ; une lecture ratée effaçait une lecture réussie.
- **Durée** : sans les pauses (non transmises), la durée affichée est la durée totale (41:08) ; Samsung montre 40:17 d'entraînement.

Corrections :
- Pont 2.2 : une séance lue en entier (et non modifiée depuis) n'est plus relue ni renvoyée ; les plus récentes d'abord ;
  12 au plus par synchro ; les mesures en une seule lecture groupée ; chaque lecture refusée est notée (« lecture partielle »)
  et la séance est relue à la synchro suivante. Une séance vide n'est mémorisée qu'au bout de 48 h (Samsung écrit parfois
  distance et calories après coup). « Récupérer tout l'historique » relit tout.
- Pont 2.2 : l'inventaire de ce que Health Connect contient pour chaque séance (appareil et modèle, distance, pas, calories,
  FC, vitesse, parcours, pauses et tours, lectures refusées), affiché sous la séance (« 🔬 Ce que Health Connect contient »).
- Serveur : une lecture partielle ne fait rien perdre (les vraies mesures déjà reçues sont gardées) ; le parcours rangé à part
  est toujours gardé ; sans distance ni parcours, distance estimée d'après les pas et la taille (≈, dite estimée, comme la
  vitesse et le rythme qui en découlent).
- Page : « Durée » au lieu de « Durée d'entraînement » quand les pauses ne sont pas connues ; l'appareil nommé par son modèle
  (SM-R… : montre, SM-S… : téléphone) ; conseil d'importer l'export Samsung Health (.zip) quand Samsung n'a pas transmis le
  détail ; sur téléphone, le résumé de la séance passe sous son nom.
- Limite connue : si Samsung n'écrit vraiment pas la distance, les calories ou la carte d'une séance dans Health Connect,
  aucune appli tierce ne peut les lire ; l'inventaire le dira. L'export .zip, lui, contient tout. Le SDK « Samsung Health
  Data » (lecture directe) existe mais demande un partenariat Samsung pour être distribué.

## v1.50 — Audit d'ergonomie (look et praticité)

- **Tableau de bord** : « ⚙️ Personnaliser » rejoint l'en-tête du jour, à côté de la fraîcheur de la synchro (au téléphone, il occupait seul une ligne).
- **Activité** : le graphique des séances a un titre (« Temps de séance par semaine / par jour »), un axe en `min` / `h` et une bulle lisible (« 5 h 50 cette semaine ») — avant : des nombres sans unité.
- **Synchro** : l'historique reçu du téléphone montre **14 jours**, puis « voir 60 jours de plus » (il en affichait 60 d'un coup).
- **Analyses** : sans aucun bilan, l'écran explique quoi faire et propose « 📥 Importer mon premier bilan » au lieu d'un tableau vide.

## v1.49.1 — Pont 2.3.3 : durée à la seconde, zones avec la FC au repos estimée

Après la v1.49, la marche du 4/12 affichait 48:00 (Samsung : 45:44) et les zones restaient « % de la FC max » :
- **Zones** : Samsung n'écrit pas la FC au repos dans Health Connect ; le journal n'a que l'**estimation** du Pont (`fc_repos_est`),
  maintenant utilisée (médiane des 30 jours). Les zones sont aussi recalculées pour les séances **déjà reçues** (`sante_seance_zones`).
- **Durée** : le Pont 2.3.3 compte le temps en mouvement **à la seconde** (entre deux mesures de vitesse à ≤ 30 s, si ≥ 1 km/h),
  envoyé en `mouvement_hc_s` ; avant, une minute à moitié en marche comptait entière.
- **Liste des séances et totaux de la semaine** : le temps d'entraînement (pauses retirées), comme Samsung, plus la durée totale.
- **Courbe de cadence** lissée comme la cadence max (médiane sur 3 minutes).

## v1.49 — Pont 2.3.2 : la séance comme Samsung Health

Comparaison de la marche du 4/12 (Samsung : 45:44, 5,2 km/h, 455 kcal, 4 571 pas, zones « Contrôle du poids ») avec l'appli :

- **Temps d'entraînement** : Health Connect n'a ni les pauses de la séance ni (sans « Itinéraires d'exercice ») le parcours ; la
  séance y dure 66 min. Le temps d'entraînement se déduit maintenant des **minutes sans mouvement** de la courbe de vitesse
  (< 1 km/h ; Samsung n'écrit pas de vitesse pendant une pause), sinon de la courbe de pas (< 40 pas/min) : vitesse, rythme,
  cadence et kcal/h sont calculés sur ce temps (avant : 3,6 km/h, 69 pas/min, 411 kcal/h ; maintenant ≈ 5,2 km/h, 100 pas/min).
- **Courbes calées sur l'heure** (Pont) : une case par minute ; une minute sans vitesse = 0 (avant, elle était sautée et la courbe
  de vitesse glissait par rapport à la FC) ; une minute sans FC reprend la valeur d'avant.
- **Vitesse max** : « Unsupported aggregation type SpeedSeries_speed_max » sur le Health Connect de Samsung. Elle faisait échouer la
  lecture groupée et rendait la séance « incomplète », relue à chaque synchro (quota). Elle vient maintenant de la meilleure minute.
  Une mesure « non calculable » n'est plus une lecture à refaire.
- **Cadence max 200 en marchant** : un enregistrement de pas de 2 min était rangé dans une seule minute. Le Pont le répartit sur les
  minutes qu'il couvre ; le serveur prend la max après une médiane sur 3 minutes (corrige aussi les séances déjà reçues).
- **Zones de FC comme Samsung Health** : sur la FC de réserve (Karvonen : repos + 30 / 40 / 60 / 90 % de max − repos ; repos 58,
  max 176 → 93 / 105 / 128 / 164 bpm, les bornes de Samsung), FC au repos = médiane des 30 jours avant la séance, minutes à l'arrêt
  exclues. Sans FC au repos connue : l'ancien calcul (% de la FC max).
- Les **tours** de Samsung ne sont pas dans Health Connect : avec « Itinéraires d'exercice » autorisé, les temps par km viennent du GPS.

## v1.48 — Pont Santé 2.3 : audit de la lecture Health Connect

Constat (capture du Pont) : « non lus : … (IllegalStateException) » sur presque toutes les mesures, 57 séances dans une synchro
qui en autorise 12, « Itinéraires d'exercice non accordé ».

- **IllegalStateException = quota de Health Connect.** La bibliothèque Jetpack transforme l'erreur « limite de lectures atteinte »
  en IllegalStateException. Le Pont lisait bien trop : 30 jours complets toutes les 15 min, ~14 lectures par séance, chaque
  mesure en appel séparé, et un « réessayer » immédiat après chaque échec.
- **Deux lectures en même temps.** La synchro de fond, le bouton et l'historique partageaient la même mémoire du lecteur : l'un
  envoyait les séances de l'autre (d'où 57) et ils épuisaient le quota ensemble. → **une seule lecture à la fois** (verrou).
- **Moins de lectures** : les 3 derniers jours à chaque synchro, les 30 derniers une fois par jour (ou sur demande) ; pas, distance,
  calories, FC, durée d'exercice, eau bue et étages en **un seul** appel groupé ; chaque séance lue une fois (pas et calories
  partagés) ; parcours GPS non demandé s'il n'est pas autorisé ; FC au repos estimée seulement pour les jours qui en manquent.
- **Quota atteint** : le Pont s'arrête de lire tout de suite (avant : chaque mesure suivante échouait aussi), envoie ce qu'il a lu,
  et la liste des mesures reportées. Plus de « réessayer » immédiat ; après un échec, pas de nouvel essai avant 30 min.
  L'historique fait une pause de 16 min puis reprend **la même tranche** (avant : relue 15 s après).
- **Alimentation** : la liste des aliments du jour n'est plus vidée si sa lecture échoue (le serveur l'aurait remplacée par du vide).
- **Ici** (onglet Synchro, ligne du Pont) : « ⏸ Health Connect a limité les lectures… » et « Non lus au dernier envoi : … »
  (`sync_pont.quota`, `reportes`, `manques`, bornés et filtrés par `sante_integrity.php`).
- **Itinéraires d'exercice** : Health Connect → Autorisations des applis → Pont Santé → Itinéraires d'exercice → « Toujours autoriser ».
- **Pont 2.3.1** (retours d'autres développeurs, issues GitHub) : Google ne publie pas les chiffres ; un mainteneur cite
  ~1 000 lectures / 15 min et ~8 000 / 24 h en arrière-plan (le double au premier plan). L'ancien Pont en faisait ~200 par synchro
  toutes les 15 min (~19 000 / jour) ; le 2.3 environ 20 + les nouvelles séances. Pages de lecture de 5 000 (au lieu de 1 000)
  et arrêt si Health Connect renvoie le même jeton de page (lecture sans fin vue sur Android 13).

## v1.47 — Revue de fond : plus clair, plus riche, sans incohérence

Revue de chaque onglet, sur ordinateur et téléphone, avec 120 jours de données fictives.

Incohérences corrigées :
- **Bilan énergétique** : « Calories ingérées 0 kcal » alors que le bilan net comptait les 1 735 kcal reçues de Samsung Health.
  Le mangé de Samsung Health compte maintenant partout : bilan du jour, panneau Nutrition, déficit moyen (projection du poids).
- **Synchro** : « Synchro du téléphone : pas encore réglée » alors que le Pont venait d'envoyer : l'envoi du Pont suffit.
- **Panneaux** : plus de « Zone 2 (saisie) 0 min » ni de « moy. 7 j — » ; pas, temps de séances et calories actives ne sont
  plus répétés sous les objectifs du panneau Activité.
- **Virgules françaises** : poids (88,1 kg), analyses (4,76 · 1,64 g/L · 2,8 % · normes et cibles « < 1,5 »), rythme du poids
  (−0,06 kg/semaine) ; métabolisme de base sans décimale ; SCORE2 « pays à risque modéré » (avant : « région moderate »).
- **Graphes sur téléphone** : la courbe du poids et celle d'un biomarqueur n'étaient plus qu'une ligne de 80 px ; hauteur fixe.

Plus clair :
- Tableau de bord : les panneaux, PUIS « Ma journée » (plan, saisie, bilan), PUIS l'heure par heure et les courbes.
  « Mesures du jour » (qui répétait les panneaux) devient un détail repliable « Tout ce que le téléphone a envoyé ce jour ».
- Le profil (taille, tension, tabac) passe dans l'onglet Corps ; « Renseigner ma taille » y mène.
- Sur téléphone : la barre des courbes tient sur une ligne qui défile, les mesures de l'explorateur aussi ; graphes moins
  hauts ; tableau de bord ≈ 20 % plus court.

Plus riche :
- Nutrition : « Mangé le … » avec ce que Samsung Health a reçu (calories, macros, aliments), la répartition protéines /
  glucides / lipides en calories et les protéines par kilo ; « Les 14 derniers jours » (mangé, protéines, bilan net, moyenne
  et ce qu'elle donne en kg par semaine ; un jour se touche pour l'ouvrir).
- Corps : reste à perdre, variation sur 30 jours, IMC et sa catégorie, tendance sur 3 mois à côté de la projection.
- Synchro : la colonne Poids de l'historique reprend les pesées (avant : « — » partout).
