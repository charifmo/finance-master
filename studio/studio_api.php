<?php
/**
 * Budget du studio — LE STOCKAGE (un fichier JSON, comme le secours de Santé Master).
 *   GET  → {ok, etat, version}            : l'état enregistré (vide au départ)
 *   GET ?resume=1 → {ok, resume, version} : v1.7 — les totaux seuls (engagé, déjà payé, reste à payer…), lus par Finance Master
 *   POST → {etat, base}                   : l'état complet, NORMALISÉ avant écriture ; « base » = la version connue de la page :
 *                                           si le serveur a changé depuis (autre appareil), 409 + l'état du serveur, rien d'écrasé.
 *   Fichier : studio/studio_data.json, sinon pending/studio_data.json (dossier que install.sh donne à PHP) — le plus récent des
 *   deux est lu, l'écriture va où PHP peut écrire. 30 copies tournantes dans studio_backups/ à côté. Jamais commité (.gitignore).
 *   /finance/ est protégé par Caddy (basic_auth) : seul le propriétaire du site y accède.
 */
const STUDIO_MAX_OCTETS = 300000;

function studio_candidats(): array { return [__DIR__ . '/studio_data.json', dirname(__DIR__) . '/pending/studio_data.json']; }
function studio_fichiers(): array {
    if ($e = getenv('STUDIO_DATA_FILE')) return ['lecture' => $e, 'ecriture' => $e];
    $c = studio_candidats();
    $ex = array_values(array_filter($c, 'is_file'));
    usort($ex, fn($a, $b) => filemtime($b) <=> filemtime($a));
    $lecture = $ex[0] ?? $c[0];
    $ecriture = null;
    foreach (array_merge($ex ? [$lecture] : [], $c) as $f) if (is_writable(dirname($f))) { $ecriture = $f; break; }
    return ['lecture' => $lecture, 'ecriture' => $ecriture ?? $lecture];
}
function studio_lire(): string {
    $f = studio_fichiers()['lecture'];
    $t = is_file($f) ? (string)file_get_contents($f) : '';
    return trim($t) === '' ? '{}' : $t;
}
function studio_version(string $t): string { return substr(sha1($t), 0, 16); }

/** Un nombre fini entre a et b (arrondi à l'unité), sinon null. */
function studio_num($v, float $a, float $b): ?float {
    if (is_string($v)) $v = str_replace([' ', "\u{00A0}", "\u{202F}", ','], ['', '', '', '.'], $v);
    if (!is_numeric($v)) return null;
    $v = (float)$v;
    return ($v >= $a && $v <= $b) ? round($v) : null;
}
function studio_txt($v, int $n): string { return is_scalar($v) ? mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]/u', ' ', (string)$v)), 0, $n) : ''; }

/** Ne garde que ce que la page sait lire, borné (jamais un texte ou un nombre aberrant dans le fichier). */
function studio_normaliser(array $e): array {
    $o = ['v' => 1];
    $o['plafond'] = studio_num($e['plafond'] ?? null, 1000, 10000000) ?? 80000;
    $o['cur'] = (int)(studio_num($e['cur'] ?? 0, 0, 999) ?? 0);
    $id = '/^(\d{1,3}|p\d{1,9})$/';
    $perso = [];
    foreach (array_slice(is_array($e['perso'] ?? null) ? array_values($e['perso']) : [], 0, 150) as $p) {
        if (!is_array($p) || !preg_match('/^p\d{1,9}$/', (string)($p['id'] ?? ''))) continue;
        $nom = studio_txt($p['name'] ?? '', 80); $lo = studio_num($p['lo'] ?? null, 0, 10000000); $hi = studio_num($p['hi'] ?? null, 0, 10000000);
        if ($nom === '' || $lo === null || $hi === null) continue;
        $perso[] = ['id' => (string)$p['id'], 'room' => studio_txt($p['room'] ?? '', 40) ?: 'Divers', 'name' => $nom, 'note' => studio_txt($p['note'] ?? '', 160), 'lo' => min($lo, $hi), 'hi' => max($lo, $hi)];
    }
    $o['perso'] = $perso;
    $o['ch'] = new stdClass(); $o['of'] = new stdClass(); $o['paye'] = new stdClass();
    foreach ((is_array($e['ch'] ?? null) ? $e['ch'] : []) as $k => $c) {
        if (!preg_match($id, (string)$k) || !is_array($c) || !in_array($c['k'] ?? '', ['lo', 'mid', 'hi', 'own', 'off'], true)) continue;
        if ($c['k'] === 'own') { $v = studio_num($c['v'] ?? null, 0, 10000000); if ($v === null) continue; $o['ch']->{$k} = ['k' => 'own', 'v' => $v]; }
        else $o['ch']->{$k} = ['k' => $c['k']];
    }
    foreach ((is_array($e['of'] ?? null) ? $e['of'] : []) as $k => $c) {
        if (!preg_match($id, (string)$k) || !is_array($c)) continue;
        $p = studio_num($c['p'] ?? null, 0, 10000000); $s = studio_txt($c['s'] ?? '', 80);
        if ($p !== null || $s !== '') $o['of']->{$k} = ['p' => $p, 's' => $s];
    }
    foreach ((is_array($e['paye'] ?? null) ? $e['paye'] : []) as $k => $c) {
        if (!preg_match($id, (string)$k) || !is_array($c)) continue;
        $v = studio_num($c['v'] ?? null, 0, 10000000);
        $l = (string)($c['l'] ?? '');
        //  v2.2 — sans montant : seulement une date de livraison (pas engagé, rien payé)
        if ($v === null) { if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $l)) { $o['paye']->{$k} = ['l' => $l] + ((($c['ok'] ?? false) === true) ? ['ok' => true] : []); } continue; }
        $d = (string)($c['d'] ?? ''); if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) $d = '';
        $p = ['v' => $v, 's' => studio_txt($c['s'] ?? '', 80), 'd' => $d];
        //  v1.6 — engagé : déjà versé (acompte, borné au montant engagé ; v2.2 : absent = rien versé), date de livraison, livré
        $a = studio_num($c['a'] ?? null, 0, 10000000); if ($a !== null) $p['a'] = min($a, $v);
        $l = (string)($c['l'] ?? ''); if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $l)) $p['l'] = $l;
        if (($c['ok'] ?? false) === true) $p['ok'] = true;
        $o['paye']->{$k} = $p;
    }
    //  v1.7 — fiches de la liste corrigées (nom, note, pièce, prix bas / haut), par exemple par un fichier de mise à jour
    $o['mod'] = new stdClass();
    foreach ((is_array($e['mod'] ?? null) ? $e['mod'] : []) as $k => $m) {
        if (!preg_match('/^\d{1,3}$/', (string)$k) || !is_array($m)) continue;
        $x = [];
        foreach (['name' => 80, 'note' => 160, 'room' => 40] as $f => $n) {
            if (!isset($m[$f]) || !is_string($m[$f])) continue;
            $t = studio_txt($m[$f], $n); if ($t !== '' || $f === 'note') $x[$f] = $t;
        }
        foreach (['lo', 'hi'] as $f) { $v = studio_num($m[$f] ?? null, 0, 10000000); if ($v !== null) $x[$f] = $v; }
        //  v2.4 — article de la liste de départ supprimé (il se remet d'un appui)
        if (!empty($m['x'])) $x['x'] = true;
        if ($x) $o['mod']->{$k} = $x;
    }
    //  v1.7 — les totaux calculés par la page à chaque enregistrement (Finance Master les reporte d'un appui)
    if (is_array($e['resume'] ?? null)) {
        $r = [];
        foreach (['t', 'eng', 'paye', 'reste', 'resteEngage', 'aEngager', 'aChoisir', 'articles', 'engages', 'plafond', 'livAvenir', 'livRetard'] as $f)
            $r[$f] = studio_num($e['resume'][$f] ?? null, -100000000, 100000000) ?? 0;
        $pl = (string)($e['resume']['prochaineLiv'] ?? '');
        $r['prochaineLiv'] = preg_match('/^\d{4}-\d{2}-\d{2}$/', $pl) ? $pl : '';
        $r['maj'] = gmdate('Y-m-d\TH:i:s\Z');
        $o['resume'] = $r;
    }
    $o['maj'] = gmdate('Y-m-d\TH:i:s\Z');
    return $o;
}

/** Écrit (verrou, fichier temporaire puis renommage) et garde une copie de l'ancien. → [ok, version | erreur] */
function studio_ecrire(array $etat, ?string $base): array {
    $f = studio_fichiers();
    $dir = dirname($f['ecriture']);
    if (!is_dir($dir) || !is_writable($dir)) return ['ok' => false, 'erreur' => "dossier non accessible en écriture : $dir (lancez install.sh, ou donnez pending/ à PHP)"];
    $verrou = fopen($dir . '/.studio.lock', 'c');
    if ($verrou) flock($verrou, LOCK_EX);
    try {
        $actuel = studio_lire();
        if ($base !== null && $base !== '' && $base !== studio_version($actuel))
            return ['ok' => false, 'conflit' => true, 'version' => studio_version($actuel), 'etat' => json_decode($actuel) ?: new stdClass()];   // objets gardés (« 0 » : pas une liste)
        $t = json_encode($etat, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
        if ($t === false || strlen($t) > STUDIO_MAX_OCTETS) return ['ok' => false, 'erreur' => 'état trop gros ou illisible'];
        if ($actuel !== '{}') {
            $bk = $dir . '/studio_backups';
            if ((is_dir($bk) || @mkdir($bk, 0775)) && is_writable($bk)) {
                @file_put_contents($bk . '/studio_' . gmdate('Ymd_His') . '_' . substr(studio_version($actuel), 0, 6) . '.json', $actuel);
                $L = glob($bk . '/studio_*.json') ?: []; sort($L);
                foreach (array_slice($L, 0, max(0, count($L) - 30)) as $x) @unlink($x);
            }
        }
        $tmp = $f['ecriture'] . '.tmp';
        if (file_put_contents($tmp, $t) === false || !rename($tmp, $f['ecriture'])) return ['ok' => false, 'erreur' => 'écriture impossible'];
        return ['ok' => true, 'version' => studio_version($t)];
    } finally { if ($verrou) { flock($verrou, LOCK_UN); fclose($verrou); } }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $t = studio_lire();
        if (isset($_GET['resume'])) {
            $e = json_decode($t, true);
            echo json_encode(['ok' => true, 'version' => studio_version($t), 'resume' => is_array($e) && is_array($e['resume'] ?? null) ? $e['resume'] : null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
        //  décodé en OBJETS : un choix sur l'article « 0 » seul redeviendrait sinon une liste [ … ] que la page ignorerait
        echo json_encode(['ok' => true, 'version' => studio_version($t), 'etat' => json_decode($t) ?: new stdClass()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['ok' => false, 'erreur' => 'GET ou POST']); exit; }
    $brut = (string)file_get_contents('php://input');
    if (strlen($brut) > STUDIO_MAX_OCTETS * 2) { http_response_code(413); echo json_encode(['ok' => false, 'erreur' => 'trop gros']); exit; }
    $c = json_decode($brut, true);
    if (!is_array($c) || !is_array($c['etat'] ?? null)) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => 'JSON {etat, base} attendu']); exit; }
    $r = studio_ecrire(studio_normaliser($c['etat']), isset($c['base']) ? (string)$c['base'] : null);
    if (!empty($r['conflit'])) http_response_code(409); elseif (!$r['ok']) http_response_code(500);
    echo json_encode($r, JSON_UNESCAPED_UNICODE);
}
