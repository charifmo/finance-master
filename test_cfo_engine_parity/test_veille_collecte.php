<?php
declare(strict_types=1);
/**
 * v37.134 — LA COLLECTE CONTINUE DE LA VEILLE.
 *
 *   « À chaque fois je dois ajouter des sites, des mots-clés à l'infini ; il rate l'article du Le360. »
 *
 *   Rejouable sans réseau : les requêtes d'une Recherche Éclair sont enregistrées pour le bien, planifiées
 *   une fois par jour, collectées par lots (faux téléchargeur : flux Google Actualités, 429, page vide),
 *   rangées dans le corpus, rendues à la revue suivante ; 403/429 → pause 24 h ; Brave dans son plafond ;
 *   domaines inconnus « proposés ». SQLite en mémoire ; le même scénario tourne sur PostgreSQL si
 *   FM_TEST_PG_DSN est donné (ex. pgsql:host=127.0.0.1;dbname=fm_test).
 */
require_once __DIR__ . '/../cfo_veille_collecte_lib.php';
require_once __DIR__ . '/../cfo_veille_serveur.php';

$ko = 0; $n = 0;
function v(string $titre, bool $ok, string $detail = ''): void {
    global $ko, $n; $n++; if (!$ok) $ko++;
    printf("  %s %-90s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : mb_substr($detail, 0, 600));
}
$j = fn($x) => json_encode($x, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
echo "\n  COLLECTE CONTINUE DE LA VEILLE — requêtes enregistrées, rejouées chaque jour, corpus du bien\n  " . str_repeat('─', 96) . "\n";

$cfg = json_decode(file_get_contents(__DIR__ . '/../veille_sources.json'), true);
$lieux = ['Ouahat Sidi Brahim', 'Marrakech', 'واحة سيدي ابراهيم'];
$sujets = ['Mondial 2030', 'RN9', 'Grand Stade', 'مونديال 2030'];
$R = cfo_vp_requetes($cfg, $lieux, $sujets);
$T0 = 1794470400;   // 2026-11-12 00:00 UTC

$rss = fn(array $items) => '<?xml version="1.0"?><rss><channel>' . implode('', array_map(fn($i) => '<item><title>' . htmlspecialchars($i[0]) . ' - ' . $i[2] . '</title><link>' . htmlspecialchars($i[1])
    . '</link><pubDate>' . $i[3] . '</pubDate><description>' . htmlspecialchars($i[0]) . '</description><source url="https://' . $i[4] . '">' . $i[2] . '</source></item>', $items)) . '</channel></rss>';
$LE360 = 'https://fr.le360.ma/sports/mondial-2030-75-milliards-de-dirhams-pour-les-acces-aux-stades-de-benslimane-et-de-marrakech_RHLGOHV6YRHBLB2KRSTDOMHBWM/';

function scenario(PDO $pdo, string $nom, array $cfg, array $lieux, array $sujets, array $R, int $T0, callable $rss, string $LE360, callable $j): void {
    echo "\n  ▸ $nom\n";
    vc_schema($pdo); vc_schema($pdo);   // deux fois : idempotent
    $bien = vc_cle_bien($lieux);

    /* ── 1. La Recherche Éclair enregistre ses requêtes (et leurs jumelles Brave) ── */
    $rv = vc_revue($pdo, $lieux, $sujets, $R, [], $cfg, $T0);
    $nReq = (int)$pdo->query('SELECT COUNT(*) FROM veille_requetes')->fetchColumn();
    $nJum = (int)$pdo->query("SELECT COUNT(*) FROM veille_requetes WHERE req LIKE '%\"type\":\"brave\"%'")->fetchColumn();
    v('1. la Recherche Éclair enregistre SES ' . count($R) . ' requêtes pour le bien — v37.182 : plus de « jumelles » Brave (14 par bien, rejouées chaque jour) — rien à écrire à la main',
      $nReq === count($R) && $nJum === 0 && $rv['etat']['requetes'] === $nReq && $rv['corpus'] === [], $j([$nReq, count($R), $nJum, $rv['etat']]));
    vc_revue($pdo, $lieux, $sujets, $R, [], $cfg, $T0 + 60);
    v('  → refaite : aucune requête en double', (int)$pdo->query('SELECT COUNT(*) FROM veille_requetes')->fetchColumn() === $nReq);

    /* ── 2. Planifier : une fois par requête et par jour ; Brave seulement avec une clé ── */
    $p1 = vc_planifier($pdo, false, $T0 + 3600);
    $p2 = vc_planifier($pdo, false, $T0 + 7200);
    v('2. planifié : ' . count($R) . ' tâches aujourd\'hui (les Brave attendent une clé) ; replanifier le même jour : 0', $p1 === count($R) && $p2 === 0, $j([$p1, $p2]));

    /* ── 3. Collecter un lot : un flux avec l'article du Le360, un 429, une page vide ── */
    $vus = [];
    $faux = function (array $reqs, int $delai, int $budget) use (&$vus, $rss, $LE360) {
        $out = [];
        foreach ($reqs as $i => $r) {
            $vus[] = $r['url'];
            $k = count($vus);
            if ($k === 1) $out[$i] = ['http' => 200, 'erreur' => '', 'corps' => $rss([['Mondial 2030 : 7,5 milliards de dirhams pour les accès aux stades de Benslimane et de Marrakech', $LE360, 'Le360', 'Tue, 10 Nov 2026 09:00:00 GMT', 'fr.le360.ma'],
                                                                                         ['Un nouveau lotissement à Ouahat Sidi Brahim', 'https://actu-kech-exemple.ma/lotissement-ouahat', 'Actu Kech', 'Mon, 09 Nov 2026 09:00:00 GMT', 'actu-kech-exemple.ma']])];
            elseif ($k === 2) $out[$i] = ['http' => 429, 'erreur' => '', 'corps' => 'Too Many Requests'];
            else $out[$i] = ['http' => 200, 'erreur' => '', 'corps' => $rss([])];
        }
        return $out;
    };
    $b = vc_collecter($pdo, $cfg, ['lot' => 3, 'maintenant' => $T0 + 4000, 'telecharger' => $faux]);
    $art = $pdo->query('SELECT url, domaine, ts FROM veille_articles ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
    v('3. un lot de 3 : l\'article du Le360 (daté du 10 nov.) et un autre rangés dans le corpus ; 1 bloquée ; 1 vide',
      $b['taches'] === 3 && $b['articles'] === 2 && ($b['statuts']['ok'] ?? 0) === 1 && ($b['statuts']['bloque'] ?? 0) === 1 && ($b['statuts']['vide'] ?? 0) === 1
      && $art[0]['url'] === $LE360 && (int)$art[0]['ts'] === strtotime('2026-11-10 09:00:00 UTC'), $j([$b, $art]));
    $pause = $pdo->query("SELECT pause_jusqu FROM veille_requetes WHERE dernier_statut = 'bloque'")->fetchAll(PDO::FETCH_COLUMN);
    v('  → 429 : la requête est en PAUSE 24 h (aucun proxy, aucun contournement) — pas replanifiée demain matin, reprise après',
      count($pause) === 1 && (int)$pause[0] === $T0 + 4000 + VC_PAUSE_BLOCAGE, $j($pause));
    $restent = (int)$pdo->query("SELECT COUNT(*) FROM veille_jobs WHERE statut = 'attente'")->fetchColumn();
    v('  → les autres tâches du jour attendent le passage suivant du cron (' . (count($R) - 3) . ')', $restent === count($R) - 3, (string)$restent);

    /* ── 4. Le corpus revient à la revue suivante du bien ── */
    $rv2 = vc_revue($pdo, $lieux, $sujets, $R, [], $cfg, $T0 + 5000);
    $urls = array_column($rv2['corpus'], 'url');
    v('4. revue suivante : le corpus du bien rend l\'article du Le360 (même si le moteur ne le renvoie plus), marqué « déjà trouvé le »',
      in_array($LE360, $urls, true) && $rv2['corpus'][array_search($LE360, $urls, true)]['memoire'] === gmdate('Y-m-d', $T0 + 4000) && $rv2['etat']['articles'] === 2, $j($rv2));
    $sel = cfo_vp_selection($rv2['corpus'], $lieux, $sujets, ['max_articles' => 50, 'quota_zone' => 20, 'large' => true] + $cfg, $T0 + 5000);
    v('  → il passe la sélection de la revue (candidats envoyés au tri IA)', in_array($LE360, array_column($sel, 'url'), true), $j(array_column($sel, 'titre')));
    $autre = vc_revue($pdo, ['Tamansourt'], ['RN9'], cfo_vp_requetes($cfg, ['Tamansourt'], ['RN9']), [], $cfg, $T0 + 5000);
    v('  → un AUTRE bien (Tamansourt) n\'hérite pas du corpus d\'Ouahat Sidi Brahim', !in_array($LE360, array_column($autre['corpus'], 'url'), true), $j(array_column($autre['corpus'], 'url')));

    /* ── 4b. v37.138 — ce qui est nouveau depuis la précédente analyse : la revue d'avant (lue AVANT d'être remplacée), la 1re vue par bien ── */
    $avant = vc_revue_precedente($pdo, $bien);
    $prem = vc_premieres_vues($pdo, $bien, [$LE360, 'https://actu-kech-exemple.ma/lotissement-ouahat', 'https://inconnu.ma/x']);
    $connus = vc_titres_connus($pdo, $bien, $T0 + 4500);
    $rv3 = vc_revue($pdo, $lieux, $sujets, $R, [], $cfg, $T0 + 9000);
    v('4b. la revue précédente du bien (T0+5000) est lue AVANT d\'être remplacée ; 1re vue du Le360 = la collecte (T0+4000) ; une adresse inconnue n\'a pas de 1re vue ; les titres vus avant T0+4500 sont connus',
      $avant === $T0 + 5000 && $rv3['depuis'] === $T0 + 5000 && vc_revue_precedente($pdo, $bien) === $T0 + 9000 && ($prem[$LE360] ?? null) === $T0 + 4000
      && !isset($prem['https://inconnu.ma/x']) && in_array('Mondial 2030 : 7,5 milliards de dirhams pour les accès aux stades de Benslimane et de Marrakech', $connus, true), $j([$avant, $rv3['depuis'], $prem, count($connus)]));

    /* ── 4c. v37.139 — les pages des journaux locaux relues toutes les 3 heures ; les moteurs une fois par jour ── */
    $J = $T0 + 10 * 86400;   // un jour neuf
    vc_revue($pdo, $lieux, $sujets, $R, [], $cfg, $J + 9 * 3600);   // le bien est revu (il reste collecté)
    //  (toutes les pages des biens collectés : Ouahat Sidi Brahim et Tamansourt)
    $pages = (int)$pdo->query("SELECT COUNT(*) FROM veille_requetes WHERE req LIKE '%\"type\":\"page\"%' AND req NOT LIKE '%\"frequence\":\"quotidienne\"%'")->fetchColumn();   // v37.226 : le texte des journaux nationaux, une fois par jour
    $p1 = vc_planifier($pdo, false, $J + 10 * 3600);                  // 10 h
    $p2 = vc_planifier($pdo, false, $J + 11 * 3600);                  // 11 h : même tranche de 3 h
    $p3 = vc_planifier($pdo, false, $J + 13 * 3600 + 1800);           // 13 h 30 : nouvelle tranche
    v('4c. 10 h : toutes les requêtes ; 11 h : rien (même tranche) ; 13 h 30 : seulement les ' . $pages . ' pages des journaux (recherche, accueil) des deux biens — les moteurs attendent demain',
      $p1 > $pages && $p2 === 0 && $p3 === $pages, $j([$p1, $p2, $p3, $pages]));
    $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE statut = 'attente'");

    /* ── 5. Les domaines inconnus sont PROPOSÉS, les connus jamais ── */
    $dom = $pdo->query("SELECT domaine FROM veille_domaines WHERE statut = 'propose'")->fetchAll(PDO::FETCH_COLUMN);
    v('5. « actu-kech-exemple.ma » (inconnu) est proposé comme nouvelle source ; le360.ma (déjà réglé) ne l\'est pas — rien n\'est lu d\'office',
      in_array('actu-kech-exemple.ma', $dom, true) && !in_array('fr.le360.ma', $dom, true) && !in_array('le360.ma', $dom, true), $j($dom));

    //  v37.135 — « sport.le360.ma / mobile.telquel.ma proposés alors que le360.ma et telquel.ma sont déjà mes sources »
    $connus = vc_domaines_connus($cfg);
    v('5b. les variantes d\u2019une source réglée sont connues (sport.le360.ma, mobile.telquel.ma, www.ledesk.ma) ; « notle360.ma » et un vrai nouveau domaine ne le sont pas',
      vc_domaine_connu('sport.le360.ma', $connus) && vc_domaine_connu('mobile.telquel.ma', $connus) && vc_domaine_connu('www.ledesk.ma', $connus) && vc_domaine_connu('le360.ma', $connus)
      && !vc_domaine_connu('notle360.ma', $connus) && !vc_domaine_connu('actu-kech-exemple.ma', $connus), $j(array_slice(array_keys($connus), 0, 5)));
    $pdo->prepare("INSERT INTO veille_domaines (domaine, vu, premier, dernier, exemple) VALUES (?, 19, ?, ?, 'x')")->execute(['sport.le360.ma', $T0, $T0]);
    $pdo->prepare("INSERT INTO veille_domaines (domaine, vu, premier, dernier, exemple) VALUES (?, 5, ?, ?, 'x')")->execute(['notle360.ma', $T0, $T0]);
    $retires = vc_domaines_nettoyer($pdo, $cfg);
    $reste = $pdo->query("SELECT domaine FROM veille_domaines WHERE statut = 'propose'")->fetchAll(PDO::FETCH_COLUMN);
    v('  → le ménage retire les variantes déjà proposées (sport.le360.ma), garde les vrais nouveaux (actu-kech-exemple.ma, notle360.ma)',
      $retires === 1 && !in_array('sport.le360.ma', $reste, true) && in_array('actu-kech-exemple.ma', $reste, true) && in_array('notle360.ma', $reste, true), $j([$retires, $reste]));
    $pdo->exec("DELETE FROM veille_domaines WHERE domaine = 'notle360.ma'");
    vc_stocker($pdo, 1, [['titre' => 'Mondial 2030 : le stade', 'url' => 'https://news.google.com/rss/articles/XYZ?oc=5', 'domaine' => 'sport.le360.ma', 'source' => 'Le360 Sport', 'portee' => 'nationale', 'langue' => 'fr']], $cfg, $T0 + 5000);
    v('  → un article de « sport.le360.ma » rangé ensuite ne le fait plus proposer', !in_array('sport.le360.ma', $pdo->query("SELECT domaine FROM veille_domaines")->fetchAll(PDO::FETCH_COLUMN), true));
    $pdo->exec("DELETE FROM veille_hits WHERE article_id IN (SELECT id FROM veille_articles WHERE url = 'https://news.google.com/rss/articles/XYZ?oc=5')");
    $pdo->exec("DELETE FROM veille_articles WHERE url = 'https://news.google.com/rss/articles/XYZ?oc=5'");

    /* ── 6. Le lendemain : les requêtes reviennent (sauf celle en pause) ; v37.182 : les requêtes Brave tous les 3 jours, dans le plafond ── */
    //  (les deux biens — Ouahat Sidi Brahim et Tamansourt — sont collectés ; la requête en pause attend)
    $tot = (int)$pdo->query('SELECT COUNT(*) FROM veille_requetes')->fetchColumn();
    $nJum = (int)$pdo->query("SELECT COUNT(*) FROM veille_requetes WHERE req LIKE '%\"type\":\"brave\"%'")->fetchColumn();
    $p3 = vc_planifier($pdo, true, $T0 + 86400 + 3600);
    v('6. le lendemain : toutes les requêtes des deux biens (' . ($tot - 1) . ') — sauf celle en pause ; aucune jumelle Brave', $p3 === $tot - 1 && $nJum === 0, $j([$p3, $tot, $nJum]));
    $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE statut = 'attente'");
    //  4 requêtes web Brave (réseaux, forums, annonces…) mémorisées par une revue avec Brave
    $RB = array_merge($R, array_map(fn($k) => ['type' => 'moteur', 'canal' => 'brave_web', 'nom' => 'Brave Search', 'libelle' => 'web ' . $k, 'q' => '(site:x' . $k . '.ma) "Ouahat Sidi Brahim"',
        'langue' => '*', 'specifique' => true, 'format' => 'brave_json', 'url' => 'https://api.search.brave.com/res/v1/web/search?count=20&q=' . $k], range(1, 4)));
    $idsB = array_slice(vc_memoriser($pdo, $bien, $lieux, $sujets, $RB, $T0 + 86400 + 3700), -4);
    $parJour = [];
    foreach ([2, 3, 4] as $d) {
        vc_planifier($pdo, true, $T0 + $d * 86400 + 3600);
        $parJour[] = (int)$pdo->query("SELECT COUNT(*) FROM veille_jobs WHERE statut = 'attente' AND requete_id IN (" . implode(',', $idsB) . ")")->fetchColumn();
        $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE statut = 'attente'");
    }
    v('  → v37.182 : une requête Brave (payante) est rejouée tous les 3 JOURS — en 3 jours, chacune des 4 une seule fois (étalées)', array_sum($parJour) === 4 && max($parJour) < 4, $j($parJour));
    $pdo->exec("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE requete_id IN (" . implode(',', $idsB) . ")");
    $pdo->exec("DELETE FROM veille_budget");
    $appels = [];
    $fauxB = function (array $reqs, int $delai, int $budget) use (&$appels) {
        $out = [];
        foreach ($reqs as $i => $r) { $appels[] = $r['format'] ?? '';
            $out[$i] = ['http' => 200, 'erreur' => '', 'corps' => json_encode(['web' => ['results' => [
                ['title' => 'Plan de mobilité du Grand Marrakech : les axes prioritaires', 'url' => 'https://ledesk.ma/encontinu/plan-mobilite-grand-marrakech/', 'description' => 'Le plan…', 'page_age' => '2026-11-05T10:00:00'],
                ['title' => 'Sans date', 'url' => 'https://exemple-brave.ma/x', 'description' => '']]]])]; }
        return $out;
    };
    $braveT = ['cle' => 'CLE-TEST', 'max_mois' => 2, 'quota_jour' => 99];
    $b2 = vc_collecter($pdo, $cfg, ['lot' => 2, 'maintenant' => $T0 + 86400 + 4000, 'telecharger' => $fauxB, 'brave' => $braveT]);
    $b3 = vc_collecter($pdo, $cfg, ['lot' => 2, 'maintenant' => $T0 + 86400 + 4100, 'telecharger' => $fauxB, 'brave' => $braveT]);
    $desk = $pdo->query("SELECT ts FROM veille_articles WHERE url = 'https://ledesk.ma/encontinu/plan-mobilite-grand-marrakech/'")->fetchColumn();
    $sansDate = $pdo->query("SELECT ts FROM veille_articles WHERE url = 'https://exemple-brave.ma/x'")->fetchColumn();
    $budget = (int)$pdo->query("SELECT appels FROM veille_budget WHERE mois = '" . gmdate('Y-m', $T0 + 86400) . "'")->fetchColumn();
    v('  → Brave (plafond 2 appels / mois) : 2 appels seulement, puis le plafond ; l\'article du Desk daté par Brave (page_age), l\'autre SANS date inventée',
      count($appels) === 2 && $b2['brave_appels'] === 2 && $b3['brave_appels'] === 0 && $b3['taches'] === 0 && $budget === 2
      && (int)$desk === strtotime('2026-11-05T10:00:00') && $sansDate === null, $j([$b2, $b3, $budget, $desk, $sansDate, count($appels)]));
    $attente = (int)$pdo->query("SELECT COUNT(*) FROM veille_jobs WHERE statut = 'attente'")->fetchColumn();
    v('  → les Brave hors plafond restent EN ATTENTE (pas perdues, pas appelées)', $attente === 2, (string)$attente);
    //  v37.182 — la revue suivante (moins de 24 h) ne relance pas une requête Brave déjà lue ; au-delà, si
    $rec = vc_brave_recents($pdo, $RB, $T0 + 86400 + 8000); $rec2 = vc_brave_recents($pdo, $RB, $T0 + 3 * 86400);
    v('  → v37.182 : à la revue, les 2 requêtes Brave lues il y a moins de 24 h ne repartent pas (leurs articles sont au corpus) ; 2 jours plus tard, si',
      count($rec) === 2 && $rec2 === [], $j([array_keys($rec), $rec2]));
    //  v37.182 — une revue sans une ancienne requête du bien (autre version) la désactive ; une revue qui la reprend la réactive
    vc_memoriser($pdo, $bien, $lieux, $sujets, $R, $T0 + 86400 + 9000);
    $act = (int)$pdo->query('SELECT COUNT(*) FROM veille_requetes WHERE actif = 1 AND id IN (' . implode(',', $idsB) . ')')->fetchColumn();
    vc_memoriser($pdo, $bien, $lieux, $sujets, $RB, $T0 + 86400 + 9100);
    $act2 = (int)$pdo->query('SELECT COUNT(*) FROM veille_requetes WHERE actif = 1 AND id IN (' . implode(',', $idsB) . ')')->fetchColumn();
    $corpus = count(vc_articles_bien($pdo, $bien, $T0 + 86400 + 9200));
    v('  → v37.182 : les requêtes qu\'une revue n\'utilise plus ne sont plus rejouées (4 → 0 actives), reprises → réactivées ; le corpus du bien reste', $act === 0 && $act2 === 4 && $corpus >= 3, $j([$act, $act2, $corpus]));

    /* ── 7b. v37.137 : le plafond se réserve d'un bloc, en entiers (SQLite comparait un calcul à du texte : toujours « vrai ») ── */
    $pdo->exec('DELETE FROM veille_budget');
    $r1 = vc_reserver_brave($pdo, 3, 5, $T0); $r2 = vc_reserver_brave($pdo, 3, 5, $T0); $r3 = vc_reserver_brave($pdo, 2, 5, $T0); $r4 = vc_reserver_brave($pdo, 1, 5, $T0);
    $tot = (int)$pdo->query('SELECT appels FROM veille_budget')->fetchColumn();
    v('7b. plafond 5 : réserver 3 → oui ; encore 3 → NON (6 > 5) ; 2 → oui (5) ; 1 → non ; compteur 5', $r1 && !$r2 && $r3 && !$r4 && $tot === 5, $j([$r1, $r2, $r3, $r4, $tot]));
    /* ── 7d. v37.174 : la collecte de fond n'a droit qu'à SA part du jour — la revue garde le reste du mois ── */
    $pdo->exec('DELETE FROM veille_budget');
    $dec = gmmktime(12, 0, 0, 12, 5, 2026);
    $q2000 = vc_quota_jour_brave(2000, $dec); $q2 = vc_quota_jour_brave(2, $dec);
    $c1 = vc_reserver_brave($pdo, 2, 100, $dec, 3); $c2 = vc_reserver_brave($pdo, 2, 100, $dec, 3); $c3 = vc_reserver_brave($pdo, 1, 100, $dec, 3);
    $rev = vc_reserver_brave($pdo, 10, 100, $dec);                       // la revue (sans quota du jour) passe quand même
    $lendemain = vc_reserver_brave($pdo, 3, 100, $dec + 86400, 3);        // le lendemain : nouvelle part
    $mois = vc_brave_utilises($pdo, $dec);
    v('7d. part de la collecte : 2 000 / mois → 32 par jour (2 → 1 au moins) ; part 3 : 2 → oui, encore 2 → NON, 1 → oui ; la revue réserve 10 quand même ; le lendemain 3 → oui ; mois = 16',
      $q2000 === 32 && $q2 === 1 && $c1 && !$c2 && $c3 && $rev && $lendemain && $mois === 16, $j([$q2000, $q2, $c1, $c2, $c3, $rev, $lendemain, $mois]));
    //  les jumelles Brave : seulement pour les requêtes ciblées sur le lieu (pas pour chaque requête générique)
    $gen = vc_requete_brave(['type' => 'moteur', 'q' => '"Marrakech" immobilier', 'langue' => 'fr', 'url' => 'https://news.google.com/rss/search?q=x', 'format' => 'rss']);
    $lieu = vc_requete_brave(['type' => 'moteur', 'q' => '"Ouahat Sidi Brahim" terrain', 'langue' => 'fr', 'url' => 'https://news.google.com/rss/search?q=x', 'format' => 'rss', 'specifique' => true]);
    $dejaBrave = vc_requete_brave(['type' => 'moteur', 'q' => 'x', 'langue' => '*', 'specifique' => true, 'format' => 'brave_json', 'url' => 'https://api.search.brave.com/res/v1/web/search?q=x']);
    v('  → jumelle Brave : pas pour une requête générique, oui pour une requête sur le lieu, jamais pour une requête déjà Brave',
      $gen === null && is_array($lieu) && ($lieu['type'] ?? '') === 'brave' && $dejaBrave === null, $j([$gen, $lieu, $dejaBrave]));
    $pdo->exec('DELETE FROM veille_budget');
    //  une requête web Brave (réseaux sociaux) mémorisée par la revue : rejouée par le cron DANS le plafond, jamais sans clé
    $reqW = ['type' => 'moteur', 'canal' => 'brave_web', 'nom' => 'Brave Search', 'libelle' => 'réseaux sociaux', 'q' => '(site:facebook.com) "Ouahat Sidi Brahim"', 'langue' => '*',
             'specifique' => true, 'format' => 'brave_json', 'url' => 'https://api.search.brave.com/res/v1/web/search?count=20&q=x'];
    $idsW = vc_memoriser($pdo, vc_cle_bien($lieux), $lieux, $sujets, [$reqW], $T0 + 3 * 86400);
    $Tw = $T0 + 3 * 86400; while ((intdiv($Tw, 86400) + (int)$idsW[0]) % VC_JOURS_BRAVE !== 0) $Tw += 86400;   // v37.182 : son jour (tous les 3 jours)
    $pdo->exec('DELETE FROM veille_budget'); $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE statut = 'attente'");
    $sansCle = vc_planifier($pdo, false, $Tw + 60);
    $jw = (int)$pdo->query('SELECT COUNT(*) FROM veille_jobs WHERE requete_id = ' . (int)$idsW[0])->fetchColumn();
    $avecCle = vc_planifier($pdo, true, $Tw + 120);
    $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE statut = 'attente' AND requete_id <> " . (int)$idsW[0]);
    $vusW = [];
    $fauxW = function (array $reqs, int $d, int $b) use (&$vusW) { $o = []; foreach ($reqs as $i => $r) { $vusW[] = $r['format'] ?? '';
        $o[$i] = ['http' => 200, 'erreur' => '', 'corps' => json_encode(['web' => ['results' => [['title' => 'Ouahat Sidi Brahim : réunion des ayants droit', 'url' => 'https://www.facebook.com/groups/ouahat/posts/88', 'description' => 'RN9']]]])]; } return $o; };
    $bw = vc_collecter($pdo, $cfg, ['lot' => 10, 'maintenant' => $Tw + 200, 'telecharger' => $fauxW, 'brave' => ['cle' => 'K', 'max_mois' => 10]]);
    $fb = (int)$pdo->query("SELECT COUNT(*) FROM veille_articles WHERE url = 'https://www.facebook.com/groups/ouahat/posts/88'")->fetchColumn();
    v('  → la requête « réseaux sociaux » de Brave : pas planifiée sans clé ; avec clé, rejouée, comptée dans le plafond (1 appel), le post Facebook rangé',
      $jw === 0 && $avecCle >= 1 && $vusW === ['brave_json'] && $bw['brave_appels'] === 1 && (int)$pdo->query('SELECT appels FROM veille_budget')->fetchColumn() === 1 && $fb === 1,
      $j([$sansCle, $jw, $avecCle, $vusW, $bw]));
    $pdo->exec("DELETE FROM veille_hits WHERE requete_id = " . (int)$idsW[0]); $pdo->exec("DELETE FROM veille_articles WHERE url = 'https://www.facebook.com/groups/ouahat/posts/88'");
    //  v37.174 : Brave répond 429 (trop vite pour 1 requête / s) → la tâche revient en attente, la requête n'est PAS mise en pause 24 h
    $pdo->exec("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE requete_id = " . (int)$idsW[0]);
    $f429 = function (array $reqs, int $d, int $b) { $o = []; foreach ($reqs as $i => $r) $o[$i] = ['http' => 429, 'erreur' => 'HTTP 429', 'corps' => '']; return $o; };
    $b429 = vc_collecter($pdo, $cfg, ['lot' => 10, 'maintenant' => $Tw + 400, 'telecharger' => $f429, 'brave' => ['cle' => 'K', 'max_mois' => 10, 'quota_jour' => 10], 'brave_pause_s' => 0]);
    $st429 = $pdo->query('SELECT statut FROM veille_jobs WHERE requete_id = ' . (int)$idsW[0])->fetchColumn();
    $pause429 = (int)$pdo->query('SELECT pause_jusqu FROM veille_requetes WHERE id = ' . (int)$idsW[0])->fetchColumn();
    v('  → Brave « 429 trop de requêtes » : la tâche revient EN ATTENTE (passage suivant), pas de pause de 24 h',
      $st429 === 'attente' && $pause429 <= $Tw + 400 && ($b429['statuts']['debit'] ?? 0) === 1, $j([$st429, $pause429, $b429]));
    $pdo->exec("UPDATE veille_jobs SET statut = 'fait' WHERE requete_id = " . (int)$idsW[0]);
    $pdo->exec("DELETE FROM veille_budget"); $pdo->exec("INSERT INTO veille_budget (mois, appels) VALUES ('" . gmdate('Y-m', $T0 + 86400) . "', 2)");

    //  v37.138 — « chercher » : l'article du Desk sur le PLAN DE MOBILITÉ est-il dans le corpus ? (tous les mots exigés, accents ignorés)
    $ch = vc_chercher($pdo, ['plan de mobilite', 'ledesk']);
    v('7c. « chercher plan de mobilité ledesk » trouve l\'article du Desk sur le plan de mobilité (accents ignorés) ; « plan de mobilité » + « le360 » ne trouve rien',
      count($ch) === 1 && str_contains($ch[0]['url'], 'ledesk.ma/encontinu/plan-mobilite-grand-marrakech') && vc_chercher($pdo, ['plan de mobilité', 'le360']) === [], $j($ch));

    /* ── 7. L'état (commande « etat ») ── */
    $e = vc_etat($pdo, $T0 + 86400 + 5000);
    v('7. « etat » : biens, requêtes, en pause, tâches du jour, corpus, domaines proposés, appels Brave du mois',
      $e['dernier_passage_cron'] !== null && $e['taches_traitees'] > 0 && $e['biens'] === 2 && $e['en_pause'] === 0 && $e['articles'] === 4 && $e['brave_appels_mois'] === 2 && in_array('actu-kech-exemple.ma', array_column($e['domaines_proposes'], 'domaine'), true), $j($e));
}

$lite = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
try { scenario($lite, 'SQLite (en mémoire)', $cfg, $lieux, $sujets, $R, $T0, $rss, $LE360, $j); }
catch (Throwable $e) { v('SQLite : exécution sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }

/* ── 8. v37.175 — « la collecte ne tourne plus depuis 2 jours » : plafond Brave atteint, ses tâches en TÊTE de file bouchaient tout ── */
try {
    $p8 = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    vc_schema($p8);
    $T8 = gmmktime(10, 0, 0, 12, 5, 2026); $hier = gmdate('Y-m-d', $T8 - 86400); $jour8 = gmdate('Y-m-d', $T8);
    $insR = $p8->prepare('INSERT INTO veille_requetes (cle, req) VALUES (?, ?)'); $insJ = $p8->prepare('INSERT INTO veille_jobs (requete_id, jour) VALUES (?, ?)');
    $reqs8 = [['type' => 'brave', 'q' => '"Ouahat Sidi Brahim"', 'langue' => 'fr', 'specifique' => true],
              ['type' => 'moteur', 'canal' => 'brave_web', 'q' => 'x', 'langue' => '*', 'specifique' => true, 'format' => 'brave_json', 'url' => 'https://api.search.brave.com/res/v1/web/search?q=x'],
              ['type' => 'moteur', 'canal' => 'moteur', 'q' => 'a', 'langue' => 'fr', 'specifique' => true, 'url' => 'https://news.google.com/rss/search?q=a'],
              ['type' => 'moteur', 'canal' => 'moteur', 'q' => 'b', 'langue' => 'fr', 'specifique' => true, 'url' => 'https://news.google.com/rss/search?q=b']];
    foreach ($reqs8 as $k => $r) { $insR->execute(['k' . $k, json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]); $insJ->execute([$k + 1, $jour8]); }
    $insJ->execute([3, $hier]);   // une tâche d'hier jamais faite
    $p8->exec("INSERT INTO veille_budget (mois, appels) VALUES ('" . gmdate('Y-m', $T8) . "', 1000)");
    $vus8 = [];
    $f8 = function (array $reqs) use (&$vus8) { $o = []; foreach ($reqs as $i => $r) { $vus8[] = $r['q']; $o[$i] = ['http' => 200, 'erreur' => '', 'corps' => '<rss><channel></channel></rss>']; } return $o; };
    $braveB = ['cle' => 'CLE-TEST-123', 'max_mois' => 1000];
    $dispo = vc_brave_disponible($p8, $braveB, $T8);
    $n8 = vc_planifier($p8, $dispo, $T8);
    $exp = $p8->query("SELECT statut FROM veille_jobs WHERE jour = '$hier'")->fetchColumn();
    $b8 = vc_collecter($p8, $cfg, ['lot' => 2, 'maintenant' => $T8 + 60, 'telecharger' => $f8, 'brave' => $braveB, 'brave_http' => fn() => ['http' => 500]]);
    $faits = (int)$p8->query("SELECT COUNT(*) FROM veille_jobs WHERE statut IN ('ok', 'vide')")->fetchColumn();
    v('8. plafond Brave atteint (1000/1000) : Brave non utilisable aujourd\'hui ; la tâche d\'hier jamais faite → « expire » ; les 2 tâches Brave en tête de file ne bouchent plus : les 2 Google passent',
      $dispo === false && $exp === 'expire' && $b8['taches'] === 2 && $faits === 2 && $vus8 === ['a', 'b'] && $b8['brave_appels'] === 0, $j([$dispo, $n8, $exp, $b8, $faits, $vus8]));
    $p8->exec("DELETE FROM veille_budget");
    $b8b = vc_collecter($p8, $cfg, ['lot' => 5, 'maintenant' => $T8 + 120, 'telecharger' => $f8, 'brave' => $braveB + ['quota_jour' => 5], 'brave_http' => fn() => ['http' => 200, 'corps' => '{"web":{"results":[]}}'], 'brave_pause_s' => 0]);
    v('  → le mois suivant (compteur remis à zéro) : les tâches Brave restées en attente partent', $b8b['brave_appels'] === 2 && $b8b['taches'] === 2, $j($b8b));
    $e8 = vc_etat($p8, $T8 + 200);
    v('  → « etat » : la file entière (attente_total)', array_key_exists('attente_total', $e8) && $e8['attente_total'] === 0, $j($e8));
} catch (Throwable $e) { v('8. collecte débloquée : sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }

/* ── 8b. v37.181 : plafond relevé en cours de mois (1000 déjà partis) → la collecte prend la moitié de CE QUI RESTE ── */
try {
    $pb = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]); vc_schema($pb);
    $T5 = gmmktime(10, 0, 0, 12, 5, 2026);   // 5 décembre : 27 jours restants (5 → 31)
    $pb->exec("INSERT INTO veille_budget (mois, appels) VALUES ('2026-12', 1000)");
    $qa = vc_quota_jour_brave_reste($pb, 2000, $T5);
    $pb->exec("INSERT INTO veille_budget (mois, appels) VALUES ('c:2026-12-05', 10)"); $pb->exec("UPDATE veille_budget SET appels = 1010 WHERE mois = '2026-12'");
    $qb = vc_quota_jour_brave_reste($pb, 2000, $T5);
    $pc = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]); vc_schema($pc);
    $qc = vc_quota_jour_brave_reste($pc, 2000, gmmktime(10, 0, 0, 12, 1, 2026));
    v('8b. plafond relevé à 2000 le 5 déc. avec 1000 déjà partis : la collecte prend 1000 / 2 / 27 j = 18 par jour (pas 32) ; ses 10 appels du jour ne la font pas fondre ; un mois neuf : 32',
      $qa === 18 && $qb === 18 && $qc === 32 && vc_quota_jour_brave(2000, $T5) === 32, $j([$qa, $qb, $qc]));
} catch (Throwable $e) { v('8b. part selon le reste : sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }

/* ── 9. v37.177 : DuckDuckGo bloque (HTTP 202, sonde : 2 réponses puis la page anti-robot) → les suivantes ne partent pas ── */
try {
    $dir9 = sys_get_temp_dir() . '/fm-ddg-' . getmypid(); @mkdir($dir9);
    file_put_contents($dir9 . '/r.php', '<?php $n = (int)@file_get_contents(__DIR__ . "/n") + 1; file_put_contents(__DIR__ . "/n", (string)$n);'
        . ' if ($n >= 2) { http_response_code(202); echo "<html>anomaly</html>"; } else echo "<html><div class=\"results\"></div></html>";');
    $port9 = 18000 + getmypid() % 2000;
    $srv9 = proc_open([PHP_BINARY, '-S', '127.0.0.1:' . $port9, $dir9 . '/r.php'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pp9);
    for ($k = 0; $k < 50 && !@fsockopen('127.0.0.1', $port9); $k++) usleep(100000);
    putenv('FM_DDG_PAS_MS=150');
    $reqs9 = array_map(fn($k) => ['type' => 'moteur', 'format' => 'html_ddg', 'url' => 'http://127.0.0.1:' . $port9 . '/html/?q=' . $k], range(1, 4));
    $r9 = cfo_vp_telecharger($reqs9, 5, 20);
    putenv('FM_DDG_PAS_MS');
    proc_terminate($srv9); proc_close($srv9);
    $recus9 = (int)@file_get_contents($dir9 . '/n'); @unlink($dir9 . '/n'); @unlink($dir9 . '/r.php'); @rmdir($dir9);
    v('9. DuckDuckGo répond 202 (anti-robot) à la 2e : les 2 suivantes NE PARTENT PAS (« non envoyée »), le serveur n\'a reçu que 2 requêtes',
      $recus9 === 2 && $r9[0]['http'] === 200 && $r9[1]['http'] === 202 && !empty($r9[2]['saute']) && !empty($r9[3]['saute']) && str_contains($r9[3]['erreur'], 'DuckDuckGo'), $j([$recus9, $r9]));
} catch (Throwable $e) { v('9. DuckDuckGo bloqué : sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }

/* ── 10. v37.226 : la collecte cherche DANS LE TEXTE des journaux, ouvre les articles une fois chacun, et garde la phrase qui nomme la commune ── */
function textes(PDO $pdo, string $nom, array $cfg, int $T0, callable $j): void {
    echo "\n  ▸ $nom — le texte des articles\n";
    vc_schema($pdo);
    $lieux = ['Ouahat Sidi Brahim', 'واحة سيدي ابراهيم'];
    $R = array_values(array_filter(cfo_vp_requetes($cfg, $lieux, []), fn($r) => in_array($r['domaine'] ?? '', ['hespress.com', 'kech24.com'], true) && $r['canal'] === 'api' && $r['langue'] === 'ar'));
    vc_revue($pdo, $lieux, [], $R, [], $cfg, $T0); vc_planifier($pdo, false, $T0 + 60);
    $pont = 'https://www.hespress.com/marrakech-pont-1854431.html'; $zone = 'https://www.kech24.com/2026/11/09/zone-logistique-nord/'; $fest = 'https://www.kech24.com/2026/11/08/festival-du-film/';
    $urls = []; $corps = ['pont' => '<p>إنجاز قنطرة تربط الطريق المداري بجماعة واحة سيدي إبراهيم بكلفة 2.175.000 درهم.</p>'];
    $page = fn(array $l) => '<!doctype html><html><head><title>نتائج البحث عن واحة سيدي ابراهيم</title></head><body><h1>نتائج البحث عن: واحة سيدي ابراهيم</h1>' . implode('', array_map(fn($x) => '<article><h2><a href="' . $x[0] . '">' . $x[1] . '</a></h2><time datetime="2026-11-09T09:00:00+01:00">9 نونبر</time></article>', $l)) . '</body></html>';
    $art = fn(string $p) => '<!doctype html><html><body><article><div class="entry-content"><p>' . $p . '</p>' . str_repeat('<p>ويرتقب أن تنطلق الأشغال خلال السنة المقبلة بعد استكمال المساطر.</p>', 6) . '</div></article></body></html>';
    $faux = function (array $reqs) use (&$urls, $corps, $page, $art, $pont, $zone, $fest) {
        return array_map(function ($r) use (&$urls, $corps, $page, $art, $pont, $zone, $fest) {
            $u = $r['url']; $urls[] = $u; $ok = fn($c) => ['http' => 200, 'erreur' => '', 'corps' => $c];
            if (str_starts_with($u, 'https://www.hespress.com/wp-json/')) return $ok(json_encode([['link' => $pont, 'title' => ['rendered' => 'مليونَا درهم لدراسة قنطرة في مراكش'], 'date_gmt' => '2026-11-08T09:00:00', 'excerpt' => ['rendered' => ''], 'content' => ['rendered' => $corps['pont']]]]));
            if (str_contains($u, 'kech24.com/wp-json/')) return ['http' => 403, 'erreur' => '', 'corps' => ''];
            if (str_contains($u, 'kech24.com/?s=')) return $ok($page([[$zone, 'إحداث منطقة لوجستيكية شمال مراكش'], [$fest, 'مهرجان مراكش الدولي للفيلم يكشف عن برنامجه']]));
            if ($u === $zone) return $ok($art('وستقام المنطقة على 40 هكتارا بتراب جماعة واحة سيدي ابراهيم.'));
            if ($u === $fest) return $ok($art('يكشف المهرجان عن برنامجه الكامل لهذه السنة.'));
            return ['http' => 404, 'erreur' => '', 'corps' => ''];
        }, $reqs); };
    $b = vc_collecter($pdo, $cfg, ['lot' => 5, 'maintenant' => $T0 + 120, 'telecharger' => $faux]);
    $l = $pdo->query("SELECT titre, extrait FROM veille_articles WHERE url = '$pont'")->fetch(PDO::FETCH_ASSOC);
    v('10. la recherche dans le texte d\'Hespress : l\'article du pont est rangé avec la phrase qui nomme la commune', $l && str_contains((string)$l['extrait'], 'واحة سيدي إبراهيم') && str_contains((string)$l['extrait'], '2.175.000'), $j([$b, $l]));
    v('  → Kech24 ferme sa recherche dans le texte (403) : sa page de recherche ordinaire est lue à la place, sans pause ni erreur',
      count($R) === 2 && ($b['statuts']['ok'] ?? 0) === 2 && in_array($zone, $pdo->query('SELECT url FROM veille_articles')->fetchAll(PDO::FETCH_COLUMN), true) && !$pdo->query('SELECT COUNT(*) FROM veille_requetes WHERE pause_jusqu > 0')->fetchColumn(), $j([$b, $urls]));
    $urls = []; $o = vc_ouvrir_articles($pdo, $cfg, 6, ['maintenant' => $T0 + 180, 'telecharger' => $faux]);
    sort($urls); $att = [$zone, $fest]; sort($att);
    v('  → la collecte ouvre les deux articles de Kech24 dont le titre ne dit rien (pas celui d\'Hespress, déjà lu) : 2 ouverts, 1 nomme la commune', $o === ['ouverts' => 2, 'nomment' => 1] && $urls === $att, $j([$o, $urls]));
    $urls = []; $o2 = vc_ouvrir_articles($pdo, $cfg, 6, ['maintenant' => $T0 + 800, 'telecharger' => $faux]);
    v('  → au passage suivant : aucun article rouvert (chacun est lu une fois)', $o2['ouverts'] === 0 && $urls === [], $j([$o2, $urls]));
    $rv = vc_revue($pdo, $lieux, [], $R, [], $cfg, $T0 + 900);
    $tx = vc_textes($pdo, array_column($rv['corpus'], 'url'));
    $arts = cfo_vp_appliquer_corps($rv['corpus'], array_filter($tx, fn($x) => $x['statut'] === 'ok'), $lieux);
    $sel = array_column(cfo_vp_selection($arts, $lieux, [], $cfg, $T0 + 900), null, 'url');
    v('  → la revue suivante, sans rien rouvrir : le pont et la zone logistique, chacun avec sa phrase ; pas le festival', isset($sel[$pont], $sel[$zone]) && !isset($sel[$fest]) && !empty($sel[$pont]['cite']) && !empty($sel[$zone]['cite'])
      && str_contains($sel[$zone]['extrait'], '40 هكتارا'), $j($sel));
    v('  → un texte refusé est redemandé 3 jours plus tard, pas avant', !vc_texte_a_relire(['statut' => 'erreur', 'lu_le' => $T0], $T0 + 86400) && vc_texte_a_relire(['statut' => 'erreur', 'lu_le' => $T0], $T0 + 4 * 86400) && !vc_texte_a_relire(['statut' => 'ok', 'lu_le' => 0], $T0));
    $nat = ['format' => 'wp_json', 'frequence' => 'quotidienne', 'type' => 'page', 'canal' => 'api', 'url' => 'https://ledesk.ma/wp-json/wp/v2/posts?search=x', 'q' => 'x', 'langue' => 'fr'];
    $ferme = ['format' => 'wp_json', 'type' => 'page', 'canal' => 'api', 'url' => 'https://goud.ma/wp-json/wp/v2/posts?search=x', 'q' => 'x', 'langue' => 'ar'];
    vc_memoriser($pdo, vc_cle_bien($lieux), $lieux, [], [$nat, $ferme], $T0);
    $pdo->prepare("UPDATE veille_requetes SET derniere = ?, dernier_statut = 'ok', n_ok = 1 WHERE cle = ?")->execute([$T0, vc_cle_requete($nat)]);
    $pdo->prepare("UPDATE veille_requetes SET derniere = ?, dernier_statut = 'erreur', n_err = 3, n_ok = 0 WHERE cle = ?")->execute([$T0, vc_cle_requete($ferme)]);
    v('  → une revue ne redemande pas un journal national déjà lu il y a moins de 12 h, ni un journal qui a fermé cette recherche 3 fois ; 13 h après, si',
      array_keys(vc_api_inutiles($pdo, [$nat, $ferme, ['format' => 'rss']], $T0 + 3600)) === [0, 1] && array_keys(vc_api_inutiles($pdo, [$nat, $ferme], $T0 + 13 * 3600)) === [1]);
}
try { $p10 = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]); textes($p10, 'SQLite en mémoire', $cfg, $T0, $j); }
catch (Throwable $e) { v('10. texte des articles : sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }

$dsn = getenv('FM_TEST_PG_DSN');
if ($dsn) {
    try {
        $pg = new PDO($dsn, getenv('FM_TEST_PG_USER') ?: null, getenv('FM_TEST_PG_PASS') ?: null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $vider = function () use ($pg) { foreach (['veille_biens', 'veille_requetes', 'veille_requete_biens', 'veille_jobs', 'veille_articles', 'veille_hits', 'veille_domaines', 'veille_budget', 'veille_corps'] as $t) $pg->exec("DROP TABLE IF EXISTS $t"); };
        $vider();
        scenario($pg, 'PostgreSQL (' . $pg->query('SHOW server_version')->fetchColumn() . ')', $cfg, $lieux, $sujets, $R, $T0, $rss, $LE360, $j);
        $vider(); textes($pg, 'PostgreSQL', $cfg, $T0, $j);
    } catch (Throwable $e) { v('PostgreSQL : exécution sans exception', false, $e->getMessage() . ' @' . $e->getLine()); }
}

echo "  " . str_repeat('─', 96) . "\n";
echo $ko === 0 ? "  ✅ TOUT PASSE — $n contrôles\n" : "  ❌ $ko contrôle(s) en échec sur $n\n";
exit($ko === 0 ? 0 : 1);
