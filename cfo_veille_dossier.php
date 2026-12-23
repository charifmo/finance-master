<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_dossier.php — LE DOSSIER D'UN BIEN, POUR L'ÉCRAN (v37.229)
 * ----------------------------------------------------------------------------
 *  POST (JSON) + en-tête X-Requested-With, même origine :
 *   {action:"lire",   lieux, sujets, nom, fiche, frais}  le dossier tout prêt (frais : relit d'abord ce que la collecte a rangé)
 *   {action:"lot",    lieux}                             les articles que l'IA n'a pas lus, et la question à lui poser
 *   {action:"notes",  lieux, ids, reponse}               range la réponse de l'IA (lue ici, jamais exécutée)
 *   {action:"analyse", lieux, html}                      garde la note d'analyse (nettoyée par l'écran à l'affichage)
 *  Aucune recherche ici : la collecte (cron) et « Actualiser » s'en chargent.
 * ============================================================================
 */
require_once __DIR__ . '/cfo_veille_serveur.php';
require_once __DIR__ . '/cfo_veille_dossier_lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$sortie = function (array $p, int $code = 200): void { http_response_code($code); echo json_encode($p, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE); exit; };
$refus = fn(string $e, string $m, int $c) => $sortie(['status' => 'error', 'error' => $e, 'message' => $m], $c);

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') $refus('METHODE', 'POST attendu.', 405);
if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === '') $refus('ENTETE_MANQUANT', 'En-tête X-Requested-With absent.', 400);
$origine = $_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
if ($origine !== '' && strcasecmp((string)parse_url($origine, PHP_URL_HOST), (string)preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '')) !== 0) $refus('ORIGINE_ETRANGERE', 'Requête émise depuis un autre site.', 403);
$corps = json_decode((string)file_get_contents('php://input', false, null, 0, 400000), true) ?: [];
$t = cfo_vp_valider($corps); $texte = fn(string $k, int $max) => mb_substr(trim((string)preg_replace('/\s+/u', ' ', is_string($corps[$k] ?? null) ? $corps[$k] : '')), 0, $max);
if (!$t['lieux']) $refus('TERMES_VIDES', 'Aucun lieu exploitable.', 400);
$bien = vc_cle_bien($t['lieux']);
$cfg = cfo_vp_config(true, $bien)['cfg'] ?? null;
if (!is_array($cfg)) $refus('SOURCES_ABSENTES', 'veille_sources.json absent ou illisible.', 503);
$pdo = vc_pdo($raison);
if (!$pdo) $sortie(['status' => 'ok', 'base' => false, 'raison' => (string)$raison]);   // l'écran retombe sur la revue à la demande

try {
    vdo_schema($pdo); $b = ['bien' => $bien] + $t;
    switch ((string)($corps['action'] ?? '')) {
        case 'lire':
            vdo_ouvrir($pdo, $cfg, $t['lieux'], $t['sujets'], $texte('nom', 200), $texte('fiche', 1500));
            $s = $pdo->prepare('SELECT nourri_le FROM veille_dossiers WHERE bien = ?'); $s->execute([$bien]);
            if (!empty($corps['frais']) || time() - (int)$s->fetchColumn() > 1800) vdo_alimenter($pdo, $bien, $t['lieux'], $t['sujets'], $cfg);
            $sortie(['status' => 'ok', 'base' => true] + vdo_lire($pdo, $bien, $t['lieux'], $cfg));
        case 'lot':
            $l = vdo_lot($pdo, $b);
            $sortie(['status' => 'ok', 'base' => true, 'lot' => $l]);
        case 'notes':
            $ids = array_slice(array_values(array_filter(array_map('intval', (array)($corps['ids'] ?? [])))), 0, 50);
            $w = vdo_lire_reponse(mb_substr((string)($corps['reponse'] ?? ''), 0, 200000), count($ids)); $n = $ids ? vdo_ranger($pdo, $bien, $ids, $w) : 0;
            vdo_ia_compter($pdo, time(), $n, $w ? '' : 'réponse sans notes lisibles');
            $sortie(['status' => 'ok', 'base' => true, 'notes' => $n, 'reste' => vdo_reste($pdo, $bien)]);
        case 'analyse':
            $h = is_string($corps['html'] ?? null) ? trim($corps['html']) : '';
            if ($h === '') $refus('NOTE_VIDE', 'Analyse vide.', 400);
            vdo_garder_note($pdo, $bien, $h);
            $sortie(['status' => 'ok', 'base' => true]);
    }
} catch (Throwable $e) { error_log('dossier : ' . $e->getMessage()); $sortie(['status' => 'ok', 'base' => false, 'raison' => mb_substr($e->getMessage(), 0, 200)]); }
$refus('ACTION_INCONNUE', 'Actions : lire, lot, notes, analyse.', 400);
