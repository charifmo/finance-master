<?php
/**
 * Santé v1.32 — LE MINI-PONT ANDROID (remplace HC Webhook) : des totaux par jour, déjà dédoublonnés par Health Connect
 * (aggregate()), envoyés pour les 30 derniers jours ; un jour reçu REMPLACE le jour. Vrai serveur PHP (php -S), fichier de
 * données jetable, jeton fictif.
 */
require_once __DIR__ . '/../sante/sante_pont.php';

$ko = 0;
function v($titre, $ok, $detail = '') { global $ko; if (!$ok) $ko++; printf("  %s %-98s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : (is_string($detail) ? $detail : json_encode($detail, JSON_UNESCAPED_UNICODE))); }
echo "\n  SANTÉ — LE MINI-PONT ANDROID (Health Connect aggregate())\n  " . str_repeat('─', 98) . "\n";

//  A. la conversion (sans serveur)
$now = gmmktime(12, 0, 0, 11, 29, 2026);
$R = sante_pont_calls(['format' => 'fm_pont_1', 'jours' => [
    ['date' => '2026-11-28', 'pas' => 10432, 'distance_m' => 7810, 'kcal_actives' => 412.4, 'fc_moy' => 78.2, 'fc_repos' => 58, 'sommeil_min' => 412, 'poids_kg' => 96.84, 'spo2' => 96.4],
    ['date' => '2026-11-27', 'pas' => 0, 'sommeil_min' => 0, 'fc_moy' => 999],          // journée sans données, FC absurde
    ['date' => '2026-12-05', 'pas' => 5000],                                            // dans le futur
    ['date' => 'n\'importe', 'pas' => 5000],
    ['date' => '2026-11-26', 'pas' => 8000, 'kcal_totales' => null],
]], $now);
$a = $R['calls'][1]['args'] ?? [];
v('A. un jour → le moteur : pas 10 432, distance 7,81 km, kcal 412, FC 78, repos 58, sommeil 412, poids 96,8, SpO2 96,4 ; dates triées',
  $R['dates'] === ['2026-11-26', '2026-11-28'] && $a['pas'] === 10432 && $a['distance_km'] == 7.81 && $a['kcal_actives'] === 412 && $a['fc_moy'] === 78 && $a['poids'] == 96.8 && $a['spo2'] == 96.4 && !empty($a['_sans_pas_activite']), $R);
$H = sante_pont_calls(['format' => 'fm_pont_1', 'jours' => [['date' => '2023-11-29', 'pas' => 7000], ['date' => '2005-01-01', 'pas' => 7000], ['date' => '2014-03-01', 'pas' => 6000]]], $now);
v('A2. v1.33 — tout l\'historique : 2014 et il y a 3 ans acceptés, plus de 20 ans refusé', $H['dates'] === ['2014-03-01', '2023-11-29'] && $H['ignores'] === 1, $H);
v('  → écartés : la FC absurde (999), le jour du futur, la date illisible ; « 0 pas / 0 sommeil » n\'est pas une donnée (rien d\'écrit)', $R['ignores'] === 3 && !in_array('2026-11-27', $R['dates'], true), $R);

//  B. le vrai serveur
$tmp = sys_get_temp_dir() . '/pont_' . getmypid(); @mkdir($tmp);
$data = $tmp . '/sante.json';
file_put_contents($data, json_encode(['profil' => ['naissance' => '1982-01-01', 'taille_cm' => 177], 'seances' => [['id' => 'zip-uuid-1', 'date' => '2026-11-27', 'heure' => '18:00', 'nom' => 'Course', 'duree_s' => 1800, 'distance_m' => 5000, 'par_km' => [['km' => 1, 'duree_s' => 360]]]], 'journal' => ['2026-11-28' => ['samsung' => ['pas' => 1000], 'activite' => ['pas' => 1000]], '2026-11-26' => ['activite' => ['pas' => 3333]]]]));
$port = 18000 + getmypid() % 1000;
$cmd = sprintf('SANTE_DATA_FILE=%s SANTE_SAMSUNG_TOKEN=jeton-de-test-pont php -S 127.0.0.1:%d -t %s >/dev/null 2>&1 & echo $!', escapeshellarg($data), $port, escapeshellarg(dirname(__DIR__)));
$pid = (int)shell_exec($cmd); usleep(600000);
$post = function (array $corps, array $entetes = ['X-Sante-Token: jeton-de-test-pont']) use ($port) {
    $ch = curl_init("http://127.0.0.1:$port/sante/sync_samsung.php");
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($corps), CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $entetes), CURLOPT_TIMEOUT => 10]);
    $r = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    return [$code, json_decode((string)$r, true)];
};
$lire = fn() => json_decode((string)file_get_contents($data), true);
try {
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.0', 'test' => true, 'jours' => []]);
    v('B. « Tester » du pont : 200 « Connexion OK », rien d\'écrit', $c === 200 && !empty($j['test']) && !isset($lire()['sync_pont']), [$c, $j]);
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.0', 'jours' => [['date' => '2026-11-28', 'pas' => 10432]]], ['X-Sante-Token: faux-jeton-faux']);
    v('  → mauvais jeton : refusé (403)', $c === 403, [$c, $j]);
    $jours = [['date' => '2026-11-28', 'pas' => 10432, 'distance_m' => 7810, 'kcal_actives' => 412, 'fc_moy' => 78, 'fc_repos' => 58, 'sommeil_min' => 412, 'poids_kg' => 96.8],
              ['date' => '2026-11-26', 'pas' => 8000]];
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.0', 'appareil' => 'SM-S926B', 'jours' => $jours]);
    $e = $lire(); $s = $e['journal']['2026-11-28']['samsung'] ?? [];
    v('C. un envoi du pont : 200, 2 jours ; le 28 : 10 432 pas (l\'ancien 1 000 REMPLACÉ), 7,81 km, 412 kcal, FC 78 / repos 58, sommeil 412, poids 96,8',
      $c === 200 && $j['jours'] === 2 && $s['pas'] == 10432 && $s['distance_km'] == 7.81 && $s['kcal_actives'] == 412 && $s['fc_repos'] == 58 && $s['sommeil_min'] == 412 && $s['poids'] == 96.8, [$c, $j, $s]);
    v('  → la case « pas » de la saisie suit (elle portait l\'ancien total synchronisé : 1 000 → 10 432) ; une saisie à la main (3 333) n\'est pas écrasée',
      ($e['journal']['2026-11-28']['activite']['pas'] ?? null) == 10432 && ($e['journal']['2026-11-26']['activite']['pas'] ?? null) == 3333, $e['journal']);
    v('  → la synchro est notée : « Pont Android 1.0 », appareil, 2 jours (l\'appli Santé affiche « dernière synchro »)',
      ($e['sync_pont']['version'] ?? '') === '1.0' && ($e['sync_pont']['appareil'] ?? '') === 'SM-S926B' && ($e['sync_auto']['source'] ?? '') === 'Pont Android 1.0' && ($e['sync_auto']['jours'] ?? 0) === 2, [$e['sync_pont'] ?? null, $e['sync_auto'] ?? null]);
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.0', 'jours' => [['date' => '2026-11-28', 'pas' => 11020]]]);
    v('D. le même jour renvoyé une heure plus tard (11 020) : remplacé, jamais additionné', ($lire()['journal']['2026-11-28']['samsung']['pas'] ?? 0) == 11020, $lire()['journal']['2026-11-28']['samsung'] ?? null);
    //  v1.48 (Pont 2.3) — ce qui n'a pas pu être lu et le quota de Health Connect, gardés pour l'appli Santé (bornés)
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.3', 'jours' => [['date' => '2026-11-28', 'pas' => 11020]], 'quota' => true,
        'manques' => array_merge(['VO2 max (SecurityException)', ['pas une chaîne']], array_fill(0, 40, str_repeat('x', 300))), 'reportes' => ['poids', 'SpO2']]);
    $sp = $lire()['sync_pont'] ?? [];
    v('D2. Pont 2.3 : « quota » noté, les mesures reportées (poids, SpO2) et les non-lus gardés — 30 au plus, 120 caractères, rien que du texte',
      $c === 200 && ($sp['quota'] ?? false) === true && ($sp['reportes'] ?? []) === ['poids', 'SpO2'] && ($sp['manques'][0] ?? '') === 'VO2 max (SecurityException)'
      && count($sp['manques'] ?? []) === 30 && mb_strlen($sp['manques'][1] ?? '') === 120, $sp);
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.3', 'jours' => [['date' => '2026-11-28', 'pas' => 11020]]]);
    $sp = $lire()['sync_pont'] ?? [];
    v('  → l\'envoi suivant, complet : plus de quota ni de non-lus affichés', $c === 200 && ($sp['quota'] ?? true) === false && ($sp['manques'] ?? [1]) === [] && ($sp['reportes'] ?? [1]) === [], $sp);
    //  HC Webhook, encore installé, envoie des morceaux : ignoré tant que le pont a envoyé dans les 48 h
    [$c, $j] = $post(['timestamp' => gmdate('c'), 'app_version' => '1.9', 'timezone' => 'Africa/Casablanca', 'steps' => [['count' => 13, 'start_time' => '2026-11-28T00:00:00+01:00', 'end_time' => '2026-11-28T23:59:00+01:00']]]);
    v('E. HC Webhook encore installé : son envoi est accepté (200) mais IGNORÉ — le pont fait foi (11 020 reste)', $c === 200 && !empty($j['ignore']) && ($lire()['journal']['2026-11-28']['samsung']['pas'] ?? 0) == 11020, [$c, $j]);
    //  F. v1.33 — phases du sommeil, coucher / réveil, ce qui a été mangé
    $repas = [['h' => '13:05', 'moment' => 'dejeuner', 'nom' => 'Tajine poulet', 'kcal' => 640, 'prot' => 42, 'glu' => 38, 'lip' => 31, 'fib' => 7],
              ['h' => '08:10', 'moment' => 'petit-dejeuner', 'nom' => 'Omelette', 'kcal' => 310, 'prot' => 21, 'glu' => 2, 'lip' => 24],
              ['h' => '99:99', 'moment' => 'nimporte', 'nom' => 'Datte', 'kcal' => -5]];
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.1', 'jours' => [['date' => '2026-11-27', 'sommeil_min' => 401, 'sommeil_profond_min' => 72, 'sommeil_leger_min' => 228,
        'sommeil_rem_min' => 101, 'sommeil_eveil_min' => 24, 'coucher_min' => 1395, 'reveil_min' => 420, 'kcal_mangees' => 950, 'prot_g' => 63, 'glu_g' => 40, 'lip_g' => 55, 'repas_hc' => $repas]]]);
    $J = $lire()['journal']['2026-11-27'] ?? []; $S = $J['samsung'] ?? []; $N = $J['nutrition_hc'] ?? [];
    v('F. sommeil détaillé : profond 72, léger 228, paradoxal 101, éveil 24 min, couché 23:15, levé 7:00 ; mangé 950 kcal (P 63 / G 40 / L 55)',
      $c === 200 && $S['sommeil_profond_min'] == 72 && $S['sommeil_leger_min'] == 228 && $S['sommeil_rem_min'] == 101 && $S['sommeil_eveil_min'] == 24 && $S['coucher_min'] == 1395 && $S['reveil_min'] == 420 && $S['kcal_mangees'] == 950 && $S['prot_g'] == 63, [$c, $j, $S]);
    v('  → les aliments, rangés par heure (omelette 8:10, tajine 13:05) ; heure / moment / calories absurdes écartés, l\'aliment gardé',
      count($N) === 3 && $N[1]['nom'] === 'Omelette' && $N[2]['nom'] === 'Tajine poulet' && $N[2]['kcal'] == 640 && !isset($N[0]['h']) && $N[0]['moment'] === '' && !isset($N[0]['kcal']), $N);
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.1', 'jours' => [['date' => '2026-11-27', 'kcal_mangees' => 310, 'repas_hc' => [$repas[1]]]]]);
    v('  → la liste renvoyée REMPLACE celle du jour (un aliment supprimé dans Samsung Health disparaît)', count($lire()['journal']['2026-11-27']['nutrition_hc'] ?? []) === 1, $lire()['journal']['2026-11-27'] ?? null);

    //  H. v1.36 — les séances, leur détail et la courbe de FC
    $courbe = array_merge(array_fill(0, 10, 85), array_fill(0, 10, 100), array_fill(0, 13, 120));   // 33 minutes
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.2', 'jours' => [], 'seances' => [
        ['id' => 'hc_abc', 'date' => '2026-11-28', 'heure' => '08:39', 'nom' => 'Marche', 'type' => 79, 'duree_s' => 1974, 'distance_m' => 2580, 'pas' => 3367, 'kcal' => 265, 'fc_moy' => 91, 'fc_max' => 103, 'denivele_m' => 4, 'fc_courbe' => $courbe, 'fc_pas_s' => 60],
        ['id' => 'hc_zip', 'date' => '2026-11-27', 'heure' => '18:01', 'nom' => 'Course', 'duree_s' => 1830, 'fc_moy' => 150, 'fc_courbe' => [140, 150, 160], 'fc_pas_s' => 600],
    ]]);
    $L = []; foreach ($lire()['seances'] ?? [] as $x) $L[$x['id']] = $x;
    $m = $L['hc_abc'] ?? [];
    v('H. une séance du pont : marche 2,58 km, 32 min 54, 3 367 pas, 265 kcal, FC 91 / 103, dénivelé 4 m, vitesse 4,7 km/h, courbe de FC',
      $c === 200 && ($j['seances'] ?? 0) === 2 && $m['distance_m'] == 2580 && $m['duree_s'] == 1974 && $m['pas'] == 3367 && $m['kcal'] == 265 && $m['fc_max'] == 103 && $m['denivele_m'] == 4 && $m['vitesse_kmh'] == 4.7 && count($m['fc_courbe']) === 33, [$c, $j, $m]);
    v('  → zones de FC comme Samsung Health (v1.49 : FC de réserve, repos 58 du journal, max 220 − âge = 176) : 10 min « minimum » (85), 10 min « contrôle du poids » (100), 13 min « aérobie » (120)', ($m['fc_max_ref'] ?? 0) === 176 && ($m['fc_repos_ref'] ?? 0) === 58 && $m['zones_s'] === [600, 600, 780, 0, 0], [$m['fc_max_ref'] ?? null, $m['zones_s'] ?? null]);
    v('  → la même course déjà lue dans le .zip (18:00, 30 min) est COMPLÉTÉE (FC, courbe), pas doublée ; son détail par km reste',
      !isset($L['hc_zip']) && ($L['zip-uuid-1']['fc_moy'] ?? 0) == 150 && count($L['zip-uuid-1']['fc_courbe'] ?? []) === 3 && !empty($L['zip-uuid-1']['par_km']) && $L['zip-uuid-1']['distance_m'] == 5000, $L);
    //  v1.41 — le pont renvoie la course du .zip avec des calories ESTIMÉES (Samsung n'a écrit que des totaux par jour) : le .zip garde les siennes
    file_put_contents($data, json_encode(array_replace($lire(), ['seances' => array_map(fn($x) => $x['id'] === 'zip-uuid-1' ? $x + ['kcal' => 410, 'pas' => 5200] : $x, $lire()['seances'])])));
    $post(['format' => 'fm_pont_1', 'version' => '1.6', 'jours' => [], 'seances' => [['id' => 'hc_zip2', 'date' => '2026-11-27', 'heure' => '18:00', 'nom' => 'Course', 'duree_s' => 1800, 'distance_m' => 5000, 'fc_moy' => 150, 'detail_grossier' => true]]]);
    $Z = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'zip-uuid-1'))[0] ?? [];
    v('  → v1.41 : séance du .zip complétée par le pont : ses vraies calories (410) et pas (5 200) restent, jamais « estimés »', ($Z['kcal'] ?? 0) == 410 && ($Z['pas'] ?? 0) == 5200 && empty($Z['kcal_estime']) && empty($Z['pas_estime']) && !in_array('hc_zip2', array_column($lire()['seances'], 'id'), true), $Z);
    $post(['format' => 'fm_pont_1', 'version' => '1.2', 'jours' => [], 'seances' => [['id' => 'hc_abc', 'date' => '2026-11-28', 'heure' => '08:39', 'nom' => 'Marche', 'duree_s' => 1974, 'distance_m' => 2600]]]);
    $L2 = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_abc'));
    v('  → renvoyée : remplacée, jamais en double', count($L2) === 1 && $L2[0]['distance_m'] == 2600, $L2);

    //  I. v1.39 — vraisemblance : « 7 kcal, 151 pas » pour 42 min et 3 km → estimations marquées, valeurs reçues gardées
    $post(['format' => 'fm_pont_1', 'version' => '1.3', 'jours' => [], 'seances' => [['id' => 'hc_faux', 'date' => '2026-11-24', 'heure' => '08:06', 'nom' => 'Marche', 'duree_s' => 2523, 'distance_m' => 3000, 'kcal' => 7, 'pas' => 151, 'fc_moy' => 100],
        ['id' => 'hc_bon', 'date' => '2026-11-25', 'heure' => '08:06', 'nom' => 'Marche', 'duree_s' => 1974, 'distance_m' => 2580, 'kcal' => 265, 'pas' => 3367]]]);
    $L3 = []; foreach ($lire()['seances'] ?? [] as $x) $L3[$x['id']] = $x;
    $f = $L3['hc_faux'] ?? []; $b = $L3['hc_bon'] ?? [];
    v('I. 7 kcal / 151 pas pour 42 min et 3 km, FC 100 : ≈ 363 kcal (Keytel : FC, 44 ans, 96,8 kg) et ≈ 4 084 pas (taille 177), marqués estimés, reçus gardés',
      ($f['kcal'] ?? 0) === 363 && ($f['kcal_methode'] ?? '') === 'fc' && !empty($f['kcal_estime']) && ($f['kcal_recu'] ?? 0) === 7 && ($f['pas'] ?? 0) === 4084 && !empty($f['pas_estime']) && ($f['pas_recu'] ?? 0) === 151, $f);
    v('  → une séance plausible (265 kcal, 3 367 pas) n’est pas touchée', ($b['kcal'] ?? 0) === 265 && empty($b['kcal_estime']) && ($b['pas'] ?? 0) === 3367 && empty($b['pas_estime']), $b);

    //  J. v1.40 — l'audit : Samsung n'écrit que des totaux par journée → Health Connect renvoie la PART DE LA JOURNÉE
    $p = ['date' => '2026-11-20', 'nom' => 'Marche', 'duree_s' => 3600, 'distance_m' => 2500, 'pas' => 2500, 'kcal' => 50];
    sante_seance_vraisemblance($p, 90, 177, ['age' => 44, 'sexe' => 'H', 'jour' => ['pas' => 60000, 'kcal_actives' => 1200]]);
    v('J. pas = 60 000 × 1 h / 24 h et kcal = 1 200 / 24 : la part de la journée, reconnue même plausible → estimés (sans FC : vitesse)',
      !empty($p['pas_estime']) && $p['pas_recu'] === 2500 && $p['pas'] === 3403 && !empty($p['kcal_estime']) && $p['kcal_methode'] === 'vitesse' && $p['kcal_recu'] === 50, $p);
    $q = ['date' => '2026-11-20', 'nom' => 'Marche', 'duree_s' => 3600, 'distance_m' => 2500, 'pas' => 3300, 'kcal' => 260];
    sante_seance_vraisemblance($q, 90, 177, ['age' => 44, 'sexe' => 'H', 'jour' => ['pas' => 9000, 'kcal_actives' => 700]]);
    v('  → une vraie valeur de séance (3 300 pas, 260 kcal) reste telle quelle', empty($q['pas_estime']) && empty($q['kcal_estime']) && $q['pas'] === 3300 && $q['kcal'] === 260, $q);

    //  K. v1.42 — valeurs lues pour la séance (Pont 1.6+) : jamais remplacées, même loin de l'estimation
    $r = ['date' => '2026-11-20', 'nom' => 'Marche', 'duree_s' => 3600, 'distance_m' => 2500, 'pas' => 900, 'pas_seance' => true, 'kcal' => 60, 'kcal_type' => 'seance', 'fc_moy' => 110];
    sante_seance_vraisemblance($r, 90, 177, ['age' => 44, 'sexe' => 'H', 'jour' => ['pas' => 21600, 'kcal_actives' => 1440]]);
    v('K. pas et calories lus POUR la séance (entité Samsung) : gardés tels quels, jamais « estimés »', $r['pas'] === 900 && $r['kcal'] === 60 && empty($r['pas_estime']) && empty($r['kcal_estime']), $r);

    //  L. v1.43 — parcours GPS, altitude, tours, appareil
    $route = []; for ($i = 0; $i <= 40; $i++) $route[] = [33.5731 + $i * 0.0004, -7.5898 + $i * 0.0003, 20 + ($i <= 20 ? $i : 40 - $i) * 1.5, $i * 60];
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '1.8', 'jours' => [], 'seances' => [['id' => 'hc_gps', 'date' => '2026-11-26', 'heure' => '07:30', 'nom' => 'Marche', 'duree_s' => 2400, 'distance_m' => 3000,
        'appareil' => 'montre', 'duree_active_s' => 2300, 'tours' => [[1000, 760, 0], [1000, 790, 760], [1000, 800, 1550]], 'fc_courbe' => array_fill(0, 40, 100), 'fc_pas_s' => 60, 'parcours' => $route]]]);
    $G = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_gps'))[0] ?? [];
    $fic = $tmp . '/sante_parcours/hc_gps.json';
    v('L. parcours GPS rangé à part (41 points), la séance garde : altitude 20 – 50 m, D+ ≈ D− ≈ 28 m (lissé), montre, temps actif, 3 km en tours', is_file($fic) && count(json_decode(file_get_contents($fic), true)) === 41 && !isset($G['parcours'])
      && ($G['parcours_n'] ?? 0) === 41 && ($G['alt_min'] ?? 0) === 20 && ($G['alt_max'] ?? 0) === 50 && abs(($G['denivele_m'] ?? 0) - 28) <= 3 && abs(($G['denivele_neg'] ?? 0) - 28) <= 3 && ($G['appareil'] ?? '') === 'montre' && ($G['duree_active_s'] ?? 0) === 2300 && count($G['par_km'] ?? []) === 3 && ($G['par_km'][1]['duree_s'] ?? 0) === 790, $G);
    $chp = curl_init("http://127.0.0.1:$port/sante/sante_parcours.php?id=hc_gps"); curl_setopt_array($chp, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['X-Sante-Token: jeton-de-test-pont']]);
    $rp = json_decode((string)curl_exec($chp), true); curl_close($chp);
    v('  → le parcours se relit à la demande (sante_parcours.php)', count($rp['points'] ?? []) === 41 && ($rp['points'][0][0] ?? 0) == 33.5731, $rp['erreur'] ?? '');

    //  M. v1.44 — pont 2.0 : VO2 max, composition, métabolisme, tension, glycémie, eau bue, respiration, température, étages, taille
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.0', 'taille_cm' => 177.4, 'jours' => [['date' => '2026-11-25', 'vo2max' => 35.4, 'graisse_pct' => 34.8, 'masse_maigre_kg' => 70.2, 'masse_osseuse_kg' => 3.4,
        'eau_corporelle_kg' => 51.0, 'kcal_repos' => 2088, 'tension_sys' => 128, 'tension_dia' => 82, 'glycemie' => 99, 'hydratation_ml' => 1750, 'freq_resp' => 14.5, 'temperature' => 36.6, 'etages' => 12]]]);
    $E = $lire(); $M = $E['journal']['2026-11-25']['samsung'] ?? [];
    v('M. VO2 max 35,4, graisse 34,8 %, masse maigre 70,2, osseuse 3,4, eau 51 kg, métabolisme 2 088, tension 128/82, glycémie 99, eau bue 1,75 L, respiration 14,5, 36,6 °C, 12 étages ; taille 177,4 → profil',
      $c === 200 && $M['vo2max'] == 35.4 && $M['graisse_pct'] == 34.8 && $M['masse_maigre'] == 70.2 && $M['masse_osseuse'] == 3.4 && $M['eau_corporelle'] == 51 && $M['kcal_repos'] == 2088 && $M['tension_sys'] == 128 && $M['tension_dia'] == 82
      && $M['glycemie'] == 99 && $M['hydratation_ml'] == 1750 && $M['freq_resp'] == 14.5 && $M['temperature'] == 36.6 && $M['etages'] == 12 && ($E['profil']['taille_cm'] ?? 0) == 177.4, [$c, $j, $M, $E['profil'] ?? null]);


    //  N. v1.45 — AUDIT « pas de KPI sans la montre, des choses non cohérentes » : une marche enregistrée par le TÉLÉPHONE seul.
    //  Health Connect n'a que la séance, ses calories, ses pas et le parcours GPS : ni distance, ni vitesse, ni tours, ni pauses.
    //  52 min 07 au total dont un arrêt de près de 5 min (comme la séance de Samsung : 47:18 d'entraînement), à 5,7 km/h.
    $gps = []; $m = 0.0; $alt = 0.0;
    for ($t = 0; $t <= 3127; $t += 8) {
        $arret = $t > 1440 && $t < 1730;
        if (!$arret) $m += 1.5833 * 8;
        $alt = $t < 1500 ? $t / 1500 * 14 : 14 - ($t - 1500) / 1627 * 21;
        $jit = $arret ? (($t / 8) % 3 - 1) * 2 : 0;                       // le GPS bouge de ±2 m pendant l'arrêt
        $gps[] = [33.5731 + ($m + $jit) / 111320 * 0.8, -7.6200 + ($m * 0.6) / (111320 * cos(deg2rad(33.57))), round($alt, 1), $t];
    }
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.1', 'jours' => [], 'seances' => [['id' => 'hc_tel', 'date' => '2026-12-03', 'heure' => '07:31', 'nom' => 'Marche', 'duree_s' => 3127,
        'appareil' => 'telephone', 'kcal' => 406, 'kcal_type' => 'seance', 'pas' => 4734, 'pas_seance' => true, 'fc_pas_s' => 60, 'vitesse_max_kmh' => 24.8,
        'pas_courbe' => array_merge(array_fill(0, 24, 100), array_fill(0, 5, 0), array_fill(0, 23, 98), [119]), 'parcours' => $gps]]]);
    $T = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_tel'))[0] ?? [];
    v('N. téléphone seul : distance ≈ 4,49 km d\'après le GPS, temps d\'entraînement ≈ 47 min (arrêt retiré), vitesse ≈ 5,7 km/h SUR CE TEMPS (pas 5,2 sur la durée totale)',
      $c === 200 && abs(($T['distance_m'] ?? 0) - 4491) < 120 && ($T['distance_src'] ?? '') === 'gps' && abs(($T['duree_active_s'] ?? 0) - 2837) < 60 && ($T['duree_active_src'] ?? '') === 'gps'
      && abs(($T['vitesse_kmh'] ?? 0) - 5.7) <= 0.15, array_intersect_key($T, array_flip(['distance_m', 'distance_src', 'duree_active_s', 'duree_active_src', 'vitesse_kmh', 'mouvement_gps_s'])));
    v('  → courbe de vitesse et temps par km tirés du GPS (4 km entiers ≈ 10:31 de temps ACTIF, + 0,49 km), altitude dans le temps, montée / descente',
      ($T['vitesse_courbe_src'] ?? '') === 'gps' && count($T['vitesse_courbe'] ?? []) === 53 && ($T['par_km_src'] ?? '') === 'gps' && count($T['par_km'] ?? []) === 5
      && abs(($T['par_km'][0]['duree_s'] ?? 0) - 632) <= 10 && abs(($T['par_km'][1]['duree_s'] ?? 0) - 632) <= 10 && abs(($T['par_km'][4]['km'] ?? 0) - 0.49) <= 0.12
      && count($T['alt_courbe'] ?? []) === 53 && isset($T['montee_m'], $T['descente_m']) && $T['montee_m'] < 200 && $T['descente_m'] < 300, array_intersect_key($T, array_flip(['par_km', 'montee_m', 'descente_m'])));
    //  une vraie côte : +40 m sur 1 km puis −40 m sur 1 km (4 %) → ≈ 1 km en montée, ≈ 1 km en descente ; le plat (0,6 %) n'en est pas
    $cote = []; for ($i = 0; $i <= 200; $i++) $cote[] = [33.5 + $i * 10 / 111320, -7.6, $i <= 100 ? $i * 0.4 : 40 - ($i - 100) * 0.4, $i * 7];
    $Q = sante_parcours_mesures($cote, 1400, 60);
    v('  → montée / descente : une côte de 4 % sur 1 km compte ≈ 1 km en montée et ≈ 1 km en descente', abs(($Q['montee_m'] ?? 0) - 1000) <= 150 && abs(($Q['descente_m'] ?? 0) - 1000) <= 150, $Q['montee_m'] ?? null);
    v('  → la vitesse max reçue (24,8 km/h, un pic du GPS) remplacée par la meilleure minute (≈ 5,7) et DITE ; cadence 100 pas/min (moyenne), 100 (max : la dernière minute isolée à 119 ne compte pas seule)',
      ($T['vitesse_max_recu'] ?? 0) == 24.8 && ($T['vitesse_max_kmh'] ?? 99) < 6.5 && ($T['vitesse_max_kmh'] ?? 0) >= 5.6 && in_array('vitesse_pic', array_column($T['controles'] ?? [], 'code'), true)
      && in_array('temps_gps', array_column($T['controles'] ?? [], 'code'), true) && abs(($T['cadence_moy'] ?? 0) - 100) <= 2 && ($T['cadence_max'] ?? 0) === 100, [$T['vitesse_max_kmh'] ?? null, $T['cadence_moy'] ?? null, $T['cadence_max'] ?? null, $T['controles'] ?? null]);
    v('  → calories et pas de la séance Samsung gardés tels quels (406 kcal, 4 734 pas), jamais « estimés »', ($T['kcal'] ?? 0) === 406 && ($T['pas'] ?? 0) === 4734 && empty($T['kcal_estime']) && empty($T['pas_estime']), $T);
    //  v1.49 — LA MARCHE DU 4/12 (captures) : Samsung Health dit 45:44 d'entraînement, 5,2 km/h, FC 98, « Contrôle du poids » ; Health Connect
    //  n'a ni pauses ni parcours ; la séance dure 66 min (07:49 → 08:55). Vitesse : 46 min en marche, 20 min sans mouvement (0).
    $vit = array_merge(array_fill(0, 40, 5.3), array_fill(0, 6, 0.0), array_fill(0, 6, 5.0), array_fill(0, 14, 0.0));
    $fcv = array_merge(array_fill(0, 40, 100), array_fill(0, 6, 80), array_fill(0, 6, 101), array_fill(0, 14, 76));
    $pc = array_merge(array_fill(0, 20, 100), [200, 0], array_fill(0, 18, 100), array_fill(0, 6, 0), array_fill(0, 6, 98), array_fill(0, 14, 0));
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.3.2', 'jours' => [], 'seances' => [['id' => 'hc_4dec', 'date' => '2026-12-04', 'heure' => '07:49', 'nom' => 'Marche', 'duree_s' => 3960,
        'distance_m' => 4010, 'kcal' => 455, 'kcal_type' => 'seance', 'pas' => 4596, 'pas_seance' => true, 'fc_pas_s' => 60, 'fc_courbe' => $fcv, 'vitesse_courbe' => $vit, 'vitesse_max_kmh' => 5.3, 'pas_courbe' => $pc]]]);
    $Q = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_4dec'))[0] ?? [];
    v('O. v1.49 — marche du 4/12 : temps d\'entraînement 46 min (20 min sans mouvement retirées, d\'après la vitesse) ; 5,2 km/h ; cadence 100 pas/min (avant : 1 h 06, 3,6 km/h, 69 pas/min)',
      $c === 200 && ($Q['duree_active_s'] ?? 0) === 2760 && ($Q['duree_active_src'] ?? '') === 'vitesse' && ($Q['vitesse_kmh'] ?? 0) == 5.2 && abs(($Q['cadence_moy'] ?? 0) - 100) <= 1
      && in_array('temps_mouvement', array_column($Q['controles'] ?? [], 'code'), true), array_intersect_key($Q, array_flip(['duree_active_s', 'duree_active_src', 'vitesse_kmh', 'cadence_moy', 'controles'])));
    v('  → cadence max 100 (un enregistrement de 2 min rangé dans une minute ne donne plus « 200 pas/min »)', ($Q['cadence_max'] ?? 0) === 100, $Q['cadence_max'] ?? null);
    v('  → zones comme Samsung Health (FC de réserve, repos 58 / max 176) : les 46 min à 100-101 bpm en « Contrôle du poids » (94-105), les minutes à l\'arrêt exclues',
      ($Q['fc_repos_ref'] ?? 0) === 58 && ($Q['fc_max_ref'] ?? 0) === 176 && ($Q['zones_s'] ?? []) === [0, 2760, 0, 0, 0], [$Q['fc_repos_ref'] ?? null, $Q['zones_s'] ?? null]);
    //  v1.49.1 — le Pont 2.3.3 compte le temps en mouvement à la seconde : 45:44, comme Samsung (la courbe minute par minute donnait 46:00 / 48:00)
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.3.3', 'jours' => [], 'seances' => [['id' => 'hc_4dec', 'date' => '2026-12-04', 'heure' => '07:49', 'nom' => 'Marche', 'duree_s' => 3960,
        'distance_m' => 4010, 'kcal' => 455, 'kcal_type' => 'seance', 'pas' => 4596, 'pas_seance' => true, 'fc_pas_s' => 60, 'fc_courbe' => $fcv, 'vitesse_courbe' => $vit, 'pas_courbe' => $pc, 'mouvement_hc_s' => 2744]]]);
    $Q = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_4dec'))[0] ?? [];
    v('  → Pont 2.3.3 : temps d\'entraînement 45:44 (2 744 s, compté à la seconde sur les mesures de vitesse), 5,3 km/h', $c === 200 && ($Q['duree_active_s'] ?? 0) === 2744 && ($Q['vitesse_kmh'] ?? 0) == 5.3, [$Q['duree_active_s'] ?? null, $Q['vitesse_kmh'] ?? null]);
    //  Samsung n'écrit pas la FC au repos dans Health Connect : seule l'ESTIMATION du Pont est au journal → zones façon Samsung quand même
    $Z = ['date' => '2026-12-04', 'fc_pas_s' => 60, 'fc_courbe' => [100, 100, 120, 80], 'vitesse_courbe' => [5, 5, 5, 0]];
    sante_seance_zones($Z, ['journal' => ['2026-12-01' => ['samsung' => ['fc_repos_est' => 57]], '2026-12-02' => ['samsung' => ['fc_repos_est' => 58]], '2026-12-03' => ['samsung' => ['fc_repos_est' => 60]]]], 176);
    v('  → zones avec la seule FC au repos ESTIMÉE (médiane 58) : 2 min « contrôle du poids », 1 min « aérobie », la minute à l\'arrêt exclue', ($Z['fc_repos_ref'] ?? 0) === 58 && ($Z['zones_s'] ?? []) === [0, 120, 60, 0, 0], $Z);
    //  une séance reçue AVANT la v1.45 (vitesse sur la durée totale, rien du GPS) est remise d'aplomb à la synchro suivante
    $E = $lire(); foreach ($E['seances'] as &$x) if ($x['id'] === 'hc_tel') { $x = array_diff_key($x, array_flip(['mesures_v', 'distance_gps_m', 'mouvement_gps_s', 'gps_vitesse_courbe', 'gps_par_km', 'alt_courbe', 'duree_active_s', 'duree_active_src', 'vitesse_courbe', 'vitesse_courbe_src', 'par_km', 'par_km_src', 'controles'])); $x['vitesse_kmh'] = 5.2; } unset($x);
    file_put_contents($data, json_encode($E));
    $post(['format' => 'fm_pont_1', 'version' => '2.0', 'jours' => [['date' => '2026-12-02', 'pas' => 9000]], 'seances' => []]);   // le pont envoie toujours la liste (vide ici)
    $T2 = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_tel'))[0] ?? [];
    v('  → une séance déjà stockée (vitesse 5,2 sur la durée totale) est recalculée depuis son parcours rangé : 5,7 km/h, temps par km du GPS',
      abs(($T2['vitesse_kmh'] ?? 0) - 5.7) <= 0.15 && ($T2['duree_active_src'] ?? '') === 'gps' && count($T2['par_km'] ?? []) === 5 && ($T2['mesures_v'] ?? 0) === 2, array_intersect_key($T2, array_flip(['vitesse_kmh', 'duree_active_s', 'mesures_v'])));
    //  la montre : Health Connect a les pauses (segments) et les tours → on les garde ; la vitesse se calcule sur le temps actif
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.1', 'jours' => [], 'seances' => [['id' => 'hc_montre', 'date' => '2026-12-02', 'heure' => '18:10', 'nom' => 'Marche', 'duree_s' => 3127, 'duree_active_s' => 2838,
        'distance_m' => 4540, 'appareil' => 'montre', 'fc_moy' => 98, 'fc_max' => 113, 'fc_courbe' => array_fill(0, 53, 98), 'fc_pas_s' => 60, 'tours' => [[1000, 654, 0], [1000, 688, 654], [1000, 706, 1342], [1000, 670, 2048], [540, 320, 2718]]]]]);
    $W = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_montre'))[0] ?? [];
    v('  → montre : temps actif et tours de Health Connect gardés ; 4,54 km en 47:18 = 5,8 km/h (Samsung : 5,7), pas 5,2 ; aucun contrôle inutile',
      ($W['duree_active_s'] ?? 0) === 2838 && empty($W['duree_active_src']) && abs(($W['vitesse_kmh'] ?? 0) - 5.8) <= 0.1 && count($W['par_km'] ?? []) === 5 && empty($W['par_km_src']) && empty($W['controles']), $W);
    $V = ['id' => 'x', 'date' => '2026-12-01', 'nom' => 'Marche', 'duree_s' => 1800, 'distance_m' => 2500, 'pas' => 900, 'kcal' => 900, 'fc_moy' => 120, 'fc_max' => 110, 'source' => 'pont'];
    sante_seance_enrichir($V);
    v('  → contrôles : foulée de 278 cm, 1 800 kcal/h, FC moyenne > max — chacun dit en clair', array_column($V['controles'] ?? [], 'code') === ['foulee', 'kcal_h', 'fc'], $V['controles'] ?? null);

    //  O. v1.46 — AUDIT « la marche au téléphone arrive VIDE » : Health Connect limite les lectures ; une lecture refusée (Pont 2.2 :
    //  « lecture_partielle ») ne doit plus EFFACER ce qui a déjà été reçu ; ce que Health Connect contient est rangé et affiché.
    $sea = ['id' => 'hc_quota', 'date' => '2026-12-03', 'heure' => '07:31', 'nom' => 'Marche', 'duree_s' => 2468, 'appareil' => 'autre', 'appareil_modele' => 'samsung SM-S926B',
            'distance_m' => 3300, 'pas' => 4290, 'pas_seance' => true, 'kcal' => 311, 'kcal_type' => 'seance', 'fc_pas_s' => 60, 'vitesse_courbe' => array_fill(0, 41, 4.9), 'vitesse_max_kmh' => 5.6, 'parcours' => $gps];
    $post(['format' => 'fm_pont_1', 'version' => '2.2', 'jours' => [], 'seances' => [$sea]]);
    $Q1 = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_quota'))[0] ?? [];
    [$c, $j] = $post(['format' => 'fm_pont_1', 'version' => '2.2', 'jours' => [], 'seances' => [['id' => 'hc_quota', 'date' => '2026-12-03', 'heure' => '07:31', 'nom' => 'Marche', 'duree_s' => 2468,
        'appareil' => 'autre', 'fc_pas_s' => 60, 'lecture_partielle' => true,
        'inventaire_hc' => [['Distance', 'aucun enregistrement'], ['⚠️ Lecture refusée', 'Distance : limite de lectures de Health Connect atteinte (relu à la prochaine synchro)'], ['<b>x</b>', str_repeat('y', 500)]]]]]);
    $Q = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_quota'))[0] ?? [];
    v('O. lecture PARTIELLE (quota de Health Connect) : distance 3,30 km, 4 290 pas, 311 kcal, courbe de vitesse et parcours GARDÉS (avant : effacés)',
      $c === 200 && ($Q1['distance_m'] ?? 0) === 3300 && ($Q['distance_m'] ?? 0) === 3300 && empty($Q['distance_src']) && ($Q['pas'] ?? 0) === 4290 && ($Q['kcal'] ?? 0) === 311 && ($Q['kcal_type'] ?? '') === 'seance'
      && count($Q['vitesse_courbe'] ?? []) === 41 && ($Q['parcours_n'] ?? 0) > 100 && ($Q['appareil_modele'] ?? '') === 'samsung SM-S926B', $Q);
    v('  → ce que Health Connect contient est rangé (balises retirées, 200 caractères au plus) et la lecture dite partielle',
      ($Q['inventaire_hc'][1][1] ?? '') === 'Distance : limite de lectures de Health Connect atteinte (relu à la prochaine synchro)' && ($Q['inventaire_hc'][2][0] ?? '') === 'x'
      && mb_strlen($Q['inventaire_hc'][2][1] ?? '') === 200 && !empty($Q['lecture_partielle']), $Q['inventaire_hc'] ?? null);
    //  une lecture COMPLÈTE remplace (Samsung a pu corriger la séance) — le parcours rangé à part, lui, reste
    $post(['format' => 'fm_pont_1', 'version' => '2.2', 'jours' => [], 'seances' => [['id' => 'hc_quota', 'date' => '2026-12-03', 'heure' => '07:31', 'nom' => 'Marche', 'duree_s' => 2468, 'distance_m' => 3310, 'fc_pas_s' => 60]]]);
    $Q = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_quota'))[0] ?? [];
    v('  → une lecture complète remplace (3,31 km, plus de calories reçues) ; le parcours GPS rangé à part reste', ($Q['distance_m'] ?? 0) === 3310 && empty($Q['lecture_partielle']) && ($Q['kcal_type'] ?? '') === '' && ($Q['parcours_n'] ?? 0) > 100, $Q);
    //  téléphone seul, Samsung n'a écrit que la séance et les pas : la distance d'après les pas et la taille (177,4 cm), dite estimée
    $post(['format' => 'fm_pont_1', 'version' => '2.2', 'jours' => [], 'seances' => [['id' => 'hc_pas', 'date' => '2026-12-03', 'heure' => '07:31', 'nom' => 'Marche', 'duree_s' => 2468, 'pas' => 4290, 'pas_seance' => true, 'fc_pas_s' => 60]]]);
    $P = array_values(array_filter($lire()['seances'], fn($x) => $x['id'] === 'hc_pas'))[0] ?? [];
    v('  → sans distance ni parcours : ≈ 3,16 km d’après 4 290 pas × 41,5 % de 177,4 cm (Samsung : 3,30), dite estimée ; vitesse ≈ 4,6 km/h ; calories ≈ estimées',
      abs(($P['distance_m'] ?? 0) - 3158) <= 3 && ($P['distance_src'] ?? '') === 'pas' && in_array('distance_pas', array_column($P['controles'] ?? [], 'code'), true)
      && abs(($P['vitesse_kmh'] ?? 0) - 4.6) <= 0.1 && !empty($P['kcal_estime']) && empty($P['pas_estime']) && ($P['pas'] ?? 0) === 4290, $P);

    //  G. v1.33 — les demandes du PC au téléphone
    $cmd = function (?array $corps, array $entetes = ['X-Sante-Token: jeton-de-test-pont']) use ($port) {
        $ch = curl_init("http://127.0.0.1:$port/sante/sante_pont_commande.php");
        $o = [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $entetes), CURLOPT_TIMEOUT => 10];
        if ($corps !== null) $o += [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($corps)];
        curl_setopt_array($ch, $o); $r = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
        return [$code, json_decode((string)$r, true)];
    };
    [$c, $j] = $cmd(null);
    v('G. le pont lit les demandes : rien demandé, synchro toutes les 60 min par défaut', $c === 200 && $j['demande'] === null && $j['intervalle_min'] === 60, [$c, $j]);
    $cmd(['action' => 'synchroniser']); $cmd(['action' => 'historique']); [$c2] = $cmd(['action' => 'intervalle', 'minutes' => 15]);
    [$c, $j] = $cmd(null);
    v('  → depuis le PC : « synchroniser », « tout l\'historique », toutes les 15 min — le pont les voit', $c2 === 200 && $j['demande'] && $j['historique'] && $j['intervalle_min'] === 15, $j);
    [$c, $j] = $cmd(['action' => 'intervalle', 'minutes' => 5]); [$c3] = $cmd(null, []);
    v('  → 5 min refusé (Android : 15 min au minimum en tâche de fond) ; sans jeton ni mot de passe : 403', $c === 400 && $c3 === 403, [$c, $j, $c3]);
} finally {
    @unlink($tmp . '/sante_pont_commande.json'); foreach (glob($tmp . '/sante_parcours/*') ?: [] as $x) @unlink($x); @rmdir($tmp . '/sante_parcours');
    if ($pid) posix_kill($pid, 15) || exec('kill ' . $pid);
    @unlink($data); foreach (glob($tmp . '/backups/*') ?: [] as $x) @unlink($x); @rmdir($tmp . '/backups'); @rmdir($tmp);
}
echo "  " . str_repeat('─', 98) . "\n";
printf("  %s — %d contrôle(s) en échec\n\n", $ko ? '❌ ÉCHEC' : '✅ TOUT PASSE', $ko);
exit($ko ? 1 : 0);
