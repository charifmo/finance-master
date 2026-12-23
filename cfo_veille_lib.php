<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_lib.php — REVUE DE PRESSE LOCALE (v37.39), la partie sans réseau
 * ----------------------------------------------------------------------------
 *  LE CONSTAT : la Recherche Éclair passait par l'outil web_search du CFO — une
 *  recherche Tavily « basic », généraliste, qui ne rend qu'un résumé tout fait.
 *  Ni Al Marrakchia, ni Marrakech Alaan, ni Le Desk : des prix de villas pour
 *  un terrain de 7 ha en SHL2.
 *
 *  LA RÈGLE : la presse locale est lue AVANT l'agent, par le serveur, et les
 *  articles (datés, sourcés) lui sont donnés comme matière première. Les lieux
 *  du bien sont cherchés en français ET en arabe — la presse marrakchie écrit
 *  surtout en arabe.
 *
 *  Ce fichier ne fait ni requête ni écriture : construire les requêtes, lire les
 *  résultats des moteurs et les pages des journaux, trier les articles.
 *  test_veille_presse.php le verrouille ; cfo_veille_presse.php fait les appels
 *  réseau. v37.42 : aucun flux RSS de journal n'est requis — ni curl, ni même
 *  php-xml (lectures de secours par expressions régulières).
 * ============================================================================
 */

const CFO_VP_MAX_LIEUX = 6;
const CFO_VP_MAX_SUJETS = 16;   // v37.121 : 8 en français + 8 en arabe (catalyseurs et leurs synonymes)
/**
 * v37.121 — LES MOTS DE LA PRESSE. « Pourquoi il ne trouve pas Le360 : Mondial 2030, 7,5 milliards pour les accès aux stades
 * de Benslimane et de Marrakech ? » L'article dit « Mondial 2030 » et « stades » ; l'appli cherchait « Grand Stade ». Chaque
 * sujet porte ses synonymes : cherchés dans les requêtes de la zone, reconnus au tri.
 */
const CFO_VP_SYNONYMES = [
    'grand stade' => ['Mondial 2030', 'stades', 'Coupe du monde 2030', 'stade de Marrakech'],
    'mondial 2030' => ['stades', 'Coupe du monde 2030', 'Grand Stade'],
    'الملعب الكبير' => ['مونديال 2030', 'كأس العالم 2030', 'ملعب مراكش'],
    'مونديال 2030' => ['كأس العالم 2030', 'الملعب الكبير'],
    'lgv' => ['grande vitesse', 'TGV', 'Al Boraq'],
    'القطار فائق السرعة' => ['البراق', 'القطار السريع'],
    'contournement' => ['rocade', 'périphérique', 'voie de contournement'],
    'الطريق المداري' => ['الطريق الدائري', 'المدار'],
    'autoroute' => ['voie express', 'échangeur'],
    'الطريق السيار' => ['الطريق السريع'],
    'sdau' => ['schéma directeur'],
    "plan d'aménagement" => ['agence urbaine'],
    'zone industrielle' => ['zone logistique', 'parc logistique'],
    'expropriation' => ['utilité publique'],
];
//  Les sujets d'urbanisme du lieu (SDAU, plan d'aménagement, RN…) ne font pas un « catalyseur » de zone : ils n'ont de sens que
//  pour CE lieu, déjà cherché avec eux
const CFO_VP_URBANISME = ['sdau', "plan d'amenagement", 'المخطط المديري', 'تصميم التهيئه'];
/**
 * v37.125 — LA MÉMOIRE DE LA VEILLE, par bien (ses lieux). Un article retenu une fois (parmi les candidats) est gardé 180 jours
 * (200 au plus) et revient aux passages suivants, même si le moteur ne le renvoie plus : la veille s'enrichit au lieu de
 * repartir de zéro. $anciens / $nouveaux : articles bruts (titre, url, ts…) ; rend la mémoire à jour.
 */
function cfo_vp_memoire_maj(array $anciens, array $nouveaux, ?int $maintenant = null): array {
    $maintenant = $maintenant ?? time();
    $par = [];
    foreach ($anciens as $a) if (is_array($a) && !empty($a['url']) && !empty($a['titre']) && (int)($a['vu_le'] ?? 0) > $maintenant - 180 * 86400) $par[(string)$a['url']] = $a;
    foreach ($nouveaux as $a) {
        if (!is_array($a) || empty($a['url']) || empty($a['titre'])) continue;
        $u = (string)$a['url'];
        $garde = array_intersect_key($a, array_flip(['titre', 'extrait', 'url', 'source', 'domaine', 'portee', 'ts', 'date', 'specifique', 'langue', 'cite']));
        $par[$u] = $garde + ['vu_le' => $maintenant, 'trouve_le' => (int)($par[$u]['trouve_le'] ?? $maintenant)];
        $par[$u]['vu_le'] = $maintenant;
    }
    uasort($par, fn($x, $y) => ($y['ts'] ?? $y['trouve_le'] ?? 0) <=> ($x['ts'] ?? $x['trouve_le'] ?? 0));
    return array_values(array_slice($par, 0, 200));
}
/** Les articles de la mémoire, prêts pour le tri : marqués « memoire » (déjà trouvés le …). */
function cfo_vp_memoire_articles(array $memoire): array {
    $out = [];
    foreach ($memoire as $a) {
        if (!is_array($a) || empty($a['url']) || empty($a['titre'])) continue;
        $out[] = ['titre' => (string)$a['titre'], 'extrait' => (string)($a['extrait'] ?? ''), 'url' => (string)$a['url'], 'source' => (string)($a['source'] ?? ''), 'domaine' => (string)($a['domaine'] ?? ''),
                  'portee' => (string)($a['portee'] ?? 'autre'), 'ts' => isset($a['ts']) ? (int)$a['ts'] : null, 'date' => $a['date'] ?? null, 'specifique' => !empty($a['specifique']),
                  'langue' => (string)($a['langue'] ?? 'fr'), 'memoire' => gmdate('Y-m-d', (int)($a['trouve_le'] ?? time()))] + (!empty($a['cite']) ? ['cite' => true] : []);
    }
    return $out;
}
/** v37.121 — les grands projets de la zone (veille_sources.json › grands_projets.fr / .ar), nettoyés, 10 au plus par langue. */
function cfo_vp_grands_projets(array $cfg, string $lg): array {
    $l = $cfg['grands_projets'][$lg] ?? [];
    return array_slice(array_values(array_filter(array_map('cfo_vp_terme', is_array($l) ? $l : []))), 0, 10);
}
/** Un sujet et ses synonymes (le sujet d'abord). */
function cfo_vp_variantes(string $sujet): array {
    $n = cfo_vp_norm($sujet); $v = [$sujet];
    foreach (CFO_VP_SYNONYMES as $k => $l) if (cfo_vp_norm($k) === $n) $v = array_merge($v, $l);
    return array_values(array_unique($v));
}
const CFO_VP_MAX_REQUETES = 140;   // v37.226 : + la recherche des journaux DANS LE TEXTE de leurs articles (Hespress d'abord)   // v37.166 : + le lieu seul (toute la presse), le lieu par Brave (web, actualités)   // v37.125 : + une requête par grand projet (récente)   // v37.42 : quatre portes par média local ; v37.111 : + réseaux sociaux, forums, annonces
//  v37.111 — au-delà de la presse : pages et groupes publics (Facebook, Instagram, YouTube…), forums, portails d'annonces.
//  Ils n'ont ni Google Actualités ni page d'accueil lisible : ils sont cherchés par les moteurs du WEB (rôle « web »),
//  restreints à leur site — ou à une page / un groupe précis (« chemin » : facebook.com/groups/123).
const CFO_VP_PORTEES = ['locale', 'nationale', 'reseau', 'forum', 'annonces'];
const CFO_VP_PORTEES_WEB = ['reseau', 'forum', 'annonces'];
const CFO_VP_NOMS_PORTEES = ['reseau' => 'réseaux sociaux', 'forum' => 'forums', 'annonces' => 'annonces immobilières'];
/** v37.111 — l'identité d'une source : son domaine, plus sa page ou son groupe s'il y en a un (facebook.com/groups/123). */
function cfo_vp_cle(array $s): string { return (string)($s['domaine'] ?? '') . (!empty($s['chemin']) ? '/' . $s['chemin'] : ''); }

function cfo_vp_arabe(string $t): bool { return (bool)preg_match('/\p{Arabic}/u', $t); }

/** Pour comparer : minuscules, sans accents ; en arabe sans voyelles, alifs unifiés, ة→ه, ى→ي. */
function cfo_vp_norm(string $t): string {
    $t = mb_strtolower($t, 'UTF-8');
    $t = strtr($t, ['à'=>'a','â'=>'a','ä'=>'a','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','î'=>'i','ï'=>'i','ô'=>'o','ö'=>'o',
                    'ù'=>'u','û'=>'u','ü'=>'u','ç'=>'c','œ'=>'oe','’'=>"'",
                    'أ'=>'ا','إ'=>'ا','آ'=>'ا','ٱ'=>'ا','ة'=>'ه','ى'=>'ي','ـ'=>'']);
    $t = (string)preg_replace('/[\x{064B}-\x{065F}\x{0670}]/u', '', $t);
    return trim((string)preg_replace('/\s+/u', ' ', $t));
}

/** Un terme venu du navigateur : lettres, chiffres, espaces, apostrophes, tirets. Rien d'autre. */
function cfo_vp_terme($v): ?string {
    if (!is_string($v)) return null;
    $t = trim((string)preg_replace('/\s+/u', ' ', (string)preg_replace('/[^\p{L}\p{M}\p{N}\s\'’\-+.]/u', ' ', $v)));
    $n = mb_strlen($t);
    return ($n >= 2 && $n <= 60) ? $t : null;
}

/** {lieux:[…], sujets:[…]} → termes nettoyés, dédoublonnés, plafonnés. */
function cfo_vp_valider(array $corps): array {
    $prendre = function ($liste, int $max): array {
        $out = []; $vus = [];
        foreach (is_array($liste) ? $liste : [] as $v) {
            $t = cfo_vp_terme($v);
            if ($t === null || isset($vus[cfo_vp_norm($t)])) continue;
            $vus[cfo_vp_norm($t)] = true; $out[] = $t;
            if (count($out) >= $max) break;
        }
        return $out;
    };
    return ['lieux' => $prendre($corps['lieux'] ?? [], CFO_VP_MAX_LIEUX), 'sujets' => $prendre($corps['sujets'] ?? [], CFO_VP_MAX_SUJETS)];
}

function cfo_vp_guillemets(string $t): string { return preg_match('/\s/u', $t) ? '"' . $t . '"' : $t; }
function cfo_vp_ou(array $termes): string {
    $termes = array_values($termes);
    if (!$termes) return '';
    return count($termes) === 1 ? cfo_vp_guillemets($termes[0]) : '(' . implode(' OR ', array_map('cfo_vp_guillemets', $termes)) . ')';
}
function cfo_vp_sites(array $sources, string $portee): string {
    $d = array_map(fn($s) => 'site:' . $s['domaine'], array_filter($sources, fn($s) => ($s['portee'] ?? '') === $portee && !empty($s['domaine'])));
    return $d ? '(' . implode(' OR ', $d) . ')' : '';
}
function cfo_vp_url(string $gabarit, string $q): string { return str_replace('{q}', rawurlencode($q), $gabarit); }

/**
 * Les requêtes, construites ICI à partir du fichier de sources — jamais une URL
 * venue du navigateur. v37.42 : AUCUN flux RSS de journal n'est requis (les
 * sites marrakchis n'en ont pas d'ouvert). Pour chaque média local, quatre portes :
 *   1. Google Actualités restreint à son site — site:kech24.com ("واحة سيدي ابراهيم"
 *      OR "Ouahat Sidi Brahim") : le RSS lu là est la liste de RÉSULTATS de Google ;
 *   2. sa page de recherche (« /?s=lieu »), lue en HTML ;
 *   3. le moteur secondaire (Bing Actualités), restreint à son site ;
 *   4. sa page d'accueil, lue en HTML : les titres du jour qui nomment le lieu.
 * S'y ajoutent le lieu avec les sujets fonciers, la presse nationale, la zone.
 * L'ordre est celui de l'importance : sans curl, les requêtes partent une à une
 * et le budget de temps coupe la fin de la liste.
 * 'specifique' : la requête exige le lieu exact — tout article rendu le concerne.
 */
function cfo_vp_requetes(array $cfg, array $lieux, array $sujets): array {
    $moteurs = []; $secondaires = []; $webs = []; $videos = [];
    foreach ($cfg['moteurs'] ?? [] as $m) {
        if (empty($m['gabarit'])) continue;
        if (($m['role'] ?? '') === 'site') $secondaires[] = $m; elseif (($m['role'] ?? '') === 'web') $webs[] = $m; elseif (($m['role'] ?? '') === 'video') $videos[] = $m; else $moteurs[$m['langue'] ?? 'fr'] = $m;
    }
    // v37.40 : un média mis en pause depuis l'écran n'est pas interrogé
    $sources = array_values(array_filter($cfg['sources'] ?? [], fn($s) => ($s['actif'] ?? true) !== false && !empty($s['domaine'])));
    $locales = array_values(array_filter($sources, fn($s) => ($s['portee'] ?? '') === 'locale'));
    $sitesLocaux = cfo_vp_sites($sources, 'locale');
    //  v37.111 — la presse nationale par paquets de 10 sites (une requête trop longue est tronquée par les moteurs), chacun
    //  avec le lieu dans SA langue : les journaux arabophones avec le lieu en arabe
    $paquetsNat = function (string $lg) use ($sources): array {
        $n = array_values(array_filter($sources, fn($s) => ($s['portee'] ?? '') === 'nationale'));
        $l = array_values(array_filter($n, fn($s) => (($s['langue'] ?? 'fr') === 'ar' ? 'ar' : 'fr') === $lg)) ?: $n;
        return array_map(fn($p) => '(' . implode(' OR ', array_map(fn($s) => 'site:' . $s['domaine'], $p)) . ')', array_chunk($l, 10));
    };
    $suj = ['fr' => array_slice(array_values(array_filter($sujets, fn($s) => !cfo_vp_arabe($s))), 0, 8),     // v37.121 : 8 (catalyseurs)
            'ar' => array_slice(array_values(array_filter($sujets, fn($s) => cfo_vp_arabe($s))), 0, 8)];
    $parLangue = ['fr' => [], 'ar' => []];
    foreach ($lieux as $l) $parLangue[cfo_vp_arabe($l) ? 'ar' : 'fr'][] = $l;
    //  v37.139 — « IL N'A PAS TROUVÉ CET ARTICLE » (Marrakech Alaan, 12 nov. : « …لجماعة واحة سيدي إبراهيم ») : on cherchait seulement
    //  « ابراهيم » (sans hamza) ; une recherche de site ou une phrase exacte ne confond pas les deux. Chaque lieu arabe est cherché
    //  aussi dans son autre orthographe, juste après lui.
    //  (chaque lieu garde sa place : ses orthographes s'ajoutent À CÔTÉ de lui, elles ne poussent pas dehors un autre lieu)
    //  v37.166 : le lieu français aussi dans ses autres graphies (« Wahat Sidi Brahim », « Ouahat Sidi Ibrahim ») — 2 au plus
    $ortho = fn(string $l): array => array_values(array_unique(array_merge([$l], cfo_vp_arabe($l) ? cfo_vp_orthographes_ar($l) : array_slice(cfo_vp_orthographes_fr($l), 0, 2))));
    $tousLieux = array_values(array_unique(array_merge(...array_map($ortho, array_slice($parLangue['ar'], 0, 2)), ...array_map($ortho, array_slice($parLangue['fr'], 0, 1)), ...[array_slice($parLangue['fr'], 1, 1)])));
    $langue = fn(array $s) => ($s['langue'] ?? 'fr') === 'ar' ? 'ar' : 'fr';
    $media = fn(array $s) => ['domaine' => $s['domaine'], 'media' => $s['nom']] + (!empty($s['frequence']) ? ['frequence' => $s['frequence']] : []);   // v37.142 : la fréquence suit la requête
    $moteur = function (string $lg, string $q, bool $specifique, string $libelle, array $plus = []) use ($moteurs): ?array {
        if (!isset($moteurs[$lg]) || trim($q) === '') return null;
        return ['type' => 'moteur', 'canal' => 'moteur', 'nom' => $moteurs[$lg]['nom'], 'libelle' => $libelle, 'q' => $q, 'langue' => $lg,
                'specifique' => $specifique, 'url' => cfo_vp_url($moteurs[$lg]['gabarit'], $q)] + $plus;
    };
    $strict = []; $theme = []; $pages = []; $second = []; $accueil = []; $zone = []; $directs = []; $apis = [];
    //  v37.160 — « AMÉLIORE LA RECHERCHE EN AJOUTANT D'AUTRES SOURCES, COMME YOUTUBE » : YouTube n'était interrogé qu'à travers Bing et
    //  DuckDuckGo (« site:youtube.com … ») qui n'en rendent presque rien. Maintenant, la recherche de YouTube elle-même, triée par date,
    //  pour chaque lieu (le premier en français, le premier en arabe et son autre orthographe, le second) — 4 au plus.
    $vid = [];
    if ($videos && $tousLieux) {
        $ordre = array_values(array_unique(array_merge(array_slice($parLangue['fr'], 0, 1), array_slice($ortho($parLangue['ar'][0] ?? ''), 0, 2), array_slice($parLangue['fr'], 1, 1), array_slice($parLangue['ar'], 1, 1))));
        foreach (array_slice(array_values(array_filter($ordre, fn($l) => trim((string)$l) !== '')), 0, 4) as $l)
            foreach ($videos as $m) $vid[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'video'), 'nom' => (string)($m['nom'] ?? 'vidéo'), 'libelle' => (string)($m['nom'] ?? 'vidéo') . ' · ' . $l,
                'q' => cfo_vp_guillemets($l), 'langue' => cfo_vp_arabe($l) ? 'ar' : 'fr', 'specifique' => true, 'url' => cfo_vp_url($m['gabarit'], cfo_vp_guillemets($l)),
                'format' => (string)($m['format'] ?? ''), 'domaine' => (string)($m['domaine'] ?? 'youtube.com'), 'media' => (string)($m['nom'] ?? 'YouTube')];
    }
    foreach ($locales as $s) {
        $lg = $langue($s);
        if ($tousLieux) {
            $q = 'site:' . $s['domaine'] . ' ' . cfo_vp_ou($tousLieux);
            $strict[] = $moteur(isset($moteurs[$lg]) ? $lg : ($lg === 'ar' ? 'fr' : 'ar'), $q, true, 'site:' . $s['domaine'], $media($s));
            foreach ($secondaires as $m) $second[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'moteur2'), 'nom' => (string)($m['nom'] ?? 'moteur'),
                'libelle' => 'site:' . $s['domaine'], 'q' => $q, 'langue' => $lg, 'specifique' => true, 'url' => cfo_vp_url($m['gabarit'], $q)] + $media($s);
        }
        $accueil[] = ['type' => 'page', 'canal' => 'accueil', 'nom' => $s['nom'], 'libelle' => "page d'accueil", 'q' => '', 'langue' => $lg,
                      'specifique' => false, 'url' => cfo_vp_accueil($s)] + $media($s);
    }
    // La recherche du site, lue en HTML — jamais en RSS (« &feed=rss2 » est retiré)
    foreach ($sources as $s) {
        if (empty($s['flux'])) continue;
        $lg = $langue($s);
        $l = ($parLangue[$lg] ?: $parLangue[$lg === 'ar' ? 'fr' : 'ar'])[0] ?? null;
        if ($l === null) continue;
        //  v37.139 : la recherche du site, dans CHAQUE orthographe du premier lieu (« ابراهيم » ET « إبراهيم »)
        foreach (array_slice($ortho($l), 0, 2) as $k => $lx)
            $pages[] = ['type' => 'page', 'canal' => 'recherche', 'nom' => $s['nom'], 'libelle' => 'recherche du site' . ($k ? ' (autre orthographe)' : ''), 'q' => $lx, 'langue' => $lg,
                        'specifique' => true, 'url' => cfo_vp_url(cfo_vp_sans_flux($s['flux']), $lx)] + $media($s);
    }
    //  v37.226 — « LA RECHERCHE EST FAIBLE : HESPRESS A PUBLIÉ PLUSIEURS ARTICLES SUR LA OUAHA, RIEN ICI ». Hespress n'était jamais ouvert :
    //  il était mêlé à 9 autres sites dans UNE requête Google. Et le titre ne nomme presque jamais la commune (« مليونا درهم لدراسة قنطرة
    //  في مراكش ») : c'est le TEXTE qui la nomme. Chaque journal WordPress est maintenant interrogé sur le texte entier de ses articles
    //  (« /wp-json/wp/v2/posts?search= ») ; un grand média marqué « directe » a en plus sa requête Google à lui et sa page de recherche.
    $lieuxTous = array_values(array_unique(array_merge($tousLieux, $lieux)));
    foreach ($sources as $s) {
        if (!in_array($s['portee'] ?? '', ['locale', 'nationale'], true)) continue;
        $directe = !empty($s['directe']); $nat = ($s['portee'] ?? '') === 'nationale';
        $freq = $media($s) + ($nat && !$directe ? ['frequence' => 'quotidienne'] : []);
        if ($directe && $tousLieux) $directs[] = $moteur(isset($moteurs['ar']) ? 'ar' : 'fr', 'site:' . $s['domaine'] . ' ' . cfo_vp_ou($tousLieux), true, 'site:' . $s['domaine'], $media($s));
        foreach (cfo_vp_bases_wp($s) as $b) {
            $l = ($parLangue[$b['langue']] ?: ($nat ? [] : $parLangue[$b['langue'] === 'ar' ? 'fr' : 'ar']))[0] ?? null;
            if ($l === null) continue;
            $phrase = '"' . cfo_vp_phrase_site($l, $ortho($l)) . '"';
            $api = ['type' => 'page', 'canal' => 'api', 'format' => 'wp_json', 'nom' => $s['nom'], 'libelle' => 'recherche dans le texte des articles', 'q' => $phrase, 'langue' => $b['langue'],
                    'specifique' => true, 'url' => $b['base'] . '/wp-json/wp/v2/posts?search=' . rawurlencode($phrase) . '&per_page=20' . cfo_vp_wp_depuis($cfg) . '&_fields=link,title,date_gmt,excerpt,content',
                    'secours' => $b['base'] . '/?s=' . rawurlencode($l), 'lieux' => $lieuxTous] + $freq;
            if (!$directe) { $apis[] = $api; continue; }
            $directs[] = $api;
            foreach (array_slice($ortho($l), 0, $b['langue'] === 'ar' ? 2 : 1) as $k => $lx)
                $directs[] = ['type' => 'page', 'canal' => 'recherche', 'nom' => $s['nom'], 'libelle' => 'recherche du site' . ($k ? ' (autre orthographe)' : ''), 'q' => $lx, 'langue' => $b['langue'],
                              'specifique' => true, 'url' => $b['base'] . '/?s=' . rawurlencode($lx)] + $media($s);
        }
    }
    foreach (['fr', 'ar'] as $lg) foreach (array_slice($parLangue[$lg], 0, 2) as $i => $l) {
        $g = cfo_vp_ou($ortho($l));   // v37.139 : « (ابراهيم OR إبراهيم) » pour un lieu arabe à deux orthographes
        //  v37.166 — « LA RECHERCHE NE RESSORT PRESQUE PAS DE NOUVEAUX RÉSULTATS » : le lieu n'était jamais cherché SEUL dans toute la presse
        //  (toujours « lieu + PA / LGV… ») — un article qui nomme la commune sans ces mots n'était même pas demandé. Le lieu seul d'abord.
        if ($suj[$lg]) $theme[] = $moteur($lg, $g, true, 'lieu seul (toute la presse)');
        $theme[] = $moteur($lg, trim($g . ' ' . cfo_vp_ou($suj[$lg])), true, $suj[$lg] ? 'lieu + urbanisme' : 'lieu');
        if ($i === 0) foreach ($paquetsNat($lg) as $paquet) $theme[] = $moteur($lg, $g . ' ' . $paquet, true, 'presse nationale');
    }
    //  v37.111 — réseaux sociaux, forums, annonces : les moteurs du web, restreints au site (les sites d'une même famille
    //  ensemble) ou à la page / au groupe précis ; les lieux des deux langues, exigés
    $webGroupes = []; $webPages = [];
    if ($tousLieux && $webs) {
        $ou = cfo_vp_ou($tousLieux);
        $web = function (array $m, string $q, string $libelle, array $plus): array {
            //  v37.179 — la sonde du serveur : DuckDuckGo répond à 3 recherches d'affilée, mais renvoie sa page anti-robot (HTTP 202) dès
            //  qu'il y a « site: ». Pour lui, « site:avito.ma » devient le mot « avito.ma » ; les résultats d'autres sites sont écartés.
            $filtre = [];
            if (($m['format'] ?? '') === 'html_ddg' && preg_match_all('/\bsite:([^\s)]+)/u', $q, $sm)) { $filtre = $sm[1]; $q = (string)preg_replace('/\bsite:/u', '', $q); }
            return ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'web'), 'nom' => (string)($m['nom'] ?? 'web'), 'libelle' => $libelle, 'q' => $q,
                    'langue' => '*', 'specifique' => true, 'url' => cfo_vp_url($m['gabarit'], $q)] + (!empty($m['format']) ? ['format' => (string)$m['format']] : [])
                    + ($filtre ? ['filtre_sites' => $filtre] : []) + $plus;
        };
        foreach (CFO_VP_PORTEES_WEB as $pt) {
            $fam = array_values(array_filter($sources, fn($s) => ($s['portee'] ?? '') === $pt));
            $doms = array_values(array_unique(array_map(fn($s) => $s['domaine'], array_filter($fam, fn($s) => empty($s['chemin'])))));
            foreach (array_chunk($doms, 8) as $paquet) {
                $q = '(' . implode(' OR ', array_map(fn($d) => 'site:' . $d, $paquet)) . ') ' . $ou;
                foreach ($webs as $m) $webGroupes[] = $web($m, $q, CFO_VP_NOMS_PORTEES[$pt], ['groupe' => $pt, 'media' => ucfirst(CFO_VP_NOMS_PORTEES[$pt]) . ' (' . implode(', ', $paquet) . ')', 'domaine' => 'groupe:' . $pt . ':' . $paquet[0]]);
                //  v37.169 — « AUCUN PRIX OBSERVÉ » : une annonce de terrain n'écrit presque jamais le nom de la commune (« Terrain 2 ha route de
                //  Casablanca, Marrakech ») ; exiger le lieu ne rendait RIEN. Les terrains de Marrakech par l'axe du bien (route, RN), en plus :
                //  le circuit des annonces trie ensuite (terrains seuls, prix extraits, comparables ou simples indications selon la surface).
                if ($pt === 'annonces') {
                    $axes = array_values(array_filter($suj['fr'], fn($x) => (bool)preg_match('/^(rn\s?\d{1,3}|route d)/i', cfo_vp_norm($x))));
                    $qa = '(' . implode(' OR ', array_map(fn($d) => 'site:' . $d, $paquet)) . ') terrain Marrakech' . ($axes ? ' ' . cfo_vp_ou($axes) : '');
                    foreach ($webs as $m) $webGroupes[] = $web($m, $qa, 'annonces · terrains de l\'axe', ['groupe' => $pt, 'media' => ucfirst(CFO_VP_NOMS_PORTEES[$pt]) . ' (' . implode(', ', $paquet) . ')', 'domaine' => 'groupe:' . $pt . ':' . $paquet[0], 'axe' => true]);
                }
            }
            //  v37.166 — une page ou un groupe PRÉCIS (la page Facebook de la commune) : ses publications ne répètent pas le nom de la commune —
            //  exiger le lieu en écartait presque tout (6 trouvées, 0 gardée). La page seule ; ses publications comptent comme nommant le lieu.
            foreach ($fam as $s) if (!empty($s['chemin'])) {
                $q = 'site:' . cfo_vp_cle($s);
                foreach ($webs as $m) $webPages[] = $web($m, $q, 'site:' . cfo_vp_cle($s), ['domaine' => cfo_vp_cle($s), 'media' => $s['nom'], 'page_du_lieu' => true] + (!empty($s['frequence']) ? ['frequence' => $s['frequence']] : []));   // v37.142
            }
        }
    }
    //  v37.175 — « TRAVAILLE SUR LA RECHERCHE SÉRIEUSEMENT » : la sonde du serveur a montré que la liste des terrains de Mubawab RÉPOND
    //  (HTTP 200, des prix en DH) alors qu'aucun moteur ne la rend (« site:mubawab.ma » : 0). Elle est lue directement, chaque annonce
    //  avec son prix, sa surface et son quartier ; le circuit des annonces trie ensuite (terrains de Marrakech, lieu du bien d'abord).
    $portails = [];
    if ($tousLieux) foreach ($cfg['portails'] ?? [] as $pt) {
        if (($pt['actif'] ?? true) === false || empty($pt['url']) || empty($pt['domaine']) || !preg_match('#^https?://#', (string)$pt['url'])) continue;
        $portails[] = ['type' => 'page', 'canal' => 'portail', 'format' => 'portail', 'nom' => (string)($pt['nom'] ?? $pt['domaine']),
                       'libelle' => 'annonces · terrains à vendre' . (!empty($pt['ville']) ? ' (' . $pt['ville'] . ')' : '') . ' — liste du site', 'q' => '', 'langue' => 'fr',
                       'specifique' => false, 'url' => (string)$pt['url'], 'domaine' => (string)$pt['domaine'], 'media' => (string)($pt['nom'] ?? $pt['domaine']) . (str_contains((string)($pt['nom'] ?? ''), '(') ? '' : ' (liste des terrains)'),
                       'groupe' => 'annonces', 'portail' => (string)($pt['id'] ?? $pt['domaine'])];
    }
    //  v37.166 — BRAVE (le moteur qui répond) AUSSI POUR LE LIEU : il ne servait qu'aux réseaux sociaux, forums et annonces ; Bing ne rend rien.
    //  Le lieu dans toutes ses graphies, recherche web et recherche d'actualités — deux appels de plus (dans le plafond du mois).
    $braveLieu = [];
    foreach ($webs as $m) if (($m['format'] ?? '') === 'brave_json' && $tousLieux) {
        $q = cfo_vp_ou($tousLieux);
        foreach (['web' => (string)$m['gabarit'], 'actualités' => str_replace('/web/search', '/news/search', (string)$m['gabarit'])] as $k => $gab)
            $braveLieu[] = ['type' => 'moteur', 'canal' => 'brave_lieu' . ($k === 'web' ? '' : '_actu'), 'nom' => 'Brave Search', 'libelle' => 'lieu (Brave ' . $k . ')', 'q' => $q,
                            'langue' => '*', 'specifique' => true, 'url' => cfo_vp_url($gab, $q), 'format' => 'brave_json'];
        //  v37.226 : un grand média « directe » (Hespress) aussi par Brave, restreint à son site — si le site refuse le serveur, Brave a l'extrait
        foreach ($sources as $s) if (!empty($s['directe'])) {
            $qs = 'site:' . $s['domaine'] . ' ' . $q;
            $braveLieu[] = ['type' => 'moteur', 'canal' => 'brave_site', 'nom' => 'Brave Search', 'libelle' => 'site:' . $s['domaine'], 'q' => $qs, 'langue' => '*', 'specifique' => true,
                            'url' => cfo_vp_url((string)$m['gabarit'], $qs), 'format' => 'brave_json'] + $media($s);
        }
    }
    if ($suj['fr']) $zone[] = $moteur('fr', 'Marrakech ' . cfo_vp_ou($suj['fr']) . ($sitesLocaux ? ' ' . $sitesLocaux : ''), false, 'zone (Marrakech)');
    //  v37.121 — LES CATALYSEURS DE LA ZONE, DANS TOUTE LA PRESSE : la zone n'était cherchée que dans la presse marrakchie ;
    //  Le360, Médias24, Hespress… n'étaient interrogés qu'avec le nom exact du lieu. « Marrakech (LGV OR "Grand Stade" OR
    //  "Mondial 2030" OR stades…) », sans restriction de site, sur Google (FR, AR) et Bing.
    $catalyseurs = function (string $lg) use ($suj): array {
        $out = [];
        foreach ($suj[$lg] as $x) {
            if (in_array(cfo_vp_norm($x), array_map('cfo_vp_norm', CFO_VP_URBANISME), true) || preg_match('/^rn\s?\d/i', cfo_vp_norm($x)) || str_contains($x, 'الوطنية رقم')) continue;
            foreach (array_slice(cfo_vp_variantes($x), 0, 3) as $v) $out[] = $v;   // le sujet et ses 2 synonymes les plus parlants
        }
        return array_slice(array_values(array_unique($out)), 0, 14);
    };
    $catal = [];
    if ($c = $catalyseurs('fr')) {
        $q = 'Marrakech ' . cfo_vp_ou($c);
        $catal[] = $moteur('fr', $q, false, 'zone · catalyseurs (toute la presse)');
        foreach ($secondaires as $m) $catal[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'moteur2') . '_zone', 'nom' => (string)($m['nom'] ?? 'moteur'),
            'libelle' => 'zone · catalyseurs (Bing)', 'q' => $q, 'langue' => 'fr', 'specifique' => false, 'url' => cfo_vp_url($m['gabarit'], $q)];
    }
    if ($c = $catalyseurs('ar')) $catal[] = $moteur('ar', 'مراكش ' . cfo_vp_ou($c), false, 'zone · catalyseurs (الصحافة)');
    //  v37.125 — « IL FAUT CHAMBOULER : IL N'A PAS TROUVÉ L'ARTICLE DU 360 ! » Une requête « Marrakech (A OR B OR C…) » ne remonte
    //  que les premiers résultats du mélange, différents d'une fois à l'autre. Chaque grand projet a maintenant SA requête, limitée
    //  aux 6 derniers mois (when:180d, Google Actualités) : « "Grand Stade" Marrakech », « "Mondial 2030" Marrakech »…
    $projets = [];
    foreach (['fr', 'ar'] as $lg) {
        $termes = [];
        foreach ($suj[$lg] as $x) if (!in_array(cfo_vp_norm($x), array_map('cfo_vp_norm', CFO_VP_URBANISME), true) && !preg_match('/^rn\s?\d/i', cfo_vp_norm($x)) && !str_contains($x, 'الوطنية رقم'))
            foreach (array_slice(cfo_vp_variantes($x), 0, 2) as $v) $termes[] = $v;
        foreach (array_slice(cfo_vp_grands_projets($cfg, $lg), 0, 4) as $v) $termes[] = $v;
        $vus = [];
        foreach ($termes as $v) {
            $k = cfo_vp_norm($v);
            if (isset($vus[$k]) || count($vus) >= ($lg === 'fr' ? 8 : 4)) continue;
            $vus[$k] = true;
            $projets[] = $moteur($lg, cfo_vp_guillemets($v) . ' ' . ($lg === 'ar' ? 'مراكش' : 'Marrakech') . ' when:180d', false, 'zone · ' . $v . ' (6 mois)');
        }
    }
    //  v37.121 — LES GRANDS PROJETS DE LA ZONE, toujours cherchés (veille_sources.json › grands_projets) : « Egis lance les enquêtes
    //  du plan de mobilité du Grand Marrakech » (Le Desk) ne nomme ni le lieu ni un sujet de la fiche du bien
    foreach (['fr' => 'Marrakech', 'ar' => 'مراكش'] as $lg => $ville) {
        $gp = cfo_vp_grands_projets($cfg, $lg);
        if (!$gp) continue;
        $q = $ville . ' ' . cfo_vp_ou($gp);
        $catal[] = $moteur($lg, $q, false, 'zone · grands projets' . ($lg === 'ar' ? ' (الصحافة)' : ' (toute la presse)'));
        if ($lg === 'fr') foreach ($secondaires as $m) $catal[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'moteur2') . '_zone', 'nom' => (string)($m['nom'] ?? 'moteur'),
            'libelle' => 'zone · grands projets (Bing)', 'q' => $q, 'langue' => 'fr', 'specifique' => false, 'url' => cfo_vp_url($m['gabarit'], $q)];
    }
    if ($suj['ar']) $zone[] = $moteur('ar', 'مراكش ' . cfo_vp_ou($suj['ar']), false, 'zone (مراكش)');
    return array_slice(array_values(array_filter(array_merge($strict, $theme, $directs, $braveLieu, $vid, $portails, $projets, $catal, $webGroupes, $pages, $apis, $second, $webPages, $accueil, $zone))), 0, CFO_VP_MAX_REQUETES);
}

/** v37.42 : l'adresse de recherche d'un site, sans demande de flux (« &feed=rss2 », « /feed/ », « format=rss ») — on lit la PAGE. */
function cfo_vp_sans_flux(string $gabarit): string {
    $g = (string)preg_replace('/([?&])(?:feed=[^&#]*|format=(?:rss2?|atom|xml)|output=rss)(?:&|(?=#)|$)/i', '$1', $gabarit);
    $g = (string)preg_replace('#/feed(?:/(?:rss2?|atom|rdf))?/?(?=$|[?\#])#i', '/', $g);
    return rtrim($g, '?&');
}

/**
 * v37.226 — les adresses WordPress d'un média, où l'on peut chercher DANS LE TEXTE des articles : [['base' => 'https://www.hespress.com',
 * 'langue' => 'ar'], …]. « wp » dans veille_sources.json (une adresse ou plusieurs : Hespress en arabe et en français), sinon déduite de
 * sa page de recherche quand c'est celle de WordPress (« /?s={q} »). Toujours sur le site du média lui-même.
 */
function cfo_vp_bases_wp(array $s): array {
    $lgS = ($s['langue'] ?? 'fr') === 'ar' ? 'ar' : 'fr';
    $brutes = is_array($s['wp'] ?? null) ? $s['wp'] : (!empty($s['wp']) ? [$s['wp']] : []);
    if (!$brutes && !empty($s['flux']) && preg_match('#^(https?://[^/?\#]+)/\?s=\{q\}$#i', cfo_vp_sans_flux((string)$s['flux']), $m)) $brutes = [$m[1]];
    $out = []; $dom = strtolower((string)($s['domaine'] ?? ''));
    foreach ($brutes as $b) {
        $h = strtolower((string)parse_url((string)$b, PHP_URL_HOST)); $sch = strtolower((string)parse_url((string)$b, PHP_URL_SCHEME));
        if ($h === '' || !in_array($sch, ['http', 'https'], true) || ($h !== $dom && !str_ends_with($h, '.' . $dom))) continue;
        $out[] = ['base' => $sch . '://' . $h, 'langue' => str_starts_with($h, 'fr.') ? 'fr' : (str_starts_with($h, 'ar.') ? 'ar' : $lgS)];
    }
    return $out;
}

/**
 * v37.228 — la recherche dans le texte est bornée au 1er janvier de l'année où commence la fenêtre de la veille : sans borne, Hespress
 * relit toutes ses archives (16 s la première fois, mesuré le 23/12/2026) et la revue abandonne avant ; bornée, 2 à 4 s. Le 1er janvier,
 * pas « il y a 730 jours » : l'adresse ne change qu'une fois par an, le journal la garde en mémoire et la collecte la reconnaît.
 */
function cfo_vp_wp_depuis(array $cfg, ?int $maintenant = null): string {
    return '&after=' . gmdate('Y', ($maintenant ?? time()) - max(30, (int)($cfg['fenetre_jours'] ?? 730)) * 86400) . '-01-01T00:00:00';
}

/**
 * v37.226 — les mots à chercher dans le texte d'un journal : le début commun aux graphies du lieu (« واحة سيدي » vaut pour « ابراهيم » ET
 * « إبراهيم » ; « Ouahat Sidi » pour « Brahim » et « Ibrahim ») — une seule requête. Au moins deux mots communs, sinon le lieu tel quel ;
 * chaque article est relu ensuite : il n'est gardé que si son texte nomme vraiment le lieu.
 */
function cfo_vp_phrase_site(string $l, array $graphies): string {
    $mots = preg_split('/\s+/u', trim($l)) ?: []; $n = count($mots);
    foreach ($graphies as $g) {
        $k = 0;
        foreach (preg_split('/\s+/u', trim((string)$g)) ?: [] as $i => $w) { if (!isset($mots[$i]) || $mots[$i] !== $w) break; $k++; }
        if ($k >= 2) $n = min($n, $k);
    }
    return implode(' ', array_slice($mots, 0, $n));
}

/** v37.226 — un lieu et ses graphies, normalisés (« Wahat Sidi Brahim » compte pour « Ouahat Sidi Brahim »). */
function cfo_vp_lieu_normes(string $l): array {
    $n = array_map('cfo_vp_norm', array_merge([$l], cfo_vp_arabe($l) ? cfo_vp_orthographes_ar($l) : cfo_vp_orthographes_fr($l)));
    //  v37.227 : « سيدي براهيم » (la forme parlée, sans alif) — pour reconnaître le lieu seulement, sans requête de plus
    foreach ($n as $x) $n[] = (string)preg_replace('/(?<!\p{L})ابراهيم(?!\p{L})/u', 'براهيم', $x);
    return array_values(array_unique(array_filter($n)));
}
/** v37.226 — ce texte nomme-t-il l'un des lieux ? */
function cfo_vp_nomme(string $texte, array $lieux): bool {
    $t = cfo_vp_norm($texte);
    foreach ($lieux as $l) foreach (cfo_vp_lieu_normes((string)$l) as $n) if (mb_strpos($t, $n) !== false) return true;
    return false;
}

/**
 * v37.226 — LE PASSAGE QUI NOMME LE LIEU : la phrase d'un article où la commune apparaît (celle qui parle d'un chantier ou d'un montant
 * de préférence), suivie de la suivante s'il reste de la place. null si le texte ne nomme aucun lieu.
 */
function cfo_vp_passage(string $texte, array $lieux, int $max = 420): ?string {
    $texte = trim((string)preg_replace('/\s+/u', ' ', $texte));
    if ($texte === '' || !cfo_vp_nomme($texte, $lieux)) return null;
    $ph = preg_split('/(?<=[.!?؟…])\s+/u', $texte) ?: [$texte];
    $mieux = null; $pm = -1;
    foreach ($ph as $i => $p) {
        if (!cfo_vp_nomme($p, $lieux)) continue;
        $n = cfo_vp_norm($p); $pt = 0;
        foreach (['route', 'pont', 'projet', 'travaux', 'dirhams', 'expropriation', 'amenagement', 'lgv', 'km', 'hectare', 'قنطره', 'طريق', 'مشروع', 'اشغال', 'درهم', 'نزع الملكيه', 'التهيئه', 'السكه', 'كيلومتر', 'هكتار', 'دراسه', 'تجزئه'] as $m)
            if (mb_strpos($n, $m) !== false) $pt++;
        if ($pt > $pm) { $pm = $pt; $mieux = $i; }
    }
    if ($mieux === null) {   // le nom est coupé entre deux « phrases » (abréviation, point) : le texte autour
        $ph = [$texte]; $mieux = 0;
    }
    $x = $ph[$mieux];
    if (mb_strlen($x) > $max) {   // une phrase très longue : la fenêtre autour du nom
        $mots = preg_split('/\s+/u', $x) ?: []; $k = 0;
        for ($i = 0; $i < count($mots); $i++) if (cfo_vp_nomme(implode(' ', array_slice($mots, $i, 6)), $lieux)) { $k = $i; break; }
        $deb = $k; $lg = 0; while ($deb > 0 && $lg + mb_strlen($mots[$deb - 1]) + 1 < $max * 0.45) { $deb--; $lg += mb_strlen($mots[$deb]) + 1; }
        $out = ''; for ($i = $deb; $i < count($mots) && mb_strlen($out) + mb_strlen($mots[$i]) + 1 <= $max - 2; $i++) $out .= ($out === '' ? '' : ' ') . $mots[$i];
        return ($deb > 0 ? '…' : '') . $out . ($i < count($mots) ? '…' : '');
    }
    for ($i = $mieux + 1; $i < count($ph) && mb_strlen($x) + mb_strlen($ph[$i]) + 1 <= $max; $i++) $x .= ' ' . $ph[$i];
    return $x;
}

/** v37.42 : la page d'accueil d'un média — l'hôte de sa recherche s'il en a une, sinon https://domaine/. */
function cfo_vp_accueil(array $s): string {
    $p = !empty($s['flux']) ? parse_url(str_replace('{q}', 'x', (string)$s['flux'])) : null;
    if (is_array($p) && !empty($p['host'])) return strtolower($p['scheme'] ?? 'https') . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . '/';
    return 'https://' . $s['domaine'] . '/';
}

/** Le média d'un domaine, d'après le fichier de sources (www. et sous-domaines compris). */
function cfo_vp_media(array $cfg, string $hote, string $chemin = ''): ?array {
    $hote = strtolower(preg_replace('/^(www|m|web|mobile|fr|ar)\./', '', $hote));
    $chemin = strtolower(trim($chemin, '/'));
    $trouve = null;
    foreach ($cfg['sources'] ?? [] as $s) {
        $d = strtolower($s['domaine'] ?? '');
        if ($d === '' || ($hote !== $d && substr($hote, -strlen($d) - 1) !== '.' . $d)) continue;
        //  v37.111 — plusieurs pages Facebook : celle dont le chemin ouvre l'adresse ; sinon la source « tout le site »
        $c = strtolower((string)($s['chemin'] ?? ''));
        if ($c !== '') { if ($chemin === $c || str_starts_with($chemin, $c . '/')) return $s; continue; }
        $trouve = $trouve ?? $s;
    }
    return $trouve;
}

/**
 * Les RÉSULTATS d'un moteur (Google Actualités, Bing Actualités — servis en RSS)
 * → articles. null si la réponse n'est pas une liste de résultats (page de
 * consentement, de blocage…) : on le dit, on ne l'invente pas. Les pages des
 * journaux, elles, ne sont jamais lues ici (v37.42) : elles passent par
 * cfo_vp_lire_html.
 */
function cfo_vp_lire_rss(string $xml, array $req, array $cfg): ?array {
    $items = cfo_vp_items_rss($xml);
    if ($items === null) return null;
    $out = [];
    foreach ($items as $it) {
        $url = cfo_vp_lien_moteur($it['lien']);
        if (!preg_match('#^https?://#i', $url)) continue;            // ni javascript:, ni data:
        $titre = trim(html_entity_decode(strip_tags($it['titre']), ENT_QUOTES, 'UTF-8'));
        $srcNom = $it['source']; $srcUrl = $it['source_url'];
        $hote = parse_url($srcUrl ?: $url, PHP_URL_HOST) ?: '';
        $media = cfo_vp_media($cfg, $hote, $srcUrl ? '' : (string)parse_url($url, PHP_URL_PATH));
        // Google Actualités suffixe le titre par « - Nom du média »
        if ($srcNom !== '' && mb_substr($titre, -mb_strlen(' - ' . $srcNom)) === ' - ' . $srcNom) $titre = trim(mb_substr($titre, 0, -mb_strlen(' - ' . $srcNom)));
        $extrait = trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($it['description']), ENT_QUOTES, 'UTF-8')));
        if ($srcNom !== '' && $extrait !== '' && cfo_vp_norm($extrait) === cfo_vp_norm($titre . ' ' . $srcNom)) $extrait = '';
        $ts = strtotime($it['date']) ?: null;
        if ($titre === '') continue;
        $out[] = ['titre' => $titre, 'url' => $url, 'source' => $media['nom'] ?? ($srcNom ?: ($req['nom'] ?? $hote)),
                  'domaine' => preg_replace('/^www\./', '', strtolower($hote)), 'portee' => $media['portee'] ?? 'autre',
                  'ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null,
                  'extrait' => mb_strlen($extrait) > 280 ? rtrim(mb_substr($extrait, 0, 277)) . '…' : $extrait,
                  'specifique' => !empty($req['specifique']), 'langue' => $req['langue'] ?? 'fr'];
    }
    return $out;
}

/** v37.42 : les <item> d'une liste de résultats → champs bruts. SimpleXML s'il est là, sinon lecture de secours. */
function cfo_vp_items_rss(string $xml): ?array {
    $debut = substr(ltrim($xml), 0, 400);
    if (stripos($debut, '<rss') === false && stripos($debut, '<?xml') === false) return null;
    if (!function_exists('simplexml_load_string')) return cfo_vp_items_rss_brut($xml);       // php-xml absent
    $prec = libxml_use_internal_errors(true);
    $doc = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NOCDATA | LIBXML_NONET);
    libxml_clear_errors(); libxml_use_internal_errors($prec);
    if ($doc === false || !isset($doc->channel)) return null;
    $out = [];
    foreach ($doc->channel->item as $it) {
        $out[] = ['titre' => (string)$it->title, 'lien' => trim((string)$it->link), 'date' => (string)$it->pubDate, 'description' => (string)$it->description,
                  'source' => trim((string)$it->source), 'source_url' => (string)($it->source['url'] ?? '')];
    }
    return $out;
}

/** La même lecture sans SimpleXML (php-xml absent du serveur). Un flux tronqué ou cassé : null. */
function cfo_vp_items_rss_brut(string $xml): ?array {
    if (!preg_match('#<channel\b.*</channel>#is', $xml)) return null;
    $champ = function (string $bloc, string $balise): string {
        if (!preg_match('#<' . $balise . '\b[^>]*>(.*?)</' . $balise . '>#is', $bloc, $m)) return '';
        if (preg_match('#^\s*<!\[CDATA\[(.*?)\]\]>\s*$#s', $m[1], $c)) return $c[1];
        return html_entity_decode($m[1], ENT_QUOTES | ENT_XML1, 'UTF-8');
    };
    $out = [];
    preg_match_all('#<item\b[^>]*>(.*?)</item>#is', $xml, $mm);
    foreach ($mm[1] as $b) {
        $su = preg_match('#<source\b[^>]*\burl\s*=\s*"([^"]*)"#i', $b, $m) ? html_entity_decode($m[1], ENT_QUOTES | ENT_XML1, 'UTF-8') : '';
        $out[] = ['titre' => $champ($b, 'title'), 'lien' => trim($champ($b, 'link')), 'date' => $champ($b, 'pubDate'), 'description' => $champ($b, 'description'),
                  'source' => trim($champ($b, 'source')), 'source_url' => $su];
    }
    return $out;
}

/** v37.42 : Bing Actualités enrobe le lien (apiclick.aspx?…&url=https%3a%2f%2f…) — on rend celui du journal. */
function cfo_vp_lien_moteur(string $lien): string {
    $p = parse_url($lien);
    if (is_array($p) && preg_match('/(^|\.)bing\.com$/i', (string)($p['host'] ?? '')) && !empty($p['query'])) {
        parse_str((string)$p['query'], $q);
        if (isset($q['url']) && is_string($q['url']) && preg_match('#^https?://#i', $q['url'])) return $q['url'];
    }
    return $lien;
}

/**
 * Le tri. Un article reste s'il vient d'une requête qui exigeait le lieu exact,
 * s'il nomme un lieu du bien, ou s'il parle de Marrakech ET d'un sujet foncier.
 * Score : lieu nommé ×5 (CE bien d'abord), sujet ×1, presse locale +2, récent (90 j) +2 / (1 an) +1.
 * Trop vieux (au-delà de la fenêtre) : écarté. Doublons (même titre, même lien) : fusionnés.
 */
function cfo_vp_selection(array $articles, array $lieux, array $sujets, array $cfg, ?int $maintenant = null): array {
    $maintenant = $maintenant ?? time();
    $fenetre = (int)($cfg['fenetre_jours'] ?? 730) * 86400;
    $L = array_values(array_filter(array_map('cfo_vp_lieu_normes', $lieux)));   // v37.226 : chaque lieu dans toutes ses graphies
    $articles = cfo_vp_fusionner_doublons($articles, $lieux);
    //  v37.121 : un sujet est reconnu par lui-même OU l'un de ses synonymes (« Grand Stade » ← « Mondial 2030 », « stades »)
    $S = array_values(array_filter(array_map(fn($s) => array_values(array_filter(array_map('cfo_vp_norm', cfo_vp_variantes($s)))),
        array_merge($sujets, cfo_vp_grands_projets($cfg, 'fr'), cfo_vp_grands_projets($cfg, 'ar')))));
    $vus = []; $garde = [];
    foreach ($articles as $a) {
        //  v37.138 — TROIS CIRCUITS : les annonces et les signaux sociaux ont leurs propres critères (cfo_vp_annonces, cfo_vp_signaux) ;
        //  ils ne passent plus par la note « projet » des actualités
        if (in_array($a['portee'] ?? '', CFO_VP_HORS_ACTUALITES, true)) continue;
        if ($a['ts'] !== null && $maintenant - $a['ts'] > $fenetre) continue;
        $txt = cfo_vp_norm($a['titre'] . ' ' . $a['extrait']);
        $nl = count(array_filter($L, fn($g) => (bool)array_filter($g, fn($l) => mb_strpos($txt, $l) !== false)));
        $ns = count(array_filter($S, fn($vs) => (bool)array_filter($vs, fn($s) => mb_strpos($txt, $s) !== false)));
        $zone = mb_strpos($txt, 'marrakech') !== false || mb_strpos($txt, cfo_vp_norm('مراكش')) !== false;
        //  v37.123 : « large » (les candidats que l'IA vérifie ensuite) — un article de Marrakech sans sujet reconnu passe aussi
        if (!$a['specifique'] && !$nl && !($ns && $zone) && !(!empty($cfg['large']) && $zone)) continue;
        $cle = mb_substr(cfo_vp_norm($a['titre']), 0, 70);
        if (isset($vus[$cle]) || isset($vus[$a['url']])) continue;
        $vus[$cle] = $vus[$a['url']] = true;
        $age = $a['ts'] !== null ? ($maintenant - $a['ts']) / 86400 : null;
        //  v37.136 — « LE RÉSULTAT EST NUL » : un terrain de proximité de 2023, SANS DATE LUE, passait devant le Mondial 2030. Récent +2 (90 j)
        //  / +1 (1 an), sans date −1 (les dates écrites dans les pages sont maintenant lues : au-delà de la fenêtre, écarté) ; le bonus
        //  « presse locale » ne vaut que pour un article qui nomme le lieu (sinon Le360 perdait face aux échos locaux du même sujet)
        $a['score'] = 5 * $nl + $ns + ($a['portee'] === 'locale' && ($nl || $a['specifique']) ? 2 : 0)
                    + ($age === null ? -1 : ($age <= 90 ? 2 : ($age <= 365 ? 1 : 0)))
                    //  v37.226 : trouvé en cherchant le nom exact de la commune, mais ni le titre ni l'extrait ne la montrent (Google n'a pas d'extrait) :
                    //  il parle d'elle dans son texte — il ne finit plus derrière les généralités
                    + ($a['specifique'] && !$nl ? 3 : 0);
        //  v37.229 — UN PONT N'EST PAS UNE COUPURE DE COURANT : les deux nomment la commune, donc la même note, et le plus récent gagnait
        $a['genre'] = cfo_vp_genre($a);
        if (in_array($a['genre'], ['coupure', 'divers'], true)) $a['score'] -= 5;
        elseif ($a['genre'] !== '' && ($nl || $a['specifique'])) $a['score'] += ($a['genre'] === 'projet' ? 3 : 2) + (cfo_vp_evolution_majeure($a) ? 1 : 0);
        $a['nomme'] = $nl > 0;
        //  v37.121 : un article qui ne nomme pas le lieu mais parle d'un catalyseur de la zone (Grand Stade, LGV…) — dit « zone »
        $a['zone'] = !$nl && !$a['specifique'];
        $garde[] = $a;
    }
    $ordre = fn($x, $y) => [$y['score'], $y['ts'] ?? 0] <=> [$x['score'], $x['ts'] ?? 0];
    usort($garde, $ordre);
    //  v37.136 — UNE MÊME HISTOIRE, UNE PLACE (deux de plus au plus, en fin de liste) : dix articles « Grand Stade · Mondial 2030 » prenaient
    //  dix places sur vingt. Même histoire = titres qui partagent plus de la moitié de leurs mots significatifs.
    $mots = function (string $t): array { $o = []; foreach (preg_split('/\s+/u', cfo_vp_norm($t)) as $w) if (mb_strlen($w) >= 4) $o[$w] = true; return $o; };
    $uniques = []; $echos = []; $vusM = []; $parGenre = ['coupure' => 0, 'divers' => 0];
    foreach ($garde as $a) {
        $m = $mots($a['titre']); $echo = false;
        //  v37.229 : la dernière coupure annoncée et deux faits divers suffisent — les suivants passent en fin de liste, comme des échos
        if (isset($parGenre[$a['genre']]) && ++$parGenre[$a['genre']] > ($a['genre'] === 'coupure' ? 1 : 2)) { $echos[] = $a; continue; }
        foreach ($vusM as $v) { $inter = count(array_intersect_key($m, $v)); $union = count($m + $v);
            if ($union > 0 && $inter / $union >= 0.5) { $echo = true; break; } }
        if ($echo) $echos[] = $a; else { $uniques[] = $a; $vusM[] = $m; }
    }
    $garde = array_merge($uniques, $echos);
    //  v37.121 — des places GARDÉES pour la zone : les articles qui nomment le lieu prenaient les 15 places, un chantier à 7,5
    //  milliards autour du Grand Stade n'avait aucune chance. Jusqu'à quota_zone places pour eux (les meilleurs), le reste au lieu ;
    //  une catégorie qui manque laisse ses places à l'autre.
    $max = (int)($cfg['max_articles'] ?? 15);
    //  v37.138 — LE CONTEXTE GÉNÉRAL PLAFONNÉ EN ÉVÉNEMENTS : au plus 4 histoires distinctes (pas 4 articles du même fait) ; les échos d'une
    //  histoire de contexte sont écartés. Exception, 2 au plus : une évolution majeure documentée (financement, marché attribué, tracé, travaux)
    $maxEv = max(1, (int)($cfg['max_evenements_zone'] ?? 4));
    $zoneU = array_values(array_filter($uniques, fn($a) => $a['zone']));
    $zoneA = array_slice($zoneU, 0, $maxEv); $extra = 0;
    foreach (array_slice($zoneU, $maxEv) as $a) if ($extra < 2 && cfo_vp_evolution_majeure($a)) { $a['majeur'] = true; $zoneA[] = $a; $extra++; }
    $lieu = array_values(array_filter($garde, fn($a) => !$a['zone']));
    $k = min(count($zoneA), max(0, (int)($cfg['quota_zone'] ?? 5)));
    $pris = array_slice($lieu, 0, $max - $k);
    $pris = array_merge($pris, array_slice($zoneA, 0, $max - count($pris)));
    //  v37.136 : les échos d'une même histoire viennent APRÈS les histoires différentes (l'ordre de $garde), pas mêlés par le score
    $rang = []; foreach ($garde as $i => $a) $rang[$a['url']] = $i;
    $echoU = []; foreach ($echos as $a) $echoU[$a['url']] = true;
    usort($pris, fn($x, $y) => [isset($echoU[$x['url']]) ? 1 : 0, $y['score'], $y['ts'] ?? 0] <=> [isset($echoU[$y['url']]) ? 1 : 0, $x['score'], $x['ts'] ?? 0]);
    return array_map(function ($a) { $a['exact'] = !empty($a['specifique']); unset($a['ts'], $a['specifique'], $a['a_verifier']); return $a; }, $pris);
}


/**
 * v37.226 — LE MÊME ARTICLE PAR DEUX PORTES (Google sans extrait ; le journal avec le passage qui nomme la commune) : le premier vu gagnait
 * et le passage était perdu. Une seule ligne, la plus riche — elle nomme le lieu, son lien est celui du journal —, avec ce que l'autre
 * apporte (la date, « trouvé par le nom exact »). La place dans la liste reste celle du premier.
 */
function cfo_vp_fusionner_doublons(array $articles, array $lieux): array {
    $par = []; $out = [];
    $rang = fn(array $a) => [cfo_vp_nomme(($a['titre'] ?? '') . ' ' . ($a['extrait'] ?? ''), $lieux) ? 1 : 0, !empty($a['cite']) ? 1 : 0,
                             str_contains((string)($a['domaine'] ?? '') . (string)parse_url((string)($a['url'] ?? ''), PHP_URL_HOST), 'google.') ? 0 : 1];
    foreach ($articles as $a) {
        $cle = in_array($a['portee'] ?? '', CFO_VP_HORS_ACTUALITES, true) ? '' : mb_substr(cfo_vp_norm((string)$a['titre']), 0, 70);
        if ($cle === '' || !isset($par[$cle])) { if ($cle !== '') $par[$cle] = count($out); $out[] = $a; continue; }
        $k = $par[$cle]; $b = $out[$k];
        $g = $rang($a) > $rang($b) ? $a : $b; $p = $g === $a ? $b : $a;
        if (($g['ts'] ?? null) === null && ($p['ts'] ?? null) !== null) { $g['ts'] = $p['ts']; $g['date'] = $p['date'] ?? null; }
        if (($g['extrait'] ?? '') === '') $g['extrait'] = $p['extrait'] ?? '';
        $g['specifique'] = !empty($g['specifique']) || !empty($p['specifique']);
        if (isset($p['memoire']) && !isset($g['memoire'])) $g['memoire'] = $p['memoire'];
        $out[$k] = $g;
    }
    return $out;
}

/**
 * v37.169 — LES NOUVEAUX D'ABORD : parmi les $max candidats que l'IA note, la moitié au plus est réservée aux articles vus pour la
 * première fois depuis la revue précédente ($neufs), choisis par cfo_vp_selection (large, jusqu'à 12 histoires de la zone) ; les autres
 * places, aux candidats habituels (sans doublon). Aucun neuf retenu : les candidats habituels, inchangés.
 */
function cfo_vp_candidats_neufs(array $candidats, array $neufs, array $lieux, array $sujets, array $cfg, int $max, ?int $maintenant = null): array {
    if (!$neufs) return $candidats;
    $nc = cfo_vp_selection($neufs, $lieux, $sujets, ['max_articles' => intdiv($max, 2), 'quota_zone' => intdiv($max, 4), 'max_evenements_zone' => 12, 'large' => true] + $cfg, $maintenant);
    if (!$nc) return $candidats;
    $pris = array_flip(array_map('strval', array_column($nc, 'url')));
    return array_slice(array_merge(array_map(fn($a) => $a + ['neuf' => true], $nc), array_values(array_filter($candidats, fn($c) => !isset($pris[(string)$c['url']])))), 0, $max);
}

/**
 * v37.139 — LES AUTRES ORTHOGRAPHES ARABES d'un lieu : la hamza des prénoms qui forment les noms de lieux (« ابراهيم » / « إبراهيم »,
 * « اسماعيل » / « إسماعيل », « ادريس » / « إدريس », « احمد » / « أحمد »…), dans les deux sens. → les variantes (sans l'original)
 */
function cfo_vp_orthographes_ar(string $l): array {
    static $paires = [['ابراهيم', 'إبراهيم'], ['اسماعيل', 'إسماعيل'], ['ادريس', 'إدريس'], ['احمد', 'أحمد'], ['امين', 'أمين'], ['ايت', 'آيت'], ['اولاد', 'أولاد'], ['اكادير', 'أكادير']];
    $out = [];
    foreach ($paires as [$sans, $avec]) {
        $re = fn($w) => '/(?<![\p{L}])' . preg_quote($w, '/') . '(?![\p{L}])/u';
        if (preg_match($re($sans), $l)) $out[] = preg_replace($re($sans), $avec, $l);
        elseif (preg_match($re($avec), $l)) $out[] = preg_replace($re($avec), $sans, $l);
    }
    return array_values(array_unique(array_filter($out, fn($v) => $v !== $l)));
}

/**
 * v37.166 — LES AUTRES GRAPHIES FRANÇAISES d'un lieu marocain (transcriptions de l'arabe) : « Ouahat » / « Wahat », « Brahim » / « Ibrahim »,
 * « Oulad » / « Ouled », « Ait » / « Aït »… Une substitution à la fois (la plus courante d'abord). → les variantes (sans l'original)
 */
function cfo_vp_orthographes_fr(string $l): array {
    static $paires = [['ouahat', 'wahat'], ['brahim', 'ibrahim'], ['oulad', 'ouled'], ['ait', 'aït'], ['tamansourt', 'tamensourt'], ['loudaya', 'loudaia']];
    $out = [];
    foreach ($paires as [$a, $b]) {
        if ($a === $b) continue;
        foreach ([[$a, $b], [$b, $a]] as [$de, $vers]) {
            $re = '/(?<![\p{L}])' . preg_quote($de, '/') . '(?![\p{L}])/iu';
            if (!preg_match($re, $l, $m)) continue;
            $rempl = preg_match('/^\p{Lu}/u', $m[0]) ? mb_strtoupper(mb_substr($vers, 0, 1)) . mb_substr($vers, 1) : $vers;
            $out[] = (string)preg_replace($re, $rempl, $l, 1);
            break;
        }
    }
    return array_values(array_unique(array_filter($out, fn($v) => cfo_vp_norm($v) !== cfo_vp_norm($l))));
}

/** v37.138 — les portées qui ne sont pas des actualités : chacune son circuit. */
const CFO_VP_HORS_ACTUALITES = ['annonces', 'reseau', 'forum'];

/** v37.138 — une évolution MAJEURE documentée (l'exception au plafond du contexte) : financement, marché attribué, tracé, démarrage des travaux. */
function cfo_vp_evolution_majeure(array $a): bool {
    $t = cfo_vp_norm(($a['titre'] ?? '') . ' ' . ($a['extrait'] ?? ''));
    foreach (['milliard', 'mmdh', 'millions de dirhams', 'financement', 'enveloppe de', 'marche attribue', 'remporte le marche', 'decroche', 'attribution du marche',
              'appel d\'offres', 'trace', 'demarrage des travaux', 'lancement des travaux', 'debut des travaux', 'premiere pierre',
              cfo_vp_norm('مليار'), cfo_vp_norm('مليون درهم'), cfo_vp_norm('صفقة'), cfo_vp_norm('تمويل'), cfo_vp_norm('انطلاق الأشغال'), cfo_vp_norm('انطلاقة أشغال'),
              cfo_vp_norm('مسار'), cfo_vp_norm('طلب عروض')] as $m)
        if ($m !== '' && preg_match('/(^|\s)' . preg_quote($m, '/') . '/u', $t)) return true;
    return false;
}

/**
 * v37.229 — DE QUOI PARLE L'ARTICLE, pour le tri seulement (l'IA garde le dernier mot) : « coupure » (courant, eau), « divers » (accident, crime,
 * fête…), « projet » (route, pont, plan d'aménagement, marché, équipement — dit par le TITRE), « evoque » (dit par le passage lu), « » sinon.
 * Un titre de fait divers qui nomme un projet (« … condamné : urbanisme ») reste un projet ; une coupure et un accident, jamais.
 */
function cfo_vp_genre(array $a): string {
    static $r = null;
    if ($r === null) {
        $ar = fn(string $mots) => implode('|', array_map(fn($m) => preg_quote(cfo_vp_norm($m), '/'), explode(',', $mots)));
        $r = [
            'coupure' => '/(انقطاع|قطع|توقف|توقيف).{0,25}(كهرب|الماء)|(^|[^\p{L}])(coupures?|interruptions?)[^.]{0,25}(electri|courant|eau)/u',
            'accident' => '/' . $ar('حادثة سير,حوادث السير,حادث سير,تنهي حياة,تودي بحياة,يودي بحياة,مصرع,جثة') . '|(^|[^\p{L}])(accidents?|cadavre|noyade)([^\p{L}]|$)/u',
            'divers' => '/' . $ar('وفاة,اعتقال,توقيف,سرقة,بالحبس,بالسجن,مخدرات,انتحار,حريق,الدرك,الشرطة,توشيح,تعزية,مهرجان,كرة القدم,دوري') . '|(^|[^\p{L}])(deces|meurtre|arrestations?|interpelle\w*|vols?|drogue|incendie|obseques|condoleances|festival|football|condamne\w*)([^\p{L}]|$)/u',
            'projet' => '/' . $ar('قنطر,قناطر,طريق مداري,الطريق السيار,طرق إضافية,الطرقي,طرقي ,البنية التحتية,البنيات التحتية,تهيئة,التعمير,تأهيل,صفقة,السكة الحديدية,القطار,تجزئة,استثمار,المنطقة الصناعية,لوجستي,نزع الملكية,التطهير السائل,الصرف الصحي,الماء الصالح,ملعب,ملاعب,مونديال,مشروع,مشاريع,العقار,المطار,الاختناق المروري,الضغط المروري')
                . '|(^|[^\p{L}])(ponts?|rocades?|routes?|routier\w*|autoroutes?|voies? express|echangeurs?|amenagements?|sdau|urbanisme|zonage|marche attribue|appel d\'offres|lotissements?|investissements?|zones? industrielles?|expropriations?|assainissement|eau potable|lgv|gare|stades?|mondial|projets?|foncier\w*|immobilier\w*|aeroport)([^\p{L}]|$)/u',
        ];
    }
    $t = cfo_vp_norm((string)($a['titre'] ?? ''));
    if (preg_match($r['coupure'], $t)) return 'coupure';
    if (preg_match($r['accident'], $t)) return 'divers';
    if (preg_match($r['projet'], $t)) return 'projet';
    $evoque = (bool)preg_match($r['projet'], cfo_vp_norm((string)($a['extrait'] ?? '')));   // le titre dit « incendie », le passage « lotissement » : à lire
    return $evoque ? 'evoque' : (preg_match($r['divers'], $t) ? 'divers' : '');
}

/**
 * v37.141 — une PAGE DE LISTE d'un portail d'annonces (pas une annonce) : « Découvrez 17 annonces… », « Ventes immobilières à … »,
 * « 36 إعلان », ou une adresse de rubrique (Avito : une annonce finit par « <numéro>.htm » ; Mubawab : « /a/<numéro> »).
 */
function cfo_vp_page_de_liste(string $titre, string $url): bool {
    $t = cfo_vp_norm($titre);
    if (preg_match('/(^|\s)(decouvrez|\d+\s+annonces?|toutes les annonces|annonces? (a vendre|immobilieres?|de vente)|ventes? immobilieres?|resultats? de recherche)(\s|$|:)/u', $t)) return true;
    if (preg_match('/\d+\s*' . preg_quote(cfo_vp_norm('إعلان'), '/') . '|' . preg_quote(cfo_vp_norm('إعلانات'), '/') . '|' . preg_quote(cfo_vp_norm('اكتشف'), '/') . '/u', $t)) return true;
    $h = strtolower((string)parse_url($url, PHP_URL_HOST)); $p = (string)parse_url($url, PHP_URL_PATH);
    if (preg_match('/(^|\.)avito\.ma$/', $h) && !preg_match('/\d{5,}\.htm$/', $p) && !preg_match('#/a/\d+#', $p)) return true;
    if (preg_match('/(^|\.)mubawab\.ma$/', $h) && !preg_match('#/(a|pa)/\d+#', $p)) return true;
    return false;
}

/** v37.138 — un nombre écrit à la marocaine (« 1 200 000 », « 1.200.000 », « 1,2 ») → float, ou null. */
function cfo_vp_nombre(string $n): ?float {
    $n = trim(str_replace(["\u{00A0}", "\u{202F}"], ' ', $n));
    if ($n === '') return null;
    if (preg_match('/^\d{1,3}([ .]\d{3})+$/', $n)) return (float)preg_replace('/[ .]/', '', $n);   // milliers séparés
    $n = str_replace(' ', '', $n);
    if (preg_match('/^\d+,\d+$/', $n)) return (float)str_replace(',', '.', $n);                    // décimale à virgule
    if (preg_match('/^\d+(\.\d+)?$/', $n)) return (float)$n;
    return null;
}

/**
 * v37.138 — LE CIRCUIT ANNONCES. Une annonce n'est PAS un comparable : on en extrait ce qu'elle dit — prix DEMANDÉ (total et/ou au m²),
 * surface, lieu, date, type, zonage, constructibilité, titre foncier, accès — et ce qu'elle ne dit pas reste null (« inconnu »).
 * Le prix au m² n'est CALCULÉ (marqué) que si le prix total et la surface sont tous deux écrits. Doublons (même lien, même prix + surface,
 * même titre) fusionnés. Hors Marrakech et sans lieu du bien : écartée. Le classement comparable / indication se fait côté application
 * (elle connaît la surface et le zonage du bien). → 15 au plus, celles qui nomment le lieu d'abord.
 */
function cfo_vp_annonces(array $articles, array $lieux, ?int $maintenant = null): array {
    $L = array_values(array_filter(array_map('cfo_vp_norm', $lieux)));
    $out = []; $vus = [];
    foreach ($articles as $a) {
        if (($a['portee'] ?? '') !== 'annonces' || !preg_match('#^https?://#i', (string)($a['url'] ?? ''))) continue;
        $brut = trim(($a['titre'] ?? '') . ' — ' . ($a['extrait'] ?? ''));
        $txt = cfo_vp_norm($brut);
        $lieu = null; foreach ($lieux as $i => $l) if (isset($L[$i]) && $L[$i] !== '' && mb_strpos($txt, $L[$i]) !== false) { $lieu = $l; break; }
        //  la ville : dans le texte, ou dans la rubrique de l'adresse de l'annonce (« avito.ma/fr/marrakech/terrains/… »)
        $marrakech = mb_strpos($txt, 'marrakech') !== false || mb_strpos($txt, cfo_vp_norm('مراكش')) !== false
                  || (bool)preg_match('#/marrakech(?:[/_-]|$)#i', (string)parse_url((string)$a['url'], PHP_URL_PATH));
        if ($lieu === null && !$marrakech) continue;
        $reste = $brut;
        //  prix au m² écrit (« 180 DH/m² », « 1 200 dh le m2 », « 900 درهم للمتر »)
        $pm2 = null;
        //  un NOMBRE : milliers séparés par espace ou point (« 1 200 »), ou décimal ; jamais collé à un autre chiffre (« RN9, 180 » ≠ « 9,180 »)
        $NB = '(?<![\d.,])(\d{1,3}(?:[ .\x{A0}\x{202F}]\d{3})+|\d+(?:[.,]\d+)?)';
        if (preg_match('/' . $NB . '\s*(?:dh|mad|dirhams?|درهم)\s*(?:\/|par|le|du|لل|في)\s*(?:m²|m2|mètre|metre|متر|م²)/iu', $reste, $m)) {
            $pm2 = cfo_vp_nombre($m[1]); $reste = str_replace($m[0], ' ', $reste);
        }
        //  prix total (« 1,2 MDH », « 2,5 millions de dirhams », « 1 200 000 DH », « مليون درهم »)
        $total = null;
        if (preg_match('/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:mdh|m\s?dh|millions?(?:\s+de)?\s*(?:dh|mad|dirhams?)|مليون\s*درهم)/iu', $reste, $m)) { $x = cfo_vp_nombre($m[1]); $total = $x !== null ? $x * 1e6 : null; }
        elseif (preg_match('/(?<![\d.,])(\d{1,3}(?:[ .\x{A0}\x{202F}]\d{3})+|\d{5,})\s*(?:dh|mad|dirhams?|درهم)/iu', $reste, $m)) { $x = cfo_vp_nombre($m[1]); $total = ($x !== null && $x >= 10000) ? $x : null; }
        //  surface (« 1 ha », « 2,5 hectares », « 5 000 m² », « 3 هكتارات », « 800 متر مربع »)
        $surf = null;
        if (preg_match('/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(?:ha\b|hectares?|هكتار)/iu', $reste, $m)) { $x = cfo_vp_nombre($m[1]); $surf = $x !== null ? $x * 10000 : null; }
        elseif (preg_match('/(?<![\d.,])(\d{1,3}(?:[ .\x{A0}\x{202F}]\d{3})+|\d+)\s*(?:m²|m2\b|mètres? carrés|metres? carres|متر مربع|م²)/iu', $reste, $m)) $surf = cfo_vp_nombre($m[1]);
        $calcule = false;
        if ($pm2 === null && $total !== null && $surf) { $pm2 = round($total / $surf); $calcule = true; }
        $type = null;
        foreach (['appartement' => '/appartement|studio|شقة/u', 'villa' => '/\bvilla\b|فيلا/u', 'maison' => '/\bmaison\b|riad|منزل|دار\b/u', 'local' => '/\blocal\b|entrepot|depot|مستودع|محل/u',
                  'ferme' => '/\bferme\b|exploitation agricole|ضيعة/u', 'terrain' => '/terrain|\blot\b|lotissement|parcelle|أرض|ارض|بقعة|قطعة/u'] as $k => $re)
            if (preg_match($re, $txt)) { $type = $k; break; }
        //  v37.180 — « Terrain de 813 m² pour votre villa familiale », « LOT DE VILLA », « projet de villa jumelée » : un TERRAIN — le titre qui
        //  nomme le terrain avant tout bâti l'emporte sur la villa citée comme projet (ces annonces étaient écartées comme des villas)
        if (in_array($type, ['villa', 'maison', 'appartement'], true)) {
            $tt = cfo_vp_norm((string)($a['titre'] ?? ''));
            if (preg_match('/terrain|\blot\b|lotissement|parcelle|أرض|ارض|بقعة|قطعة/u', $tt, $mt, PREG_OFFSET_CAPTURE)) {
                $bati = preg_match('/appartement|studio|\bvilla\b|\bmaison\b|riad|شقة|فيلا|منزل/u', $tt, $mb, PREG_OFFSET_CAPTURE) ? $mb[0][1] : PHP_INT_MAX;
                if ($mt[0][1] < $bati) $type = preg_match('/\bferme\b|ضيعة/u', $tt) ? 'ferme' : 'terrain';
            }
        }
        //  v37.141 — « CES RÉSULTATS SONT NULS : MAISONS, APPARTEMENTS… » : le circuit des annonces ne garde que les TERRAINS (terrain, lot, ferme) ;
        //  un bien bâti, ou une annonce sans type reconnu, n'est pas un prix de terrain — écarté (ce n'est même pas une indication utile)
        if (!in_array($type, ['terrain', 'ferme'], true)) continue;
        //  … et jamais une PAGE DE LISTE (« Découvrez 17 annonces pour Ventes Immobilières à … », « 36 إعلان ») : son « prix » et sa « surface »
        //  sont ceux d'une annonce quelconque de la liste, pas un prix
        if (cfo_vp_page_de_liste((string)($a['titre'] ?? ''), (string)$a['url'])) continue;
        //  un prix au m² invraisemblable pour un terrain (moins de 20 ou plus de 30 000 DH/m²) n'est pas gardé comme prix
        $incoherent = false;
        if ($pm2 !== null && ($pm2 < 20 || $pm2 > 30000)) { $pm2 = null; $calcule = false; $incoherent = true; }
        $zonage = null;
        if (preg_match('/\b(r ?\+ ?\d|shl ?\d|sa ?\d)\b/u', $txt, $m)) $zonage = strtoupper(str_replace(' ', '', $m[1]));
        elseif (preg_match('/zone (villas?|immeubles?|industrielle|touristique|agricole|logistique)/u', $txt, $m)) $zonage = 'zone ' . $m[1];
        elseif (preg_match('/\bagricole\b|فلاحي/u', $txt)) $zonage = 'agricole';
        $constr = preg_match('/non constructible|inconstructible|غير قابل/u', $txt) ? 'non constructible' : (preg_match('/\bconstructible\b|قابل للبناء/u', $txt) ? 'constructible' : null);
        $tf = preg_match('/non titr|melkia|ملكية/u', $txt) ? 'non titré / melkia' : (preg_match('/\btitre\b|\btitree?\b|titre foncier|محفظ/u', $txt) ? 'titré' : null);
        $acces = [];
        if (preg_match('/\b(rn ?\d{1,3}|rr ?\d{1,3})\b/u', $txt, $m)) $acces[] = strtoupper(str_replace(' ', '', $m[1]));
        if (preg_match('/facade|façade|واجهة/u', $txt)) $acces[] = 'façade';
        if (preg_match('/route (de [a-z]+|goudronnee|principale)/u', $txt, $m)) $acces[] = 'route ' . $m[1];
        if (preg_match('/\bpiste\b/u', $txt)) $acces[] = 'piste';
        //  doublons : même lien, même prix + surface, même titre
        $cles = [(string)$a['url'], mb_substr(cfo_vp_norm((string)($a['titre'] ?? '')), 0, 60)];
        if (($total || $pm2) && $surf) $cles[] = 'ps|' . ($total ?: $pm2) . '|' . $surf;
        $dbl = false; foreach ($cles as $k) if ($k !== '' && isset($vus[$k])) $dbl = true;
        if ($dbl) continue;
        foreach ($cles as $k) if ($k !== '') $vus[$k] = true;
        $out[] = ['titre' => (string)($a['titre'] ?? ''), 'url' => (string)$a['url'], 'source' => (string)($a['source'] ?? ''), 'domaine' => (string)($a['domaine'] ?? ''), 'portee' => 'annonces',
                  'date' => $a['date'] ?? (isset($a['ts']) && $a['ts'] ? gmdate('Y-m-d', (int)$a['ts']) : null), 'extrait' => (string)($a['extrait'] ?? ''),
                  'prix_demande' => $total !== null ? (int)round($total) : null, 'prix_m2' => $pm2 !== null ? (int)round($pm2) : null, 'prix_m2_calcule' => $calcule,
                  'surface_m2' => $surf !== null ? (int)round($surf) : null, 'lieu' => $lieu, 'marrakech' => $marrakech, 'type' => $type, 'zonage' => $zonage,
                  'constructibilite' => $constr, 'titre_foncier' => $tf, 'acces' => $acces ?: null, 'memoire' => $a['memoire'] ?? null, 'prix_incoherent' => $incoherent,
                  'niveau' => 'titre et extrait (moteur de recherche)'];
    }
    usort($out, fn($x, $y) => [$y['lieu'] !== null ? 1 : 0, ($y['prix_demande'] || $y['prix_m2']) ? 1 : 0, (string)$y['date']]
                            <=> [$x['lieu'] !== null ? 1 : 0, ($x['prix_demande'] || $x['prix_m2']) ? 1 : 0, (string)$x['date']]);
    return array_slice($out, 0, 15);
}

/**
 * v37.138 — LE CIRCUIT SIGNAUX SOCIAUX (réseaux sociaux, forums). Gardés SEULEMENT s'ils nomment un lieu du bien et ont une adresse ;
 * dédupliqués ; le niveau de lecture est dit : un résultat de moteur (titre et extrait) ne prouve ni l'accès au post complet ni sa
 * véracité. Rien de pertinent : liste vide (leur présence n'est jamais forcée). → 5 au plus, les plus récents d'abord.
 */
/**
 * v37.143 — UNE PUBLICATION, PAS UNE PAGE : « Commune Ouahat Sidi Brahim | Facebook », sa page « à propos », ses « mentions » ou une page
 * de profil ne disent rien de neuf (ce sont des SOURCES, rangées dans « Sources proposées ») ; une publication, une vidéo, un fil de forum
 * disent quelque chose. Elles prenaient les 5 places des signaux, faute de date pour les départager.
 */
function cfo_vp_signal_publication(string $url, string $titre): bool {
    $h = strtolower((string)parse_url($url, PHP_URL_HOST));
    $p = strtolower(trim(rawurldecode((string)parse_url($url, PHP_URL_PATH)), '/'));
    $seg = $p === '' ? [] : explode('/', $p);
    if (preg_match('/(^|\.)facebook\.com$/', $h)) {
        if (preg_match('#(^|/)(posts|videos|reel|reels|permalink|story\.php|watch|photo\.php)(/|$)#', $p) || preg_match('#^groups/[^/]+/(posts|permalink)/#', $p)) return true;
        if (preg_match('#(^|/)photos/[^/]+/\d+#', $p)) return true;
        return false;   // la page elle-même, « à propos », « mentions », un profil…
    }
    if (preg_match('/(^|\.)instagram\.com$/', $h)) return in_array($seg[0] ?? '', ['p', 'reel', 'reels', 'tv'], true);
    if (preg_match('/(^|\.)(youtube\.com|youtu\.be)$/', $h)) return ($seg[0] ?? '') === 'watch' || ($seg[0] ?? '') === 'shorts' || str_contains($h, 'youtu.be');
    if (preg_match('/(^|\.)(x|twitter)\.com$/', $h)) return ($seg[1] ?? '') === 'status';
    if (preg_match('/(^|\.)tiktok\.com$/', $h)) return ($seg[1] ?? '') === 'video';
    return !preg_match('/\|\s*(facebook|instagram)\s*$/iu', $titre);   // forums : un fil
}

/** v37.143 — ce qu'un signal dit de FONCIER (projet, route, aménagement, session du conseil…) : départage les signaux sans date. */
function cfo_vp_signal_poids(string $texte): int {
    $t = cfo_vp_norm($texte);
    $n = 0;
    //  les projets et l'urbanisme comptent double ; la vie du conseil, les travaux, une fois
    foreach (['projet' => 2, 'amenagement' => 2, 'route' => 2, 'lotissement' => 2, 'expropriation' => 2, 'zonage' => 2, 'plan d' => 2, 'terrain' => 1, 'foncier' => 1,
              'conseil' => 1, 'session' => 1, 'travaux' => 1, 'chantier' => 1, 'مشروع' => 2, 'مشاريع' => 2, 'تهيئة' => 2, 'طريق' => 2, 'تجزئة' => 2, 'تصميم' => 2,
              'نزع الملكية' => 2, 'عقار' => 1, 'دورة' => 1, 'المجلس' => 1, 'اشغال' => 1, 'أشغال' => 1, 'اتفاقية' => 1, 'حصيلة' => 1, 'تنمية' => 1] as $m => $p)
        if (mb_strpos($t, cfo_vp_norm($m)) !== false) $n += $p;
    return $n;
}

function cfo_vp_signaux(array $articles, array $lieux, ?int $maintenant = null, int $fenetreJours = 730): array {
    $now = $maintenant ?? time();
    $L = array_values(array_filter(array_map('cfo_vp_norm', $lieux)));
    $out = []; $vus = [];
    foreach ($articles as $a) {
        if (!in_array($a['portee'] ?? '', ['reseau', 'forum'], true) || !preg_match('#^https?://#i', (string)($a['url'] ?? ''))) continue;
        if (!cfo_vp_signal_publication((string)$a['url'], (string)($a['titre'] ?? ''))) continue;   // v37.143 : une publication, pas une page
        if (!empty($a['ts']) && $now - (int)$a['ts'] > $fenetreJours * 86400) continue;
        $txt = cfo_vp_norm(($a['titre'] ?? '') . ' ' . ($a['extrait'] ?? ''));
        $lieu = null; foreach ($lieux as $i => $l) if (isset($L[$i]) && $L[$i] !== '' && mb_strpos($txt, $L[$i]) !== false) { $lieu = $l; break; }
        if ($lieu === null && !empty($a['page_du_lieu'])) $lieu = $lieux[0] ?? null;   // v37.166 : publiée par la page du lieu (la commune)
        if ($lieu === null) continue;
        $k1 = (string)$a['url']; $k2 = mb_substr(cfo_vp_norm((string)($a['titre'] ?? '')), 0, 60);
        if (isset($vus[$k1]) || ($k2 !== '' && isset($vus[$k2]))) continue;
        $vus[$k1] = true; if ($k2 !== '') $vus[$k2] = true;
        $out[] = ['titre' => (string)($a['titre'] ?? ''), 'extrait' => (string)($a['extrait'] ?? ''), 'url' => (string)$a['url'], 'plateforme' => (string)($a['domaine'] ?? ''),
                  'source' => (string)($a['source'] ?? ''), 'portee' => (string)$a['portee'], 'date' => $a['date'] ?? (!empty($a['ts']) ? gmdate('Y-m-d', (int)$a['ts']) : null),
                  'lieu' => $lieu, 'memoire' => $a['memoire'] ?? null, 'poids' => cfo_vp_signal_poids(($a['titre'] ?? '') . ' ' . ($a['extrait'] ?? '')),
                  'niveau' => 'titre et extrait (moteur de recherche) — publication complète non lue, véracité non vérifiée'];
    }
    //  v37.143 : datés d'abord (les plus récents), puis ce qui parle de foncier, puis les plus récemment découverts ; 8 au plus (5 avant)
    usort($out, fn($x, $y) => [(string)$y['date'], $y['poids'], (string)$y['memoire']] <=> [(string)$x['date'], $x['poids'], (string)$x['memoire']]);
    return array_slice($out, 0, 8);
}

/**
 * v37.138 — CE QUI EST NOUVEAU DEPUIS LA PRÉCÉDENTE ANALYSE. $premiere : 1re fois que CE bien a vu l'article (null : inconnu) ;
 * $depuis : l'analyse précédente (null : c'est la première) ; $connus : titres vus avant $depuis. → premiere_analyse | deja_connu |
 * ancien_decouvert (v37.140 : daté bien avant, vu seulement maintenant) | mise_a_jour (nouveau lien, même histoire) | nouvel_evenement
 */
function cfo_vp_statut_nouveaute(array $a, ?int $premiere, ?int $depuis, array $connus): string {
    if ($depuis === null) return 'premiere_analyse';
    if ($premiere !== null && $premiere <= $depuis) return 'deja_connu';
    if ($premiere === null && !empty($a['memoire']) && strtotime($a['memoire'] . ' 23:59:59 UTC') <= $depuis) return 'deja_connu';
    //  v37.140 — « NOUVEAU : 2025-02-05 — visite de chantier… » : un article ANCIEN qu'on vient seulement de découvrir n'est pas un nouvel
    //  événement. Daté de plus de 30 jours avant l'analyse précédente : « ancien, découvert récemment »
    $d = !empty($a['date']) ? strtotime((string)$a['date'] . ' 12:00:00 UTC') : false;
    if ($d && $d < $depuis - 30 * 86400) return 'ancien_decouvert';
    $mots = function (string $t): array { $o = []; foreach (preg_split('/\s+/u', cfo_vp_norm($t)) as $w) if (mb_strlen($w) >= 4) $o[$w] = true; return $o; };
    $m = $mots((string)($a['titre'] ?? ''));
    foreach ($connus as $t) { $v = $mots((string)$t); $u = count($m + $v); if ($u > 0 && count(array_intersect_key($m, $v)) / $u >= 0.5) return 'mise_a_jour'; }
    return 'nouvel_evenement';
}

/* ══ v37.41-42 — LES PAGES DES JOURNAUX, LUES EN HTML (AUCUN N'A DE RSS OUVERT) ═ */

/** Un lien de la page → adresse absolue http(s), ou null (javascript:, mailto:, ancre…). */
function cfo_vp_absolu(string $href, string $base): ?string {
    $href = trim(html_entity_decode($href, ENT_QUOTES, 'UTF-8'));
    if ($href === '' || $href[0] === '#') return null;
    if (preg_match('#^https?://#i', $href)) return $href;
    if (preg_match('#^[a-z][a-z0-9+.\-]*:#i', $href)) return null;
    $b = parse_url($base);
    if (!is_array($b) || empty($b['host'])) return null;
    $schema = strtolower($b['scheme'] ?? 'https');
    if (substr($href, 0, 2) === '//') return $schema . ':' . $href;
    $racine = $schema . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
    if ($href[0] === '/') return $racine . $href;
    return $racine . preg_replace('#/[^/]*$#', '/', $b['path'] ?? '/') . $href;
}

/**
 * v37.228 — L'ENVELOPPE D'UNE PAGE n'est jamais du « bruit ». Beaucoup de thèmes écrivent « elementor_header_footer », « right-sidebar » ou
 * « has-widgets » sur le <body> ou sur le bloc qui contient TOUT : la page entière était retirée avec le pied de page, et le journal
 * paraissait vide (vu sur l'accueil d'Attasiaa : 87 articles, aucun lu).
 */
function cfo_vp_enveloppe(DOMXPath $xp, DOMNode $n): bool {
    if (!$n instanceof DOMElement) return false;
    if (in_array($n->nodeName, ['html', 'body', 'main'], true)) return true;
    if (in_array($n->nodeName, ['script', 'style', 'noscript', 'nav', 'iframe', 'header', 'footer', 'aside'], true)) return false;
    return $xp->query('.//main|.//*[@role="main" or @id="main" or @id="content" or @id="primary"]', $n)->length > 0
        || ($xp->query('.//h1', $n)->length > 0 && $xp->query('.//article', $n)->length > 0);
}

/**
 * Une page HTML d'un journal — sa page de résultats ou sa page d'accueil —
 * → articles. null si ce n'est pas du HTML. Les articles sont les <article>
 * (WordPress et la plupart des thèmes), à défaut les liens des titres (h1-h4),
 * à défaut les liens qui ont l'allure d'un article ; une page d'accueil lit
 * les <article> ET les titres de ses blocs. Menus, en-têtes, pieds,
 * barres latérales et widgets sont retirés AVANT la lecture — sauf l'en-tête
 * d'un <article>, qui porte son titre (v37.42) ; sur une page d'accueil, les
 * blocs « widget » restent (beaucoup de thèmes y rangent la une). Ne restent
 * que les liens vers le site du média lui-même, hors pages de catégorie,
 * d'étiquette, d'auteur ou de pagination. « specifique » : seulement pour un
 * <article> d'une page de résultats (le terme est dans son titre, son h1 ou sa
 * boîte de recherche) — sinon le titre devra nommer le lieu pour être gardé.
 */
function cfo_vp_lire_html(string $html, array $req, array $cfg, string $urlPage): ?array {
    if (!preg_match('/<(?:!doctype|html|body|div|article|h[1-4])[\s>]/i', substr($html, 0, 20000))) return null;
    if (!class_exists('DOMDocument')) return cfo_vp_lire_html_brut($html, $req, $cfg, $urlPage);      // v37.42 : php-xml absent
    $doc = new DOMDocument();
    $prec = libxml_use_internal_errors(true);
    $ok = $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
    libxml_clear_errors(); libxml_use_internal_errors($prec);
    if (!$ok) return null;
    $xp = new DOMXPath($doc);
    $accueil = ($req['canal'] ?? '') === 'accueil';
    // Une PAGE DE RÉSULTATS répète le terme cherché dans son titre, son h1 ou sa boîte de recherche.
    // Le corps ne prouve rien : une page d'accueil peut citer le lieu dans un article récent.
    $terme = cfo_vp_norm((string)($req['q'] ?? ''));
    $signal = '';
    foreach ($xp->query('//title|//h1|//input[@name="s" or @type="search" or @name="q"]/@value') as $n) $signal .= ' ' . $n->textContent;
    $pageDeResultats = $terme !== '' && mb_strpos(cfo_vp_norm($signal), $terme) !== false;
    $bruit = '//script|//style|//noscript|//nav|//form|//iframe|//header[not(ancestor::article)]|//footer[not(ancestor::article)]'
           . '|//*[contains(@class,"menu") or contains(@id,"menu") or contains(@class,"breadcrumb")' . ($accueil ? '' : ' or contains(@class,"ticker")')   // v37.139 : à l'accueil, le bandeau des dernières nouvelles est lu
           . ' or contains(@class,"footer") or contains(@id,"footer")'
           . ($accueil ? ']' : ' or contains(@class,"sidebar") or contains(@id,"sidebar") or contains(@class,"widget") or contains(@class,"related")'
                             . ' or contains(@class,"popular") or contains(@class,"trending")]|//aside');
    foreach (iterator_to_array($xp->query($bruit)) as $n) if ($n->parentNode && !cfo_vp_enveloppe($xp, $n)) $n->parentNode->removeChild($n);

    $propre = fn($t) => trim((string)preg_replace('/\s+/u', ' ', (string)$t));
    $items = []; $vus = [];
    $prendre = function ($a, $bloc, bool $dansArticle) use (&$items, &$vus, $xp, $req, $cfg, $urlPage, $pageDeResultats, $propre, $accueil) {
        $titre = $propre($a->textContent);
        //  v37.136 — un lien qui englobe toute la carte (« 4 ديسمبر 2024بالفيديو.. titre…résumé… ») : le titre est SON intertitre,
        //  sinon son premier bloc qui n'est pas une date ; le résumé, son paragraphe ; la date, celle écrite dedans
        $carte = $titre;
        $hA = $xp->query('.//h1|.//h2|.//h3|.//h4', $a)->item(0);
        if ($hA && mb_strlen($propre($hA->textContent)) >= 15) $titre = $propre($hA->textContent);
        elseif (mb_strlen($titre) > 120) {
            foreach ($xp->query('./*', $a) as $ch) { $x = $propre($ch->textContent); $dx = cfo_vp_date_texte($x);
                if (mb_strlen($x) >= 15 && !($dx && strlen($x) - $dx[2] < 8)) { $titre = $x; break; } }
        }
        $dt = cfo_vp_date_texte($titre);
        if ($dt && $dt[1] === 0) $titre = $propre(ltrim(substr($titre, $dt[2]), " \t-–—|·:"));   // la date collée devant le titre
        if ($titre === '' && $bloc) { $h = $xp->query('.//h1|.//h2|.//h3|.//h4', $bloc)->item(0); $titre = $h ? $propre($h->textContent) : ''; }
        $it = cfo_vp_article_page($a->getAttribute('href'), $titre, $req, $cfg, $urlPage);
        if ($it === null || isset($vus[$it['url']])) return;
        $vus[$it['url']] = true;
        $ts = null; $extrait = '';
        if ($bloc) {
            $t = $xp->query('.//time', $bloc)->item(0);
            if ($t) $ts = strtotime($t->getAttribute('datetime') ?: $propre($t->textContent)) ?: null;
            foreach ($xp->query('.//p', $bloc) as $p) { $x = $propre($p->textContent); if (mb_strlen($x) >= 30 && $x !== $it['titre']) { $extrait = $x; break; } }
        }
        foreach ($xp->query('.//p', $a) as $p) { if ($extrait !== '') break; $x = $propre($p->textContent); if (mb_strlen($x) >= 30 && $x !== $it['titre']) $extrait = $x; }
        //  v37.136 : pas de <time> — la date écrite dans la carte (sinon dans un petit bloc voisin) ; une page d'accueil mêle d'autres dates : pas le grand bloc
        if ($ts === null) { $d = cfo_vp_date_texte($carte) ?? ($bloc && mb_strlen($bloc->textContent) < 600 ? cfo_vp_date_texte($propre($bloc->textContent)) : null); if ($d) $ts = $d[0]; }
        $items[] = array_merge($it, ['ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null,
                                     'extrait' => mb_strlen($extrait) > 280 ? rtrim(mb_substr($extrait, 0, 277)) . '…' : $extrait,
                                     'specifique' => $dansArticle && $pageDeResultats]
                             + ($accueil || ($dansArticle && $pageDeResultats) ? [] : ['a_verifier' => true]));   // v37.226 : rendu par la recherche du site — son texte sera ouvert
    };
    foreach ($xp->query('//article') as $art) {
        $a = $xp->query('.//h1//a[@href]|.//h2//a[@href]|.//h3//a[@href]|.//h4//a[@href]', $art)->item(0);
        if (!$a) foreach ($xp->query('.//a[@href]', $art) as $x) if (mb_strlen($propre($x->textContent)) >= 15) { $a = $x; break; }
        if ($a) $prendre($a, $art, true);
    }
    // une page d'accueil mêle <article> et blocs de une : les deux sont lus (le tri ne garde que ce qui nomme le lieu)
    if (!$items || $accueil) foreach ($xp->query('//h1//a[@href]|//h2//a[@href]|//h3//a[@href]|//h4//a[@href]') as $a) {
        $bloc = $a; for ($k = 0; $k < 3 && $bloc->parentNode instanceof DOMElement && $bloc->parentNode->nodeName !== 'body'; $k++) $bloc = $bloc->parentNode;
        $prendre($a, $bloc, false);
    }
    //  v37.139 — à l'accueil, les blocs « dernières nouvelles » (bandeau défilant, « breaking », « latest », « آخر الأخبار ») : c'est là
    //  que paraissent les articles du jour, souvent sans titre h1-h4 ni <article>
    if ($accueil) foreach ($xp->query('//*[contains(@class,"ticker") or contains(@class,"breaking") or contains(@class,"latest") or contains(@class,"recent")'
                                      . ' or contains(@id,"ticker") or contains(@id,"breaking") or contains(@id,"latest")]//a[@href]') as $a) {
        if (mb_strlen($propre($a->textContent)) >= 25 && cfo_vp_lien_article($a->getAttribute('href'))) $prendre($a, null, false);
    }
    //  v37.226 — LES CARTES (Hespress et beaucoup de thèmes) : le lien couvre la carte mais il est VIDE (son titre est dans « title »), et
    //  l'intertitre est à côté, sans lien. On part de l'intertitre et on remonte jusqu'au bloc qui porte le lien de l'article.
    if (!$items || $accueil) foreach ($xp->query('//h1[not(.//a) and not(ancestor::a)]|//h2[not(.//a) and not(ancestor::a)]|//h3[not(.//a) and not(ancestor::a)]|//h4[not(.//a) and not(ancestor::a)]') as $h) {
        $t = $propre($h->textContent);
        if (mb_strlen($t) < 15) continue;
        $b = $h; $lien = null;
        for ($k = 0; $k < 4 && !$lien && $b->parentNode instanceof DOMElement && $b->parentNode->nodeName !== 'body'; $k++) {
            $b = $b->parentNode;
            if ($xp->query('.//h1|.//h2|.//h3|.//h4', $b)->length > 1) break;   // plusieurs titres : ce n'est plus UNE carte
            foreach ($xp->query('.//a[@href]', $b) as $x) if (cfo_vp_lien_article($x->getAttribute('href'))) { $lien = $x; break; }
        }
        if (!$lien) continue;
        $it = cfo_vp_article_page($lien->getAttribute('href'), $t, $req, $cfg, $urlPage);
        if ($it === null || isset($vus[$it['url']])) continue;
        $vus[$it['url']] = true;
        $tm = $xp->query('.//time', $b)->item(0);
        $ts = $tm ? (strtotime($tm->getAttribute('datetime') ?: $propre($tm->textContent)) ?: null) : null;
        if ($ts === null) { $d = cfo_vp_date_texte($propre($b->textContent)); if ($d) $ts = $d[0]; }
        $ex = ''; foreach ($xp->query('.//p', $b) as $p) { $x = $propre($p->textContent); if (mb_strlen($x) >= 30 && $x !== $t) { $ex = $x; break; } }
        $items[] = array_merge($it, ['ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null, 'extrait' => mb_strlen($ex) > 280 ? rtrim(mb_substr($ex, 0, 277)) . '…' : $ex]
                             + ($accueil ? [] : ['a_verifier' => true]));
    }
    // v37.42 : ni <article>, ni titres h1-h4 (thèmes maison) — les liens qui ont l'allure d'un article
    if (!$items) foreach ($xp->query('//a[@href]') as $a) {
        if ($propre($a->textContent) === '' && mb_strlen($propre($a->getAttribute('title'))) >= 15 && cfo_vp_lien_article($a->getAttribute('href')))
            $a->appendChild($doc->createTextNode($propre($a->getAttribute('title'))));   // v37.226 : lien vide, titre dans « title »
        if (mb_strlen($propre($a->textContent)) >= 25 && cfo_vp_lien_article($a->getAttribute('href')))
            $prendre($a, $a->parentNode instanceof DOMElement ? $a->parentNode : null, false);
    }
    return array_slice($items, 0, $accueil ? 40 : 20);
}

/**
 * v37.136 — UNE DATE ÉCRITE DANS LE TEXTE, quand la page n'a pas de <time> : « 4 ديسمبر 2024 », « 4 décembre 2024 »,
 * « 2024-12-04 », « 04/12/2024 ». → [ts (midi UTC), position, longueur] ou null. Mois marocains et orientaux.
 */
function cfo_vp_date_texte(string $t, ?int $maintenant = null): ?array {
    static $mois = null;
    if ($mois === null) {
        $mois = [];
        foreach ([1 => ['يناير', 'janvier'], 2 => ['فبراير', 'février', 'fevrier'], 3 => ['مارس', 'mars'], 4 => ['أبريل', 'ابريل', 'إبريل', 'avril'],
                  5 => ['ماي', 'مايو', 'mai'], 6 => ['يونيو', 'يونيه', 'juin'], 7 => ['يوليوز', 'يوليو', 'juillet'], 8 => ['غشت', 'أغسطس', 'اغسطس', 'août', 'aout'],
                  9 => ['شتنبر', 'سبتمبر', 'septembre'], 10 => ['أكتوبر', 'اكتوبر', 'octobre'], 11 => ['نونبر', 'نوفمبر', 'novembre'], 12 => ['دجنبر', 'ديسمبر', 'décembre', 'decembre']] as $m => $noms)
            foreach ($noms as $n) $mois[mb_strtolower($n)] = $m;
    }
    $an = (int)gmdate('Y', $maintenant ?? time());
    $ok = fn(int $y, int $m, int $d) => $y >= 2000 && $y <= $an + 1 && checkdate($m, $d, $y);
    $alt = implode('|', array_map(fn($n) => preg_quote($n, '/'), array_keys($mois)));
    if (preg_match('/(?<!\d)(\d{1,2})(?:er)?\s*(' . $alt . ')\s*,?\s*(\d{4})(?!\d)/iu', $t, $m, PREG_OFFSET_CAPTURE)) {
        $d = (int)$m[1][0]; $mo = $mois[mb_strtolower($m[2][0])] ?? 0; $y = (int)$m[3][0];
        if ($mo && $ok($y, $mo, $d)) return [gmmktime(12, 0, 0, $mo, $d, $y), $m[0][1], strlen($m[0][0])];
    }
    if (preg_match('/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/', $t, $m, PREG_OFFSET_CAPTURE) && $ok((int)$m[1][0], (int)$m[2][0], (int)$m[3][0]))
        return [gmmktime(12, 0, 0, (int)$m[2][0], (int)$m[3][0], (int)$m[1][0]), $m[0][1], strlen($m[0][0])];
    if (preg_match('/(?<!\d)(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})(?!\d)/', $t, $m, PREG_OFFSET_CAPTURE) && $ok((int)$m[3][0], (int)$m[2][0], (int)$m[1][0]))
        return [gmmktime(12, 0, 0, (int)$m[2][0], (int)$m[1][0], (int)$m[3][0]), $m[0][1], strlen($m[0][0])];
    return null;
}

/** v37.42 : un lien lu sur une page du journal → l'article (titre, lien absolu, média), ou null. */
function cfo_vp_article_page(string $href, string $titre, array $req, array $cfg, string $urlPage): ?array {
    $url = cfo_vp_absolu($href, $urlPage);
    if ($url === null) return null;
    $dom = strtolower((string)($req['domaine'] ?? ''));
    $hote = (string)preg_replace('/^www\./', '', strtolower((string)parse_url($url, PHP_URL_HOST)));
    if ($dom === '' || ($hote !== $dom && substr($hote, -strlen($dom) - 1) !== '.' . $dom)) return null;    // lien externe, publicité
    $chemin = (string)parse_url($url, PHP_URL_PATH);
    if ($chemin === '' || $chemin === '/' || preg_match('#/(category|categorie|tag|tags|author|auteur|page|feed|wp-content|wp-admin|search)(/|$)#i', $chemin)
        || preg_match('/(^|&)(s|cat|tag|paged)=/', (string)parse_url($url, PHP_URL_QUERY))) return null;
    $titre = trim((string)preg_replace('/\s+/u', ' ', $titre));
    if (mb_strlen($titre) < 15 || mb_strlen($titre) > 300) return null;
    $media = cfo_vp_media($cfg, $dom) ?? [];
    return ['titre' => $titre, 'url' => $url, 'source' => $media['nom'] ?? ($req['nom'] ?? $dom), 'domaine' => $hote,
            'portee' => $media['portee'] ?? 'autre', 'ts' => null, 'date' => null, 'extrait' => '', 'specifique' => false, 'langue' => $req['langue'] ?? 'fr'];
}

/** v37.42 : un lien qui a l'allure d'un article — identifiant chiffré, date, .html, ou long titre-adresse. */
function cfo_vp_lien_article(string $href): bool {
    $p = parse_url(html_entity_decode(trim($href), ENT_QUOTES, 'UTF-8'));
    if (!is_array($p)) return false;
    $chemin = rawurldecode((string)($p['path'] ?? ''));
    $dernier = (string)preg_replace('#^.*/#', '', rtrim($chemin, '/'));
    return (bool)preg_match('#\d{4,}|/\d{4}/\d{1,2}/|\.html?$#', $chemin)
        || (mb_strlen($dernier) >= 20 && substr_count($dernier, '-') >= 2)
        || (bool)preg_match('/(^|&)(p|id)=\d+/', (string)($p['query'] ?? ''));
}

/**
 * v37.42 : la même lecture SANS DOMDocument (php-xml absent du serveur) — les
 * liens des titres h1-h4, scripts, menus, barres latérales et formulaires
 * retirés. Moins fine : rien n'y est « spécifique », le titre doit nommer le lieu.
 */
function cfo_vp_lire_html_brut(string $html, array $req, array $cfg, string $urlPage): ?array {
    if (!preg_match('/<(?:!doctype|html|body|div|article|h[1-4])[\s>]/i', substr($html, 0, 20000))) return null;
    $h = (string)preg_replace('#<(script|style|noscript|nav|form|iframe|aside)\b.*?</\1\s*>#is', ' ', $html);
    $items = []; $vus = [];
    preg_match_all('#<h([1-4])\b[^>]*>(.*?)</h\1\s*>#is', $h, $mm);
    foreach ($mm[2] as $dedans) {
        if (!preg_match('#<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|\'([^\']*)\')[^>]*>(.*?)</a\s*>#is', $dedans, $a)) continue;
        $href = $a[1] !== '' ? $a[1] : $a[2];
        $titre = html_entity_decode(strip_tags($a[3]), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $it = cfo_vp_article_page($href, $titre, $req, $cfg, $urlPage);
        if ($it === null || isset($vus[$it['url']])) continue;
        $vus[$it['url']] = true; $items[] = $it + (($req['canal'] ?? '') === 'accueil' ? [] : ['a_verifier' => true]);
    }
    return array_slice($items, 0, ($req['canal'] ?? '') === 'accueil' ? 40 : 20);
}

/* ══ v37.226 — LE TEXTE DES ARTICLES ════════════════════════════════════════ */

/**
 * La réponse de WordPress (« /wp-json/wp/v2/posts ») : des articles ENTIERS. Chacun est relu ici ; ne restent que ceux dont le titre ou le
 * texte nomme un lieu du bien, avec le passage exact pour extrait (« cite »). null : ce n'est pas une liste d'articles (API fermée).
 */
function cfo_vp_lire_wp_json(string $corps, array $req, array $cfg): ?array {
    $j = json_decode($corps, true);
    if (!is_array($j) || !array_is_list($j)) return null;
    $lieux = (array)($req['lieux'] ?? []); $dom = strtolower((string)($req['domaine'] ?? '')); $out = [];
    $media = cfo_vp_media($cfg, $dom) ?? [];
    foreach ($j as $x) {
        if (!is_array($x) || !isset($x['link'], $x['title'])) return null;
        $url = (string)$x['link']; $hote = (string)preg_replace('/^www\./', '', strtolower((string)parse_url($url, PHP_URL_HOST)));
        if (!preg_match('#^https?://#i', $url) || $dom === '' || ($hote !== $dom && !str_ends_with($hote, '.' . $dom))) continue;
        $rendu = fn($c) => cfo_vp_texte_html((string)(is_array($c) ? ($c['rendered'] ?? '') : $c));
        $titre = $rendu($x['title']);
        if ($titre === '') continue;
        $texte = $rendu($x['content'] ?? ''); $ex = $rendu($x['excerpt'] ?? '');
        $pas = cfo_vp_passage($texte !== '' ? $texte : $ex, $lieux);
        if ($pas === null && !cfo_vp_nomme($titre . ' ' . $ex, $lieux)) continue;   // « واحة سيدي … » d'une autre commune
        $d = (string)($x['date_gmt'] ?? ($x['date'] ?? '')); $ts = $d !== '' ? (strtotime($d . (preg_match('/Z$|[+-]\d\d:?\d\d$/', $d) ? '' : 'Z')) ?: null) : null;
        $out[] = ['titre' => mb_substr($titre, 0, 300), 'url' => $url, 'source' => $media['nom'] ?? ($req['nom'] ?? $dom), 'domaine' => $hote, 'portee' => $media['portee'] ?? 'autre',
                  'ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null, 'extrait' => $pas ?? (mb_strlen($ex) > 280 ? rtrim(mb_substr($ex, 0, 277)) . '…' : $ex),
                  'specifique' => true, 'langue' => $req['langue'] ?? 'fr'] + ($pas !== null ? ['cite' => true] : []);
    }
    return $out;
}

/**
 * La page d'un article → ['texte' => …, 'ts' => …]. Le texte : « articleBody » (données JSON-LD) s'il y est, sinon les paragraphes de
 * l'article (menus, encadrés « à lire aussi » et colonnes retirés). '' si rien de lisible (page anti-robot, vidéo seule).
 */
function cfo_vp_corps_article(string $html): array {
    $ts = null; $texte = '';
    $marche = function ($n) use (&$marche, &$texte, &$ts): void {
        if (!is_array($n)) return;
        if (isset($n['articleBody']) && is_string($n['articleBody']) && mb_strlen($n['articleBody']) > mb_strlen($texte)) $texte = cfo_vp_texte_html($n['articleBody']);
        if ($ts === null && isset($n['datePublished']) && is_string($n['datePublished'])) $ts = strtotime($n['datePublished']) ?: null;
        foreach ($n as $v) if (is_array($v)) $marche($v);
    };
    if (preg_match_all('#<script\b[^>]*application/ld\+json[^>]*>(.*?)</script>#is', $html, $m)) foreach ($m[1] as $b) $marche(json_decode(trim($b), true));
    if ($ts === null && preg_match('#<meta\b[^>]*article:published_time[^>]*>#i', $html, $mm) && preg_match('#content\s*=\s*["\']([^"\']+)#i', $mm[0], $c)) $ts = strtotime($c[1]) ?: null;
    if (mb_strlen($texte) < 200) {
        $lus = [];
        if (class_exists('DOMDocument')) {
            $doc = new DOMDocument(); $prec = libxml_use_internal_errors(true);
            $ok = $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
            libxml_clear_errors(); libxml_use_internal_errors($prec);
            if ($ok) {
                $xp = new DOMXPath($doc);
                foreach (iterator_to_array($xp->query('//script|//style|//noscript|//nav|//form|//iframe|//aside|//header[not(ancestor::article)]|//footer|//*[contains(@class,"related") or contains(@class,"sidebar") or contains(@class,"comment")'
                    . ' or contains(@class,"popular") or contains(@class,"trending") or contains(@class,"widget") or contains(@class,"menu")]')) as $n) if ($n->parentNode && !cfo_vp_enveloppe($xp, $n)) $n->parentNode->removeChild($n);
                $corps = null; $taille = 199;
                foreach ($xp->query('//*[@itemprop="articleBody"]|//article|//*[contains(@class,"article-content") or contains(@class,"entry-content") or contains(@class,"post-content") or contains(@class,"single-content")]') as $c) {
                    $l = 0; foreach ($xp->query('.//p', $c) as $p) $l += mb_strlen(trim($p->textContent));
                    if ($l > $taille) { $taille = $l; $corps = $c; }
                }
                foreach ($xp->query('.//p', $corps ?? $doc->documentElement) as $p) $lus[] = trim((string)preg_replace('/\s+/u', ' ', $p->textContent));
                if (!$lus && $corps === null) foreach ($xp->query('//article') as $c) { $lus[] = trim((string)preg_replace('/\s+/u', ' ', $c->textContent)); break; }
                if ($ts === null) { $t = $xp->query('//article//time[@datetime]|//time[@datetime]')->item(0); if ($t) $ts = strtotime($t->getAttribute('datetime')) ?: null; }
            }
        } elseif (preg_match_all('#<p\b[^>]*>(.*?)</p>#is', (string)preg_replace('#<(script|style|noscript|nav|form|aside|footer)\b.*?</\1\s*>#is', ' ', $html), $mp)) $lus = array_map('cfo_vp_texte_html', $mp[1]);
        $t2 = implode(' ', array_filter($lus, fn($x) => mb_strlen($x) >= 20));
        if (mb_strlen($t2) > mb_strlen($texte)) $texte = $t2;
    }
    return ['texte' => mb_substr(trim((string)preg_replace('/\s+/u', ' ', $texte)), 0, 15000), 'ts' => $ts];
}

/** v37.226 — l'adresse d'un article peut-elle être ouverte ? http(s), sans port ni identifiants, sur le site d'un journal des sources réglées. */
function cfo_vp_ouvrable(string $url, array $cfg): bool {
    $p = parse_url($url);
    if (!is_array($p) || !in_array(strtolower((string)($p['scheme'] ?? '')), ['http', 'https'], true) || isset($p['port']) || isset($p['user']) || empty($p['host'])) return false;
    $m = cfo_vp_media($cfg, (string)$p['host']);
    return $m !== null && in_array($m['portee'] ?? '', ['locale', 'nationale'], true) && cfo_vp_lien_article($url);
}

/**
 * v37.226 — LES ARTICLES À OUVRIR : trouvés en cherchant la commune mais sans qu'on voie où elle est nommée (d'abord), puis ceux qui la
 * nomment sans aucun extrait. Les plus récents d'abord, $max au plus ; jamais un lien Google (il ne mène pas au journal) ni un site inconnu.
 */
function cfo_vp_a_lire(array $articles, array $lieux, array $cfg, int $max = 16, ?int $maintenant = null): array {
    $now = $maintenant ?? time(); $fen = (int)($cfg['fenetre_jours'] ?? 730) * 86400; $c = []; $vus = [];
    foreach ($articles as $a) {
        $u = (string)($a['url'] ?? '');
        if (!empty($a['cite']) || isset($vus[$u]) || !in_array($a['portee'] ?? '', ['locale', 'nationale'], true) || !cfo_vp_ouvrable($u, $cfg)) continue;
        if (($a['ts'] ?? null) !== null && $now - $a['ts'] > $fen) continue;
        if (cfo_vp_nomme((string)($a['extrait'] ?? ''), $lieux)) continue;   // la phrase est déjà là
        $nomme = cfo_vp_nomme((string)($a['titre'] ?? ''), $lieux);
        if ($nomme ? mb_strlen((string)($a['extrait'] ?? '')) >= 80 : (empty($a['specifique']) && empty($a['a_verifier']))) continue;
        $vus[$u] = true; $c[] = [$nomme ? 1 : 0, -(int)($a['ts'] ?? ($now - 200 * 86400)), $u];
    }
    sort($c);
    return array_slice(array_column($c, 2), 0, max(0, $max));
}

/**
 * v37.226 — OUVRIR DES ARTICLES (adresses déjà vérifiées par cfo_vp_ouvrable) → [url => ['statut' => ok|vide|bloque|erreur, 'texte', 'ts', 'erreur']].
 * En parallèle avec curl ; sans curl, une à une dans $budget secondes.
 */
function cfo_vp_ouvrir_articles(array $urls, array $cfg, int $delai = 8, int $budget = 8, ?callable $telecharger = null): array {
    $urls = array_values(array_filter(array_unique($urls), fn($u) => cfo_vp_ouvrable((string)$u, $cfg)));
    if (!$urls) return [];
    $reps = ($telecharger ?? 'cfo_vp_telecharger')(array_map(fn($u) => ['type' => 'page', 'url' => $u], $urls), $delai, $budget);
    $out = [];
    foreach ($urls as $i => $u) {
        $x = $reps[$i] ?? ['http' => 0, 'corps' => '', 'erreur' => 'pas de réponse']; $http = (int)($x['http'] ?? 0);
        if (!empty($x['saute'])) continue;   // pas demandé : à refaire
        if ($http < 200 || $http >= 300) { $out[$u] = ['statut' => in_array($http, [401, 403, 429], true) ? 'bloque' : 'erreur', 'texte' => '', 'ts' => null, 'erreur' => (string)($x['erreur'] ?? '') ?: cfo_vp_http_texte($http)]; continue; }
        $c = cfo_vp_corps_article((string)$x['corps']);
        $out[$u] = ['statut' => mb_strlen($c['texte']) >= 80 ? 'ok' : 'vide', 'texte' => $c['texte'], 'ts' => $c['ts'], 'erreur' => ''];
    }
    return $out;
}

/**
 * v37.226 — les textes lus ([url => ['texte', 'ts']]) reportés sur les articles : le passage qui nomme la commune devient l'extrait
 * (« cite »). Un article lu en entier qui ne la nomme NULLE PART n'est plus « trouvé par le lieu ».
 */
function cfo_vp_appliquer_corps(array $articles, array $textes, array $lieux): array {
    foreach ($articles as &$a) {
        if (!empty($a['cite'])) continue;
        //  l'extrait nomme déjà la commune et le titre non (article revenu du corpus, extrait d'un moteur) : c'est la phrase cherchée
        if (in_array($a['portee'] ?? '', ['locale', 'nationale'], true) && cfo_vp_nomme((string)($a['extrait'] ?? ''), $lieux) && !cfo_vp_nomme((string)($a['titre'] ?? ''), $lieux)) {
            $a['cite'] = true; $a['specifique'] = true; unset($a['a_verifier']); continue;
        }
        $c = $textes[(string)($a['url'] ?? '')] ?? null;
        if ($c === null) continue;
        $txt = (string)($c['texte'] ?? '');
        if (($a['ts'] ?? null) === null && !empty($c['ts'])) { $a['ts'] = (int)$c['ts']; $a['date'] = gmdate('Y-m-d', (int)$c['ts']); }
        $pas = cfo_vp_passage($txt, $lieux);
        if ($pas !== null) { $a['extrait'] = $pas; $a['cite'] = true; $a['specifique'] = true; }
        elseif (mb_strlen($txt) >= 300 && !cfo_vp_nomme($a['titre'] . ' ' . ($a['extrait'] ?? ''), $lieux)) $a['specifique'] = false;
        unset($a['a_verifier']);
    }
    unset($a);
    return $articles;
}

/**
 * La réponse d'une source. v37.42 : une page de journal est lue en HTML, JAMAIS
 * comme un flux RSS — même si le site en renvoyait un ; un moteur (Google, Bing)
 * est lu comme sa liste de résultats.
 */
function cfo_vp_lire_reponse(string $corps, array $req, array $cfg): array {
    if (($req['format'] ?? '') === 'youtube_html') { $d = cfo_vp_lire_youtube($corps, $req, $cfg); return ['mode' => $d === null ? null : 'moteur', 'articles' => $d]; }
    if (($req['format'] ?? '') === 'html_ddg') { $d = cfo_vp_lire_ddg($corps, $req, $cfg); return ['mode' => $d === null ? null : 'moteur', 'articles' => $d]; }
    if (($req['format'] ?? '') === 'brave_json') { $d = cfo_vp_lire_brave($corps, $req, $cfg); return ['mode' => $d === null ? null : 'moteur', 'articles' => $d]; }
    if (($req['format'] ?? '') === 'wp_json') { $d = cfo_vp_lire_wp_json($corps, $req, $cfg); return ['mode' => $d === null ? null : 'texte', 'articles' => $d]; }   // v37.226
    if (($req['format'] ?? '') === 'portail') { $d = cfo_vp_lire_portail($corps, $req, $cfg); return ['mode' => $d === null ? null : 'page', 'articles' => $d]; }
    if (($req['type'] ?? '') === 'page') {
        if (cfo_vp_est_flux($corps)) return ['mode' => null, 'articles' => null, 'raison' => 'flux'];
        $h = cfo_vp_lire_html($corps, $req, $cfg, (string)($req['url'] ?? ''));
        return ['mode' => $h === null ? null : 'page', 'articles' => $h];
    }
    $rss = cfo_vp_lire_rss($corps, $req, $cfg);
    return ['mode' => $rss === null ? null : 'moteur', 'articles' => $rss];
}


/**
 * v37.160 — « IL Y A 3 JOURS », « 3 days ago », « منذ أسبوعين », « Diffusé il y a 2 semaines » → l'heure approchée (timestamp), ou null.
 * C'est ainsi que YouTube date ses vidéos dans une page de résultats.
 */
function cfo_vp_date_relative(string $t, ?int $maintenant = null): ?int {
    $now = $maintenant ?? time();
    $t = mb_strtolower(trim($t));
    $u = ['minute' => 60, 'heure' => 3600, 'hour' => 3600, 'jour' => 86400, 'day' => 86400, 'semaine' => 7 * 86400, 'week' => 7 * 86400, 'mois' => 30 * 86400, 'month' => 30 * 86400, 'an' => 365 * 86400, 'année' => 365 * 86400, 'year' => 365 * 86400];
    if (preg_match('/(\d+)\s*(minute|heure|hour|jour|day|semaine|week|mois|month|année|an|year)s?\b/u', $t, $m)) return $now - (int)$m[1] * $u[$m[2]];
    //  l'arabe : le duel (« يومين », « أسبوعين », « شهرين », « سنتين ») vaut 2 ; sans nombre, 1
    $ar = [['دقيق', 60], ['ساع', 3600], ['يوم', 86400], ['أيام', 86400], ['ايام', 86400], ['أسبوع', 7 * 86400], ['اسبوع', 7 * 86400], ['أسابيع', 7 * 86400], ['اسابيع', 7 * 86400],
           ['شهر', 30 * 86400], ['أشهر', 30 * 86400], ['اشهر', 30 * 86400], ['سن', 365 * 86400], ['عام', 365 * 86400], ['أعوام', 365 * 86400]];
    if (preg_match('/(منذ|قبل)/u', $t)) {
        $n = preg_match('/(\d+)/u', strtr($t, ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9']), $mm) ? (int)$mm[1] : null;
        foreach ($ar as [$mot, $sec]) if (mb_strpos($t, $mot) !== false) {
            if ($n === null) $n = preg_match('/(يومين|ساعتين|أسبوعين|اسبوعين|شهرين|سنتين|عامين|دقيقتين)/u', $t) ? 2 : 1;
            return $now - $n * $sec;
        }
    }
    return null;
}

/** v37.160 — tous les « videoRenderer » d'une structure ytInitialData, dans l'ordre */
function cfo_vp_yt_videos($n, array &$out, int $max = 30): void {
    if (count($out) >= $max || !is_array($n)) return;
    if (isset($n['videoRenderer']) && is_array($n['videoRenderer'])) { $out[] = $n['videoRenderer']; return; }
    foreach ($n as $v) { if (is_array($v)) cfo_vp_yt_videos($v, $out, $max); if (count($out) >= $max) return; }
}
function cfo_vp_yt_texte($x): string {
    if (!is_array($x)) return '';
    if (isset($x['simpleText'])) return (string)$x['simpleText'];
    return implode('', array_map(fn($r) => (string)($r['text'] ?? ''), (array)($x['runs'] ?? [])));
}

/**
 * v37.160 — la page de résultats de YouTube → articles (vidéos). Lue dans « ytInitialData » (les données que la page porte, sans
 * JavaScript à exécuter) : titre, chaîne, description, date relative (« il y a 3 jours »). null si la page n'en porte pas (page de
 * consentement, blocage) — on le dit, on n'invente rien. Chaque vidéo est un SIGNAL (portée « réseau »), pas un article de presse.
 */
function cfo_vp_lire_youtube(string $html, array $req, array $cfg, ?int $maintenant = null): ?array {
    $p = strpos($html, 'ytInitialData');
    if ($p === false) return null;
    $deb = strpos($html, '{', $p);
    if ($deb === false) return null;
    //  la fin de l'objet : on compte les accolades hors chaînes
    $prof = 0; $chaine = false; $echap = false; $fin = null; $L = strlen($html);
    for ($i = $deb; $i < $L; $i++) {
        $c = $html[$i];
        if ($chaine) { if ($echap) $echap = false; elseif ($c === '\\') $echap = true; elseif ($c === '"') $chaine = false; continue; }
        if ($c === '"') $chaine = true; elseif ($c === '{') $prof++; elseif ($c === '}') { $prof--; if ($prof === 0) { $fin = $i; break; } }
    }
    if ($fin === null) return null;
    $j = json_decode(substr($html, $deb, $fin - $deb + 1), true);
    if (!is_array($j)) return null;
    $vids = []; cfo_vp_yt_videos($j, $vids);
    $media = cfo_vp_media($cfg, 'www.youtube.com', '/watch');
    $out = [];
    foreach ($vids as $v) {
        $id = (string)($v['videoId'] ?? '');
        $titre = trim(cfo_vp_yt_texte($v['title'] ?? null));
        if ($id === '' || $titre === '' || !preg_match('/^[\w-]{6,20}$/', $id)) continue;
        $chaine = trim(cfo_vp_yt_texte($v['ownerText'] ?? ($v['longBylineText'] ?? null)));
        $desc = '';
        foreach ((array)($v['detailedMetadataSnippets'] ?? []) as $sn) { $desc = trim(cfo_vp_yt_texte($sn['snippetText'] ?? null)); if ($desc !== '') break; }
        if ($desc === '') $desc = trim(cfo_vp_yt_texte($v['descriptionSnippet'] ?? null));
        $quand = trim(cfo_vp_yt_texte($v['publishedTimeText'] ?? null));
        $ts = $quand !== '' ? cfo_vp_date_relative($quand, $maintenant) : null;
        $ex = trim(($chaine !== '' ? $chaine . ' — ' : '') . $desc);
        $out[] = ['titre' => mb_substr($titre, 0, 300), 'url' => 'https://www.youtube.com/watch?v=' . $id, 'source' => 'YouTube' . ($chaine !== '' ? ' · ' . $chaine : ''),
                  'domaine' => 'youtube.com', 'portee' => $media['portee'] ?? 'reseau', 'ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null,
                  'extrait' => mb_strlen($ex) > 280 ? rtrim(mb_substr($ex, 0, 277)) . '…' : $ex, 'specifique' => !empty($req['specifique']), 'langue' => $req['langue'] ?? 'fr'];
        if (count($out) >= 20) break;
    }
    return $out;
}

/**
 * v37.137 — la réponse JSON de Brave Search (API officielle) → articles. null si ce n'est pas une réponse de recherche.
 * La date est celle de la PAGE selon Brave (page_age), jamais la date de collecte.
 */
function cfo_vp_lire_brave(string $corps, array $req, array $cfg): ?array {
    $j = json_decode($corps, true);
    if (!is_array($j)) return null;
    $res = $j['web']['results'] ?? ($j['results'] ?? null);
    if (!is_array($res)) return null;
    $out = [];
    foreach ($res as $x) {
        if (!is_array($x)) continue;
        $url = (string)($x['url'] ?? ''); $titre = trim(html_entity_decode(strip_tags((string)($x['title'] ?? '')), ENT_QUOTES, 'UTF-8'));
        if ($titre === '' || !preg_match('#^https?://#i', $url)) continue;
        $hote = (string)parse_url($url, PHP_URL_HOST);
        $media = cfo_vp_media($cfg, $hote, (string)parse_url($url, PHP_URL_PATH));
        $ts = !empty($x['page_age']) ? (strtotime((string)$x['page_age']) ?: null) : null;
        $ex = trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags((string)($x['description'] ?? '')), ENT_QUOTES, 'UTF-8')));
        $out[] = ['titre' => $titre, 'url' => $url, 'source' => $media['nom'] ?? (string)($x['profile']['name'] ?? $hote),
                  'domaine' => (string)preg_replace('/^www\./', '', strtolower($hote)), 'portee' => $media['portee'] ?? 'autre', 'ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null,
                  'extrait' => mb_strlen($ex) > 280 ? rtrim(mb_substr($ex, 0, 277)) . '…' : $ex, 'specifique' => !empty($req['specifique']), 'langue' => $req['langue'] ?? 'fr'];
    }
    return $out;
}

/** v37.175 — le texte lisible d'un morceau de HTML (scripts et styles retirés), espaces resserrés. */
function cfo_vp_texte_html(string $h): string {
    $h = (string)preg_replace('#<(script|style|noscript|svg)\b.*?</\1>#is', ' ', $h);
    $h = (string)preg_replace('#<(br|/p|/div|/li|/h\d|/span)\b[^>]*>#i', ' $0', $h);
    return trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($h), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
}

/** v37.175 — le portail d'une requête (veille_sources.json › portails), par son id ou son domaine. */
function cfo_vp_portail(array $cfg, array $req): ?array {
    if (str_starts_with((string)($req['portail'] ?? ''), 'auto:')) return null;   // v37.179 : une liste essayée par la sonde (motif deviné)
    foreach ($cfg['portails'] ?? [] as $p) if (is_array($p) && ($p['id'] ?? null) === ($req['portail'] ?? '')) return $p;   // v37.179 : l'id d'abord (2 listes Marocannonces)
    foreach ($cfg['portails'] ?? [] as $p) if (is_array($p) && ($p['domaine'] ?? null) === ($req['domaine'] ?? '')) return $p;
    return null;
}

/**
 * v37.175 — LA LISTE D'ANNONCES D'UN PORTAIL (Mubawab…) → une « annonce » par lien d'annonce (motif du portail, « /fr/a/<n°> »).
 * La carte d'une annonce = le HTML entre son premier lien et le premier lien de l'annonce suivante : on y lit le titre (le texte de
 * son lien le plus parlant, ou son h2/h3), et un extrait (prix, surface, quartier) que le circuit des annonces sait lire. La ville du
 * portail est ajoutée si la carte ne la nomme pas. Les données structurées (JSON-LD) servent aussi quand la page en a.
 * null si ce n'est pas du HTML ; [] si aucune annonce n'est reconnue (la sonde montre alors les liens de la page).
 */
function cfo_vp_lire_portail(string $html, array $req, array $cfg): ?array {
    if (stripos($html, '<html') === false && stripos($html, '<body') === false && stripos($html, '<div') === false) return null;
    $pt = cfo_vp_portail($cfg, $req) ?? [];
    $motif = (string)($pt['motif'] ?? '');
    $ville = (string)($pt['ville'] ?? '');
    //  v37.178 — « exige » : une liste nationale (Agenz) ne garde que les cartes qui nomment la ville (« Marrakech|مراكش »)
    $exige = (string)($pt['exige'] ?? '');
    if ($exige !== '' && @preg_match('/' . str_replace('/', '\/', $exige) . '/iu', '') === false) $exige = '';
    $base = (string)($req['url'] ?? '');
    $out = []; $vus = [];
    $ajouter = function (string $url, string $titre, string $ex) use (&$out, &$vus, $cfg, $req, $ville) {
        $titre = trim((string)preg_replace('/\s+/u', ' ', $titre));
        if ($titre === '' || !preg_match('#^https?://#i', $url) || isset($vus[$url])) return;
        $vus[$url] = true;
        if ($ville !== '' && mb_stripos($titre . ' ' . $ex, $ville) === false) $ex = trim($ex . ' · ' . $ville);
        $hote = (string)parse_url($url, PHP_URL_HOST);
        $media = cfo_vp_media($cfg, $hote, (string)parse_url($url, PHP_URL_PATH));
        $out[] = ['titre' => mb_substr($titre, 0, 200), 'url' => $url, 'source' => $media['nom'] ?? (string)($req['nom'] ?? $hote), 'domaine' => (string)preg_replace('/^www\./', '', strtolower($hote)),
                  'portee' => $media['portee'] ?? 'annonces', 'ts' => null, 'date' => null,
                  'extrait' => mb_strlen($ex) > 280 ? rtrim(mb_substr($ex, 0, 277)) . '…' : $ex, 'specifique' => false, 'langue' => 'fr'];
    };
    $absolue = function (string $h) use ($base): string {
        $h = html_entity_decode(trim($h), ENT_QUOTES, 'UTF-8');
        if (preg_match('#^https?://#i', $h)) return $h;
        $p = parse_url($base);
        if (!is_array($p) || empty($p['host'])) return $h;
        return ($p['scheme'] ?? 'https') . '://' . $p['host'] . (str_starts_with($h, '/') ? $h : '/' . $h);
    };
    //  v37.177 — un portail sans motif connu (Sarouty, Agenz, Marocannonces, découverts par la sonde) : le motif est DEVINÉ — le chemin
    //  de lien qui porte le plus de numéros d'annonce différents (« /fr/a/<n°> », « /annonce/…-<n°> »)
    if ($motif === '' || $motif === 'auto') $motif = cfo_vp_motif_auto($html, $base) ?? '';
    //  1) les liens d'annonce (href, linkref, data-href…), dans l'ordre de la page, groupés par numéro d'annonce
    if ($motif !== '' && @preg_match('#' . str_replace('#', '\#', $motif) . '#', '') !== false) {
        $re = '#(?:href|linkref|data-href|data-url)\s*=\s*["\']([^"\']+)["\']#i';
        preg_match_all($re, $html, $m, PREG_OFFSET_CAPTURE | PREG_SET_ORDER);
        $cartes = [];   // n° → [url, début]
        foreach ($m as $x) {
            $u = $absolue($x[1][0]);
            if (!preg_match('#' . str_replace('#', '\#', $motif) . '#', $u, $id)) continue;
            $n = $id[1] ?? $u;
            if (!isset($cartes[$n])) $cartes[$n] = ['url' => (string)preg_replace('/[?#].*$/', '', $u), 'debut' => $x[0][1]];
        }
        $liste = array_values($cartes);
        foreach ($liste as $k => $c) {
            //  la carte va de la balise qui porte son premier lien à celle qui porte le premier lien de l'annonce suivante
            $ouvre = fn(int $pos): int => ($o = strrpos(substr($html, 0, $pos), '<')) !== false ? $o : $pos;
            $deb = $ouvre($c['debut']);
            $fin = isset($liste[$k + 1]) ? $ouvre($liste[$k + 1]['debut']) : $c['debut'] + 6000;
            $bloc = substr($html, $deb, min(8000, max(0, $fin - $deb)));
            //  v37.178 — le titre : le titre de la carte (h1-h4), sinon le texte de son lien le plus parlant, sinon le « title »/« alt » —
            //  chacun débarrassé des mentions de vitrine (Agenz : « Voir l'annonce 1 / 2 Déjà Vu Vérifié par agenz 1 400 000 DH »)
            $cands = [];
            if (preg_match_all('#<h[1-4]\b[^>]*>(.*?)</h[1-4]>#is', $bloc, $hs)) foreach ($hs[1] as $t) $cands[] = cfo_vp_titre_carte(cfo_vp_texte_html($t));
            $liens = [];
            if (preg_match_all('#<a\b([^>]*href\s*=\s*["\'][^"\']*' . preg_quote((string)parse_url($c['url'], PHP_URL_PATH), '#') . '[^"\']*["\'][^>]*)>(.*?)</a>#is', $bloc, $as, PREG_SET_ORDER))
                foreach ($as as $a) {
                    $liens[] = cfo_vp_titre_carte(cfo_vp_texte_html($a[2]));
                    if (preg_match('#\b(?:title|aria-label)\s*=\s*["\']([^"\']{8,})["\']#i', $a[1], $tt)) $liens[] = cfo_vp_titre_carte(html_entity_decode($tt[1], ENT_QUOTES, 'UTF-8'));
                }
            usort($liens, fn($a, $b) => mb_strlen($b) <=> mb_strlen($a));
            if (preg_match('#<img\b[^>]*\balt\s*=\s*["\']([^"\']{12,})["\']#i', $bloc, $im)) $liens[] = cfo_vp_titre_carte(html_entity_decode($im[1], ENT_QUOTES, 'UTF-8'));
            $titre = '';
            //  v37.179 : deux mots au moins (Agenz : « ProjectImages », le texte de remplacement de sa galerie, n'est pas un titre)
            foreach (array_merge($cands, $liens) as $t) if (mb_strlen($t) >= 10 && preg_match('/\p{L}{2,}\S*\s+\S*\p{L}{2,}/u', $t)) { $titre = $t; break; }
            $texte = cfo_vp_texte_html($bloc);
            if ($titre === '') { $t = cfo_vp_titre_carte($texte); if (preg_match('/\p{L}{2,}\S*\s+\S*\p{L}{2,}/u', $t)) $titre = mb_substr($t, 0, 120); }
            //  … sinon l'adresse de l'annonce, qui la décrit (« /immo-marrakech/vente-terrains/route-de-casablanca/85799 »)
            if ($titre === '') $titre = cfo_vp_titre_adresse($c['url']);
            $ex = trim(str_replace($titre, '', cfo_vp_titre_carte($texte, false)));
            if ($exige !== '' && !preg_match('/' . str_replace('/', '\/', $exige) . '/iu', $titre . ' ' . $texte . ' ' . $c['url'])) continue;
            $ajouter($c['url'], $titre, $ex);
            if (count($out) >= 40) break;
        }
    }
    //  2) les données structurées (JSON-LD) : offres, annonces, listes
    if (!$out && preg_match_all('#<script[^>]*application/ld\+json[^>]*>(.*?)</script>#is', $html, $js)) {
        $pile = [];
        foreach ($js[1] as $j) { $d = json_decode(html_entity_decode(trim($j), ENT_QUOTES, 'UTF-8'), true); if (is_array($d)) $pile[] = $d; }
        while ($pile && count($out) < 40) {
            $n = array_pop($pile);
            if (!is_array($n)) continue;
            $url = (string)($n['url'] ?? ($n['item']['url'] ?? '')); $nom = (string)($n['name'] ?? ($n['headline'] ?? ($n['item']['name'] ?? '')));
            $prix = $n['offers']['price'] ?? ($n['price'] ?? null);
            if ($url !== '' && $nom !== '' && $url !== $base && ($prix !== null || $motif === '' || preg_match('#' . str_replace('#', '\#', $motif) . '#', $absolue($url)))) {
                $surf = $n['floorSize']['value'] ?? null;
                $ajouter($absolue($url), $nom, trim(($prix !== null ? number_format((float)$prix, 0, ',', ' ') . ' DH ' : '') . ($surf ? $surf . ' m² ' : '') . (string)($n['description'] ?? '')));
            }
            foreach ($n as $v) if (is_array($v)) $pile[] = $v;
        }
    }
    //  3) v37.177 — les données d'une page Next.js : « __NEXT_DATA__ » (ancien routeur) ou, v37.178, les morceaux « self.__next_f.push »
    //  (nouveau routeur, Sarouty : la liste n'est pas dans les liens de la page) — tout objet qui a un titre, un prix et une adresse
    //  v37.180 — LES DONNÉES CACHÉES DANS LA PAGE (Agenz : chaque annonce en JSON dans un script — « prix », « surface », « Description »,
    //  « url » —, ses cartes n'affichant qu'une galerie). Prises quand le portail le demande (« donnees »: « json ») ou quand les cartes
    //  lues par les liens sont pauvres (la moitié sans extrait) ; elles remplacent alors les cartes.
    $pauvres = count(array_filter($out, fn($a) => mb_strlen(trim((string)preg_replace('/\s*·?\s*' . preg_quote($ville, '/') . '$/u', '', (string)$a['extrait']), " ·")) < 25));
    if (($pt['donnees'] ?? '') === 'json' || !$out || $pauvres * 2 >= count($out)) {
        $dj = [];
        foreach (cfo_vp_json_page($html) as $d) foreach (cfo_vp_objets_annonce($d, 60) as $o) {
            $u = $absolue($o['url']);
            if ($motif !== '' && !preg_match('#' . str_replace('#', '\#', $motif) . '#', $u)) continue;
            if ($exige !== '' && !preg_match('/' . str_replace('/', '\/', $exige) . '/iu', $o['titre'] . ' ' . $o['extrait'] . ' ' . $u)) continue;
            $dj[$u] = $o;
        }
        if (count($dj) >= max(1, (int)ceil(count($out) / 2))) {
            $out = []; $vus = [];
            foreach ($dj as $u => $o) { $ajouter($u, $o['titre'], $o['extrait']); if (count($out) >= 40) break; }
        }
    }
    if (!$out) {
        foreach (cfo_vp_json_next($html) as $d) {
            foreach (cfo_vp_objets_annonce($d) as $o) {
                if ($exige !== '' && !preg_match('/' . str_replace('/', '\/', $exige) . '/iu', $o['titre'] . ' ' . $o['extrait'] . ' ' . $o['url'])) continue;
                $ajouter($absolue($o['url']), $o['titre'], $o['extrait']);
                if (count($out) >= 40) break 2;
            }
        }
    }
    return $out;
}

/** v37.179 — le titre tiré de l'adresse d'une annonce : ses segments parlants (« Marrakech · Vente terrains · Route de casablanca »). */
function cfo_vp_titre_adresse(string $url): string {
    $seg = array_filter(explode('/', (string)parse_url($url, PHP_URL_PATH)), fn($x) => $x !== '' && !preg_match('/^(?:fr|ar|en|es|a|pa|annonces?|categorie|video|\d+)$/i', $x));
    $seg = array_map(fn($x) => ucfirst(trim(str_replace(['-', '_'], ' ', (string)preg_replace(['/^immo-/i', '/\.html?$/i', '/(?:^|-)\d{5,}(?:-|$)/'], ['', '', ' '], rawurldecode($x))))), $seg);
    return implode(' · ', array_slice(array_values(array_filter($seg, fn($x) => $x !== '')), -3));
}

/** v37.178 — un titre de carte sans ses mentions de vitrine (« Voir l'annonce », « 1 / 2 », « Déjà vu », « Vérifié par … », « Nouveau »…) ;
 *  $sansPrix : le prix aussi (il reste dans l'extrait). */
function cfo_vp_titre_carte(string $t, bool $sansPrix = true): string {
    $t = (string)preg_replace(['/voir (?:l\'|l’)?annonce|voir (?:le )?détail|déjà vu|vérifiée? par \S+|\bnouveau(?:té)?\b|\bexclusivité\b|\bsponsoris[ée]e?\b|\bà la une\b|\bpremium\b|\btop annonce\b|\bagence partenaire\b|\bprojectimages\b/iu',
                               '/(?<!\d)\d{1,2}\s*\/\s*\d{1,2}(?!\d)/u',
                               //  v37.179 — la date de parution (Marocannonces : « Aujourd'hui 15:44 », « Hier 21:37 », « 17 Nov 2026 17:36 »)
                               '/\b(?:aujourd\'hui|aujourd’hui|hier)\s+\d{1,2}:\d{2}\b|\b\d{1,2}\s+(?:janv?|févr?|fev|mars|avr|mai|juin|juil|août|aout|sept?|oct|nov|déc|dec)\.?\s+\d{4}(?:\s+\d{1,2}:\d{2})?\b/iu'], ' ', $t);
    if ($sansPrix) $t = (string)preg_replace('/\d[\d\s.\x{202F}\x{00A0}]*\s?(?:DH|MAD|Dhs)\b|prix à consulter/iu', ' ', $t);
    return trim((string)preg_replace('/\s+/u', ' ', $t), " \t·-–—|,");
}

/** v37.178 — les données JSON d'une page Next.js : « __NEXT_DATA__ », et les morceaux « self.__next_f.push([1,"…"]) » décodés,
 *  coupés en lignes « id:JSON ». → tableaux PHP */
function cfo_vp_json_next(string $html): array {
    $out = [];
    if (preg_match('#<script[^>]*id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>#is', $html, $nx) && is_array($d = json_decode($nx[1], true))) $out[] = $d;
    if (preg_match_all('#self\.__next_f\.push\(\[\d+\s*,\s*("(?:[^"\\\\]|\\\\.)*")\]\)#s', $html, $m)) {
        $flux = '';
        foreach ($m[1] as $chaine) { $c = json_decode($chaine); if (is_string($c)) $flux .= $c; }
        foreach (preg_split('/\n(?=[0-9a-f]{1,6}:)/', $flux) as $ligne) {
            $j = (string)preg_replace('/^[0-9a-f]{1,6}:/', '', $ligne, 1);
            if ($j === '' || ($j[0] !== '[' && $j[0] !== '{')) continue;
            $d = json_decode($j, true);
            if (is_array($d)) $out[] = $d;
        }
    }
    return $out;
}

/**
 * v37.180 — les données JSON d'une page : les scripts (« application/json », « window.X = {…} », Astro) et les attributs « props »
 * (Astro, encodés) qui parlent de prix — chaque objet ou tableau JSON équilibré qu'on y trouve. Le reste de la page n'est pas lu.
 */
function cfo_vp_json_page(string $html, int $max = 12): array {
    $sources = [];
    if (preg_match_all('#<script\b[^>]*>(.*?)</script>#is', $html, $sc)) foreach ($sc[1] as $c) if (preg_match('/"(?:prix|price)"\s*:/', $c) && str_contains($c, '"url"')) $sources[] = [$c, false];
    if (preg_match_all('#\s(?:props|data-props|data-[a-z-]+)\s*=\s*"([^"]*&quot;(?:prix|price)&quot;[^"]*)"#i', $html, $at)) foreach ($at[1] as $c) $sources[] = [html_entity_decode($c, ENT_QUOTES, 'UTF-8'), true];
    $out = []; $budget = 4000000;
    foreach ($sources as [$c, $astro]) {
        $n = strlen($c); $i = 0;
        while ($i < $n && count($out) < $max && $budget > 0) {
            $a = strpos($c, '[{', $i); $b = strpos($c, '{"', $i);
            $p = $a === false ? $b : ($b === false ? $a : min($a, $b));
            if ($p === false) break;
            $prof = 0; $dans = false; $esc = false;
            for ($k = $p; $k < $n; $k++) {
                $ch = $c[$k];
                if ($dans) { if ($esc) $esc = false; elseif ($ch === '\\') $esc = true; elseif ($ch === '"') $dans = false; continue; }
                if ($ch === '"') $dans = true; elseif ($ch === '{' || $ch === '[') $prof++; elseif ($ch === '}' || $ch === ']') { if (--$prof === 0) break; }
            }
            $budget -= $k - $p;
            $d = $prof === 0 && $k < $n ? json_decode(substr($c, $p, $k - $p + 1), true) : null;
            if (is_array($d) && preg_match('/"(?:prix|price)"/', substr($c, $p, $k - $p + 1))) { $out[] = $astro ? cfo_vp_astro_deballer($d) : $d; $i = $k + 1; }
            else $i = $p + 1;
        }
    }
    return $out;
}
/** v37.180 — les props d'Astro rangent chaque valeur en [type, valeur] : rendues telles quelles. */
function cfo_vp_astro_deballer($v) {
    if (!is_array($v)) return $v;
    if (array_is_list($v) && count($v) === 2 && is_int($v[0]) && $v[0] >= 0 && $v[0] <= 11) return cfo_vp_astro_deballer($v[1]);
    return array_map('cfo_vp_astro_deballer', $v);
}

/** v37.178 — dans des données JSON, les objets « annonce » : un titre, un prix et une adresse (clés usuelles) → [titre, url, extrait] */
function cfo_vp_objets_annonce(array $d, int $max = 40): array {
    $out = []; $pile = [$d]; $vus = [];
    $val = fn($v) => is_array($v) ? ($v['value'] ?? ($v['amount'] ?? ($v['name'] ?? ($v['full_name'] ?? null)))) : $v;
    while ($pile && count($out) < $max) {
        $n = array_shift($pile);
        if (!is_array($n)) continue;
        $nom = null; foreach (['title', 'titre', 'name', 'headline', 'seo_title_fr', 'titre_fr', 'title_fr', 'seo_title'] as $k) if (isset($n[$k]) && is_string($n[$k]) && mb_strlen($n[$k]) >= 8) { $nom = $n[$k]; break; }
        $prix = null; foreach (['price', 'prix', 'priceValue'] as $k) if (array_key_exists($k, $n)) { $prix = $val($n[$k]) ?? 0; break; }
        $url = null; foreach (['share_url', 'url', 'link', 'href', 'details_path', 'path', 'slug_url'] as $k) if (isset($n[$k]) && is_string($n[$k]) && preg_match('#^(?:https?://|/)#', $n[$k])) { $url = $n[$k]; break; }
        $surf = null; foreach (['area', 'surface', 'size', 'superficie'] as $k) if (isset($n[$k])) { $surf = $val($n[$k]); break; }
        //  v37.180 — sans titre (Agenz : « seo_title_ar/en/es » seulement), le type, la surface et l'adresse en tiennent lieu
        if ($nom === null && $prix !== null && $url !== null && (isset($n['type']) || $surf !== null) && !preg_match('#^https?://[^/]+/?$#', $url))
            $nom = trim((is_string($n['type'] ?? null) ? $n['type'] : 'Bien') . (is_numeric($surf) && $surf > 0 ? ' de ' . number_format((float)$surf, 0, ',', ' ') . ' m²' : '')
                 . ((string)($t = cfo_vp_titre_adresse($url)) !== '' ? ' — ' . $t : ''));
        if ($nom !== null && $prix !== null && is_scalar($prix) && $url !== null && !isset($vus[$url])) {
            $vus[$url] = true;
            $lieu = null; foreach (['location', 'quartier', 'city', 'ville'] as $k) if (isset($n[$k])) { $lieu = $val($n[$k]); break; }
            $desc = ''; foreach (['description', 'Description', 'desc', 'texte'] as $k) if (isset($n[$k]) && is_string($n[$k])) { $desc = trim((string)preg_replace('/\s+/u', ' ', strip_tags($n[$k]))); break; }
            $out[] = ['titre' => $nom, 'url' => $url, 'extrait' => trim((is_numeric($prix) ? ((float)$prix > 0 ? number_format((float)$prix, 0, ',', ' ') . ' DH' : 'Prix à consulter') : (string)$prix)
                . (is_numeric($surf) && $surf > 0 ? ' · ' . number_format((float)$surf, 0, ',', ' ') . ' m²' : (is_string($surf) && $surf !== '' ? ' · ' . $surf . ' m²' : ''))
                . (is_string($lieu) && $lieu !== '' ? ' · ' . $lieu : '') . ($desc !== '' ? ' · ' . mb_substr($desc, 0, 160) : ''))];
            continue;
        }
        foreach ($n as $v) if (is_array($v)) $pile[] = $v;
    }
    return $out;
}

/**
 * v37.177 — LE MOTIF DES ANNONCES D'UNE PAGE, deviné : parmi les liens du site, ceux dont un segment porte un numéro (5 chiffres ou
 * plus), groupés par leurs segments d'avant (2 au plus) ; le groupe aux numéros les plus nombreux (3 au moins) donne le motif,
 * « hote/préfixe/…<n°> ». null si rien ne ressort. Les images, scripts et liens d'autres sites sont ignorés.
 */
function cfo_vp_motif_auto(string $html, string $base): ?string {
    $hote = (string)preg_replace('/^www\./', '', strtolower((string)parse_url($base, PHP_URL_HOST)));
    if ($hote === '') return null;
    preg_match_all('#(?:href|linkref|data-href|data-url)\s*=\s*["\']([^"\'\s]+)["\']#i', $html, $m);
    $groupes = [];
    foreach ($m[1] as $h) {
        $p = parse_url(html_entity_decode($h, ENT_QUOTES, 'UTF-8'));
        if (!is_array($p) || (isset($p['scheme']) && !in_array(strtolower($p['scheme']), ['http', 'https'], true))) continue;
        if (!empty($p['host']) && preg_replace('/^www\./', '', strtolower($p['host'])) !== $hote) continue;
        $chemin = (string)($p['path'] ?? '');
        if ($chemin === '' || preg_match('#\.(?:jpe?g|png|webp|gif|svg|css|js|ico|pdf|xml)$#i', $chemin) || preg_match('#/(?:_next|static|assets|images?|cdn)/#i', $chemin)) continue;
        $seg = array_values(array_filter(explode('/', $chemin), fn($x) => $x !== ''));
        foreach ($seg as $k => $x) if (preg_match('/(?<!\d)(\d{5,})(?!\d)/', $x, $id)) {
            $pref = '/' . implode('/', array_slice($seg, 0, min(2, $k)));
            $groupes[$pref][$id[1]] = true;
            break;
        }
    }
    if (!$groupes) return null;
    uasort($groupes, fn($a, $b) => count($b) <=> count($a));
    $pref = (string)array_key_first($groupes);
    if (count($groupes[$pref]) < 3) return null;
    return '(?:www\.)?' . preg_quote($hote) . rtrim(preg_quote($pref), '/') . '/(?:[^/?#"\']*/)*?[^/?#"\']*?(?<!\d)(\d{5,})(?!\d)';
}

/**
 * v37.177 — pour la sonde : sur la page d'accueil d'un portail, les liens qui mènent à ses listes de TERRAINS (Marrakech en tête),
 * à essayer ensuite comme liste d'annonces. → adresses absolues, les plus prometteuses d'abord.
 */
function cfo_vp_liens_terrains(string $html, string $base, int $max = 3, string $mots = 'terrain|ارض|أرض'): array {
    $p0 = parse_url($base); $hote = (string)preg_replace('/^www\./', '', strtolower((string)($p0['host'] ?? '')));
    if ($hote === '') return [];
    preg_match_all('#<a\b[^>]*href\s*=\s*["\']([^"\']+)["\'][^>]*>(.*?)</a>#is', $html, $m, PREG_SET_ORDER);
    $notes = [];
    foreach ($m as $x) {
        $h = html_entity_decode(trim($x[1]), ENT_QUOTES, 'UTF-8'); $t = mb_strtolower(cfo_vp_texte_html($x[2]));
        $p = parse_url($h);
        if (!is_array($p) || (!empty($p['host']) && preg_replace('/^www\./', '', strtolower($p['host'])) !== $hote)) continue;
        $u = !empty($p['host']) ? $h : (($p0['scheme'] ?? 'https') . '://' . $p0['host'] . (str_starts_with($h, '/') ? $h : '/' . $h));
        $u = (string)preg_replace('/#.*$/', '', $u);
        $l = mb_strtolower(rawurldecode($u));
        if (!preg_match('/' . $mots . '/u', $l . ' ' . $t) || preg_match('/(?<!\d)\d{5,}(?!\d)/', (string)($p['path'] ?? ''))) continue;   // une liste, pas une annonce
        $n = 2 + (str_contains($l . ' ' . $t, 'marrakech') ? 3 : 0) + (preg_match('/vend|achat|acheter|vente/', $l . ' ' . $t) ? 1 : 0) - (preg_match('/louer|location/', $l) ? 3 : 0);
        if ($n > 0) $notes[$u] = max($notes[$u] ?? 0, $n);
    }
    arsort($notes);
    return array_slice(array_keys($notes), 0, $max);
}

/** v37.175 — pour la sonde : les chemins de liens les plus fréquents d'une page (2 premiers segments), pour trouver le motif des annonces. */
function cfo_vp_chemins_frequents(string $html, string $base, int $n = 8): array {
    $hote = (string)parse_url($base, PHP_URL_HOST); $c = [];
    preg_match_all('#href\s*=\s*["\']([^"\']+)["\']#i', $html, $m);
    foreach ($m[1] as $h) {
        $h = html_entity_decode($h, ENT_QUOTES, 'UTF-8');
        $p = parse_url($h); if (!is_array($p)) continue;
        if (!empty($p['host']) && strcasecmp(preg_replace('/^www\./', '', $p['host']), preg_replace('/^www\./', '', $hote)) !== 0) continue;
        $seg = array_slice(array_values(array_filter(explode('/', (string)($p['path'] ?? '')))), 0, 2);
        if (!$seg) continue;
        $k = '/' . implode('/', array_map(fn($x) => preg_match('/^\d+$/', $x) ? '<n°>' : (mb_strlen($x) > 24 ? '…' : $x), $seg));
        $c[$k] = ($c[$k] ?? 0) + 1;
    }
    arsort($c);
    return array_slice($c, 0, $n, true);
}

/**
 * v37.111 — la page de résultats de DuckDuckGo (version HTML, sans JavaScript) → articles. Les liens passent par
 * « //duckduckgo.com/l/?uddg=<adresse> » : on rend l'adresse d'origine. null si ce n'est pas une page de résultats
 * (vérification anti-robots…) : on le dit, on ne l'invente pas. Pas de date : le tri les classe après les articles datés.
 */
/** v37.179 — l'adresse est-elle sur l'un de ces sites (« avito.ma », « facebook.com/groups/123 ») ? sous-domaines compris. */
function cfo_vp_dans_sites(string $url, array $sites): bool {
    $h = strtolower((string)parse_url($url, PHP_URL_HOST)); $p = (string)parse_url($url, PHP_URL_PATH);
    foreach ($sites as $s) {
        [$d, $c] = array_pad(explode('/', strtolower((string)$s), 2), 2, '');
        if (($h === $d || str_ends_with($h, '.' . $d)) && ($c === '' || str_starts_with(ltrim(strtolower($p), '/'), $c))) return true;
    }
    return false;
}

function cfo_vp_lire_ddg(string $html, array $req, array $cfg): ?array {
    if (!preg_match('/class="[^"]*\bresults?\b|class="[^"]*no-results/i', $html)) return null;
    $out = []; $vus = [];
    preg_match_all('#<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>.*?</a>#is', $html, $liens, PREG_OFFSET_CAPTURE);
    foreach ($liens[0] as $k => [$a, $pos]) {
        if (!preg_match('#\bhref\s*=\s*"([^"]*)"#i', $a, $h)) continue;
        $href = html_entity_decode($h[1], ENT_QUOTES, 'UTF-8');
        $q = (string)parse_url(str_starts_with($href, '//') ? 'https:' . $href : $href, PHP_URL_QUERY);
        parse_str($q, $pq);
        $url = isset($pq['uddg']) && is_string($pq['uddg']) ? $pq['uddg'] : $href;
        if (!preg_match('#^https?://#i', $url) || isset($vus[$url])) continue;
        if (preg_match('#^https?://([a-z0-9-]+\.)*duckduckgo\.com/#i', $url)) continue;              // publicité, lien interne
        if (!empty($req['filtre_sites']) && !cfo_vp_dans_sites($url, (array)$req['filtre_sites'])) continue;   // v37.179 : « site: » appliqué ici
        $vus[$url] = true;
        $titre = trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($a), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
        $suite = substr($html, $pos, isset($liens[0][$k + 1]) ? $liens[0][$k + 1][1] - $pos : 4000);
        $extrait = preg_match('#class="[^"]*\bresult__snippet\b[^"]*"[^>]*>(.*?)</(?:a|div|td)>#is', $suite, $m)
            ? trim((string)preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'))) : '';
        if ($titre === '') continue;
        $hote = (string)parse_url($url, PHP_URL_HOST);
        $media = cfo_vp_media($cfg, $hote, (string)parse_url($url, PHP_URL_PATH));
        $out[] = ['titre' => mb_substr($titre, 0, 300), 'url' => $url, 'source' => $media['nom'] ?? $hote, 'domaine' => preg_replace('/^www\./', '', strtolower($hote)),
                  'portee' => $media['portee'] ?? 'autre', 'ts' => null, 'date' => null,
                  'extrait' => mb_strlen($extrait) > 280 ? rtrim(mb_substr($extrait, 0, 277)) . '…' : $extrait,
                  'specifique' => !empty($req['specifique']), 'langue' => $req['langue'] ?? 'fr'];
        if (count($out) >= 20) break;
    }
    return $out;
}

/** Un flux RSS / Atom (et non une page HTML) ? */
function cfo_vp_est_flux(string $corps): bool {
    $d = substr(ltrim($corps), 0, 600);
    return (bool)preg_match('/<(?:rss|feed|rdf:rdf)[\s>]/i', $d) && stripos($d, '<html') === false;
}

/** Le nom d'une porte, pour l'écran : le moteur, ou la page du journal. */
function cfo_vp_nom_canal(array $r): string {
    $n = ['api' => 'recherche dans le texte des articles', 'recherche' => 'page de recherche du site', 'accueil' => "page d'accueil", 'portail' => 'liste des terrains du site (lue directement)'][$r['canal'] ?? ''] ?? (string)($r['nom'] ?? '');
    if (!empty($r['axe'])) return $n . ' (terrains de l’axe)';   // v37.169
    return str_contains((string)($r['libelle'] ?? ''), 'autre orthographe') ? $n . ' (autre orthographe)' : $n;   // v37.139
}

/** v37.111 — les articles retenus qui viennent d'une source (une page précise, un site, ou une famille : réseaux sociaux…). */
function cfo_vp_retenus_de(array $retenus, array $r): int {
    if (!empty($r['groupe'])) return count(array_filter($retenus, fn($a) => ($a['portee'] ?? '') === $r['groupe']));
    $cle = strtolower((string)($r['domaine'] ?? ''));
    [$dom, $chemin] = array_pad(explode('/', $cle, 2), 2, '');
    return count(array_filter($retenus, function ($a) use ($dom, $chemin) {
        $d = strtolower((string)preg_replace('/^www\./', '', (string)($a['domaine'] ?? ($a['plateforme'] ?? ''))));   // v37.160 : un signal porte son site dans « plateforme »
        if ($d !== $dom && substr($d, -strlen($dom) - 1) !== '.' . $dom) return false;
        if ($chemin === '') return true;
        $p = strtolower(trim((string)parse_url((string)($a['url'] ?? ''), PHP_URL_PATH), '/'));
        return $p === $chemin || str_starts_with($p, $chemin . '/');
    }));
}

/** Un code HTTP d'échec, en clair. */
function cfo_vp_http_texte(int $http): string {
    if ($http === 403) return 'accès refusé par le site (HTTP 403 — protection anti-robots ?)';
    if ($http === 404) return 'page introuvable (HTTP 404)';
    if ($http === 429) return 'trop de requêtes, le site temporise (HTTP 429)';
    if ($http >= 300 && $http < 400) return "trop de redirections (HTTP $http)";
    if ($http >= 500) return "le site est en panne (HTTP $http)";
    return 'HTTP ' . $http;
}

/**
 * v37.42 : une réponse reçue → son bilan (statut, n, mode, erreur) et ses
 * articles. statut : ok | vide | illisible | erreur | saute (non interrogée,
 * temps total épuisé). Jamais d'échec muet.
 */
function cfo_vp_bilan(array $r, array $x, array $cfg): array {
    if (!empty($x['saute'])) return ['statut' => 'saute', 'erreur' => (string)($x['erreur'] ?? '') ?: 'non interrogée', 'articles' => []];
    $http = (int)($x['http'] ?? 0);
    //  v37.226 — un journal qui ferme sa recherche dans le texte (401, 403, 404) n'est pas « injoignable » : il est lu par ses autres portes
    if (($r['format'] ?? '') === 'wp_json' && $http >= 300 && $http < 500 && $http !== 429)
        return ['statut' => 'ferme', 'erreur' => "fermée par le site (HTTP $http)", 'articles' => []];
    if ($http < 200 || $http >= 300) return ['statut' => 'erreur', 'erreur' => (string)($x['erreur'] ?? '') ?: cfo_vp_http_texte($http), 'articles' => []];
    //  v37.183 — DuckDuckGo répond par sa page anti-robot en HTTP 202 (un « succès ») : c'est un blocage, dit comme tel
    if ($http === 202 && ($r['format'] ?? '') === 'html_ddg') return ['statut' => 'erreur', 'erreur' => 'DuckDuckGo bloque le serveur (page anti-robot, HTTP 202)', 'articles' => []];
    $lu = cfo_vp_lire_reponse((string)($x['corps'] ?? ''), $r, $cfg);
    if ($lu['articles'] === null && ($r['format'] ?? '') === 'wp_json') return ['statut' => 'ferme', 'erreur' => 'non proposée par ce site', 'articles' => []];
    if ($lu['articles'] === null) {
        $e = ($r['type'] ?? '') !== 'page' ? 'réponse du moteur illisible (page de consentement ou de blocage ?)'
           : (($lu['raison'] ?? '') === 'flux' ? "le site a renvoyé un flux au lieu de sa page" : 'page illisible (pas du HTML)');
        return ['statut' => 'illisible', 'erreur' => $e, 'articles' => []];
    }
    if (!empty($r['page_du_lieu'])) foreach ($lu['articles'] as &$a) $a['page_du_lieu'] = true;   // v37.166
    unset($a);
    return ['statut' => $lu['articles'] ? 'ok' : 'vide', 'n' => count($lu['articles']), 'mode' => $lu['mode'], 'articles' => $lu['articles']];
}

/* ══ v37.40 — LES MÉDIAS, RÉGLABLES DEPUIS L'ÉCRAN ══════════════════════════ */

const CFO_VP_MAX_SOURCES = 100;

/** « https://www.Le360.ma/fr/economie » → « le360.ma ». null si ce n'est pas un nom de domaine public. */
function cfo_vp_domaine($v): ?string {
    if (!is_string($v)) return null;
    $d = strtolower(trim($v));
    $d = (string)preg_replace('#^[a-z][a-z0-9+.\-]*://#', '', $d);
    $d = (string)preg_replace('#[/?\#].*$#s', '', $d);
    $d = (string)preg_replace('/:\d+$/', '', $d);
    $d = (string)preg_replace('/^www\./', '', $d);
    if (strlen($d) > 253) return null;
    // des étiquettes, un point, une extension en lettres : ni IP, ni localhost, ni « user@hôte »
    return preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/', $d) ? $d : null;
}

/** Une source saisie → ['source' => propre] ou ['erreur' => message lisible]. */
function cfo_vp_valider_source($s): array {
    if (!is_array($s)) return ['erreur' => 'Source illisible.'];
    $nom = trim((string)preg_replace('/\s+/u', ' ', (string)preg_replace('/[\x00-\x1F\x7F<>]/u', '', strip_tags((string)($s['nom'] ?? '')))));
    if (mb_strlen($nom) < 2 || mb_strlen($nom) > 60) return ['erreur' => 'Nom du média : 2 à 60 caractères.'];
    $dom = cfo_vp_domaine($s['domaine'] ?? '');
    if ($dom === null) return ['erreur' => "« " . mb_substr(trim((string)($s['domaine'] ?? '')), 0, 60) . " » n'est pas l'adresse d'un site (attendu : almarrakchia.net)."];
    $portee = $s['portee'] ?? '';
    if (!in_array($portee, CFO_VP_PORTEES, true)) return ['erreur' => 'Portée : presse locale, nationale, réseau social, forum ou annonces.'];
    $langue = $s['langue'] ?? '';
    if (!in_array($langue, ['fr', 'ar'], true)) return ['erreur' => 'Langue : français ou arabe.'];
    $out = ['nom' => $nom, 'domaine' => $dom, 'portee' => $portee, 'langue' => $langue];
    //  v37.111 — une page ou un groupe précis (réseaux sociaux, forums, annonces) : le chemin de l'adresse collée
    if (in_array($portee, CFO_VP_PORTEES_WEB, true)) {
        $ch = isset($s['chemin']) && $s['chemin'] !== '' ? (string)$s['chemin']
            : (string)(parse_url(preg_match('#^[a-z][a-z0-9+.\-]*://#i', trim((string)$s['domaine'])) ? trim((string)$s['domaine']) : 'https://' . trim((string)$s['domaine']), PHP_URL_PATH) ?? '');
        $ch = trim(rawurldecode($ch), '/');
        if ($ch !== '') {
            if (strlen($ch) > 120 || str_contains($ch, '..') || !preg_match('#^[\p{L}\p{N}._~\-@]+(?:/[\p{L}\p{N}._~\-@]+){0,4}$#u', $ch))
                return ['erreur' => "Page ou groupe : « " . mb_substr($ch, 0, 60) . " » n'est pas un chemin d'adresse (attendu : groups/123456 ou kech24)."];
            $out['chemin'] = $ch;
        }
    }
    $flux = trim((string)($s['flux'] ?? ''));
    if ($flux !== '') {
        if (strlen($flux) > 300 || preg_match('/\s/', $flux) || !preg_match('#^https?://#i', $flux)) return ['erreur' => 'Adresse de recherche : une adresse http(s), sans espace.'];
        if (substr_count($flux, '{q}') !== 1) return ['erreur' => 'Adresse de recherche : {q} doit marquer, une fois, la place des mots cherchés.'];
        $p = parse_url(str_replace('{q}', 'x', $flux));
        if (!is_array($p) || isset($p['user']) || isset($p['pass']) || isset($p['port'])) return ['erreur' => 'Adresse de recherche : non acceptée (ni identifiants, ni port).'];
        $h = (string)preg_replace('/^www\./', '', strtolower((string)($p['host'] ?? '')));
        if ($h !== $dom && substr($h, -strlen($dom) - 1) !== '.' . $dom) return ['erreur' => "Adresse de recherche : elle doit être sur le site du média ($dom), pas sur « $h »."];
        $out['flux'] = $flux;
    }
    if (($s['actif'] ?? true) === false) $out['actif'] = false;
    //  v37.142 — la fréquence de collecte (sources proposées acceptées) : quotidienne, toutes les 3 heures, ou à la demande seulement
    if (isset($s['frequence']) && in_array($s['frequence'], ['quotidienne', '3h', 'demande'], true)) $out['frequence'] = $s['frequence'];
    return ['source' => $out];
}

/** La liste complète envoyée par l'écran. Erreurs par position, lisibles. */
function cfo_vp_valider_liste($liste): array {
    if (!is_array($liste)) return ['sources' => [], 'erreurs' => ['liste' => 'Liste de sources attendue.']];
    if (count($liste) > CFO_VP_MAX_SOURCES) return ['sources' => [], 'erreurs' => ['liste' => 'Au plus ' . CFO_VP_MAX_SOURCES . ' sources.']];
    $out = []; $err = []; $vus = [];
    foreach (array_values($liste) as $i => $s) {
        $v = cfo_vp_valider_source($s);
        if (isset($v['erreur'])) { $err['s' . $i] = 'Source ' . ($i + 1) . ' : ' . $v['erreur']; continue; }
        $c = cfo_vp_cle($v['source']);
        if (isset($vus[$c])) { $err['s' . $i] = $c . ' figure déjà dans la liste.'; continue; }
        $vus[$c] = true; $out[] = $v['source'];
    }
    return ['sources' => $out, 'erreurs' => $err];
}

function cfo_vp_meme_source(array $a, array $b): bool {
    $k = fn($s) => [$s['nom'] ?? '', $s['portee'] ?? '', $s['langue'] ?? '', $s['flux'] ?? '', ($s['actif'] ?? true) !== false];
    return $k($a) === $k($b);
}

/**
 * Vos réglages superposés à la liste d'origine. Chaque média porte son
 * « origine » : origine | modifiee | ajoutee | nouvelle (livré depuis vos
 * réglages). Un média d'origine que vous avez retiré reste retiré.
 */
function cfo_vp_fusion(array $defauts, ?array $perso): array {
    $parDef = [];
    foreach ($defauts as $d) if (!empty($d['domaine'])) $parDef[cfo_vp_cle($d)] = $d;
    if (!$perso || !is_array($perso['sources'] ?? null)) {
        return ['sources' => array_map(fn($d) => $d + ['origine' => 'origine'], array_values($parDef)), 'supprimees' => []];
    }
    $connus = array_flip(array_filter((array)($perso['defauts_connus'] ?? []), 'is_string'));
    $out = []; $vus = [];
    foreach ($perso['sources'] as $s) {
        $v = cfo_vp_valider_source($s);
        if (isset($v['erreur'])) continue;                    // une ligne abîmée en base ne casse pas la veille
        $s = $v['source'];
        if (isset($vus[cfo_vp_cle($s)])) continue;
        $vus[cfo_vp_cle($s)] = true;
        $d = $parDef[cfo_vp_cle($s)] ?? null;
        foreach (['wp', 'directe'] as $k) if (isset($d[$k])) $s[$k] = $d[$k];   // v37.226 : réglages techniques (non modifiables à l'écran) : ceux de la liste d'origine
        $s['origine'] = $d === null ? 'ajoutee' : (cfo_vp_meme_source($s, $d) ? 'origine' : 'modifiee');
        $out[] = $s;
    }
    $supprimees = [];
    foreach ($parDef as $dom => $d) {
        if (isset($vus[$dom])) continue;
        if (isset($connus[$dom])) $supprimees[] = $d + ['origine' => 'origine'];
        else $out[] = $d + ['origine' => 'nouvelle'];
    }
    return ['sources' => $out, 'supprimees' => $supprimees];
}

/** Tester UN média, par toutes ses portes : le moteur principal et le secondaire sur son site, sa page de recherche, sa page d'accueil. */
function cfo_vp_requetes_test(array $cfg, array $s): array {
    $lg = ($s['langue'] ?? 'fr') === 'ar' ? 'ar' : 'fr';
    //  v37.111 — réseau social, forum, annonces : les moteurs du web, sur le site ou sur la page / le groupe précis
    if (in_array($s['portee'] ?? '', CFO_VP_PORTEES_WEB, true)) {
        $q = 'site:' . cfo_vp_cle($s) . ' (Marrakech OR مراكش)';
        $req = [];
        foreach ($cfg['moteurs'] ?? [] as $m) if (($m['role'] ?? '') === 'web' && !empty($m['gabarit']))
            $req[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'web'), 'nom' => (string)($m['nom'] ?? 'web'), 'libelle' => 'test', 'q' => $q, 'langue' => '*',
                      'specifique' => true, 'url' => cfo_vp_url($m['gabarit'], $q), 'domaine' => cfo_vp_cle($s), 'media' => $s['nom']] + (!empty($m['format']) ? ['format' => (string)$m['format']] : []);
        if (!empty($s['flux'])) $req[] = ['type' => 'page', 'canal' => 'recherche', 'nom' => $s['nom'], 'libelle' => 'test', 'q' => 'Marrakech', 'langue' => $lg,
                                          'specifique' => true, 'url' => cfo_vp_url(cfo_vp_sans_flux($s['flux']), 'Marrakech'), 'domaine' => $s['domaine'], 'media' => $s['nom']];
        return $req;
    }
    $mot = $lg === 'ar' ? 'مراكش' : 'Marrakech';
    $q = 'site:' . $s['domaine'] . ' ' . $mot;
    $media = ['domaine' => $s['domaine'], 'media' => $s['nom']];
    $principal = null; $secondaires = [];
    foreach ($cfg['moteurs'] ?? [] as $m) {
        if (empty($m['gabarit'])) continue;
        if (($m['role'] ?? '') === 'site') $secondaires[] = $m;
        elseif (($m['langue'] ?? 'fr') === $lg && $principal === null) $principal = $m;
    }
    $req = [];
    if ($principal) $req[] = ['type' => 'moteur', 'canal' => 'moteur', 'nom' => $principal['nom'], 'libelle' => 'test', 'q' => $q, 'langue' => $lg,
                              'specifique' => true, 'url' => cfo_vp_url($principal['gabarit'], $q)] + $media;
    foreach ($secondaires as $m) $req[] = ['type' => 'moteur', 'canal' => (string)($m['id'] ?? 'moteur2'), 'nom' => (string)($m['nom'] ?? 'moteur'), 'libelle' => 'test',
                                           'q' => $q, 'langue' => $lg, 'specifique' => true, 'url' => cfo_vp_url($m['gabarit'], $q)] + $media;
    if (!empty($s['flux'])) $req[] = ['type' => 'page', 'canal' => 'recherche', 'nom' => $s['nom'], 'libelle' => 'test', 'q' => $mot, 'langue' => $lg,
                                      'specifique' => true, 'url' => cfo_vp_url(cfo_vp_sans_flux($s['flux']), $mot)] + $media;
    $req[] = ['type' => 'page', 'canal' => 'accueil', 'nom' => $s['nom'], 'libelle' => 'test', 'q' => '', 'langue' => $lg,
              'specifique' => false, 'url' => cfo_vp_accueil($s)] + $media;
    foreach (cfo_vp_bases_wp($s) as $b) {   // v37.226 : sa recherche dans le texte des articles
        $w = $b['langue'] === 'ar' ? 'مراكش' : 'Marrakech';
        $req[] = ['type' => 'page', 'canal' => 'api', 'format' => 'wp_json', 'nom' => $s['nom'], 'libelle' => 'test', 'q' => $w, 'langue' => $b['langue'], 'specifique' => true, 'lieux' => [$w],
                  'url' => $b['base'] . '/wp-json/wp/v2/posts?search=' . rawurlencode($w) . '&per_page=5' . cfo_vp_wp_depuis($cfg) . '&_fields=link,title,date_gmt,excerpt,content'] + $media;
    }
    return $req;
}
