<?php
/**
 * Santé v1.31 — LE CORRECTIF RAPIDE DE LA SYNCHRO (audit « 1 000 pas affichés, 10 000 comptés »).
 *   La règle des 20 h : un enregistrement d'au moins 20 h VIDAIT tous les morceaux du jour (toutes sources, tous les envois d'avant)
 *   pour ne garder que lui ; une tranche, à l'inverse, supprimait le total du jour. Les envois étant incrémentaux, rien ne revenait.
 *   Désormais : total de journée rangé à côté, et le total retenu = le plus grand des deux (tranches minute par minute, ou total de
 *   journée). Et deux APPAREILS (montre, téléphone) passés par la même appli sont deux sources comparées minute par minute.
 *   Format réel de l'appli (metadata + data), lieux et heures fictifs.
 */
require_once __DIR__ . '/../sante/sante_hc.php';

$ko = 0;
function v($titre, $ok, $detail = '') { global $ko; if (!$ok) $ko++; printf("  %s %-96s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : (is_string($detail) ? $detail : json_encode($detail, JSON_UNESCAPED_UNICODE))); }
echo "\n  SANTÉ — LA SYNCHRO NE PERD PLUS DE PAS (règle des 20 h)\n  " . str_repeat('─', 96) . "\n";

const SH = 'com.sec.android.app.shealth', TEL = 'android';
$D = '2026-11-20';
$env = fn(array $steps) => ['metadata' => ['app_version' => '1', 'timezone' => 'Africa/Casablanca', 'sync_timestamp' => "{$D}T23:00:00+01:00"], 'data' => ['steps' => $steps]];
$r = fn($src, $deb, $fin, $v, array $plus = []) => ['source' => $src, 'start_time' => "{$D}T{$deb}:00+01:00", 'end_time' => "{$D}T{$fin}:00+01:00", 'value' => $v] + $plus;
$envoyer = function (array &$etat, array $steps) use ($env, $D) {
    $p = sante_hc_convertir_b($env($steps)); $res = sante_hc_integrer($p, $etat);
    foreach ($res['calls'] as $c) if ($c['args']['date'] === $D && isset($c['args']['pas'])) return $c['args']['pas'];
    return null;
};
$heures = fn($h1, $h2, $par) => array_map(fn($h) => $r(SH, sprintf('%02d:00', $h), sprintf('%02d:00', $h + 1), $par), range($h1, $h2 - 1));
$jour = $r(TEL, '00:00', '23:59', 1000);

$e = []; $envoyer($e, $heures(8, 12, 1000));
v('A. montre 4 000, puis un envoi « journée » du téléphone (1 000) suivi de la montre 6 000 : 10 000 (avant : 6 000)', $envoyer($e, array_merge([$jour], $heures(12, 18, 1000))) === 10000);
$e = []; $envoyer($e, $heures(8, 12, 1000));
v('  → la journée du téléphone APRÈS les tranches de la montre : 10 000 (avant : 1 000)', $envoyer($e, array_merge($heures(12, 18, 1000), [$jour])) === 10000);
$e = []; $envoyer($e, $heures(8, 18, 1000));
v('  → 10 000 déjà reçus, puis un envoi avec SEULEMENT la journée du téléphone : 10 000 (avant : 1 000)', $envoyer($e, [$jour]) === 10000);
$e = []; $envoyer($e, $heures(8, 10, 1000));
v('  → un vrai total de journée PLUS GRAND que les tranches reçues (12 000 > 2 000) : il l\'emporte', $envoyer($e, [$r(SH, '00:00', '23:59', 12000)]) === 12000);
$e = []; $envoyer($e, [$r(SH, '00:00', '23:59', 8123)]);
v('  → le total de journée renvoyé plus tard (même source) REMPLACE : 8 123 puis 10 250 → 10 250', $envoyer($e, [$r(SH, '00:00', '23:59', 10250)]) === 10250);
$k = array_keys($e['journal'][$D]['hc']['pas'] ?? []);
v('  → rangé à côté des tranches, une clé par source (« jour|s… »), rien d\'autre n\'est effacé', count(array_filter($k, fn($x) => str_starts_with($x, 'jour|'))) === 1, $k);

//  deux appareils, la même appli
$e = []; $t = $envoyer($e, [$r(SH, '10:00', '11:00', 2500, ['device' => 'Galaxy Watch6']), $r(SH, '10:00', '11:00', 1500, ['device' => 'SM-S918B'])]);
$det = $e['journal'][$D]['hc']['pas'] ?? [];
v('B. montre et téléphone par Samsung Health, même heure : deux sources gardées, comparées minute par minute (2 500, pas 4 000)', $t === 2500 && count($det) === 2, $det);
$e = []; $t = $envoyer($e, [$r(SH, '10:00', '10:30', 1200, ['device' => 'Galaxy Watch6']), $r(SH, '10:30', '11:00', 900, ['device' => 'SM-S918B'])]);
v('  → la montre la première demi-heure, le téléphone la seconde : 2 100 (rien n\'est écrasé)', $t === 2100);
$e = []; $t = $envoyer($e, [$r(SH, '10:00', '11:00', 2500), $r(SH, '10:00', '11:00', 2500)]);
v('  → sans appareil indiqué, la même mesure renvoyée deux fois : comptée une fois (2 500)', $t === 2500 && count($e['journal'][$D]['hc']['pas']) === 1);

//  l'ancienne clé « jour » (données déjà stockées) reste lue, et remplacée par la nouvelle
$e = ['journal' => [$D => ['hc' => ['pas' => ['jour' => 3000]]]]];
v('C. données d\'avant (clé « jour ») : toujours lues ; un nouveau total de journée la remplace', (int)sante_hc_somme_sources($e['journal'][$D]['hc']['pas']) === 3000
  && $envoyer($e, [$r(TEL, '00:00', '23:59', 4200)]) === 4200 && !isset($e['journal'][$D]['hc']['pas']['jour']), $e['journal'][$D]['hc']['pas']);

echo "  " . str_repeat('─', 96) . "\n";
printf("  %s — %d contrôle(s) en échec\n\n", $ko ? '❌ ÉCHEC' : '✅ TOUT PASSE', $ko);
exit($ko ? 1 : 0);
