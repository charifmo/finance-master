<?php
/**
 * Santé Master — WEBHOOK SAMSUNG HEALTH / HEALTH CONNECT (Galaxy S24+).
 *   POST JSON, un jour ou une liste de jours. Noms acceptés : date ; steps|pas ; active_calories|kcal_actives ;
 *   heart_rate_avg|fc_moy ; resting_heart_rate|fc_repos ; sleep_minutes|sommeil_min ; weight|poids.
 *   Jeton OBLIGATOIRE : en-tête X-Sante-Token (ou ?token=) égal à 'sante_samsung_token' dans ../db_config.php.
 *   Sans jeton configuré, le webhook refuse tout (rien ne s'écrit sans autorisation).
 *   Chaque jour passe par le moteur (sync_samsung_health) : bornes vérifiées, rien d'inventé.
 */
require_once __DIR__ . '/sante_store.php';
require_once __DIR__ . '/sante_intent_engine.php';
require_once __DIR__ . '/sante_hc.php';
require_once __DIR__ . '/sante_pont.php';
header('Content-Type: application/json; charset=utf-8');
//  v1.25 — CHAQUE tentative du téléphone est notée, même refusée (jeton, JSON, jours refusés) : le diagnostic
//  (php sante/hc_diagnostic.php) distingue « le téléphone n'envoie rien » de « le serveur refuse ».
ob_start();
register_shutdown_function(function () {
    $corps = (string)ob_get_contents();
    $r = json_decode($corps, true);
    $t = ['quand' => gmdate('Y-m-d\TH:i:s\Z'), 'code' => (int)(http_response_code() ?: 200), 'methode' => (string)($_SERVER['REQUEST_METHOD'] ?? '?'),
          'taille' => (int)($_SERVER['CONTENT_LENGTH'] ?? 0), 'auth' => (string)($GLOBALS['sante_auth_mode'] ?? 'non vérifiée')];
    if (is_array($r)) {
        foreach (['erreur', 'message'] as $k) if (!empty($r[$k]) && is_string($r[$k])) $t['message'] = mb_substr($r[$k], 0, 200);
        if (isset($r['jours'])) $t['jours'] = (int)$r['jours'];
        if (!empty($r['test'])) $t['test'] = true;
        if (!empty($r['refus'])) $t['message'] = mb_substr(implode(' ; ', (array)$r['refus']), 0, 200);
    }
    if (!empty($GLOBALS['sante_recu'])) $t['recu'] = $GLOBALS['sante_recu'];
    $d = dirname(sante_fichier()) . '/backups';
    if (!is_dir($d)) @mkdir($d, 0775, true);
    sante_hc_noter_tentative($d, $t);
});
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['ok' => false, 'erreur' => 'POST attendu']); exit; }
//  v1.5 — jetons valides : db_config.php (sante_samsung_token), SANTE_SAMSUNG_TOKEN, ou celui créé depuis l'appli (sante_jeton.php)
$valides = sante_jetons_valides();
$recu = (string)($_SERVER['HTTP_X_SANTE_TOKEN'] ?? ($_GET['token'] ?? ''));
//  v1.13 — autorisé par le jeton (en-tête ou ?token=) OU par le mot de passe du site, déjà vérifié par Caddy : l'appli
//  HC Webhook n'a qu'un champ d'en-tête et peut retirer le jeton de l'adresse ; le mot de passe suffit alors.
$bon = sante_auth_amont() !== null;
foreach ($valides as $v) if ($recu !== '' && hash_equals($v, $recu)) $bon = true;
if (!$bon && !$valides) { http_response_code(503); echo json_encode(['ok' => false, 'erreur' => "non autorisé : envoyez le mot de passe du site (en-tête Authorization) ou configurez un jeton (onglet Samsung & Poids)"], JSON_UNESCAPED_UNICODE); exit; }
$GLOBALS['sante_auth_mode'] = sante_auth_amont() !== null ? 'mot de passe du site' : ($bon ? 'jeton' : ($recu !== '' ? 'jeton invalide' : 'aucune'));
if (!$bon) { http_response_code(403); echo json_encode(['ok' => false, 'erreur' => 'jeton invalide et pas de mot de passe du site'], JSON_UNESCAPED_UNICODE); exit; }
$p = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($p)) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => 'JSON attendu']); exit; }

//  v1.32 — LE MINI-PONT ANDROID (android-pont/, remplace HC Webhook) : des TOTAUX PAR JOUR déjà dédoublonnés par Android
//  (Health Connect aggregate()). Un jour reçu remplace le jour ; rien à recoller. Le bouton « Tester » du pont : rien d'écrit.
if (sante_pont_est($p)) {
    $GLOBALS['sante_auth_mode'] = $GLOBALS['sante_auth_mode'] ?? 'pont';
    if (!empty($p['test'])) { echo json_encode(['ok' => true, 'test' => true, 'source' => 'pont', 'message' => 'Connexion OK : Santé Master reçoit le pont (rien n’est enregistré pour un test).'], JSON_UNESCAPED_UNICODE); exit; }
    [$t] = sante_lire();
    $etat = sante_normaliser(json_decode($t, true) ?: []); $etat = json_decode(json_encode($etat), true);
    $r = sante_pont_calls($p);
    $GLOBALS['sante_recu'] = ['pont_jours' => count((array)$p['jours'])];
    $courant = $etat; $appliques = 0; $refus = [];
    foreach ($r['calls'] as $call) {
        $d = $call['args']['date'];
        $ancS = isset($courant['journal'][$d]['samsung']['pas']) ? (float)$courant['journal'][$d]['samsung']['pas'] : null;
        $ancA = isset($courant['journal'][$d]['activite']['pas']) ? (float)$courant['journal'][$d]['activite']['pas'] : null;
        $c1 = sante_compiler([$call], $courant);
        if ($c1['status'] === 'ok') { $courant = json_decode(json_encode($c1['etat']), true); sante_pont_activite($courant, $d, $ancS, $ancA); $appliques++; continue; }
        $raisons = [];
        foreach ((array)$c1['journal'] as $j) if (is_array($j) && empty($j['ok'])) $raisons[] = (string)($j['erreur'] ?? ($j['message'] ?? '?'));
        $refus[] = $d . ' : ' . implode(', ', $raisons);
    }
    //  v1.36 — les séances (marche, course…), avec leur détail et la courbe de FC
    $nbSeances = is_array($p['seances'] ?? null) ? sante_pont_seances($courant, $p['seances']) : 0;
    $quand = gmdate('Y-m-d\TH:i:s\Z'); $ver = mb_substr((string)($p['version'] ?? ''), 0, 20);
    //  v1.48 (Pont 2.3) — ce que le téléphone n'a pas pu lire, et les mesures reportées faute de quota Health Connect
    $liste = fn($v, $n) => array_values(array_slice(array_map(fn($x) => mb_substr((string)$x, 0, $n), array_filter(is_array($v) ? $v : [], 'is_scalar')), 0, 30));
    $courant['sync_pont'] = ['derniere' => $quand, 'version' => $ver, 'appareil' => mb_substr((string)($p['appareil'] ?? ''), 0, 40), 'jours' => $appliques,
                             'manques' => $liste($p['manques'] ?? [], 120), 'reportes' => $liste($p['reportes'] ?? [], 60), 'quota' => !empty($p['quota'])];
    $courant['sync_auto'] = ['derniere' => $quand, 'source' => trim('Pont Android ' . $ver), 'jours' => $appliques] + ($refus ? ['erreur' => mb_substr(implode(' ; ', $refus), 0, 400)] : []);
    $w = sante_ecrire($courant);
    $tout_refuse = $r['calls'] && !$appliques;
    http_response_code(!$w['ok'] ? 500 : ($tout_refuse ? 422 : 200));
    echo json_encode(['ok' => $w['ok'] && !$tout_refuse, 'source' => 'pont', 'jours' => $appliques, 'seances' => $nbSeances, 'dates' => $r['dates'], 'ignores' => $r['ignores'], 'refus' => $refus], JSON_UNESCAPED_UNICODE);
    exit;
}

//  v1.12 — le bouton « Test » de HC Webhook envoie de FAUSSES données de démonstration (« test »: true) : on confirme la
//  connexion (jeton et mot de passe sont bons) sans rien écrire dans le journal
//  v1.24 — résumé de chaque envoi gardé à côté des sauvegardes (diagnostic : « php sante/hc_diagnostic.php » sur le serveur)
if (empty($p['test']) && empty($p['metadata']['test'])) { $dSauve = dirname(sante_fichier()) . '/backups'; if (!is_dir($dSauve)) @mkdir($dSauve, 0775, true); sante_hc_noter_envoi($p, $dSauve); }
if (sante_hc_est_format_b($p)) { $p = sante_hc_convertir_b($p); $GLOBALS['sante_recu'] = $p['_recu'] ?? []; }   // v1.15 : l'appli installée envoie metadata / data
if (sante_hc_est_demo($p)) {
    echo json_encode(['ok' => true, 'test' => true, 'message' => 'Connexion OK : Santé Master a bien reçu le test (données de démonstration, rien n’est enregistré).'], JSON_UNESCAPED_UNICODE);
    exit;
}

//  v1.5 — l'appli Android « HC Webhook » (Health Connect → ici) : son format tel quel, envois incrémentaux
if (sante_hc_est_payload($p)) {
    [$t] = sante_lire();
    $etat = json_decode($t, true) ?: [];
    $etat = sante_normaliser($etat); $etat = json_decode(json_encode($etat), true);
    //  v1.32 — le pont Android a envoyé dans les 48 h : HC Webhook est ignoré (deux sources pour les mêmes jours se battraient)
    if (sante_pont_actif($etat)) { echo json_encode(['ok' => true, 'source' => 'hc_webhook', 'jours' => 0, 'ignore' => 'pont Android actif : les totaux viennent du pont (désinstallez HC Webhook)'], JSON_UNESCAPED_UNICODE); exit; }
    $r = sante_hc_integrer($p, $etat);
    //  v1.16 — la taille (Health Connect « Height ») remplit le profil : c'est elle qui manquait au métabolisme de base
    if ($r['taille_cm'] !== null && (float)($etat['profil']['taille_cm'] ?? 0) !== (float)$r['taille_cm']) $r['calls'][] = ['function' => 'sync_samsung_health', 'args' => ['date' => gmdate('Y-m-d'), 'taille_cm' => $r['taille_cm']]];
    //  v1.14 — jour par jour : un jour refusé ne bloque plus les autres, et la raison est gardée (affichée dans l'appli)
    $courant = $etat; $appliques = 0; $refus = [];
    foreach ($r['calls'] as $call) {
        $c1 = sante_compiler([$call], $courant);
        if ($c1['status'] === 'ok') { $courant = json_decode(json_encode($c1['etat']), true); $appliques++; continue; }
        $raisons = [];
        foreach ((array)$c1['journal'] as $j) if (is_array($j) && empty($j['ok'])) $raisons[] = (string)($j['erreur'] ?? ($j['message'] ?? '?'));
        $refus[] = ($call['args']['date'] ?? '?') . ' : ' . implode(', ', $raisons) . ' ' . json_encode($call['args'], JSON_UNESCAPED_UNICODE);
    }
    if ($refus) error_log('[sante_sync] jours refusés : ' . implode(' | ', $refus));
    $courant['sync_auto'] = ['derniere' => gmdate('Y-m-d\TH:i:s\Z'), 'source' => 'HC Webhook ' . mb_substr((string)($p['app_version'] ?? ''), 0, 20), 'jours' => $appliques, 'recu' => $r['recu'], 'sources' => $r['sources'], 'vus' => sante_hc_vus_fusionner((array)($etat['sync_auto']['vus'] ?? []), (array)($p['_vus'] ?? []), gmdate('Y-m-d\TH:i:s\Z'))] + ($r['detail_pas'] ? ['detail_pas' => $r['detail_pas']] : []);
    if ($refus) $courant['sync_auto']['erreur'] = mb_substr(implode(' ; ', $refus), 0, 400);
    $w = sante_ecrire($courant);
    $tout_refuse = $r['calls'] && !$appliques;
    http_response_code(!$w['ok'] ? 500 : ($tout_refuse ? 422 : 200));
    echo json_encode(['ok' => $w['ok'] && !$tout_refuse, 'source' => 'hc_webhook', 'jours' => $appliques, 'dates' => $r['dates'], 'ignores' => $r['ignores'], 'refus' => $refus], JSON_UNESCAPED_UNICODE);
    exit;
}
$jours = array_is_list($p) ? $p : (isset($p['jours']) && is_array($p['jours']) ? $p['jours'] : [$p]);
$A = ['date' => ['date', 'day', 'jour'], 'pas' => ['pas', 'steps', 'step_count'], 'kcal_actives' => ['kcal_actives', 'active_calories', 'active_energy_kcal'],
      'fc_moy' => ['fc_moy', 'heart_rate_avg', 'avg_heart_rate'], 'fc_repos' => ['fc_repos', 'resting_heart_rate'], 'sommeil_min' => ['sommeil_min', 'sleep_minutes', 'sleep_duration_min'],
      'poids' => ['poids', 'weight', 'weight_kg']];
$calls = [];
foreach ($jours as $j) {
    if (!is_array($j)) continue;
    $args = [];
    foreach ($A as $cle => $noms) foreach ($noms as $n) if (array_key_exists($n, $j) && $j[$n] !== null && $j[$n] !== '') { $args[$cle] = $j[$n]; break; }
    if (isset($args['date'])) $args['date'] = substr((string)$args['date'], 0, 10);
    if (count($args) > (isset($args['date']) ? 1 : 0)) $calls[] = ['function' => 'sync_samsung_health', 'args' => $args];
}
if (!$calls) { http_response_code(422); echo json_encode(['ok' => false, 'erreur' => 'aucune donnée reconnue']); exit; }
[$t] = sante_lire();
$r = sante_compiler($calls, json_decode($t, true) ?: []);
if ($r['status'] !== 'ok') { http_response_code(422); echo json_encode(['ok' => false, 'journal' => $r['journal']], JSON_UNESCAPED_UNICODE); exit; }
$w = sante_ecrire($r['etat']);
echo json_encode(['ok' => $w['ok'], 'jours' => count($calls), 'journal' => $r['journal']], JSON_UNESCAPED_UNICODE);
