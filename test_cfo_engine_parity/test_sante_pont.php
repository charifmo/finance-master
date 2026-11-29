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
    v('  → zones de FC calculées depuis la courbe (FC max 220 − âge = 176) : 20 min < 60 % (85 et 100 bpm), 13 min 60-70 % (120 bpm)', ($m['fc_max_ref'] ?? 0) === 176 && $m['zones_s'] === [1200, 780, 0, 0, 0], [$m['fc_max_ref'] ?? null, $m['zones_s'] ?? null]);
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
