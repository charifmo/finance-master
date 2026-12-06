<?php
/**
 * Studio · ATELIER APPT 5 (relevé, plans, fiches) — LE STOCKAGE, sur le modèle de studio_api.php.
 *   GET  → {ok, etat: {v: {mesure: {val, note, maj?}}, cur, k: {meuble: cm}}, version}   (maj : date ISO de la dernière saisie de la mesure ;
 *          k : les dimensions de meubles MODIFIÉES dans l'onglet « Meubles », au demi-centimètre, 0 à 999,5)
 *   POST → {etat, base} : l'état complet, NORMALISÉ ; « base » = la version connue de la page — si un autre appareil a écrit
 *          depuis : 409 + l'état du serveur, rien d'écrasé (la page fusionne et renvoie).
 *   Fichier : studio/atelier_data.json, sinon pending/atelier_data.json ; 30 copies dans atelier_backups/. Jamais commité.
 */
const ATELIER_MAX_OCTETS = 200000;

function atelier_fichiers(): array {
    if ($e = getenv('ATELIER_DATA_FILE')) return ['lecture' => $e, 'ecriture' => $e];
    $c = [__DIR__ . '/atelier_data.json', dirname(__DIR__) . '/pending/atelier_data.json'];
    $ex = array_values(array_filter($c, 'is_file'));
    usort($ex, fn($a, $b) => filemtime($b) <=> filemtime($a));
    $lecture = $ex[0] ?? $c[0];
    $ecriture = null;
    foreach (array_merge($ex ? [$lecture] : [], $c) as $f) if (is_writable(dirname($f))) { $ecriture = $f; break; }
    return ['lecture' => $lecture, 'ecriture' => $ecriture ?? $lecture];
}
function atelier_lire(): string {
    $f = atelier_fichiers()['lecture'];
    $t = is_file($f) ? (string)file_get_contents($f) : '';
    return trim($t) === '' ? '{}' : $t;
}
function atelier_version(string $t): string { return substr(sha1($t), 0, 16); }
function atelier_txt($v, int $n): string { return is_scalar($v) ? mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]/u', ' ', (string)$v)), 0, $n) : ''; }

/** Ne garde que les mesures (identifiant court, valeur ≤ 24 caractères, remarque ≤ 200, date de saisie ISO) et la position. */
function atelier_normaliser(array $e): array {
    $o = ['v' => new stdClass(), 'cur' => max(0, min(999, (int)($e['cur'] ?? 0)))];
    $n = 0;
    foreach ((is_array($e['v'] ?? null) ? $e['v'] : []) as $k => $m) {
        if ($n >= 600 || !preg_match('/^[a-z][a-z0-9_]{0,47}$/', (string)$k) || !is_array($m)) continue;
        $val = atelier_txt($m['val'] ?? '', 24); $note = atelier_txt($m['note'] ?? '', 200);
        if ($val === '' && $note === '') continue;
        $x = ['val' => $val, 'note' => $note];
        $maj = is_string($m['maj'] ?? null) ? trim($m['maj']) : '';
        if (preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/', $maj)) $x['maj'] = $maj;
        $o['v']->{$k} = $x; $n++;
    }
    //  les dimensions des meubles modifiées : identifiant court → nombre, arrondi au demi-centimètre
    $k = new stdClass(); $nk = 0;
    foreach ((is_array($e['k'] ?? null) ? $e['k'] : []) as $id => $x) {
        if ($nk >= 80 || !preg_match('/^[a-z][a-zA-Z0-9_]{0,31}$/', (string)$id) || !is_numeric($x)) continue;   // mtv_L, coif_L… : majuscules permises après la 1re lettre
        $f = round((float)$x * 2) / 2;
        if ($f < 0 || $f > 999.5) continue;
        $k->{$id} = $f; $nk++;
    }
    $o['k'] = $k;
    $o['maj'] = gmdate('Y-m-d\TH:i:s\Z');
    return $o;
}

function atelier_ecrire(array $etat, ?string $base): array {
    $f = atelier_fichiers();
    $dir = dirname($f['ecriture']);
    if (!is_dir($dir) || !is_writable($dir)) return ['ok' => false, 'erreur' => "dossier non accessible en écriture : $dir (lancez install.sh, ou donnez pending/ à PHP)"];
    $verrou = fopen($dir . '/.atelier.lock', 'c');
    if ($verrou) flock($verrou, LOCK_EX);
    try {
        $actuel = atelier_lire();
        if ($base !== null && $base !== '' && $base !== atelier_version($actuel))
            return ['ok' => false, 'conflit' => true, 'version' => atelier_version($actuel), 'etat' => json_decode($actuel) ?: new stdClass()];
        $t = json_encode($etat, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($t === false || strlen($t) > ATELIER_MAX_OCTETS) return ['ok' => false, 'erreur' => 'état trop gros ou illisible'];
        if ($actuel !== '{}') {
            $bk = $dir . '/atelier_backups';
            if ((is_dir($bk) || @mkdir($bk, 0775)) && is_writable($bk)) {
                @file_put_contents($bk . '/atelier_' . gmdate('Ymd_His') . '_' . substr(atelier_version($actuel), 0, 6) . '.json', $actuel);
                $L = glob($bk . '/atelier_*.json') ?: []; sort($L);
                foreach (array_slice($L, 0, max(0, count($L) - 30)) as $x) @unlink($x);
            }
        }
        $tmp = $f['ecriture'] . '.tmp';
        if (file_put_contents($tmp, $t) === false || !rename($tmp, $f['ecriture'])) return ['ok' => false, 'erreur' => 'écriture impossible'];
        return ['ok' => true, 'version' => atelier_version($t)];
    } finally { if ($verrou) { flock($verrou, LOCK_UN); fclose($verrou); } }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $t = atelier_lire();
        echo json_encode(['ok' => true, 'version' => atelier_version($t), 'etat' => json_decode($t) ?: new stdClass()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['ok' => false, 'erreur' => 'GET ou POST']); exit; }
    $brut = (string)file_get_contents('php://input');
    if (strlen($brut) > ATELIER_MAX_OCTETS * 2) { http_response_code(413); echo json_encode(['ok' => false, 'erreur' => 'trop gros']); exit; }
    $c = json_decode($brut, true);
    if (!is_array($c) || !is_array($c['etat'] ?? null)) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => 'JSON {etat, base} attendu']); exit; }
    $r = atelier_ecrire(atelier_normaliser($c['etat']), isset($c['base']) ? (string)$c['base'] : null);
    if (!empty($r['conflit'])) http_response_code(409); elseif (!$r['ok']) http_response_code(500);
    echo json_encode($r, JSON_UNESCAPED_UNICODE);
}
