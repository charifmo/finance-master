<?php
/**
 * v37.219 — « LE BACKUP DOIT MAINTENANT SE FAIRE, ET LE RESTORE, PAR L'INTERFACE — AVEC UNE CONFIRMATION ».
 *
 *   GET  ?action=liste                                   → les sauvegardes disponibles (les plus récentes d'abord),
 *                                                          chacune avec son résumé (comptes, années) : une sauvegarde vide se voit.
 *   POST {action:"creer"}                                → un backup MAINTENANT (Finance + Santé + Studio + Atelier, .json.gz).
 *   POST {action:"restaurer", id, confirmation:"RESTAURER"} → remet Finance Master dans l'état de cette sauvegarde,
 *                                                          APRÈS avoir sauvegardé l'état actuel (« avant-restauration »).
 *
 *   Sources listées :
 *     • backups/*.json.gz              — backups faits ici (manuels, avant-restauration) ;
 *     • backups/finance_data_*.json    — la copie automatique prise à chaque enregistrement (30 dernières) ;
 *     • le dossier des sauvegardes de nuit (/var/backups/finance-master), s'il est lisible par le site.
 *   Une sauvegarde sans comptes ou sans années ne peut PAS être restaurée (c'est ce qui a remis l'appli à zéro).
 *   Même protection que le reste de /finance/ (basic_auth Caddy).
 */
define('SAUVEGARDE_BIBLIOTHEQUE', true);
require_once __DIR__ . '/sauvegarde.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function sg_dossier(): string { return getenv('FM_SAUVEGARDES_WEB') ?: __DIR__ . '/backups'; }
function sg_fichier_finance(): string { return getenv('FM_FINANCE_FICHIER') ?: __DIR__ . '/finance_data.json'; }
function sg_repondre(int $code, array $corps): void { http_response_code($code); echo json_encode($corps, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }

/** Le contenu Finance d'un fichier de sauvegarde (paquet .json.gz, ou état brut .json) — null si illisible. */
function sg_finance_de(string $chemin): ?array {
    $t = @file_get_contents($chemin);
    if ($t === false) return null;
    if (substr($chemin, -3) === '.gz') { $t = @gzdecode($t); if ($t === false) return null; }
    $d = json_decode($t, true);
    if (!is_array($d)) return null;
    $paquet = array_key_exists('finance', $d) || (isset($d['date'], $d['version']) && !isset($d['comptes']) && !isset($d['donneesAnnuelles']));
    if ($paquet) return is_array($d['finance'] ?? null) ? $d['finance'] : [];
    return $d;
}
function sg_resume(?array $f): array {
    if ($f === null) return ['lisible' => false, 'comptes' => 0, 'annees' => 0, 'operations' => 0, 'restaurable' => false];
    $c = is_array($f['comptes'] ?? null) ? count($f['comptes']) : 0;
    $an = is_array($f['donneesAnnuelles'] ?? null) ? $f['donneesAnnuelles'] : [];
    $ops = 0; foreach ($an as $d) $ops += is_array($d['transactionsReelles'] ?? null) ? count($d['transactionsReelles']) : 0;
    return ['lisible' => true, 'comptes' => $c, 'annees' => count($an), 'listeAnnees' => array_keys($an), 'operations' => $ops, 'restaurable' => $c > 0 && count($an) > 0];
}
/** id = "<source>:<nom>" — seulement des noms connus, jamais un chemin. */
function sg_sources(): array {
    $s = ['ici' => sg_dossier()];
    $nuit = sv_conf()['dossier'] ?? '';
    if ($nuit && @is_dir($nuit) && @is_readable($nuit)) $s['nuit'] = $nuit;
    return $s;
}
function sg_chemin(string $id): ?string {
    if (!preg_match('/^(ici|nuit):([A-Za-z0-9._-]+\.json(\.gz)?)$/', $id, $m)) return null;
    $S = sg_sources();
    if (!isset($S[$m[1]])) return null;
    $p = rtrim($S[$m[1]], '/') . '/' . $m[2];
    return is_file($p) ? $p : null;
}
function sg_type(string $nom, string $src): string {
    if ($src === 'nuit') return 'nuit';
    if (strpos($nom, 'avant-restauration_') === 0) return 'avant-restauration';
    if (strpos($nom, 'manuel_') === 0) return 'manuel';
    if (strpos($nom, 'finance_data_') === 0) return 'auto';
    return 'autre';
}
function sg_liste(): array {
    $L = [];
    foreach (sg_sources() as $src => $dir) {
        foreach (array_merge(glob(rtrim($dir, '/') . '/*.json.gz') ?: [], glob(rtrim($dir, '/') . '/finance_data_*.json') ?: []) as $p) {
            $nom = basename($p);
            if (!preg_match('/^[A-Za-z0-9._-]+\.json(\.gz)?$/', $nom) || !@is_readable($p)) continue;
            $L[] = ['id' => $src . ':' . $nom, 'nom' => $nom, 'type' => sg_type($nom, $src), 'quand' => date('c', filemtime($p)), 't' => filemtime($p), 'octets' => filesize($p)] + sg_resume(sg_finance_de($p));
        }
    }
    usort($L, fn($a, $b) => $b['t'] <=> $a['t']);
    return array_slice($L, 0, 80);
}
/** Un backup de tout, maintenant. $prefixe : manuel | avant-restauration */
function sg_creer(string $prefixe): array {
    $paquet = ['date' => date('c'), 'version' => 1, 'origine' => $prefixe];
    $resume = [];
    foreach (sv_sources() as $nom => [$t, $src]) {
        if ($t === null) continue;
        $d = json_decode($t, true);
        if (!is_array($d)) continue;
        $paquet[$nom] = $d;
        $resume[] = $nom;
    }
    if (!isset($paquet['finance'])) return ['ok' => false, 'erreur' => 'les données de Finance Master ne se lisent pas'];
    $dir = sg_dossier();
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    $nomF = $prefixe . '_' . date('Ymd_His') . '.json.gz';
    $gz = gzencode(json_encode($paquet, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION), 9);
    if ($gz === false || @file_put_contents($dir . '/' . $nomF, $gz) === false) return ['ok' => false, 'erreur' => 'écriture impossible dans ' . basename($dir) . '/'];
    @chmod($dir . '/' . $nomF, 0640);
    //  on en garde 40 faits ici (les plus anciens partent)
    $M = glob($dir . '/{manuel,avant-restauration}_*.json.gz', GLOB_BRACE) ?: [];
    usort($M, fn($a, $b) => filemtime($a) <=> filemtime($b));
    foreach (array_slice($M, 0, max(0, count($M) - 40)) as $x) @unlink($x);
    //  hors du serveur aussi, si le site peut lire les réglages Telegram (sinon : la sauvegarde de nuit s'en charge)
    $c = sv_conf(); $tg = 'non (réglages Telegram lisibles par root seul : la sauvegarde de nuit l\'envoie)';
    if (!empty($c['bot_token']) && !empty($c['chat_id']) && function_exists('curl_init')) {
        $r = sv_telegram($c, 'sendDocument', ['document' => new CURLFile($dir . '/' . $nomF, 'application/gzip', $nomF), 'caption' => '💾 Backup ' . ($prefixe === 'manuel' ? 'manuel' : 'avant restauration') . ' du ' . date('d/m/Y H:i')]);
        $tg = !empty($r['ok']) ? 'envoyée' : 'échec : ' . ($r['description'] ?? '?');
    }
    return ['ok' => true, 'id' => 'ici:' . $nomF, 'nom' => $nomF, 'octets' => strlen($gz), 'contenu' => $resume, 'telegram' => $tg] + sg_resume($paquet['finance']);
}
function sg_restaurer(string $id): array {
    $p = sg_chemin($id);
    if (!$p) return ['ok' => false, 'code' => 404, 'erreur' => 'sauvegarde introuvable'];
    $f = sg_finance_de($p); $r = sg_resume($f);
    if (!$r['restaurable']) return ['ok' => false, 'code' => 422, 'erreur' => 'cette sauvegarde est vide ou incomplète (' . $r['comptes'] . ' comptes, ' . $r['annees'] . ' années) : la restaurer remettrait l\'appli à zéro — refusé'];
    $avant = sg_creer('avant-restauration');
    if (empty($avant['ok'])) return ['ok' => false, 'code' => 500, 'erreur' => 'impossible de sauvegarder l\'état actuel avant de restaurer (' . ($avant['erreur'] ?? '?') . ') — rien n\'a été changé'];
    $t = json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    $pdo = sv_db();
    if ($pdo) {
        try {
            $pdo->beginTransaction();
            $pdo->query('SELECT pg_advisory_xact_lock(3719)');
            $pdo->prepare('INSERT INTO finance_state (id, data, updated_at) VALUES (1, CAST(:d AS jsonb), now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()')->execute([':d' => $t]);
            $pdo->commit();
        } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); return ['ok' => false, 'code' => 500, 'erreur' => 'écriture Postgres impossible — rien n\'a été changé']; }
    }
    $fichier = sg_fichier_finance(); $tmp = $fichier . '.tmp';
    $okF = @file_put_contents($tmp, $t, LOCK_EX) !== false && @rename($tmp, $fichier);
    if (!$pdo && !$okF) return ['ok' => false, 'code' => 500, 'erreur' => 'écriture impossible — rien n\'a été changé'];
    @file_put_contents(sg_dossier() . '/journal_ecritures.log', json_encode(['quand' => date('c'), 'verdict' => 'restauré depuis ' . $id, 'comptes' => $r['comptes'], 'annees' => $r['annees'], 'sauvegarde_avant' => $avant['nom']], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);
    return ['ok' => true, 'restaure' => $id, 'sauvegarde_avant' => $avant['nom'], 'mode' => $pdo ? 'postgres' : 'fichier'] + $r;
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') !== __FILE__) return;   // inclus (tests) : rien d'autre
$methode = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($methode === 'GET') sg_repondre(200, ['ok' => true, 'sauvegardes' => sg_liste(), 'nuit_lisible' => isset(sg_sources()['nuit'])]);
if ($methode !== 'POST') sg_repondre(405, ['ok' => false, 'erreur' => 'méthode non permise']);
$b = json_decode((string)file_get_contents('php://input'), true);
$action = is_array($b) ? (string)($b['action'] ?? '') : '';
if ($action === 'creer') { $r = sg_creer('manuel'); sg_repondre(empty($r['ok']) ? 500 : 200, $r); }
if ($action === 'restaurer') {
    if (($b['confirmation'] ?? '') !== 'RESTAURER') sg_repondre(400, ['ok' => false, 'erreur' => 'confirmation manquante']);
    $r = sg_restaurer((string)($b['id'] ?? ''));
    sg_repondre(empty($r['ok']) ? (int)($r['code'] ?? 500) : 200, $r);
}
sg_repondre(400, ['ok' => false, 'erreur' => 'action inconnue']);
