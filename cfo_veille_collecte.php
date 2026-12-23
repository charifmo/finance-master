<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_collecte.php — LA COLLECTE CONTINUE (cron, ligne de commande) — v37.134 (v37.177)
 * ----------------------------------------------------------------------------
 *  php cfo_veille_collecte.php            planifie les requêtes du jour, puis collecte un lot
 *  php cfo_veille_collecte.php collecter [n]   un lot de n requêtes (8 par défaut)
 *  php cfo_veille_collecte.php etat            l'état : tâches du jour, corpus, domaines proposés, budget Brave
 *  php cfo_veille_collecte.php chercher <mots…> le corpus contient-il cet article ? (tous les mots exigés)
 *  php cfo_veille_collecte.php propositions    v37.142 : les sources proposées (score, raisons), jamais activées d'office
 *  php cfo_veille_collecte.php sonde [mots…]    v37.174 : chaque moteur et portail interrogé une fois DEPUIS LE SERVEUR — qui répond, qui bloque
 *  php cfo_veille_collecte.php journaux [lieu]  v37.226 : chaque journal interrogé DANS LE TEXTE de ses articles, depuis le serveur — qui répond,
 *                                              combien d'articles nomment la commune, et la phrase qui la nomme
 *  php cfo_veille_collecte.php dossier [lieu]   v37.229 : remplit le dossier du bien d'un coup (archives des journaux, lecture par l'IA) et l'affiche ;
 *                                              le cron fait la même chose petit à petit
 *
 *  Cron (toutes les 10 minutes, jamais deux à la fois) :
 *    *\/10 * * * * flock -n /tmp/fm-veille.lock php /var/www/finance/cfo_veille_collecte.php >> /var/log/fm-veille.log 2>&1
 *
 *  Installation automatique : sudo bash install_veille.sh [--brave CLE] [--max 1000]
 *  Option Brave Search (API officielle) — dans db_config.php (non versionné) :
 *    'brave_api_key' => '…', 'brave_max_appels_mois' => 1000
 *  ou dans /etc/fm-veille.env (écrit par install_veille.sh) : BRAVE_API_KEY=…, BRAVE_MAX_APPELS_MOIS=…
 * ============================================================================
 */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit("ligne de commande seulement\n"); }
require_once __DIR__ . '/cfo_veille_serveur.php';
require_once __DIR__ . '/cfo_veille_collecte_lib.php';
require_once __DIR__ . '/cfo_veille_dossier_lib.php';   // v37.229 : le dossier permanent

$conf = cfo_vp_config();
$cfg = $conf['cfg'] ?? null;
if (!is_array($cfg)) { fwrite(STDERR, "veille_sources.json absent ou illisible\n"); exit(1); }
$raison = null;
$pdo = vc_pdo($raison);
if (!$pdo) { fwrite(STDERR, "base indisponible : $raison\n"); exit(1); }
vc_schema($pdo);
vc_domaines_nettoyer($pdo, $cfg);   // v37.135 : plus de variantes de sources connues dans les propositions

$brave = cfo_vp_brave_config();   // v37.137 : db_config.php, l'environnement ou /etc/fm-veille.env — la même lecture que la revue

$cmd = $argv[1] ?? 'tout';
$horo = gmdate('Y-m-d H:i:s');
if ($cmd === 'etat') {
    $e = vc_etat($pdo);
    //  v37.174 : la clé est-elle lue (sans jamais l'afficher), le plafond, la part du jour de la collecte
    $e['brave'] = $brave ? ['cle_lue' => true, 'plafond_mois' => $brave['max_mois'], 'part_collecte_jour' => vc_quota_jour_brave_reste($pdo, (int)$brave['max_mois']), 'appels_restants_mois' => max(0, (int)$brave['max_mois'] - vc_brave_utilises($pdo)), 'requetes_par_seconde' => $brave['qps'],
                            'utilisable_aujourd_hui' => vc_brave_disponible($pdo, $brave)]
                         : ['cle_lue' => false, 'aide' => 'BRAVE_API_KEY absente ou illisible pour cet utilisateur (db_config.php ou /etc/fm-veille.env, groupe du serveur web, droits 640)'];
    //  v37.177 — la collecte arrêtée se voit : aucune tâche terminée depuis plus de 30 min alors que la file attend → les vérifications à faire
    $dp = $pdo->query("SELECT MAX(fin) FROM veille_jobs WHERE statut NOT IN ('attente', 'encours')")->fetchColumn();
    if (($e['attente_total'] ?? 0) > 0 && (!$dp || time() - (int)$dp > 1800))
        $e['alerte_cron'] = 'aucune tâche terminée depuis ' . ($dp ? round((time() - (int)$dp) / 3600, 1) . ' h' : 'toujours') . ' — lancer un passage à la main : '
            . 'sudo -u www-data php ' . __FILE__ . ' ; vérifier le cron : sudo crontab -l -u www-data ; un passage bloqué : ps aux | grep cfo_veille_collecte ; le journal : tail /var/log/fm-veille.log';
    echo json_encode($e, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), "\n"; exit(0);
}
//  v37.174 — « sonde » : CHAQUE moteur et portail interrogé une fois, depuis le serveur, avec des mots neutres. Ce qui répond, ce qui
//  bloque (page de consentement, captcha), combien de résultats sont lus. Brave : 1 appel, compté dans le plafond.
if ($cmd === 'sonde') {
    $q = trim(implode(' ', array_slice($argv, 2))) ?: 'terrain Marrakech';
    $u = rawurlencode($q);
    $essais = [
        ['Google Actualités (RSS)', 'https://news.google.com/rss/search?q=' . $u . '&hl=fr&gl=MA&ceid=MA:fr', 'moteur', ''],
        ['Bing Actualités (RSS)', 'https://www.bing.com/news/search?q=' . $u . '&format=rss&cc=MA', 'moteur', ''],
        //  v37.175 : Bing web SANS pays (avec « cc=MA » : 0 résultat) ; DuckDuckGo 3 fois d'affilée, à la file (1,5 s d'écart) comme dans la revue
        ['Bing web (RSS, utilisé)', 'https://www.bing.com/search?q=' . $u . '&format=rss', 'moteur', ''],
        ['Bing web (site:mubawab.ma)', 'https://www.bing.com/search?q=' . rawurlencode('site:mubawab.ma ' . $q) . '&format=rss', 'moteur', ''],
        ['DuckDuckGo 1/4 (à la file)', 'https://html.duckduckgo.com/html/?q=' . $u, 'moteur', 'html_ddg'],
        ['DuckDuckGo 2/4 (à la file)', 'https://html.duckduckgo.com/html/?q=' . rawurlencode($q . ' prix'), 'moteur', 'html_ddg'],
        //  v37.178 : la 3e SANS « site: », la 4e avec — la sonde dira si DuckDuckGo bloque au 3e appel ou à cause de « site: »
        ['DuckDuckGo 3/4 (sans site:)', 'https://html.duckduckgo.com/html/?q=' . rawurlencode($q . ' titre foncier'), 'moteur', 'html_ddg'],
        ['DuckDuckGo 4/4 (site:, plus envoyé)', 'https://html.duckduckgo.com/html/?q=' . rawurlencode('site:avito.ma ' . $q), 'moteur', 'html_ddg'],
        ['YouTube', 'https://www.youtube.com/results?search_query=' . $u . '&hl=fr&gl=MA', 'moteur', 'youtube_html'],
        ['Avito (terrains Marrakech)', 'https://www.avito.ma/fr/marrakech/terrains_et_fermes-%C3%A0_vendre', 'page', ''],
        ['Marocannonces', 'https://www.marocannonces.com/', 'page', ''],
        ['Sarouty', 'https://www.sarouty.ma/', 'page', ''],
        ['Yakeey', 'https://www.yakeey.com/fr-ma/', 'page', ''],
        ['Agenz', 'https://agenz.ma/', 'page', ''],
        ['Reddit (RSS)', 'https://www.reddit.com/search.rss?q=' . $u, 'moteur', ''],
        ['Reddit (old, RSS)', 'https://old.reddit.com/search.rss?q=' . $u, 'moteur', ''],
        ['Yabiladi', 'https://www.yabiladi.com/', 'page', ''],
    ];
    if ($brave) {
        if (vc_reserver_brave($pdo, 1, (int)$brave['max_mois'])) $essais[] = ['Brave Search (API, 1 appel)', cfo_vp_url(cfo_vp_moteur_brave()['gabarit'], $q), 'moteur', 'brave_json'];
        else echo "Brave Search : plafond du mois atteint (" . vc_brave_utilises($pdo) . '/' . $brave['max_mois'] . ")\n";
    } else echo "Brave Search : aucune clé lue (BRAVE_API_KEY)\n";
    $reqs = array_map(fn($e) => ['type' => $e[2], 'url' => $e[1], 'format' => $e[3], 'nom' => $e[0], 'q' => $q, 'langue' => 'fr', 'specifique' => true], $essais);
    //  v37.179 — chaque liste de portail de veille_sources.json (Mubawab, Agenz, Marocannonces…), lue comme le fait la collecte
    foreach ($cfg['portails'] ?? [] as $pt) if (!empty($pt['url']) && ($pt['actif'] ?? true) !== false)
        $reqs[] = ['type' => 'page', 'url' => (string)$pt['url'], 'format' => 'portail', 'nom' => mb_substr((string)($pt['nom'] ?? $pt['domaine']), 0, 26) . ' (liste)', 'q' => $q, 'langue' => 'fr',
                   'specifique' => false, 'portail' => (string)($pt['id'] ?? ''), 'domaine' => (string)($pt['domaine'] ?? '')];
    $reps = cfo_vp_telecharger($reqs, 15, 40);
    foreach ($reqs as $i => $r) {
        $x = $reps[$i] ?? ['http' => 0, 'corps' => '', 'erreur' => '?'];
        $c = (string)$x['corps'];
        $titre = preg_match('#<title[^>]*>(.*?)</title>#is', $c, $m) ? mb_substr(trim(html_entity_decode(strip_tags($m[1]), ENT_QUOTES, 'UTF-8')), 0, 70) : '';
        $signes = [];
        if (preg_match('/captcha|unusual traffic|are you a robot|anomaly|challenge-form|cf-chl|verify you are human/i', $c)) $signes[] = 'CAPTCHA/anti-robot';
        if (preg_match('/consent|cookie(s)? (policy|preferences)|before you continue/i', $c)) $signes[] = 'consentement';
        if (str_contains($c, '__NEXT_DATA__')) $signes[] = 'JSON __NEXT_DATA__';
        if (stripos($c, 'application/ld+json') !== false) $signes[] = 'JSON-LD';
        $prix = preg_match_all('/\d[\d\s.\x{202F}\x{00A0}]{2,}\s?(?:DH|MAD|Dhs)\b/iu', $c);
        $lu = ($x['http'] >= 200 && $x['http'] < 300) ? cfo_vp_bilan($r, $x, $cfg) : null;
        printf("%-32s HTTP %3d · %7d o · %s%s%s%s\n", $r['nom'], (int)$x['http'], strlen($c),
            $lu ? ($lu['statut'] . (isset($lu['n']) ? ' (' . $lu['n'] . ' résultats lus)' : '') . ((string)($lu['erreur'] ?? '') !== '' ? ' — ' . $lu['erreur'] : '')) : ('échec : ' . ($x['erreur'] ?: 'HTTP ' . $x['http'])),
            $prix ? " · $prix prix en DH" : '', $signes ? ' · ' . implode(', ', $signes) : '', $titre !== '' ? " · « $titre »" : '');
        //  v37.175 : ce qui a été lu (3 premiers), ou — page HTML sans rien de lu — ses liens les plus fréquents (pour écrire son lecteur)
        if ($lu && !empty($lu['articles']) && ($r['format'] === 'portail' || $r['type'] === 'page'))
        {
            foreach (array_slice($lu['articles'], 0, 3) as $a) echo '      · ' . mb_substr($a['titre'], 0, 60) . ' — ' . mb_substr((string)$a['extrait'], 0, 90) . "\n";
            //  v37.179 — une liste lue dont les cartes ne disent presque rien (Agenz) : le HTML de la 1re carte, pour écrire son lecteur
            $pauvres = count(array_filter($lu['articles'], fn($a) => mb_strlen(trim((string)$a['extrait'], " ·")) < 25));
            if ($r['format'] === 'portail' && $pauvres * 2 >= count($lu['articles'])) {
                $chem = (string)parse_url($lu['articles'][0]['url'], PHP_URL_PATH);
                $pos = $chem !== '' ? strpos($c, $chem) : false;
                if ($pos !== false) {
                    $morceau = substr($c, max(0, $pos - 400), 2600);
                    $morceau = (string)preg_replace(['#<(script|style|svg)\b.*?</\1>#is', '#\s(?:class|style|srcset|sizes|loading|decoding|width|height|data-astro-[a-z-]+)="[^"]*"#i', '/\s+/'], ['', '', ' '], $morceau);
                    echo '      carte (HTML) : ' . mb_substr($morceau, 0, 1500) . "\n";
                }
            }
        }
        elseif ($lu && empty($lu['articles']) && $r['type'] === 'page' && strlen($c) > 2000) {
            $ch = cfo_vp_chemins_frequents($c, $r['url']);
            if ($ch) echo '      liens : ' . implode(' · ', array_map(fn($k, $n) => "$k ×$n", array_keys($ch), $ch)) . "\n";
        }
    }
    //  v37.177 — LES LISTES DE TERRAINS DES AUTRES PORTAILS, cherchées depuis le serveur : sur leur page d'accueil, les liens « terrain »
    //  (Marrakech en tête), plus quelques adresses probables ; chacune lue comme une liste d'annonces (motif deviné). Ce qui marche
    //  est donné prêt à copier dans veille_sources.json › portails.
    //  v37.178 — sur 3 niveaux : accueil → liste « terrain » → sa déclinaison « Marrakech » ; un site sans lien « terrain » à l'accueil
    //  (Marocannonces) passe par sa rubrique « immobilier ». Une liste lue sans annonce montre ce que la page contient (données, liens à n°).
    $essayes = []; $parDom = array_diff_key(['sarouty.ma' => [], 'agenz.ma' => [], 'marocannonces.com' => []], array_flip(array_column($cfg['portails'] ?? [], 'domaine')));
    $pages = [];   // [domaine, url, corps] des pages déjà lues, d'où tirer les liens du niveau suivant
    foreach ($reqs as $i => $r) {
        $d = (string)preg_replace('/^www\./', '', (string)parse_url($r['url'], PHP_URL_HOST));
        if (isset($parDom[$d]) && ($reps[$i]['http'] ?? 0) === 200) $pages[] = [$d, $r['url'], (string)$reps[$i]['corps']];
    }
    $suivants = array_intersect_key(['sarouty.ma' => ['https://www.sarouty.ma/acheter/marrakech/terrains-a-vendre'], 'agenz.ma' => [], 'marocannonces.com' => []], $parDom);
    if ($parDom) echo "\nListes de terrains des autres portails (liens « terrain » de leur page d'accueil, puis « Marrakech », lus comme liste d'annonces) :\n";
    for ($niveau = 1; $parDom && $niveau <= 3; $niveau++) {
        foreach ($pages as [$d, $u, $c]) {
            $l = cfo_vp_liens_terrains($c, $u, 3);
            if (!$l && $niveau === 1) $l = cfo_vp_liens_terrains($c, $u, 3, 'immobili|عقار');
            $suivants[$d] = array_merge($suivants[$d] ?? [], $l);
        }
        $reqs2 = [];
        foreach ($suivants as $d => $l) {
            $l = array_values(array_filter(array_unique($l), fn($x) => !isset($essayes[rtrim($x, '/')])));
            usort($l, fn($a, $b) => (int)str_contains(mb_strtolower($b), 'marrakech') <=> (int)str_contains(mb_strtolower($a), 'marrakech'));
            foreach (array_slice($l, 0, 3) as $u) { $essayes[rtrim($u, '/')] = true;
                $reqs2[] = ['type' => 'page', 'url' => $u, 'format' => 'portail', 'nom' => $d, 'q' => $q, 'langue' => 'fr', 'specifique' => false, 'domaine' => $d, 'portail' => 'auto:' . $d]; }
        }
        $suivants = []; $pages = [];
        if (!$reqs2) break;
        $reps2 = cfo_vp_telecharger($reqs2, 15, 40);
        foreach ($reqs2 as $i => $r) {
            $x = $reps2[$i] ?? ['http' => 0, 'corps' => '', 'erreur' => '?']; $c = (string)$x['corps'];
            $ok = $x['http'] >= 200 && $x['http'] < 300;
            if ($ok) $pages[] = [$r['nom'], $r['url'], $c];
            $arts = $ok ? (cfo_vp_lire_portail($c, $r, $cfg) ?? []) : [];
            $motif = $arts ? cfo_vp_motif_auto($c, $r['url']) : null;
            $vill = count(array_filter($arts, fn($a) => preg_match('/marrakech|مراكش/iu', $a['titre'] . ' ' . $a['extrait'] . ' ' . $a['url'])));
            printf("  %-18s HTTP %3d · %3d annonce(s)%s · niv. %d · %s\n", $r['nom'], (int)$x['http'], count($arts), $arts ? " dont $vill à Marrakech" : '', $niveau, $r['url']);
            foreach (array_slice($arts, 0, 3) as $a) echo '      · ' . mb_substr($a['titre'], 0, 70) . ' — ' . mb_substr((string)$a['extrait'], 0, 90) . ' · ' . mb_substr($a['url'], 0, 90) . "\n";
            if (count($arts) >= 3) echo '      à retenir : ' . json_encode(['id' => explode('.', $r['nom'])[0], 'domaine' => $r['nom'], 'url' => $r['url'], 'motif' => $motif ?? 'auto'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
            elseif ($ok && strlen($c) > 2000) {
                //  ce que contient la page : données Next.js, JSON-LD, prix, et les adresses à numéro (liens ou scripts) — pour écrire son lecteur
                $sig = [];
                if (str_contains($c, '__NEXT_DATA__')) $sig[] = '__NEXT_DATA__';
                if ($nf = substr_count($c, 'self.__next_f.push')) $sig[] = "__next_f ×$nf";
                if (preg_match_all('/"@type"\s*:\s*"([A-Za-z]+)"/', $c, $ty)) $sig[] = 'JSON-LD : ' . implode(',', array_slice(array_unique($ty[1]), 0, 5));
                $sig[] = preg_match_all('/\d[\d\s.\x{202F}\x{00A0}]{2,}\s?(?:DH|MAD|Dhs)\b/iu', $c) . ' prix en DH';
                $sig[] = substr_count($c, '"price"') . ' « "price" »';
                echo '      contenu : ' . implode(' · ', $sig) . "\n";
                $h = preg_quote((string)preg_replace('/^www\./', '', (string)parse_url($r['url'], PHP_URL_HOST)), '#');
                preg_match_all('#(?:https?:)?(?://(?:www\.)?' . $h . ')?(/[A-Za-z0-9\-_/%.]*?\d{5,}[A-Za-z0-9\-_/%.]*)#', str_replace('\/', '/', $c), $nu);
                $ex = array_slice(array_values(array_unique(array_filter($nu[1], fn($x) => !preg_match('#\.(?:js|css|png|jpe?g|webp|svg|woff2?)$|/_next/|/static/#i', $x)))), 0, 4);
                if ($ex) echo '      adresses à n° : ' . implode(' · ', array_map(fn($x) => mb_substr($x, 0, 80), $ex)) . "\n";
                if ($ch = cfo_vp_chemins_frequents($c, $r['url'])) echo '      liens : ' . implode(' · ', array_map(fn($k, $n) => "$k ×$n", array_keys($ch), $ch)) . "\n";
            }
        }
    }
    exit(0);
}
//  v37.226 — « journaux » : la recherche dans le texte des articles et la page de recherche de chaque journal, une fois, depuis le serveur
if ($cmd === 'journaux') {
    $lieu = trim(implode(' ', array_slice($argv, 2)));
    //  un bout du nom suffit (« Ouahat ») : tous les noms du bien, en arabe aussi, sont repris
    $biens = array_map(fn($x) => json_decode((string)$x, true) ?: [], $pdo->query('SELECT lieux FROM veille_biens ORDER BY vu_le DESC')->fetchAll(PDO::FETCH_COLUMN));
    $lieux = array_values(array_filter($biens, fn($b) => $lieu === '' || array_filter($b, fn($x) => mb_stripos((string)$x, $lieu) !== false)))[0] ?? [$lieu !== '' ? $lieu : 'Ouahat Sidi Brahim', ...($lieu === '' ? ['واحة سيدي ابراهيم'] : [])];
    echo 'Lieux cherchés : ' . implode(' · ', $lieux) . "\n";
    $reqs = array_values(array_filter(cfo_vp_requetes($cfg, $lieux, []), fn($r) => in_array($r['canal'], ['api', 'recherche'], true) || ($r['canal'] === 'moteur' && !empty($r['domaine']))));
    //  un journal sans page de recherche réglée : sa page ordinaire est essayée aussi (celle qui sert quand le texte est fermé)
    foreach ($reqs as $r) if ($r['canal'] === 'api' && !array_filter($reqs, fn($x) => $x['url'] === $r['secours']))
        $reqs[] = ['format' => '', 'canal' => 'recherche', 'url' => $r['secours'], 'libelle' => 'recherche du site', 'q' => (string)($lieux[0] ?? '')] + $r;
    $reps = cfo_vp_telecharger($reqs, 15, 40); $arts = []; $par = [];
    foreach ($reqs as $i => $r) {
        $x = $reps[$i] ?? ['http' => 0, 'corps' => '', 'erreur' => '?']; $b = cfo_vp_bilan($r, $x, $cfg);
        $nom = count(array_filter($b['articles'], fn($a) => cfo_vp_nomme($a['titre'] . ' ' . $a['extrait'], $lieux)));
        $par[$r['domaine']][] = sprintf('   %-44s HTTP %3d · %s', cfo_vp_nom_canal($r) . ($r['langue'] === 'fr' && $r['canal'] !== 'moteur' ? ' (fr)' : ''), (int)$x['http'],
            in_array($b['statut'], ['ok', 'vide'], true) ? count($b['articles']) . ' article(s), ' . $nom . ' nomment le lieu' : ($b['statut'] === 'ferme' ? '' : $b['statut'] . ' — ') . ($b['erreur'] ?? ''));
        foreach ($b['articles'] as $a) $arts[] = $a;
    }
    foreach ($par as $d => $l) echo $d . "\n" . implode("\n", $l) . "\n";
    $aOuvrir = cfo_vp_a_lire($arts, $lieux, $cfg, 20);
    $lus = cfo_vp_ouvrir_articles($aOuvrir, $cfg, 12, 20); vc_ranger_textes($pdo, $lus);
    $arts = cfo_vp_appliquer_corps($arts, array_filter($lus, fn($l) => $l['statut'] === 'ok'), $lieux);
    echo "\nArticles ouverts : " . count($aOuvrir) . ' · lus : ' . count(array_filter($lus, fn($l) => $l['statut'] === 'ok')) . ' · refusés ou illisibles : ' . count(array_filter($lus, fn($l) => $l['statut'] !== 'ok')) . "\n";
    $arts = array_values(array_filter(cfo_vp_fusionner_doublons($arts, $lieux), fn($a) => cfo_vp_nomme($a['titre'] . ' ' . $a['extrait'], $lieux)));
    usort($arts, fn($a, $b) => ($b['ts'] ?? 0) <=> ($a['ts'] ?? 0));
    echo 'Articles qui nomment le lieu : ' . count($arts) . "\n";
    //  v37.229 : ce que l'appli met en tête (les projets avant les coupures et les faits divers), puis la liste par date
    echo "\nEn tête dans l'appli (avant la note de l'IA) :\n";
    foreach (array_slice(cfo_vp_selection($arts, $lieux, [], $cfg), 0, 15) as $i => $a) echo sprintf('%3d. ', $i + 1) . ($a['date'] ?? 'sans date') . ' · ' . $a['source'] . ' · « ' . $a['titre'] . " »\n";
    echo "\nLes plus récents :\n";
    foreach (array_slice($arts, 0, 25) as $a) echo ' · ' . ($a['date'] ?? 'sans date') . ' · ' . $a['source'] . ' · « ' . $a['titre'] . " »\n      " . mb_substr((string)$a['extrait'], 0, 220) . "\n";
    exit(0);
}
//  v37.229 — « dossier » : tout ce que le cron ferait en quelques heures, à la suite et à l'écran. Sans danger à relancer : rien n'est lu deux fois.
if ($cmd === 'dossier') {
    vdo_schema($pdo);
    $lieu = trim(implode(' ', array_slice($argv, 2))); $fin = time() + 480;
    $b = array_values(array_filter(vdo_biens($pdo), fn($b) => $lieu === '' || array_filter($b['lieux'], fn($x) => mb_stripos((string)$x, $lieu) !== false)))[0] ?? null;
    if (!$b) { fwrite(STDERR, "Aucun bien suivi" . ($lieu !== '' ? " pour « $lieu »" : '') . " : ouvrez d'abord son Intelligence marché dans l'appli, puis relancez.\n"); exit(1); }
    vc_memoriser($pdo, $b['bien'], $b['lieux'], $b['sujets'], vdo_requetes_bien($cfg, $b['lieux'], $b['sujets']));
    echo 'Dossier : ' . implode(' · ', $b['lieux']) . "\n\n1. Les archives des journaux\n"; $dit = [];
    while (time() < $fin - 240) {
        $a = vdo_archives($pdo, $cfg, ['bien' => $b['bien'], 'max' => 8]);
        foreach ($a['journaux'] as $nom => $t) if (!str_starts_with($t, 'page ') && ($dit[$nom] ?? '') !== $t) { $dit[$nom] = $t; echo sprintf("   %-26s %s\n", $nom, $t); }
        if (!$a['journaux']) break;
    }
    if (!$dit) echo "   déjà remontées\n"; elseif ($a['reste'] > 0) echo "   {$a['reste']} recherche(s) à finir : la suite se fait toute seule\n";
    $o = vc_ouvrir_articles($pdo, $cfg, 20); $n = vdo_alimenter($pdo, $b['bien'], $b['lieux'], $b['sujets'], $cfg);
    echo "\n2. Le dossier : +{$n['neufs']} article(s) · {$o['ouverts']} ouvert(s) pour y chercher la commune\n\n3. L'IA lit ce qu'elle n'a pas lu (" . vdo_reste($pdo, $b['bien']) . ")\n"; $ko = 0;
    while (time() < $fin && $ko < 2) {
        $i = vdo_passe_ia($pdo, $cfg, ['force' => true, 'biens' => [$b]]);
        if ($i['erreur'] !== '') { $ko++; echo "   échec : {$i['erreur']}\n"; continue; }
        if (!$i['notes']) break;
        $ko = 0; echo "   {$i['notes']} lu(s), reste {$i['reste']}\n";
    }
    if ($ko) echo '   → ' . vdo_agent_url() . " : l'appli fera lire ces articles depuis l'écran en attendant.\n";
    elseif (vdo_reste($pdo, $b['bien'])) echo "   la suite se fait toute seule, ou relancez cette commande\n";
    if (!$ko && time() < $fin) { $g = vdo_regrouper($pdo, $b); echo '   doublons : ' . ($g['erreur'] !== '' ? $g['erreur'] : ($g['reunis'] ? $g['reunis'] . ' projet(s) réunis avec un autre' : 'aucun')) . "\n"; }
    $d = vdo_lire($pdo, $b['bien'], $b['lieux'], $cfg);
    echo "\n4. Ce que l'appli affiche : {$d['etat']['articles']} articles nomment la commune · " . ($np = count($d['affaires'])) . ' projet' . ($np > 1 ? 's' : '') . "\n";
    foreach (array_slice($d['affaires'], 0, 25) as $a) echo ' ' . str_pad(str_repeat('*', $a['note']), 3) . ' ' . ($a['date'] ?? 'sans date') . ' · ' . $a['titre'] . ($a['stade'] !== '' ? " [{$a['stade']}]" : '') . ' · ' . $a['n'] . ' article(s) : ' . implode(', ', array_slice($a['sources'], 0, 4)) . "\n"
        . ($a['resume'] !== '' ? '       ' . $a['resume'] . "\n" : '');
    exit(0);
}
//  v37.138 — « chercher » : le corpus collecté contient-il cet article ? (ex. php cfo_veille_collecte.php chercher "plan de mobilité" ledesk)
if ($cmd === 'chercher') {
    $mots = array_values(array_filter(array_slice($argv, 2), fn($m) => trim($m) !== ''));
    if (!$mots) { fwrite(STDERR, "usage : chercher <mots…> (tous exigés, dans le titre, l'extrait ou l'adresse)\n"); exit(2); }
    foreach (vc_chercher($pdo, $mots) as $a) echo ($a['ts'] ? gmdate('Y-m-d', (int)$a['ts']) : 'sans date') . ' · ' . $a['domaine'] . ' · 1re vue ' . gmdate('Y-m-d H:i', (int)$a['premier'])
        . ' UTC · « ' . $a['titre'] . ' » · ' . $a['url'] . "\n";
    exit(0);
}
//  v37.142 — « propositions » : les sources proposées (score, raisons, exemple), comme dans Intelligence Marché
if ($cmd === 'propositions') {
    vd_mettre_a_jour($pdo, $cfg);
    $l = vd_lister($pdo);
    foreach ($l['propositions'] as $p) echo str_pad((string)$p['score'], 3, ' ', STR_PAD_LEFT) . ' · ' . $p['cle'] . ' · ' . $p['type'] . ' · ' . $p['occurrences'] . ' app. · '
        . $p['requetes'] . ' req. · ' . $p['jours'] . ' j · « ' . ($p['exemples'][0]['titre'] ?? '') . ' »' . "\n";
    echo count($l['propositions']) . ' proposée(s) · ' . count($l['suivies']) . " suivie(s)\n";
    exit(0);
}
$planifiees = 0;
//  v37.178 — un passage ne dure jamais plus de 9 minutes : un passage bloqué (réseau) gardait le verrou du cron (« flock -n ») et
//  tous les suivants s'arrêtaient d'entrée — la collecte s'est tue du 3 au 5 décembre
if (($cmd === 'tout' || $cmd === 'collecter') && function_exists('pcntl_alarm') && function_exists('pcntl_async_signals')) {
    pcntl_async_signals(true);
    pcntl_signal(SIGALRM, function () use ($horo) { fwrite(STDERR, "[$horo] passage arrêté au bout de 9 min (bloqué ?)\n"); exit(3); });
    pcntl_alarm(540);
}
if ($cmd === 'tout') $planifiees = vc_planifier($pdo, vc_brave_disponible($pdo, $brave));   // v37.175 : Brave planifié seulement s'il peut servir aujourd'hui
if ($cmd === 'tout' || $cmd === 'collecter') {
    $b = vc_collecter($pdo, $cfg, ['lot' => max(1, min(50, (int)($argv[2] ?? VC_LOT))), 'brave' => $brave]);
    //  v37.226 — les articles trouvés par la commune sont ouverts, 6 par passage : la phrase qui la nomme est gardée pour la prochaine revue
    $vo = '';
    try { $o = vc_ouvrir_articles($pdo, $cfg); if ($o['ouverts']) $vo = " · articles ouverts {$o['ouverts']} ({$o['nomment']} nomment le lieu)"; }
    catch (Throwable $e) { $vo = ' · articles ouverts : erreur ' . mb_substr($e->getMessage(), 0, 120); }
    //  v37.229 — le dossier permanent : une page d'archives chez quelques journaux, ce qui est neuf entre au dossier, un lot lu par l'IA
    try { $vo .= ' · ' . vdo_passage($pdo, $cfg); } catch (Throwable $e) { $vo .= ' · dossier : erreur ' . mb_substr($e->getMessage(), 0, 160); }
    //  v37.138 : l'origine — sans terminal (TERM absent), c'est le cron ; sinon un lancement à la main
    $origine = getenv('TERM') ? 'manuel' : 'cron';
    //  v37.142 — les sources proposées : occurrences, agrégation, propositions (jamais d'activation d'office)
    $vd = '';
    if (function_exists('vd_mettre_a_jour')) {
        try { $m = vd_mettre_a_jour($pdo, $cfg); $vd = " · sources : {$m['occurrences']} occ., {$m['proposees']} proposée(s)"; }
        catch (Throwable $e) { $vd = ' · sources proposées : erreur ' . mb_substr($e->getMessage(), 0, 120); }
    }
    echo "[$horo] ($origine) planifiées $planifiees · tâches {$b['taches']} · articles {$b['articles']} · Brave {$b['brave_appels']} · "
       . json_encode($b['statuts'], JSON_UNESCAPED_UNICODE) . $vo . $vd . "\n";
    exit(0);
}
fwrite(STDERR, "commande inconnue : $cmd (tout | collecter [n] | etat | chercher <mots…> | propositions | sonde [mots…] | journaux [lieu] | dossier [lieu])\n");
exit(2);
