<?php
/**
 * v37.219 — « vérifie ce qui a produit ça ({}) et que ça ne se reproduise plus ; le backup et le restore par l'interface, avec
 * une confirmation ». Contre le VRAI save_data.php et le nouveau sauvegardes.php (php -S, mode fichier, décor fictif) :
 *   A. save_data.php refuse (422) « {} », un état sans comptes, sans années, ou qui fait disparaître des années ; rien n'est écrit ;
 *      un état normal passe ; chaque écriture est notée dans backups/journal_ecritures.log ;
 *   B. sauvegardes.php : un backup maintenant, la liste (avec comptes / années), une sauvegarde vide marquée non restaurable ;
 *   C. restaurer : sans confirmation → refusé ; une sauvegarde vide → refusée ; un nom piégé → introuvable ;
 *      la bonne → l'état revient, et l'état d'avant est sauvegardé (« avant-restauration »).
 */
$ko = 0; $n = 0;
function v(string $t, bool $ok, $d = '') { global $ko, $n; $n++; if (!$ok) $ko++; printf("  %s %-82s %s\n", $ok ? '✅' : '❌', $t, $ok ? '' : (is_string($d) ? $d : json_encode($d, JSON_UNESCAPED_UNICODE))); }
echo "\n  LE SERVEUR REFUSE UN ÉTAT VIDE · BACKUP ET RESTAURATION PAR L'INTERFACE\n  " . str_repeat('─', 80) . "\n";
$R = dirname(__DIR__);
$t = sys_get_temp_dir() . '/fm_sg_' . bin2hex(random_bytes(4)); mkdir("$t/finance", 0777, true);
foreach (['save_data.php', 'sauvegardes.php', 'sauvegarde.php'] as $f) copy("$R/$f", "$t/finance/$f");
$etat = fn($comptes, $annees, $x = 0) => ['comptes' => array_map(fn($i) => ['id' => $i, 'label' => 'Compte ' . $i, 'solde' => 100 * $i + $x], range(1, $comptes)),
    'donneesAnnuelles' => array_combine(array_map(fn($a) => (string)(2020 + $a), range(1, $annees)), array_map(fn($a) => ['revenus' => ['salaire' => ['base' => 1000 + $x]], 'transactionsReelles' => [['id' => $a, 'montant' => 10]]], range(1, $annees)))];
file_put_contents("$t/finance/finance_data.json", json_encode($etat(3, 4)));
$port = 26000 + random_int(0, 2000);
$env = ['FM_SAUVEGARDE_CONF' => "$t/aucun.conf", 'SANTE_DATA_FILE' => "$t/sante_absent.json", 'STUDIO_DATA_FILE' => "$t/studio_absent.json", 'ATELIER_DATA_FILE' => "$t/atelier_absent.json", 'PATH' => getenv('PATH')];
$srv = proc_open(['php', '-S', "127.0.0.1:$port", '-t', $t], [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']], $pp, $t, $env);
for ($i = 0; $i < 40 && !@fsockopen('127.0.0.1', $port); $i++) usleep(100000);
$req = function (string $m, string $url, $corps = null) use ($port) {
    $ctx = stream_context_create(['http' => ['method' => $m, 'header' => "Content-Type: application/json\r\n", 'content' => $corps === null ? '' : (is_string($corps) ? $corps : json_encode($corps)), 'ignore_errors' => true, 'timeout' => 20]]);
    $r = @file_get_contents("http://127.0.0.1:$port/finance/$url", false, $ctx);
    preg_match('#HTTP/\S+ (\d+)#', $http_response_header[0] ?? '', $m2);
    return [(int)($m2[1] ?? 0), json_decode((string)$r, true), $r];
};
$lire = fn() => json_decode(file_get_contents("$t/finance/finance_data.json"), true);
try {
    // A
    [$c, $j] = $req('POST', 'save_data.php', '{}');
    v('A. POST « {} » : refusé (422), le fichier garde ses 3 comptes / 4 années', $c === 422 && ($j['status'] ?? '') === 'refuse' && count($lire()['comptes']) === 3, [$c, $j]);
    [$c] = $req('POST', 'save_data.php', ['donneesAnnuelles' => ['2026' => []]]);
    v('   POST sans comptes : refusé', $c === 422, $c);
    [$c] = $req('POST', 'save_data.php', ['comptes' => [['id' => 1]], 'donneesAnnuelles' => []]);
    v('   POST sans années : refusé', $c === 422, $c);
    [$c, $j] = $req('POST', 'save_data.php', $etat(3, 1));
    v('   POST qui ferait disparaître 3 années sur 4 : refusé', $c === 422 && strpos($j['message'] ?? '', 'années') !== false && count($lire()['donneesAnnuelles']) === 4, [$c, $j]);
    [$c, $j] = $req('POST', 'save_data.php', $etat(3, 4, 7));
    v('   POST d\'un état normal : écrit', $c === 200 && ($j['status'] ?? '') === 'ok' && $lire()['comptes'][0]['solde'] === 107, [$c, $j]);
    $jl = array_map(fn($l) => json_decode($l, true), array_filter(explode("\n", (string)@file_get_contents("$t/finance/backups/journal_ecritures.log"))));
    v('   journal_ecritures.log : 4 refus + 1 écriture, avec heure, IP, agent, comptes', count($jl) === 5 && count(array_filter($jl, fn($x) => strpos($x['verdict'], 'refusé') === 0)) === 4 && isset($jl[4]['ip'], $jl[4]['agent']) && $jl[4]['comptes'] === 3, $jl);

    // B
    [$c, $j] = $req('POST', 'sauvegardes.php', ['action' => 'creer']);
    $idManuel = $j['id'] ?? '';
    v('B. « Faire un backup maintenant » : un paquet .json.gz (3 comptes, 4 années)', $c === 200 && !empty($j['ok']) && preg_match('/^ici:manuel_\d{8}_\d{6}\.json\.gz$/', $idManuel) && $j['comptes'] === 3 && $j['annees'] === 4 && is_file("$t/finance/backups/" . $j['nom']), [$c, $j]);
    file_put_contents("$t/finance/backups/finance_data_20261215_000000.json", '{}');
    touch("$t/finance/backups/finance_data_20261215_000000.json", time() - 3600);
    [$c, $j] = $req('GET', 'sauvegardes.php');
    $L = $j['sauvegardes'] ?? []; $vide = array_values(array_filter($L, fn($x) => $x['nom'] === 'finance_data_20261215_000000.json'))[0] ?? null;
    v('   la liste : le backup manuel en tête, les copies auto, la vide marquée « non restaurable »', $c === 200 && ($L[0]['id'] ?? '') === $idManuel && $L[0]['type'] === 'manuel' && $vide && !$vide['restaurable'] && $vide['comptes'] === 0 && count(array_filter($L, fn($x) => $x['type'] === 'auto')) >= 2, $L);

    // C
    $req('POST', 'save_data.php', $etat(3, 4, 55));
    [$c] = $req('POST', 'sauvegardes.php', ['action' => 'restaurer', 'id' => $idManuel]);
    v('C. restaurer sans la confirmation : refusé (400), rien ne change', $c === 400 && $lire()['comptes'][0]['solde'] === 155, $c);
    [$c, $j] = $req('POST', 'sauvegardes.php', ['action' => 'restaurer', 'id' => 'ici:finance_data_20261215_000000.json', 'confirmation' => 'RESTAURER']);
    v('   restaurer la sauvegarde VIDE : refusé (422), rien ne change', $c === 422 && $lire()['comptes'][0]['solde'] === 155, [$c, $j]);
    [$c] = $req('POST', 'sauvegardes.php', ['action' => 'restaurer', 'id' => 'ici:../finance_data.json', 'confirmation' => 'RESTAURER']);
    v('   un nom piégé (« ../ ») : introuvable (404)', $c === 404, $c);
    [$c, $j] = $req('POST', 'sauvegardes.php', ['action' => 'restaurer', 'id' => $idManuel, 'confirmation' => 'RESTAURER']);
    v('   restaurer le backup manuel : l\'état revient (solde 107) et l\'état d\'avant est sauvegardé', $c === 200 && !empty($j['ok']) && $lire()['comptes'][0]['solde'] === 107 && preg_match('/^avant-restauration_/', $j['sauvegarde_avant'] ?? '') && is_file("$t/finance/backups/" . $j['sauvegarde_avant']), [$c, $j]);
    $avant = json_decode(gzdecode(file_get_contents("$t/finance/backups/" . ($j['sauvegarde_avant'] ?? 'x'))), true);
    v('   … et la sauvegarde « avant-restauration » contient bien l\'état remplacé (solde 155)', ($avant['finance']['comptes'][0]['solde'] ?? null) === 155, $avant['finance']['comptes'][0] ?? null);
    [$c, $j] = $req('GET', 'save_data.php');
    v('   l\'appli relit l\'état restauré par save_data.php', $c === 200 && ($j['comptes'][0]['solde'] ?? null) === 107, [$c]);
} finally {
    proc_terminate($srv); proc_close($srv);
    exec('rm -rf ' . escapeshellarg($t));
}
echo $ko ? "\n  ❌ $ko contrôle(s) en échec sur $n\n" : "\n  ✅ TOUT PASSE ($n contrôles)\n";
exit($ko ? 1 : 0);
