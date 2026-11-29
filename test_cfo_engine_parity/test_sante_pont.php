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
v('  → écartés : la FC absurde (999), le jour du futur, la date illisible ; « 0 pas / 0 sommeil » n\'est pas une donnée (rien d\'écrit)', $R['ignores'] === 3 && !in_array('2026-11-27', $R['dates'], true), $R);

//  B. le vrai serveur
$tmp = sys_get_temp_dir() . '/pont_' . getmypid(); @mkdir($tmp);
$data = $tmp . '/sante.json';
file_put_contents($data, json_encode(['journal' => ['2026-11-28' => ['samsung' => ['pas' => 1000], 'activite' => ['pas' => 1000]], '2026-11-26' => ['activite' => ['pas' => 3333]]]]));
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
} finally {
    if ($pid) posix_kill($pid, 15) || exec('kill ' . $pid);
    @unlink($data); foreach (glob($tmp . '/backups/*') ?: [] as $x) @unlink($x); @rmdir($tmp . '/backups'); @rmdir($tmp);
}
echo "  " . str_repeat('─', 98) . "\n";
printf("  %s — %d contrôle(s) en échec\n\n", $ko ? '❌ ÉCHEC' : '✅ TOUT PASSE', $ko);
exit($ko ? 1 : 0);
