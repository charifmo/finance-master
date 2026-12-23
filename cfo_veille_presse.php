<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_presse.php — REVUE DE PRESSE LOCALE (v37.39)
 * ----------------------------------------------------------------------------
 *  POST (JSON) {action:"revue", lieux:[…], sujets:[…]}  + en-tête X-Requested-With
 *
 *  Appelé par la Recherche Éclair AVANT l'agent : interroge Google Actualités
 *  (restreint à la presse locale et nationale, en français et en arabe) et les
 *  flux de recherche des sites marrakchis, puis rend les articles datés et
 *  sourcés, triés par pertinence pour CE bien. Lecture seule.
 *
 *  Le navigateur n'envoie que des TERMES (nettoyés, plafonnés) ; les URL sont
 *  construites ici à partir de veille_sources.json. Aucune URL arbitraire :
 *  rien à détourner vers le réseau interne.
 *
 *  Une source qui ne répond pas, ou qui ne parle pas RSS, est comptée et dite
 *  (« diagnostic ») — jamais remplacée par du contenu inventé.
 *
 *  v37.42 : aucun flux RSS de journal n'est lu (ils n'en ont pas d'ouvert) :
 *  Google et Bing Actualités restreints au site, sa page de recherche et sa
 *  page d'accueil lues en HTML. curl n'est plus requis : sans lui, les
 *  sources passent une à une, dans un budget de temps (budget_s).
 * ============================================================================
 */
require_once __DIR__ . '/cfo_veille_serveur.php';   // v37.40 : vos réglages (PostgreSQL) + réseau
if (is_file(__DIR__ . '/cfo_veille_collecte_lib.php')) require_once __DIR__ . '/cfo_veille_collecte_lib.php';   // v37.134 : la collecte continue (absente : revue comme avant)

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function vp_sortie(array $p, int $code = 200): void {
    http_response_code($code);
    echo json_encode($p, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') vp_sortie(['status' => 'error', 'error' => 'METHODE', 'message' => 'POST {action:"revue"} attendu.'], 405);
if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === '') vp_sortie(['status' => 'error', 'error' => 'ENTETE_MANQUANT', 'message' => 'En-tête X-Requested-With absent.'], 400);
$hote = $_SERVER['HTTP_HOST'] ?? '';
$origine = $_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
if ($origine !== '') {
    $hO = parse_url($origine, PHP_URL_HOST);
    if ($hO !== null && strcasecmp((string)$hO, (string)preg_replace('/:\d+$/', '', $hote)) !== 0) {
        vp_sortie(['status' => 'error', 'error' => 'ORIGINE_ETRANGERE', 'message' => "Requête émise depuis « {$hO} »."], 403);
    }
}
$corps = json_decode((string)file_get_contents('php://input'), true) ?: [];
if (($corps['action'] ?? '') !== 'revue') vp_sortie(['status' => 'error', 'error' => 'ACTION_INCONNUE', 'message' => 'Action attendue : {action:"revue"}.'], 400);

// v37.40 : la liste d'origine, à laquelle s'appliquent vos réglages faits depuis l'écran
//  v37.142 : + les sources proposées que vous avez acceptées (celles réservées à d'autres biens sont écartées)
$lieuxBien = cfo_vp_valider($corps)['lieux'] ?? [];
$conf = cfo_vp_config(true, $lieuxBien && function_exists('vc_cle_bien') ? vc_cle_bien($lieuxBien) : null);
$cfg = $conf['cfg'] ?? null;
if (!is_array($cfg)) vp_sortie(['status' => 'error', 'error' => 'SOURCES_ABSENTES', 'message' => 'veille_sources.json absent ou illisible.'], 503);
// v37.42 : curl n'est plus requis — sans lui, les sources sont lues une à une (plus lent, même résultat)
$reseau = cfo_vp_prerequis();
if ($reseau['mode_reseau'] === 'impossible') vp_sortie(['status' => 'error', 'error' => 'RESEAU_IMPOSSIBLE', 'commande' => $reseau['commande'],
    'message' => 'Le PHP du serveur ne peut pas joindre le web (ni curl, ni allow_url_fopen). Sur le VPS : ' . ($reseau['commande'] ?: 'activer allow_url_fopen')], 503);

$t = cfo_vp_valider($corps);
if (!$t['lieux'] && !$t['sujets']) vp_sortie(['status' => 'error', 'error' => 'TERMES_VIDES', 'message' => 'Aucun lieu ni sujet exploitable.'], 400);
//  v37.137 — « LES RÉSULTATS DES RÉSEAUX SOCIAUX NE SONT PAS LÀ » : DuckDuckGo bloque l'adresse du serveur (page de consentement), Bing (web)
//  ne rend rien. Avec une clé Brave Search (API officielle), Brave REMPLACE DuckDuckGo pour les réseaux sociaux, forums et annonces —
//  dans le plafond d'appels du mois (réservé AVANT l'appel ; plafond atteint : DuckDuckGo comme avant).
$brave = function_exists('cfo_vp_brave_config') ? cfo_vp_brave_config() : null;
$braveInfo = ['actif' => false, 'appels' => 0, 'raison' => $brave ? '' : 'pas de clé lue sur le serveur (BRAVE_API_KEY)', 'mois' => null, 'max' => $brave['max_mois'] ?? null, 'coupees' => 0];
$garderB = null;   // v37.174 : les requêtes Brave gardées quand le reste du mois ne les couvre pas toutes
if ($brave) {
    //  v37.166 : Bing (web) ne rend rien depuis le serveur — avec Brave, il n'est plus interrogé (comme DuckDuckGo)
    $cfgB = $cfg; $cfgB['moteurs'] = array_values(array_filter($cfg['moteurs'] ?? [], fn($m) => ($m['format'] ?? '') !== 'html_ddg' && ($m['id'] ?? '') !== 'bing_web'));
    $cfgB['moteurs'][] = cfo_vp_moteur_brave();
    $reqB = cfo_vp_requetes($cfgB, $t['lieux'], $t['sujets']);
    $pdoB = function_exists('vc_pdo') ? vc_pdo() : null;
    //  v37.182 — les requêtes Brave lues il y a moins de 24 h (collecte ou revue précédente) ne repartent pas : leurs articles sont au corpus
    $recentsB = [];
    if ($pdoB && function_exists('vc_brave_recents')) { try { vc_schema($pdoB); $recentsB = vc_brave_recents($pdoB, $reqB); } catch (Throwable $e) { $recentsB = []; } }
    $nB = count(array_filter($reqB, fn($r, $i) => ($r['format'] ?? '') === 'brave_json' && !isset($recentsB[$i]), ARRAY_FILTER_USE_BOTH));
    $braveInfo['deja_lues'] = count($recentsB);
    $okB = 0;
    if ($nB > 0 && $pdoB) {
        try {
            vc_schema($pdoB);
            //  v37.174 — TOUT OU RIEN, AVANT : s'il restait 8 appels pour 11 requêtes, Brave n'était pas utilisé du tout. Maintenant le reste
            //  du mois sert : les premières requêtes Brave (le lieu, puis annonces, forums, réseaux) jusqu'à ce qui reste.
            $reste = max(0, (int)$brave['max_mois'] - vc_brave_utilises($pdoB));
            $k = min($nB, $reste);
            if ($k > 0 && vc_reserver_brave($pdoB, $k, (int)$brave['max_mois'])) $okB = $k;
            $braveInfo['mois'] = vc_brave_utilises($pdoB);
        } catch (Throwable $e) { $braveInfo['raison'] = 'budget illisible : ' . mb_substr($e->getMessage(), 0, 120); }
    } elseif ($nB > 0) $braveInfo['raison'] = 'base indisponible (le plafond ne peut pas être compté)';
    if ($okB > 0) {
        $cfg = $cfgB; $garderB = $okB;
        $braveInfo = ['actif' => true, 'appels' => $okB, 'raison' => '', 'mois' => $braveInfo['mois'], 'max' => (int)$brave['max_mois'], 'coupees' => $nB - $okB, 'deja_lues' => count($recentsB)];
    } elseif ($nB === 0 && $recentsB) {   // v37.182 : tout a été lu il y a moins de 24 h — Brave reste la configuration, aucun appel
        $cfg = $cfgB; $garderB = 0;
        $braveInfo = ['actif' => true, 'appels' => 0, 'raison' => '', 'mois' => $braveInfo['mois'], 'max' => (int)$brave['max_mois'], 'coupees' => 0, 'deja_lues' => count($recentsB)];
    } elseif ($nB > 0 && $braveInfo['raison'] === '') $braveInfo['raison'] = 'plafond du mois atteint (' . (int)$braveInfo['mois'] . ' / ' . (int)$brave['max_mois'] . ' appels)';
}
$requetes = cfo_vp_requetes($cfg, $t['lieux'], $t['sujets']);
$recentes = [];   // v37.182 : indices (dans $requetes) des requêtes Brave lues il y a moins de 24 h — gardées (mémoire, couverture), non envoyées
if ($garderB !== null) {   // v37.174 : au-delà du reste du mois, les requêtes Brave suivantes ne partent pas
    $vusB = 0; $clesRec = [];
    foreach ($recentsB ?? [] as $i => $_) $clesRec[vc_cle_requete($reqB[$i])] = true;
    $requetes = array_values(array_filter($requetes, function ($r) use (&$vusB, $garderB, $clesRec) {
        return ($r['format'] ?? '') !== 'brave_json' || isset($clesRec[vc_cle_requete($r)]) || ++$vusB <= $garderB; }));
    foreach ($requetes as $i => $r) if (($r['format'] ?? '') === 'brave_json' && isset($clesRec[vc_cle_requete($r)])) $recentes[$i] = true;
}
//  v37.226 — la recherche dans le texte des journaux : déjà faite par la collecte il y a moins de 12 h, ou fermée par le site — pas renvoyée
if (function_exists('vc_api_inutiles') && ($pdoA = vc_pdo())) {
    try { vc_schema($pdoA); $recentes += vc_api_inutiles($pdoA, $requetes); } catch (Throwable $e) { error_log('veille : journaux déjà lus — ' . $e->getMessage()); }
}
$delai = max(2, min(20, (int)($cfg['delai_s'] ?? 8)));
$budget = max(5, min(25, (int)($cfg['budget_s'] ?? 20)));
$debut = microtime(true);

/* ── Avec curl, toutes en parallèle (le délai total est celui de la plus lente) ; sans curl, une à une ── */
$aEnvoyer = array_diff_key($requetes, $recentes);
$reponses = $aEnvoyer ? cfo_vp_telecharger(array_values($aEnvoyer), $delai, $budget) : [];
$reponses = $recentes ? (function () use ($requetes, $aEnvoyer, $reponses, $recentes) {   // v37.182 : réponses remises à leur place ; les récentes, « déjà lues »
    $out = []; $k = 0; $cles = array_keys($aEnvoyer);
    foreach ($requetes as $i => $_) $out[$i] = isset($aEnvoyer[$i]) ? ($reponses[array_search($i, $cles, true)] ?? ['corps' => '', 'http' => 0, 'erreur' => 'pas de réponse'])
        : ['corps' => '', 'http' => 0, 'saute' => true, 'erreur' => is_string($recentes[$i] ?? null) ? $recentes[$i] : 'déjà lue il y a moins de 24 h — ses articles viennent du corpus'];
    return $out;
})() : $reponses;

$articles = []; $diag = []; $couverture = []; $trouves = []; $statutsReq = [];
foreach ($requetes as $i => $r) {
    // v37.42 : un moteur est lu comme sa liste de résultats, une page de journal en HTML — jamais un RSS de journal
    $b = cfo_vp_bilan($r, $reponses[$i], $cfg);
    $trouves[$i] = $b['articles']; $statutsReq[$i] = $b['statut'];
    array_push($articles, ...$b['articles']); unset($b['articles']);
    $d = ['source' => $r['nom'], 'canal' => $r['canal'], 'libelle' => $r['libelle'], 'q' => $r['q'], 'http' => $reponses[$i]['http']] + $b;
    $diag[] = $d;
    // v37.41-42 : le bilan de chaque média local, porte par porte — jamais d'échec silencieux
    if (!empty($r['domaine'])) {
        $couverture[$r['domaine']]['nom'] = $r['media'] ?? $r['nom'];
        $couverture[$r['domaine']]['domaine'] = $r['domaine'];
        $couverture[$r['domaine']]['portee'] = (string)((cfo_vp_media($cfg, (string)$r['domaine']) ?? [])['portee'] ?? '');   // v37.226
        $couverture[$r['domaine']]['canaux'][] = ['canal' => $r['canal'], 'nom' => cfo_vp_nom_canal($r)] + array_intersect_key($b, array_flip(['statut', 'n', 'mode', 'erreur']));
        $couverture[$r['domaine']]['_req'] = $r;
        if (!empty($r['groupe'])) $couverture[$r['domaine']]['groupe'] = $r['groupe'];
    }
}

//  v37.125 — la mémoire de la veille de CE bien (ses lieux) : les articles déjà trouvés reviennent, même si le moteur ne les rend plus
$fMem = null; $memoire = [];
if ($t['lieux']) {
    $dMem = __DIR__ . '/pending/veille_memoire';
    if (!is_dir($dMem)) @mkdir($dMem, 0775, true);
    $fMem = $dMem . '/' . substr(sha1(implode('|', array_map('cfo_vp_norm', $t['lieux']))), 0, 20) . '.json';
    $memoire = is_file($fMem) ? (json_decode((string)@file_get_contents($fMem), true) ?: []) : [];
}
$frais = count($articles);
$rvV = null;   // v37.138 : la revue de la collecte (bien, revue précédente) — pour dire ce qui est nouveau
$deja = [];
foreach ($articles as $a) $deja[(string)$a['url']] = true;
foreach (cfo_vp_memoire_articles($memoire) as $a) if (!isset($deja[$a['url']])) { $articles[] = $a; $deja[$a['url']] = true; }
//  v37.134 — LA COLLECTE CONTINUE : les requêtes de ce bien sont enregistrées (le cron les rejoue chaque jour, sans limite de 20 s) ;
//  ce qu'elles ont accumulé jusqu'ici rejoint les candidats. Sans base : la revue fonctionne comme avant.
$collecte = null;
if ($t['lieux'] && function_exists('vc_revue')) {
    $pdoV = vc_pdo($raisonV);
    if ($pdoV) {
        try {
            $rv = vc_revue($pdoV, $t['lieux'], $t['sujets'], $requetes, $trouves, $cfg, null, $statutsReq); $rvV = $rv;
            foreach ($rv['corpus'] as $a) if (!isset($deja[$a['url']])) { $articles[] = $a; $deja[$a['url']] = true; }
            $collecte = $rv['etat'] + ['corpus' => count($rv['corpus'])];
        } catch (Throwable $e) { $collecte = ['erreur' => mb_substr($e->getMessage(), 0, 200)]; }
    } else $collecte = ['erreur' => (string)$raisonV];
}
//  v37.226 — « RIEN DE HESPRESS SUR LA OUAHA » : le titre dit « … قنطرة في مراكش », c'est le TEXTE qui nomme la commune. Les articles trouvés
//  par la recherche d'un journal ou par le nom exact de la commune sont OUVERTS (16 au plus, 8 s au plus, sur le site des journaux réglés
//  seulement) : la phrase qui la nomme devient leur extrait. Les textes déjà lus (collecte, revues précédentes) ne sont pas redemandés.
$lecture = ['ouverts' => 0, 'deja_lus' => 0, 'nomment' => 0, 'refuses' => 0];
if ($t['lieux']) {
    $textes = []; $pdoT = function_exists('vc_textes') ? vc_pdo() : null;
    try { if ($pdoT) { vc_schema($pdoT); $textes = vc_textes($pdoT, array_column($articles, 'url')); } } catch (Throwable $e) { $pdoT = null; $textes = []; }
    $lecture['deja_lus'] = count(array_filter($textes, fn($x) => $x['statut'] === 'ok'));
    $articles = cfo_vp_appliquer_corps($articles, array_filter($textes, fn($x) => $x['statut'] === 'ok'), $t['lieux']);
    $aOuvrir = array_values(array_filter(cfo_vp_a_lire($articles, $t['lieux'], $cfg, 60), fn($u) => !isset($textes[$u]) || (function_exists('vc_texte_a_relire') && vc_texte_a_relire($textes[$u], time()))));
    $lus = cfo_vp_ouvrir_articles(array_slice($aOuvrir, 0, max(0, (int)($cfg['max_articles_ouverts'] ?? 16))), $cfg, min(8, $delai), 8);
    try { if ($pdoT && $lus) vc_ranger_textes($pdoT, $lus); } catch (Throwable $e) { error_log('veille : textes lus — ' . $e->getMessage()); }
    $articles = cfo_vp_appliquer_corps($articles, array_filter($lus, fn($x) => $x['statut'] === 'ok'), $t['lieux']);
    $lecture['ouverts'] = count(array_filter($lus, fn($x) => $x['statut'] === 'ok')); $lecture['refuses'] = count($lus) - $lecture['ouverts'];
    $lecture['nomment'] = count(array_unique(array_column(array_filter($articles, fn($a) => !empty($a['cite'])), 'url')));
}
$retenus = cfo_vp_selection($articles, $t['lieux'], $t['sujets'], $cfg);
//  v37.123 — « élargir les articles, puis les revérifier avec l'IA » : jusqu'à max_candidats (50), Marrakech sans sujet compris ;
//  l'appli les fait noter par l'IA et ne garde que ceux qui comptent pour CE bien (repli : « articles », le tri habituel)
$maxC = max((int)($cfg['max_articles'] ?? 20), min(80, (int)($cfg['max_candidats'] ?? 50)));
$candidats = cfo_vp_selection($articles, $t['lieux'], $t['sujets'], ['max_articles' => $maxC, 'quota_zone' => (int)round($maxC * 0.4), 'large' => true] + $cfg);
//  v37.169 — « LA RECHERCHE TOUJOURS NON EFFICACE, AUCUN RÉSULTAT » : les 50 candidats étaient choisis au score seul ; les mêmes articles
//  connus (ils nomment le lieu, +5) reprenaient les places chaque jour, et ce que la collecte venait de trouver n'arrivait jamais jusqu'à
//  l'IA. Les articles vus pour la PREMIÈRE fois depuis la revue précédente ont maintenant leurs places (la moitié au plus, les meilleurs
//  d'abord, jusqu'à 12 histoires de la zone) ; le reste des places aux autres, comme avant.
$frais_vus = 0;
if ($rvV && $pdoV && $rvV['depuis'] !== null) {
    try {
        $premA = vc_premieres_vues($pdoV, $rvV['bien'], array_column($articles, 'url'));
        $neufs = array_values(array_filter($articles, fn($a) => ($premA[(string)$a['url']] ?? PHP_INT_MAX) > $rvV['depuis']));
        $frais_vus = count($neufs);
        $candidats = cfo_vp_candidats_neufs($candidats, $neufs, $t['lieux'], $t['sujets'], $cfg, $maxC);
    } catch (Throwable $e) { error_log('veille : candidats neufs — ' . $e->getMessage()); }
}
if ($fMem) {
    $brut = [];
    foreach ($articles as $a) $brut[(string)$a['url']] = $a;
    $aGarder = array_values(array_filter(array_map(fn($c) => $brut[(string)$c['url']] ?? null, $candidats)));
    $tmp = $fMem . '.' . getmypid() . '.tmp';
    if (@file_put_contents($tmp, json_encode(cfo_vp_memoire_maj($memoire, $aGarder), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) !== false) @rename($tmp, $fMem); else @unlink($tmp);
}
//  v37.138 — LES DEUX AUTRES CIRCUITS, chacun ses critères : les annonces (prix DEMANDÉS extraits, jamais des comparables d'office) et les
//  signaux sociaux (traçables, nommant le lieu ; jamais forcés)
$annonces = cfo_vp_annonces($articles, $t['lieux']);
$signaux = cfo_vp_signaux($articles, $t['lieux']);
//  v37.138 — CE QUI EST NOUVEAU DEPUIS LA PRÉCÉDENTE ANALYSE (base de la collecte : la 1re fois que CE bien a vu chaque article)
$nouveautes = ['disponible' => false, 'depuis' => null, 'raison' => 'collecte indisponible'];
if ($rvV && $pdoV) {
    try {
        $tous = array_merge($retenus, $candidats, $annonces, $signaux);
        $prem = vc_premieres_vues($pdoV, $rvV['bien'], array_column($tous, 'url'));
        $connus = $rvV['depuis'] !== null ? vc_titres_connus($pdoV, $rvV['bien'], $rvV['depuis']) : [];
        $marquer = function (array $liste) use ($prem, $rvV, $connus): array {
            return array_map(fn($a) => $a + ['statut' => cfo_vp_statut_nouveaute($a, $prem[$a['url']] ?? null, $rvV['depuis'], $connus)], $liste);
        };
        $retenus = $marquer($retenus); $candidats = $marquer($candidats); $annonces = $marquer($annonces); $signaux = $marquer($signaux);
        $nouveautes = ['disponible' => true, 'depuis' => $rvV['depuis'] !== null ? gmdate('Y-m-d\TH:i:s\Z', $rvV['depuis']) : null, 'raison' => ''];
    } catch (Throwable $e) { $nouveautes['raison'] = mb_substr($e->getMessage(), 0, 160); }
}
//  v37.111 — une source = un site, une page / un groupe précis, ou une famille (réseaux sociaux, forums, annonces)
$pourCompter = array_merge($retenus, $annonces, $signaux);
foreach ($couverture as $dom => &$c) { $c['retenus'] = cfo_vp_retenus_de($pourCompter, $c['_req']); unset($c['_req']); }
unset($c);
vp_sortie([
    'status' => 'ok',
    'articles' => $retenus,
    'candidats' => $candidats,
    'annonces' => $annonces,
    'signaux' => $signaux,
    'nouveautes' => $nouveautes,
    'memoire' => ['articles' => count($memoire), 'frais' => $frais, 'neufs' => $frais_vus],
    'collecte' => $collecte,
    'brave' => $braveInfo,
    'lus' => count($articles),
    'lecture' => $lecture,   // v37.226 : articles ouverts, et combien nomment la commune dans leur texte
    'requetes' => $diag,
    'couverture' => array_values($couverture),
    'sources_ok' => count(array_filter($diag, fn($d) => in_array($d['statut'], ['ok', 'vide'], true))),
    'sources_ko' => count(array_filter($diag, fn($d) => in_array($d['statut'], ['erreur', 'illisible'], true))),
    'sources_sautees' => count(array_filter($diag, fn($d) => $d['statut'] === 'saute')),
    'reseau' => array_intersect_key($reseau, array_flip(['mode_reseau', 'manquants', 'commande'])),
    'duree_ms' => (int)round((microtime(true) - $debut) * 1000),
    'termes' => $t,
]);
