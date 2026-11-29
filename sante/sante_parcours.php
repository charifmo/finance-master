<?php
/**
 * Santé Master v1.43 — LE PARCOURS GPS D'UNE SÉANCE (rangé à part par le pont) : GET ?id=<id de la séance>
 *   → { ok, points: [[lat, lon, altitude|null, secondes depuis le début], …] }. Réservé au mot de passe du site (ou jeton).
 */
require_once __DIR__ . '/sante_store.php';
require_once __DIR__ . '/sante_hc.php';
require_once __DIR__ . '/sante_pont.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, max-age=3600');
$recu = (string)($_SERVER['HTTP_X_SANTE_TOKEN'] ?? '');
$bon = sante_auth_amont() !== null;
foreach (sante_jetons_valides() as $v) if ($recu !== '' && hash_equals($v, $recu)) $bon = true;
if (!$bon) { http_response_code(403); echo json_encode(['ok' => false, 'erreur' => 'mot de passe du site attendu'], JSON_UNESCAPED_UNICODE); exit; }
$f = sante_parcours_fichier((string)($_GET['id'] ?? ''));
if (!$f || !is_file($f)) { http_response_code(404); echo json_encode(['ok' => false, 'erreur' => 'pas de parcours pour cette séance'], JSON_UNESCAPED_UNICODE); exit; }
echo json_encode(['ok' => true, 'points' => json_decode((string)file_get_contents($f), true) ?: []]);
