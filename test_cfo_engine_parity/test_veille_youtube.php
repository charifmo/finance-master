<?php
/**
 * v37.160 — « AMÉLIORE LA RECHERCHE EN AJOUTANT D'AUTRES SOURCES, COMME YOUTUBE ».
 *   YouTube n'était interrogé qu'à travers Bing et DuckDuckGo (« site:youtube.com … »), qui n'en rendent presque rien. Désormais la
 *   recherche de YouTube elle-même, triée par date, pour chaque lieu ; la page de résultats est lue dans « ytInitialData » (titre,
 *   chaîne, description, « il y a 3 jours ») ; chaque vidéo qui nomme le lieu devient un signal local (non vérifié), daté.
 *   Hors ligne : la page de résultats est reconstituée au format de YouTube (lieux fictifs).
 */
require_once __DIR__ . '/../cfo_veille_lib.php';

$ko = 0;
function v($titre, $ok, $detail = '') { global $ko; if (!$ok) $ko++; printf("  %s %-92s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : $detail); }
echo "\n  YOUTUBE DANS LA VEILLE\n  " . str_repeat('─', 92) . "\n";

$cfg = json_decode(file_get_contents(__DIR__ . '/../veille_sources.json'), true);
$lieux = ['Douar Testville', 'دوار تستفيل', 'سيدي إبراهيم'];
$req = cfo_vp_requetes($cfg, $lieux, ['route', 'LGV', 'مشروع']);
$yt = array_values(array_filter($req, fn($r) => ($r['canal'] ?? '') === 'youtube'));
v('A. une recherche YouTube par lieu (le français, l\'arabe et son autre orthographe), triée par date, au format youtube_html',
  count($yt) >= 3 && count($yt) <= 4 && $yt[0]['q'] === '"Douar Testville"' && str_contains($yt[0]['url'], 'youtube.com/results?search_query=') && str_contains($yt[0]['url'], 'sp=CAI%3D')
  && array_reduce($yt, fn($c, $r) => $c && ($r['format'] ?? '') === 'youtube_html' && ($r['domaine'] ?? '') === 'youtube.com', true)
  && (bool)array_filter($yt, fn($r) => $r['q'] === '"سيدي ابراهيم"' || $r['q'] === '"سيدي إبراهيم"'), json_encode(array_map(fn($r) => $r['q'], $yt), JSON_UNESCAPED_UNICODE));
v('  → toujours sous le plafond des requêtes (' . count($req) . ' ≤ ' . CFO_VP_MAX_REQUETES . '), les médias locaux et la presse passent avant', count($req) <= CFO_VP_MAX_REQUETES && ($req[0]['canal'] ?? '') !== 'youtube');

$now = gmmktime(12, 0, 0, 11, 28, 2026);
$d = fn($t) => ($x = cfo_vp_date_relative($t, $now)) === null ? null : gmdate('Y-m-d', $x);
$cas = [['il y a 3 jours', '2026-11-25'], ['Diffusé il y a 2 semaines', '2026-11-14'], ['3 days ago', '2026-11-25'], ['il y a 1 mois', '2026-10-29'], ['il y a 2 ans', '2024-11-28'],
        ['منذ 3 أيام', '2026-11-25'], ['منذ أسبوعين', '2026-11-14'], ['قبل شهر', '2026-10-29'], ['منذ سنتين', '2024-11-28'], ['منذ ٥ أيام', '2026-11-23'], ['bientôt', null]];
$R = array_map(fn($c) => [$c[0], $d($c[0]), $c[1]], $cas);
v('B. les dates relatives de YouTube (« il y a 3 jours », « 3 days ago », « منذ أسبوعين », chiffres arabes) → une date', !array_filter($R, fn($r) => $r[1] !== $r[2]), json_encode(array_values(array_filter($R, fn($r) => $r[1] !== $r[2])), JSON_UNESCAPED_UNICODE));

$vid = fn($id, $titre, $chaine, $quand, $desc) => ['videoRenderer' => ['videoId' => $id, 'title' => ['runs' => [['text' => $titre]]], 'ownerText' => ['runs' => [['text' => $chaine]]],
    'publishedTimeText' => ['simpleText' => $quand], 'detailedMetadataSnippets' => [['snippetText' => ['runs' => [['text' => $desc]]]]]]];
$data = ['contents' => ['twoColumnSearchResultsRenderer' => ['primaryContents' => ['sectionListRenderer' => ['contents' => [['itemSectionRenderer' => ['contents' => [
    $vid('abcDEF12345', 'Nouvelle route à Douar Testville : les travaux commencent', 'Marrakech 7 TV', 'il y a 3 jours', 'Le conseil communal a lancé le projet de route…'),
    ['adSlotRenderer' => ['x' => 1]],
    $vid('zyx98765432', 'مشروع تهيئة بدوار تستفيل', 'كش 24', 'منذ أسبوعين', 'دورة المجلس الجماعي'),
    $vid('qqq11111111', 'Recette du tajine', 'Cuisine', 'il y a 1 jour', 'sans rapport'),
    $vid('www22222222', 'Le "plan" de la commune {Douar Testville} — séance', 'Chaîne "test"', 'il y a 4 mois', 'accolades { } et guillemets " dans le texte'),
]]]]]]]]];
$html = '<html><head><script>var ytInitialData = ' . json_encode($data, JSON_UNESCAPED_UNICODE) . ';</script><script>var autre = {"a":1};</script></head><body></body></html>';
$A = cfo_vp_lire_youtube($html, $yt[0], $cfg, $now);
v('C. la page de résultats lue dans ytInitialData : 4 vidéos (la publicité ignorée), lien watch?v=, chaîne, description, date',
  is_array($A) && count($A) === 4 && $A[0]['url'] === 'https://www.youtube.com/watch?v=abcDEF12345' && $A[0]['source'] === 'YouTube · Marrakech 7 TV' && $A[0]['date'] === '2026-11-25'
  && str_contains($A[0]['extrait'], 'Marrakech 7 TV — Le conseil communal') && $A[0]['portee'] === 'reseau' && $A[3]['titre'] === 'Le "plan" de la commune {Douar Testville} — séance', json_encode($A, JSON_UNESCAPED_UNICODE));
v('  → cfo_vp_lire_reponse reconnaît le format youtube_html', (cfo_vp_lire_reponse($html, $yt[0], $cfg)['mode'] ?? null) === 'moteur');
v('  → une page de consentement / sans données : null (dit « échec », rien d\'inventé)', cfo_vp_lire_youtube('<html><form action="https://consent.youtube.com/save">…</form></html>', $yt[0], $cfg) === null);

$S = cfo_vp_signaux($A, $lieux, $now);
$t = array_map(fn($s) => [$s['titre'], $s['date'], $s['plateforme']], $S);
v('D. les signaux locaux : les vidéos qui nomment le lieu (français et arabe), datées, la plus récente d\'abord ; pas la recette du tajine',
  count($S) === 3 && $S[0]['titre'] === 'Nouvelle route à Douar Testville : les travaux commencent' && $S[0]['date'] === '2026-11-25' && $S[0]['plateforme'] === 'youtube.com'
  && $S[1]['titre'] === 'مشروع تهيئة بدوار تستفيل' && !array_filter($S, fn($s) => str_contains($s['titre'], 'tajine')), json_encode($t, JSON_UNESCAPED_UNICODE));

echo "  " . str_repeat('─', 92) . "\n";
printf("  %s — %d contrôle(s) en échec\n\n", $ko ? '❌ ÉCHEC' : '✅ TOUT PASSE', $ko);
exit($ko ? 1 : 0);
