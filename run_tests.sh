#!/bin/sh
# v36.0 — Toutes les garanties du moteur CFO, en une commande.
#   À jouer avant tout push touchant cfo_intent_engine.php ou le workflow n8n.
#
# v37.7 — LE LANCEUR MENTAIT. Chaque suite était tuyautée dans `tail -2` : sous
#   `set -e`, c'est le code de sortie de `tail` qui compte, jamais celui de la
#   suite. Une suite en échec affichait donc sa ligne « ❌ » puis le lanceur
#   concluait « ✅ Toutes les suites passent » et rendait 0. Vérifié : la suite
#   de rafraîchissement sabotée sortait bien en 1, et le pipeline rendait 0.
#   On capture désormais la sortie, on teste le code de la SUITE, et on ne
#   résume qu'après.
set -e
cd "$(dirname "$0")"

# v37.8 — Les deux suites « navigateur » (un seul atterrissage, simulateur)
#   ont besoin de dépendances locales NON versionnées. Sans elles, elles
#   s'ignorent proprement au lieu d'échouer :
#       npm install --no-save vue@3 playwright-core chart.js tailwindcss@3 mammoth@1.8.0
#   (mammoth : lecture des plans Word .docx de Santé ; sans lui, ce seul contrôle s’ignore)
#   Chromium est fourni par l'environnement (/opt/pw-browsers/chromium) ;
#   sinon, pointer CHROMIUM=/chemin/vers/chrome.

#  v37.95 — EN PARALLÈLE : chaque ligne « suite » ci-dessous est déposée dans une liste ; run_parallel.mjs les
#  exécute par JOBS (défaut : deux par cœur, 8 au plus — v37.109), les plus longues d'abord, et affiche les résultats dans l'ordre.
#  Toutes tournent, même après un échec ; chaque échec est nommé à la fin. JOBS=1 = l'ancien déroulé, une par une.
LISTE=$(mktemp)
trap 'rm -f "$LISTE"' EXIT

#  v37.146 — TROIS NIVEAUX DE TNR, CHOISIS SELON L'IMPACT DU CHANGEMENT (choisir_suites.mjs) :
#    bash run_tests.sh            → automatique d'après les fichiers changés depuis origin/main (+ non commités) :
#                                   niveau 1 (ciblé : les suites qui touchent ce qui a changé + un socle rapide),
#                                   niveau 2 (tout le domaine touché : Finance, Santé ou Veille) si un fichier cœur ou un gros écran change,
#                                   niveau 3 (complet) si le noyau commun change. Un domaine que rien ne touche n'est pas testé.
#    bash run_tests.sh 1 | 2 | 3  → forcer un niveau
#  v37.151 — LÉGER · MOYEN · FULL : bash run_tests.sh leger | moyen | full (= 1 | 2 | 3). Le moyen de la Finance n'est plus « tout le
#    domaine » (≈ le full) mais le léger + un socle moyen (moteur, projection, cycle, Relevé, CFO). Le full automatique : noyau commun,
#    changement de fond dans deux domaines, ou très gros changement. PLAN=1 bash run_tests.sh … : affiche le choix et la durée, n'exécute rien.
#    bash run_tests.sh sante | finance | veille | tout  → l'ancien périmètre explicite (v37.110)
ARG="${1:-${PERIMETRE:-auto}}"
NIVEAU=''
case "$ARG" in
    auto|1|2|3|cible|domaine|perimetre|complet|leger|léger|moyen|full) NIVEAU="$ARG"; PERIMETRE=tout ;;
    sante|finance|veille|tout) PERIMETRE="$ARG"; echo "▸ Périmètre : $PERIMETRE" ;;
    *) echo "Argument inconnu : $ARG (auto, leger, moyen, full, 1, 2, 3, sante, finance, veille ou tout)"; exit 2 ;;
esac

suite() {
    case "$1" in
        "Santé Master"*) if [ "$PERIMETRE" = finance ] || [ "$PERIMETRE" = veille ]; then return 0; fi ;;
        "Mes applis"*|"Sauvegarde hors du VPS"*) if [ "$PERIMETRE" = veille ]; then return 0; fi ;;
        *) if [ "$PERIMETRE" = sante ]; then return 0; fi
           #  v37.142 : périmètre « veille » — seules les suites dont la commande lance un test de la veille
           if [ "$PERIMETRE" = veille ]; then case "$*" in *test_veille*) ;; *) return 0 ;; esac; fi ;;
    esac
    printf '%s\t' "$1" >> "$LISTE"; shift
    for a in "$@"; do printf '%s\037' "$a" >> "$LISTE"; done
    printf '\n' >> "$LISTE"
}

echo "▸ Syntaxe PHP"
[ "$PERIMETRE" = sante ] || for f in cfo_veille_dossier_lib.php cfo_veille_dossier.php cfo_veille_collecte_lib.php cfo_veille_collecte.php cfo_veille_decouvertes.php cfo_veille_domaines.php cfo_relais.php cfo_intent_engine.php cfo_integrity.php cfo_rag_ids.php pending_commit.php tools_schema.php save_data.php get_ai_memory.php repair_finance_data.php cfo_memoire_lib.php cfo_memoire_garde.php cfo_veille_lib.php cfo_veille_presse.php cfo_veille_serveur.php cfo_veille_sources.php sante/sante_lib.php sante/sante_integrity.php sante/sante_intent_engine.php sante/sante_store.php sante/save_sante.php sante/sante_reparation.php sante/sante_api.php sante/sync_samsung.php sante/sante_hc.php sante/sante_jeton.php sante/sante_pont.php sante/sante_pont_commande.php sante/sante_off.php sante/sante_parcours.php sante/sante_cmo.php n8n/maj_workflow_sante.php sauvegarde.php sauvegardes.php; do
    [ -f "$f" ] && php -l "$f" > /dev/null && echo "  ✅ $f"
done

suite "Schéma n8n ↔ contrat d'arguments"                        php tools_schema.php --check
suite "Parité différentielle JS/PHP"                            sh -c 'cd test_cfo_engine_parity && node run_js.mjs > /dev/null && php run_php.php > /dev/null && python3 compare.py'
suite "Matrice de robustesse du catalogue"                      php test_cfo_engine_parity/test_robustesse.php
suite "Discipline de résolution (comptes / objectifs / actifs)" php test_cfo_engine_parity/test_resolution.php
suite "Cohérence des schémas d'objectif"                        php test_cfo_engine_parity/test_schema_goals.php
suite "Intégrité des données écrites"                           php test_cfo_engine_parity/test_integrite.php
suite "Tri du bruit (Supervision IA)"                           php test_cfo_engine_parity/test_supervision.php
suite "Suppression d'une règle RAG (identifiants)"              php test_cfo_engine_parity/test_suppression_rag.php
suite "Lecture des réponses du CFO"                             node test_cfo_engine_parity/test_reponse_cfo.mjs
suite "Conversion des dates cibles"                             php test_cfo_engine_parity/test_dates.php
suite "Retour d'écriture (écran ↔ serveur)"                     node test_cfo_engine_parity/test_rafraichissement.mjs
suite "Données non chargées : rien n'est écrasé"                 node test_cfo_engine_parity/test_chargement_bloque.mjs
suite "Annuler / Rétablir : historique lisible"                   node test_cfo_engine_parity/test_historique_undo.mjs
suite "Projection patrimoniale (identité de caisse)"            node test_cfo_engine_parity/test_projection.mjs
suite "Objectifs adossés & clés de compte (PHP)"                php test_cfo_engine_parity/test_objectif_lie.php
suite "Un seul atterrissage (bandeau = Relevé = IA = projection)" node test_cfo_engine_parity/test_une_seule_verite.mjs
suite "Simulateur dans le navigateur (UI + Chart.js)"           node test_cfo_engine_parity/test_sandbox_ui.mjs
suite "Chat CFO dans le navigateur (ergonomie)"                 node test_cfo_engine_parity/test_chat_ui.mjs
suite "Pilotage Réalisé (suivi par cycle)"                      node test_cfo_engine_parity/test_cycle_realise.mjs
suite "Mois budgétaire vs mois civil (exceptions)"              node test_cfo_engine_parity/test_mois_budgetaire.mjs
suite "Relevé : rangement et ordre par cycle de paie"           node test_cfo_engine_parity/test_releve_cycle.mjs
suite "Créances : encaissées dans le solde, en attente au journal" node test_cfo_engine_parity/test_creances_encaissees.mjs
suite "Cockpit du Pilotage (KPIs, file, bulles)"                node test_cfo_engine_parity/test_cockpit_pilotage.mjs
suite "Météo financière & respiration du Prévisionnel"          node test_cfo_engine_parity/test_meteo.mjs
suite "Logistique bancaire (routage, radar, focus)"             node test_cfo_engine_parity/test_logistique.mjs
suite "Deux PC, un seul état (vrai save_data.php)"               node test_cfo_engine_parity/test_deux_pc.mjs
suite "Reste à dépenser du cycle (vrac, rythme, rôles)"         node test_cfo_engine_parity/test_reste_a_depenser.mjs
suite "Rayons X & routage bancaire évident"                    node test_cfo_engine_parity/test_rayons_x.mjs
suite "Semaines du cycle = ses jours ÷ 7 (plus × 4,3, plus de jeudi)" node test_cfo_engine_parity/test_semaines_cycle.mjs
suite "Semaines du cycle = ses jours ÷ 7 — serveur (PHP)"        php test_cfo_engine_parity/test_semaines_cycle.php
suite "Un rythme par ligne de détail (/sem, /15j, /cycle)"     node test_cfo_engine_parity/test_rythmes.mjs
suite "Un rythme par ligne — serveur (PHP)"                    php test_cfo_engine_parity/test_rythmes.php
suite "Semaines écoulées sans saisie : à renseigner"       node test_cfo_engine_parity/test_semaines_a_renseigner.mjs
suite "Téléphone aligné sur le PC (menu Plus, restés)"     node test_cfo_engine_parity/test_telephone_aligne.mjs
suite "L'interface se souvient · le découvert d'abord"          node test_cfo_engine_parity/test_memoire_alerte.mjs
suite "Le CFO parle comme un humain (ton, noms techniques, « oui »)"   node test_cfo_engine_parity/test_cfo_humain.mjs
suite "La Météo montre où finit chaque compte"                 node test_cfo_engine_parity/test_atterrissage_comptes.mjs
suite "Un flux pointé n'est plus projeté · tiroirs"         node test_cfo_engine_parity/test_pointage_tiroirs.mjs
suite "Une ligne de détail est prélevée sur le compte de sa dépense (plus sur Courant)"  node test_cfo_engine_parity/test_compte_detail.mjs
suite "Les virements internes bougent les soldes"             node test_cfo_engine_parity/test_virements_internes.mjs
suite "L'épargne du mois, même déjà versée"                  node test_cfo_engine_parity/test_epargne_du_mois.mjs
suite "Le virement vers le compte des charges sort du surplus" node test_cfo_engine_parity/test_surplus_virements.mjs
suite "Le virement sort du net du Courant — serveur (PHP)"    php test_cfo_engine_parity/test_surplus_virements.php
suite "Garde-mémoire : demandes, entités, recouvrement"        php test_cfo_engine_parity/test_garde_memoire.php
suite "Mémorisation garantie · Recherche Éclair ciblée"       node test_cfo_engine_parity/test_garde_memoire.mjs
suite "Revue de presse locale : requêtes, flux, tri"          php test_cfo_engine_parity/test_veille_presse.php
suite "Presse sans flux ni curl : pages, secours, réseau"   php test_cfo_engine_parity/test_veille_sans_flux.php
suite "Veille : collecte continue (requêtes rejouées, corpus, Brave, pauses)"   php test_cfo_engine_parity/test_veille_collecte.php
suite "Veille : le dossier permanent (archives, lecture unique, projets, visites)"   php test_cfo_engine_parity/test_veille_dossier.php
suite "Veille : l'écran du dossier (aussitôt, projets, nouveautés, téléphone)"   node test_cfo_engine_parity/test_veille_dossier.mjs
suite "Veille : sources proposées (normalisation PSL, score, statuts, plafonds, point d'entrée)"   php test_cfo_engine_parity/test_veille_decouvertes.php
suite "La presse marrakchie lue avant la réponse"             node test_cfo_engine_parity/test_veille_presse.mjs
suite "Médias de la veille : saisie, contrôles, superposition" php test_cfo_engine_parity/test_veille_sources.php
suite "Médias réglables depuis l'écran (vraie base)"         node test_cfo_engine_parity/test_veille_sources.mjs
suite "Interface de bureau : lisibilité, menus, synthèse"     node test_cfo_engine_parity/test_gui_desktop.mjs
suite "Contrôle anti-hameçonnage (install.sh securite)"      php test_cfo_engine_parity/test_install_securite.php
suite "Mise à jour de n8n : sauvegarde avant, retour automatique (install.sh n8n-maj)"  php test_cfo_engine_parity/test_install_n8n_maj.php
suite "Bilan métier & barre latérale (pied toujours visible)" node test_cfo_engine_parity/test_bilan_metier.mjs
suite "Charges variables : une déduction par semaine au Relevé" node test_cfo_engine_parity/test_variables_semaine.mjs
suite "Surplus : périmètre de fonctionnement (brut, épargne, net)" node test_cfo_engine_parity/test_surplus_fonctionnement.mjs
suite "Semaine saisie en partie : tapé = compté, vide = prévu" node test_cfo_engine_parity/test_semaine_partielle.mjs
suite "Catégorisation : règles hors-ligne, IA, doute à vous" node test_cfo_engine_parity/test_categorisation.mjs
suite "Un compte par ligne · budget sans mode édition"         node test_cfo_engine_parity/test_compte_par_ligne.mjs
suite "Clôturer une case · semaine, 15 j, cycle"               node test_cfo_engine_parity/test_cloture.mjs
suite "Catégorisation automatique : règles → IA → par défaut"   node test_cfo_engine_parity/test_categorisation_auto.mjs
suite "Dépenses exceptionnelles : une catégorie chacune, le ménage tout seul"  node test_cfo_engine_parity/test_depenses_exceptionnelles.mjs
suite "Choisir une catégorie en cherchant (sélecteur avec recherche)"  node test_cfo_engine_parity/test_choix_categorie.mjs
suite "Le compte suit la catégorie, vos choix de compte retenus"  node test_cfo_engine_parity/test_compte_categorie.mjs
suite "La saisie apprend : habitudes, autocomplétion, montant habituel"  node test_cfo_engine_parity/test_saisie_apprend.mjs
suite "Le voyage : une ligne à son nom, une case à la saisie"  node test_cfo_engine_parity/test_voyage_saisie.mjs
suite "Le bandeau reste visible quand on défile"  node test_cfo_engine_parity/test_bandeau_colle.mjs
suite "L'ameublement du studio, reporté d'un appui depuis l'appli Studio"  node test_cfo_engine_parity/test_ameublement_studio.mjs
suite "La semaine complète : toutes les catégories, échéances à leur place (frise)"  node test_cfo_engine_parity/test_frise_semaine_complete.mjs
suite "Ce qui reste : le total de la carte, poste par poste (frise)"  node test_cfo_engine_parity/test_frise_reste.mjs
suite "Ce qui reste : les sous-catégories, et le compte semaine par semaine" node test_cfo_engine_parity/test_reste_sous_categories.mjs
suite "La frise modulable : par type, par compte, filtres, et le vrai chiffre" node test_cfo_engine_parity/test_frise_modulable.mjs
suite "Charge fixe : « En faire une opération du journal » marche (frise)"  node test_cfo_engine_parity/test_frise_fixe_journal.mjs
suite "Le Studio, sous-module de Finance : sous-onglets, report automatique"  node test_cfo_engine_parity/test_studio_integre.mjs
suite "Banque : calibrage RIB, lecture locale, réconciliation"  node test_cfo_engine_parity/test_banque.mjs
suite "Banque : vraies captures, téléphone d'abord"  node test_cfo_engine_parity/test_banque_reel.mjs
suite "Banque : calibrer une fois, le bon solde toujours"  node test_cfo_engine_parity/test_calibrage_rib.mjs
suite "Tickets : cumulés sur leur ligne (Marjane)"  node test_cfo_engine_parity/test_ligne_cumul.mjs
suite "Journal : chercher, ranger par catégorie, corriger, retenir"  node test_cfo_engine_parity/test_journal.mjs
suite "Leçons : l'IA lit le cycle, vous gardez"                 node test_cfo_engine_parity/test_lecons_ia.mjs
suite "Telegram : chaque réponse arrive, et seulement chez vous"  node test_cfo_engine_parity/test_telegram.mjs
suite "Banque : chaque montant sur sa ligne (imports décalés réparés)"  node test_cfo_engine_parity/test_banque_rangees.mjs
suite "Apprentissage : une correction, retenue (catégories, noms, choix d'import)"  node test_cfo_engine_parity/test_apprentissage.mjs
suite "Saisie : simple et juste (montant lu, bonne date, bonne année, annuler)"  node test_cfo_engine_parity/test_saisie.mjs
suite "Boutons flottants : 🧠 📑 ➕ sur une rangée"  node test_cfo_engine_parity/test_boutons.mjs
suite "En-tête : le patrimoine projeté en haut à droite (détail des comptes)"  node test_cfo_engine_parity/test_entete.mjs
suite "Revenu arrivé ailleurs : pourquoi ce découvert, le virement déjà fait"  node test_cfo_engine_parity/test_revenu_ailleurs.mjs
suite "Semaines coupées par la paie : chaque morceau dans son cycle"  node test_cfo_engine_parity/test_semaines_coupees.mjs
suite "Sur tout le cycle, séances à la quinzaine, frise du cycle"      node test_cfo_engine_parity/test_frise_cycle.mjs
suite "Bouts de semaine au jour habituel (frise, coût du cycle, serveur)"  node test_cfo_engine_parity/test_semaines_jour.mjs
suite "Reporter une case au cycle prochain (frise, Météo)"  node test_cfo_engine_parity/test_report_case.mjs
suite "La frise s’ouvre sur le journal : voir, modifier, supprimer les saisies d’une case"  node test_cfo_engine_parity/test_frise_apercu.mjs
suite "Le CFO lit le moteur (comptes, exceptions, virement vers le Courant), Annuler 50 pas"  node test_cfo_engine_parity/test_cfo_lit_le_moteur.mjs
suite "En-têtes de compte ignorés à l’import, corrections approuvées (schéma 23)"  node test_cfo_engine_parity/test_corrections_approuvees.mjs
suite "Le workflow n8n du CFO : une coquille, contexte et consignes servis par le VPS"  node test_cfo_engine_parity/test_cfo_coquille.mjs
suite "Une épargne va toujours sur un vrai compte (appli)"  node test_cfo_engine_parity/test_epargne_rattachee.mjs
suite "Une épargne va toujours sur un vrai compte (moteur du CFO)"  php test_cfo_engine_parity/test_epargne_compte.php
suite "Attijari « Mes comptes » : le compte reconnu (n°, solde, empreinte)"  node test_cfo_engine_parity/test_attijari_mes_comptes.mjs
suite "Un virement à faire se programme, il ne change pas les soldes (moteur du CFO)"  php test_cfo_engine_parity/test_virement_programme.php
suite "Attente du CFO : chronomètre et vraies étapes (zéro token), virement vers le Courant"  node test_cfo_engine_parity/test_attente_cfo.mjs
suite "Jour exact : chocs et virements du Calendrier Pluriannuel, cycle suivant après la paie"  node test_cfo_engine_parity/test_jour_exact.mjs
suite "Vos comptes : aujourd’hui, au plus bas, fin de cycle ; virements à prévoir ; version à jour"  node test_cfo_engine_parity/test_comptes_cycle.mjs
suite "Dictionnaire et variantes : Carrefour sûr, vos corrections apprises, frise visible"  node test_cfo_engine_parity/test_dictionnaire_variantes.mjs
suite "Le cycle se lit comme le Relevé : dates, pourquoi du point bas, dépassements, zoom"  node test_cfo_engine_parity/test_cycle_lisible.mjs
suite "Le journal règle sa ligne du Pilotage (factures, fixes, épargne)"  node test_cfo_engine_parity/test_journal_regle.mjs
suite "Charge fixe selon X mois (trimestre, semestre, an)"  node test_cfo_engine_parity/test_periodicite.mjs
suite "Charge fixe selon X mois — serveur (PHP)"  php test_cfo_engine_parity/test_periodicite.php
suite "Les restes du cycle d'avant : payé, reporté, clos"  node test_cfo_engine_parity/test_restes_cycle.mjs
suite "L'épargne variable se voit au Budget"  node test_cfo_engine_parity/test_epargne_variable_visible.mjs
suite "Adapter au potentiel sans découvert, avec aperçu"  node test_cfo_engine_parity/test_adapter_sans_decouvert.mjs
suite "Ce que l'appli pose, affiché chaque mois"  node test_cfo_engine_parity/test_operations_auto.mjs
suite "Calendrier : chaque ✕ visible (bureau, téléphone)"  node test_cfo_engine_parity/test_calendrier_lignes.mjs
suite "Le Relevé interactif : modifier, supprimer, ouvrir"  node test_cfo_engine_parity/test_releve_interactif.mjs
suite "Copier une année vers les suivantes, en choisissant quoi"  node test_cfo_engine_parity/test_copie_annee.mjs
suite "YouTube dans la veille (recherche, lecture, signaux)"  php test_cfo_engine_parity/test_veille_youtube.php
suite "L'Intelligence marché au téléphone (même bloc, plein écran)"  node test_cfo_engine_parity/test_intel_mobile.mjs
suite "Des dates, partout : plus aucun « j.N » ni « J−N »"  node test_cfo_engine_parity/test_dates_partout.mjs
suite "Le même jour : les entrées d’abord, la grande case dit où elle regarde et quel virement avancer"  node test_cfo_engine_parity/test_meme_jour.mjs
suite "Les deux graphiques du Bilan : par compte, par type de charges"  node test_cfo_engine_parity/test_graphiques_bilan.mjs
suite "Le CFO se branche tout seul : l’adresse du webhook déduite du serveur"  node test_cfo_engine_parity/test_webhook_defaut.mjs
suite "Un revenu négatif est une sortie : Relevé, Surplus, Respiration, Bilan"  node test_cfo_engine_parity/test_revenu_negatif.mjs
suite "L’épargne s’adapte au potentiel : bouton, CFO, doublon refusé"  node test_cfo_engine_parity/test_epargne_potentiel.mjs
suite "Solde Attijari à un seul chiffre après la virgule"  node test_cfo_engine_parity/test_solde_un_chiffre.mjs
suite "Le Courant alimenté au juste besoin ; le CFO demande, l’appli calcule"  node test_cfo_engine_parity/test_alimentation_juste_besoin.mjs
suite "Recalibrer l’année en un geste ; les garde-fous"                 node test_cfo_engine_parity/test_recalibrage.mjs
suite "Écran « Aujourd’hui », mode expert, réponses instantanées du CFO"  node test_cfo_engine_parity/test_aujourdhui.mjs
suite "Mes applis : passer de Finance à Santé (lanceur, apps.json, accueil)"  node test_cfo_engine_parity/test_lanceur.mjs
suite "Mes applis · Budget du studio : engagé, reste à payer, livraisons, mise à jour par fichier, export"  node test_cfo_engine_parity/test_studio.mjs
suite "Studio · Atelier appt 5 : relevé gardé sur le serveur, conflit, onglets, téléphone"  node test_cfo_engine_parity/test_studio_atelier.mjs
suite "Connexion au CFO : « Failed to fetch » diagnostiqué, nouvel essai, écran allumé"  node test_cfo_engine_parity/test_connexion_cfo.mjs
suite "La réponse du CFO ne se perd plus : le VPS l'attend et la garde (relais)"  node test_cfo_engine_parity/test_cfo_relais.mjs
suite "Santé Master : calculs, règle de Gilbert, intégrité, moteur d'intentions"  php test_cfo_engine_parity/test_sante_calculs.php
suite "Santé Master : le fichier de secours (sante/ ou pending/), l’erreur dite"  php test_cfo_engine_parity/test_sante_stockage.php
suite "Santé Master : lecture des vrais comptes rendus (Soit, Cerba, bornes), statut « à vérifier »"  node test_cfo_engine_parity/test_sante_import_reel.mjs
suite "Santé Master : parité JS ↔ PHP, lecture des comptes rendus"  node test_cfo_engine_parity/test_sante_parite.mjs
suite "Santé Master : ranger un protocole par règles (cases, suppléments, règles, objectifs, leçons)"  node test_cfo_engine_parity/test_sante_protocole.mjs
suite "Santé Master : l'export Samsung Health tel quel (.zip, dossier)"  node test_cfo_engine_parity/test_sante_samsung.mjs
suite "Santé Master : synchro automatique HC Webhook (Health Connect)"  php test_cfo_engine_parity/test_sante_hc.php
suite "Santé Master : la synchro ne perd plus de pas (règle des 20 h)"  php test_cfo_engine_parity/test_sante_hc_correctif.php
suite "Santé Master : le mini-pont Android (totaux Health Connect, un jour remplace le jour)"  php test_cfo_engine_parity/test_sante_pont.php
suite "Santé Master : la page et le pont (historique, sommeil détaillé, aliments, demandes du PC)"  node test_cfo_engine_parity/test_sante_pont_page.mjs
suite "Santé Master : la base d'aliments marocaine, les unités, mes plats, Open Food Facts"  node test_cfo_engine_parity/test_sante_aliments.mjs
suite "Santé Master : les courbes interactives (période, regroupement, zoom, explorateur)"  node test_cfo_engine_parity/test_sante_courbes.mjs
suite "Santé Master : la v1.20 rétablie après le retour d'une ancienne version"  php test_cfo_engine_parity/test_sante_reparation.php
suite "Santé Master : l'agent Telegram (Médecin-Chef IA) réécrit et publié"  php test_cfo_engine_parity/test_sante_agent.php
suite "Santé Master : l'appli, le stockage, l'API du CMO, le webhook Samsung"  node test_cfo_engine_parity/test_sante_appli.mjs
suite "Mes applis · le lanceur des tests : trois niveaux selon l'impact du changement"  node test_cfo_engine_parity/test_choisir_suites.mjs
suite "Sauvegarde hors du VPS (Telegram) et surveillance"  php test_cfo_engine_parity/test_sauvegarde.php
suite "Le serveur refuse un état vide · backup et restauration par l'interface"  php test_cfo_engine_parity/test_sauvegardes_gui.php
suite "Voyage : budget calculé, calendrier, historique sans perte, sauvegardes"  node test_cfo_engine_parity/test_voyage_absence.mjs
suite "Voyage : son écran, suspension par ligne ; frise lisible, à payer / payé"  node test_cfo_engine_parity/test_voyage_ecran.mjs
suite "Voyage et reste à dépenser : le même chiffre, reste libéré jusqu'à la paie"  node test_cfo_engine_parity/test_voyage_libere.mjs
suite "Le confort de chaque écran : lisible, touchable, rien ne dépasse (PC et téléphone)"  node test_cfo_engine_parity/test_confort_ecrans.mjs
suite "Le passage d'année : du 27 décembre au 26 janvier, la bonne année partout"  node test_cfo_engine_parity/test_passage_annee.mjs

#  v37.109 — DEUX SUITES PAR CŒUR (8 au plus) par défaut : une suite « navigateur » attend beaucoup (Chromium, minuteries de
#  l'appli) et laisse ses cœurs libres pendant ce temps — mesuré : ≈ 290 s à 4, ≈ 230 s à 8 sur 4 cœurs. JOBS=… pour choisir.
COEURS=$(nproc 2>/dev/null || echo 4)
JOBS_DEFAUT=$((COEURS * 2)); [ "$JOBS_DEFAUT" -gt 8 ] && JOBS_DEFAUT=8
if [ -n "$NIVEAU" ]; then node choisir_suites.mjs "$LISTE" "$NIVEAU" || exit 2; fi
if [ -n "${PLAN:-}" ]; then echo "  (PLAN=1 : rien n'est exécuté)"; sed 's/\t.*//' "$LISTE" | sed 's/^/    - /'; exit 0; fi
node run_parallel.mjs "$LISTE" "${JOBS:-$JOBS_DEFAUT}"
