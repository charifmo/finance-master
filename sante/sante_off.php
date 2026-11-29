<?php
/**
 * Santé Master v1.35-1.36 — RECHERCHE DANS OPEN FOOD FACTS (des millions de produits, avec les marques, dont le Maroc).
 *   GET ?q=jben            → les produits trouvés, valeurs pour 100 g (ceux vendus au Maroc en tête)
 *   GET ?code=6111…        → un produit par son code-barres
 * Seul le texte cherché (ou le code-barres) part vers Open Food Facts, avec un nom d'appli générique : rien de personnel.
 * Réponses gardées 7 jours à côté des données (cache), pour aller vite et ménager le service.
 * Réservé à une requête authentifiée (mot de passe du site, Caddy) ou au jeton.
 */
require_once __DIR__ . '/sante_store.php';
require_once __DIR__ . '/sante_hc.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$recu = (string)($_SERVER['HTTP_X_SANTE_TOKEN'] ?? '');
$bon = sante_auth_amont() !== null;
foreach (sante_jetons_valides() as $v) if ($recu !== '' && hash_equals($v, $recu)) $bon = true;
if (!$bon) { http_response_code(403); echo json_encode(['ok' => false, 'erreur' => 'mot de passe du site attendu'], JSON_UNESCAPED_UNICODE); exit; }

const SANTE_OFF_CHAMPS = 'code,product_name,product_name_fr,generic_name_fr,brands,quantity,serving_size,serving_quantity,countries_tags,nutriments,categories_tags';

/** Un produit Open Food Facts → un aliment de l'appli (valeurs pour 100 g), ou null s'il manque les calories. */
function sante_off_aliment(array $p): ?array {
    $n = (array)($p['nutriments'] ?? []);
    $num = fn($k) => isset($n[$k]) && is_numeric($n[$k]) ? (float)$n[$k] : null;
    $kcal = $num('energy-kcal_100g') ?? (($kj = $num('energy_100g')) !== null ? $kj / 4.184 : null);
    if ($kcal === null || $kcal < 0 || $kcal > 950) return null;
    $nom = trim((string)($p['product_name_fr'] ?? '') ?: (string)($p['product_name'] ?? '') ?: (string)($p['generic_name_fr'] ?? ''));
    if ($nom === '') return null;
    $marque = trim(explode(',', (string)($p['brands'] ?? ''))[0]);
    $prot = $num('proteins_100g') ?? 0; $glu = $num('carbohydrates_100g') ?? 0; $lip = $num('fat_100g') ?? 0; $fib = $num('fiber_100g') ?? 0;
    //  catégorie du séquençage : la plus forte part d'énergie (fibres si très peu calorique et riche en fibres)
    $cat = $kcal < 60 && $fib >= 1.5 ? 'fibres' : (($prot * 4 >= $glu * 4 && $prot * 4 >= $lip * 9) ? 'proteines' : ($lip * 9 > $glu * 4 ? 'lipides' : 'glucides'));
    $cats = implode(' ', (array)($p['categories_tags'] ?? []));
    if (preg_match('/beverages|boissons/', $cats) && $kcal < 80) $cat = $kcal < 5 ? 'boisson' : 'glucides';
    $sucres = $num('sugars_100g') ?? 0;
    $portion = isset($p['serving_quantity']) && is_numeric($p['serving_quantity']) && $p['serving_quantity'] > 0 && $p['serving_quantity'] <= 2000 ? round((float)$p['serving_quantity'], 1) : null;
    return [
        'nom' => mb_substr($nom . ($marque !== '' && mb_stripos($nom, $marque) === false ? ' — ' . $marque : ''), 0, 80),
        'marque' => mb_substr($marque, 0, 40), 'code' => preg_replace('/\D/', '', (string)($p['code'] ?? '')),
        'kcal' => round($kcal), 'prot' => round($prot, 1), 'glu' => round($glu, 1), 'lip' => round($lip, 1), 'fib' => round($fib, 1),
        'categorie' => $cat, 'raffine' => $sucres >= 15 || preg_match('/sodas|biscuits|confectioneries|sweet-snacks/', $cats) === 1,
        'portions' => $portion ? ['portion' => $portion] : new stdClass(), 'quantite' => mb_substr((string)($p['quantity'] ?? ''), 0, 30),
        'maroc' => in_array('en:morocco', (array)($p['countries_tags'] ?? []), true),
    ];
}

/** → [réponse JSON ou null, message d'erreur]. curl si présent (plus robuste), sinon file_get_contents. Cache 7 jours. */
function sante_off_get(string $url, int $delai = 20): array {
    $dossier = dirname(sante_fichier()) . '/backups/off_cache';
    $f = $dossier . '/' . sha1($url) . '.json';
    if (is_file($f) && filemtime($f) > time() - 7 * 86400 && ($c = json_decode((string)file_get_contents($f), true))) return [$c, ''];
    $ua = 'SanteMaster/1.36 (appli personnelle de suivi nutritionnel)';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $delai, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_FOLLOWLOCATION => true, CURLOPT_USERAGENT => $ua, CURLOPT_HTTPHEADER => ['Accept: application/json'], CURLOPT_ENCODING => '']);
        $t = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
        if ($t === false || $code >= 400) return [null, $err !== '' ? $err : 'réponse HTTP ' . $code];
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => $delai, 'ignore_errors' => true, 'header' => "User-Agent: $ua\r\nAccept: application/json\r\n"]]);
        $t = @file_get_contents($url, false, $ctx);
        if ($t === false) return [null, ini_get('allow_url_fopen') ? 'connexion impossible' : 'allow_url_fopen désactivé et curl absent'];
    }
    $j = json_decode((string)$t, true);
    if (!is_array($j)) return [null, 'réponse illisible'];
    if (!is_dir($dossier)) @mkdir($dossier, 0775, true);
    @file_put_contents($f, $t);
    return [$j, ''];
}

$base = rtrim(getenv('SANTE_OFF_URL') ?: 'https://world.openfoodfacts.org', '/');
$code = preg_replace('/\D/', '', (string)($_GET['code'] ?? ''));
if ($code !== '') {
    if (strlen($code) < 6 || strlen($code) > 14) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => 'code-barres : 6 à 14 chiffres']); exit; }
    [$j, $e] = sante_off_get($base . '/api/v2/product/' . $code . '.json?fields=' . SANTE_OFF_CHAMPS);
    if ($j === null) { http_response_code(502); echo json_encode(['ok' => false, 'erreur' => 'Open Food Facts injoignable depuis le serveur (' . $e . ')'], JSON_UNESCAPED_UNICODE); exit; }
    $a = is_array($j['product'] ?? null) ? sante_off_aliment($j['product']) : null;
    echo json_encode(['ok' => true, 'produits' => $a ? [$a] : []], JSON_UNESCAPED_UNICODE); exit;
}
$q = trim(mb_substr((string)($_GET['q'] ?? ''), 0, 80));
if (mb_strlen($q) < 2) { http_response_code(400); echo json_encode(['ok' => false, 'erreur' => 'au moins 2 lettres']); exit; }
$page = max(1, min(10, (int)($_GET['page'] ?? 1)));
//  1) le moteur rapide d'Open Food Facts (search-a-licious) ; 2) sinon la recherche classique (souvent lente)
$produits = null; $total = 0; $erreurs = [];
$rapide = rtrim(getenv('SANTE_OFF_SEARCH_URL') ?: 'https://search.openfoodfacts.org', '/');
[$j, $e] = sante_off_get($rapide . '/search?' . http_build_query(['q' => $q, 'page_size' => 40, 'page' => $page, 'fields' => SANTE_OFF_CHAMPS, 'langs' => 'fr,en']), 12);
if ($j !== null && is_array($j['hits'] ?? null)) { $produits = $j['hits']; $total = (int)($j['count'] ?? count($produits)); } else $erreurs[] = 'moteur rapide : ' . ($e ?: 'format inattendu');
if (!$produits) {
    [$j, $e] = sante_off_get($base . '/cgi/search.pl?' . http_build_query(['search_terms' => $q, 'search_simple' => 1, 'action' => 'process', 'json' => 1, 'page_size' => 40, 'page' => $page, 'fields' => SANTE_OFF_CHAMPS, 'lc' => 'fr']), 25);
    if ($j !== null) { $produits = (array)($j['products'] ?? []); $total = (int)($j['count'] ?? count($produits)); } else $erreurs[] = 'recherche classique : ' . $e;
}
if ($produits === null) { http_response_code(502); echo json_encode(['ok' => false, 'erreur' => 'Open Food Facts injoignable depuis le serveur (' . implode(' ; ', $erreurs) . ')'], JSON_UNESCAPED_UNICODE); exit; }
$j = ['products' => $produits, 'count' => $total];
$out = []; $vus = [];
foreach ((array)($j['products'] ?? []) as $p) {
    if (!is_array($p) || !($a = sante_off_aliment($p))) continue;
    $cle = mb_strtolower($a['nom']);
    if (isset($vus[$cle])) continue;
    $vus[$cle] = true; $out[] = $a;
}
usort($out, fn($x, $y) => ($y['maroc'] <=> $x['maroc']));
echo json_encode(['ok' => true, 'total' => (int)($j['count'] ?? count($out)), 'page' => $page, 'produits' => $out], JSON_UNESCAPED_UNICODE);
