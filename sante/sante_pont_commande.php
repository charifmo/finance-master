<?php
/**
 * Santé Master v1.33 — LES DEMANDES AU PONT ANDROID (depuis le PC ou le téléphone).
 *   GET  : { demande, historique, intervalle_min } — lu par le pont toutes les 15 min.
 *   POST {"action":"synchroniser"} | {"action":"historique"} | {"action":"intervalle","minutes":30} — depuis l'appli Santé.
 *   Mêmes autorisations que sync_samsung.php : mot de passe du site (Caddy) ou jeton.
 */
require_once __DIR__ . '/sante_store.php';
require_once __DIR__ . '/sante_hc.php';
require_once __DIR__ . '/sante_pont.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$recu = (string)($_SERVER['HTTP_X_SANTE_TOKEN'] ?? ($_GET['token'] ?? ''));
$bon = sante_auth_amont() !== null;
foreach (sante_jetons_valides() as $v) if ($recu !== '' && hash_equals($v, $recu)) $bon = true;
if (!$bon) { http_response_code(403); echo json_encode(['ok' => false, 'erreur' => 'mot de passe du site ou jeton attendu'], JSON_UNESCAPED_UNICODE); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $c = json_decode((string)file_get_contents('php://input'), true) ?: [];
    [$ok, $r] = sante_pont_commande_appliquer((string)($c['action'] ?? ''), $c['minutes'] ?? null);
    if (!$ok) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => $r], JSON_UNESCAPED_UNICODE); exit; }
    echo json_encode(['ok' => true] + $r, JSON_UNESCAPED_UNICODE); exit;
}
echo json_encode(['ok' => true] + sante_pont_commande_lire(), JSON_UNESCAPED_UNICODE);
