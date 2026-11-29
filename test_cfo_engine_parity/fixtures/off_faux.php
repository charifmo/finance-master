<?php
//  Faux Open Food Facts pour test_sante_aliments.mjs (php -S … off_faux.php) : produits FICTIFS.
header('Content-Type: application/json');
$u = $_SERVER['REQUEST_URI'];
$p = fn($code, $nom, $marque, $n, $pays, $extra = []) => ['code' => $code, 'product_name' => $nom, 'brands' => $marque, 'countries_tags' => $pays, 'nutriments' => $n] + $extra;
if (str_contains($u, '/api/v2/product/6111111111111')) { echo json_encode(['status' => 1, 'product' => $p('6111111111111', 'Lben entier', 'Laiterie Test', ['energy-kcal_100g' => 62, 'proteins_100g' => 3.1, 'carbohydrates_100g' => 4.6, 'fat_100g' => 3.4], ['en:morocco'], ['serving_quantity' => 250])]); exit; }
//  moteur rapide (search-a-licious) : « oreo » seulement ; le reste → 503 (la recherche classique prend le relais)
if (str_contains($u, '/search?')) {
    if (!str_contains($u, 'q=oreo')) { http_response_code(503); echo '{}'; exit; }
    echo json_encode(['count' => 1, 'hits' => [$p('7622210449283', 'Oreo Original', 'Oreo', ['energy-kcal_100g' => 474, 'proteins_100g' => 5, 'carbohydrates_100g' => 68, 'fat_100g' => 20, 'sugars_100g' => 38], ['en:france', 'en:morocco'], ['serving_quantity' => 11])]]); exit;
}
if (str_contains($u, '/cgi/search.pl')) {
    echo json_encode(['count' => 4, 'products' => [
        $p('3000000000001', 'Fromage frais', 'Marque France', ['energy-kcal_100g' => 110, 'proteins_100g' => 7, 'carbohydrates_100g' => 4, 'fat_100g' => 7], ['en:france']),
        $p('6111111111112', 'Jben frais', 'Fromagerie Test', ['energy-kcal_100g' => 190, 'proteins_100g' => 13, 'carbohydrates_100g' => 3, 'fat_100g' => 14], ['en:morocco'], ['serving_quantity' => 50]),
        $p('6111111111113', 'Jben sans valeurs', 'X', [], ['en:morocco']),
        $p('6111111111114', 'Fromage en kJ', 'Marque kJ', ['energy_100g' => 1255, 'proteins_100g' => 20, 'carbohydrates_100g' => 1, 'fat_100g' => 24], ['en:spain']),
    ]]); exit;
}
http_response_code(404); echo '{}';
