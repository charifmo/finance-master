<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_serveur.php — REVUE DE PRESSE : stockage et réseau (v37.40)
 * ----------------------------------------------------------------------------
 *  • La liste d'ORIGINE des médias est veille_sources.json (versionnée) ;
 *    VOS ajouts / modifications / suppressions faits depuis l'écran sont dans
 *    PostgreSQL (table cfo_veille_sources, créée au premier enregistrement).
 *    Jamais dans le fichier : un fichier suivi par git modifié sur le VPS
 *    ferait échouer le prochain `git pull`.
 *  • Sans base joignable, la liste d'origine s'applique (lecture seule).
 *  • cfo_vp_telecharger : toutes les requêtes en parallèle (curl), délai borné ;
 *    v37.42 : sans curl, une à une par les flux PHP, dans un budget de temps.
 *  • cfo_vp_prerequis : ce qui manque au PHP du serveur, et la commande exacte.
 * ============================================================================
 */
require_once __DIR__ . '/cfo_veille_lib.php';

function cfo_vp_defauts(): ?array {
    $cfg = json_decode((string)@file_get_contents(__DIR__ . '/veille_sources.json'), true);
    return is_array($cfg) ? $cfg : null;
}

/** Connexion (mêmes hôtes candidats que get_ai_memory.php), ou null — jamais d'exception. */
function cfo_vp_pdo(?string &$raison = null): ?PDO {
    static $pdo = false, $motif = null;
    if ($pdo !== false) { $raison = $motif; return $pdo; }
    $pdo = null;
    $f = __DIR__ . '/db_config.php';
    if (!file_exists($f)) { $raison = $motif = 'db_config.php absent'; return null; }
    if (!extension_loaded('pdo_pgsql')) { $raison = $motif = 'extension pdo_pgsql absente'; return null; }
    $cfg = include $f;
    if (!is_array($cfg)) { $raison = $motif = 'db_config.php invalide'; return null; }
    foreach (array_values(array_unique(array_filter([$cfg['host'] ?? null, 'localhost', '127.0.0.1', 'postgres', 'postgres-psy', 'db']))) as $h) {
        try {
            $pdo = new PDO(sprintf('pgsql:host=%s;port=%s;dbname=%s', $h, $cfg['port'] ?? '5432', $cfg['dbname'] ?? ''),
                           $cfg['user'] ?? '', $cfg['password'] ?? '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 3]);
            $raison = $motif = null;
            return $pdo;
        } catch (Throwable $e) { $pdo = null; }
    }
    $raison = $motif = 'PostgreSQL injoignable';
    return null;
}

function cfo_vp_lire_perso(PDO $pdo): ?array {
    $pdo->exec('CREATE TABLE IF NOT EXISTS cfo_veille_sources (id INT PRIMARY KEY, donnees JSONB NOT NULL, maj TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    $v = $pdo->query('SELECT donnees::text FROM cfo_veille_sources WHERE id = 1')->fetchColumn();
    $d = $v === false ? null : json_decode((string)$v, true);
    return is_array($d) ? $d : null;
}

function cfo_vp_ecrire_perso(PDO $pdo, ?array $perso): void {
    $pdo->exec('CREATE TABLE IF NOT EXISTS cfo_veille_sources (id INT PRIMARY KEY, donnees JSONB NOT NULL, maj TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    if ($perso === null) { $pdo->exec('DELETE FROM cfo_veille_sources WHERE id = 1'); return; }
    $pdo->prepare('INSERT INTO cfo_veille_sources (id, donnees, maj) VALUES (1, CAST(:d AS jsonb), NOW())
                   ON CONFLICT (id) DO UPDATE SET donnees = EXCLUDED.donnees, maj = NOW()')
        ->execute([':d' => json_encode($perso, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
}

/**
 * La configuration EFFECTIVE : la liste d'origine, à laquelle s'appliquent vos
 * réglages. ['cfg' => …, 'supprimees' => […], 'stockage' => postgres|indisponible, 'raison' => …]
 */
function cfo_vp_config(bool $avecProposees = true, ?string $bien = null): ?array {
    $def = cfo_vp_defauts();
    if (!$def) return null;
    $raison = null; $perso = null; $stockage = 'indisponible';
    $pdo = cfo_vp_pdo($raison);
    if ($pdo) {
        try { $perso = cfo_vp_lire_perso($pdo); $stockage = 'postgres'; }
        catch (Throwable $e) { $raison = 'lecture impossible : ' . $e->getMessage(); }
    }
    $f = cfo_vp_fusion($def['sources'] ?? [], $perso);
    $cfg = $def; $cfg['sources'] = $f['sources'];
    //  v37.142 — LES SOURCES PROPOSÉES QUE VOUS AVEZ ACCEPTÉES rejoignent la collecte (jamais celles seulement proposées). La liste
    //  des médias (écran « 📰 Sources ») les lit sans elles ($avecProposees = false) : les enregistrer ne les y recopie pas.
    $actives = 0;
    if ($avecProposees && is_file(__DIR__ . '/cfo_veille_collecte_lib.php')) {
        try {
            require_once __DIR__ . '/cfo_veille_collecte_lib.php';
            $pdoV = function_exists('vd_sources_actives') ? vc_pdo() : null;
            if ($pdoV) { $act = vd_sources_actives($pdoV, $bien); $actives = count($act); $cfg['sources'] = vd_fusionner_actives($cfg['sources'], $act); }
        } catch (Throwable $e) { $raison = ($raison ? $raison . ' ; ' : '') . 'sources proposées illisibles : ' . $e->getMessage(); }
    }
    return ['cfg' => $cfg, 'supprimees' => $f['supprimees'], 'stockage' => $stockage, 'raison' => $raison, 'maj' => $perso['maj'] ?? null, 'proposees_actives' => $actives];
}

/** La cause d'un échec réseau, en clair. */
function cfo_vp_cause(int $code, int $delai): string {
    switch ($code) {
        case 28: return "pas de réponse en $delai s";
        case 6:  return 'site introuvable (adresse inconnue)';
        case 7:  return 'connexion refusée';
        case 35: case 51: case 60: return 'certificat HTTPS refusé';
        case 47: return 'trop de redirections';
        case 52: case 56: return 'le site a coupé la connexion';
        default: return 'erreur réseau (' . (function_exists('curl_strerror') ? curl_strerror($code) : 'code ' . $code) . ')';
    }
}

/**
 * v37.42 : toutes les requêtes. Avec curl : en parallèle, le délai total est
 * celui de la plus lente. SANS curl (php-curl absent du VPS) : une à une par
 * les flux PHP, dans un budget de temps — la fin de la liste, la moins
 * importante, est alors « non interrogée », et c'est dit.
 * [i => ['corps', 'http', 'erreur', 'saute'?]]
 */
function cfo_vp_telecharger(array $requetes, int $delai, int $budget = 20): array {
    if (!function_exists('curl_multi_init') || !function_exists('curl_init')) return cfo_vp_telecharger_flux($requetes, $delai, $budget);
    //  v37.174 — « LA RECHERCHE NE RAMÈNE RIEN » : les appels Brave partaient TOUS en même temps ; l'abonnement gratuit en permet UN par
    //  seconde — les autres revenaient en HTTP 429, comptés dans le plafond du mois pour rien. Ils partent maintenant à la file (1,1 s
    //  d'écart), les autres sources en parallèle comme avant ; un 429 de Brave est retenté une fois, en fin de file.
    $mh = curl_multi_init(); $poignees = []; $out = []; $essais = [];
    $creer = function (int $i) use ($requetes, $delai, $mh, &$poignees) {
        $r = $requetes[$i];
        $ch = curl_init($r['url']);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 4,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_TIMEOUT => $delai, CURLOPT_CONNECTTIMEOUT => min(5, $delai), CURLOPT_ENCODING => '',
            CURLOPT_HTTPHEADER => cfo_vp_entetes($r)]);
        curl_multi_add_handle($mh, $ch); $poignees[$i] = $ch;
    };
    //  v37.175 — DuckDuckGo aussi à la file : seul, il répond depuis le serveur (sonde : 10 résultats) ; 5 d'un coup → page anti-robot
    $files = ['brave' => [], 'ddg' => []];
    foreach ($requetes as $i => $r) { $f = cfo_vp_famille_file($r); if ($f !== null) $files[$f][] = $i; else $creer($i); }
    $pasF = ['brave' => $files['brave'] ? cfo_vp_brave_pas() : 0.0, 'ddg' => $files['ddg'] ? cfo_vp_ddg_pas() : 0.0];
    $dernierF = ['brave' => -INF, 'ddg' => -INF]; $debut = microtime(true);
    // En mode parallèle, curl_error() reste vide : la cause se lit dans curl_multi_info_read.
    $codes = [];
    $lire = function () use ($mh, &$codes, &$poignees, &$files, &$essais, &$out, $requetes) {
        while ($info = curl_multi_info_read($mh)) {
            $codes[spl_object_id($info['handle'])] = (int)$info['result'];
            $i = array_search($info['handle'], $poignees, true);
            if ($i !== false && ($requetes[$i]['format'] ?? '') === 'brave_json' && (int)curl_getinfo($info['handle'], CURLINFO_HTTP_CODE) === 429 && empty($essais[$i])) {
                $essais[$i] = true; curl_multi_remove_handle($mh, $info['handle']); curl_close($info['handle']); unset($poignees[$i]); $files['brave'][] = $i;
            }
            //  v37.177 — DuckDuckGo a répondu par sa page anti-robot (HTTP 202, 403, 429) : les suivantes ne partent pas — insister
            //  prolonge le blocage (sonde : 2 réponses, puis 202 à la 3e) ; elles sont dites « non envoyées »
            elseif ($i !== false && cfo_vp_famille_file($requetes[$i]) === 'ddg' && in_array((int)curl_getinfo($info['handle'], CURLINFO_HTTP_CODE), [202, 403, 429], true) && $files['ddg']) {
                foreach ($files['ddg'] as $k) $out[$k] = ['corps' => '', 'http' => 0, 'saute' => true, 'erreur' => 'non envoyée : DuckDuckGo vient de bloquer le serveur'];
                $files['ddg'] = [];
            }
        }
    };
    $attente = function () use (&$files, &$pasF, &$dernierF): ?float {   // le temps avant le prochain départ d'une file (null : files vides)
        $t = null;
        foreach ($files as $f => $l) if ($l) { $w = max(0.0, $pasF[$f] - (microtime(true) - $dernierF[$f])); $t = $t === null ? $w : min($t, $w); }
        return $t;
    };
    do {
        foreach (array_keys($files) as $f) if ($files[$f] && microtime(true) - $dernierF[$f] >= $pasF[$f]) {
            if (microtime(true) - $debut > $budget + $delai) { foreach ($files[$f] as $i) $out[$i] = ['corps' => '', 'http' => 0, 'saute' => true, 'erreur' => 'non interrogée : temps total épuisé']; $files[$f] = []; }
            else { $creer(array_shift($files[$f])); $dernierF[$f] = microtime(true); }
        }
        $st = curl_multi_exec($mh, $actifs);
        $lire();
        $w = $attente();
        if ($actifs) curl_multi_select($mh, $w !== null ? max(0.05, min(1.0, $w)) : 1.0);
        elseif ($w !== null) usleep((int)($w * 1e6));
    } while (($actifs || $attente() !== null) && $st === CURLM_OK);
    $lire();
    foreach ($poignees as $i => $ch) {
        $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $code = $codes[spl_object_id($ch)] ?? 0;
        $err = $code ? cfo_vp_cause($code, $delai) : (curl_error($ch) ?: ($http === 0 ? 'site injoignable' : ''));
        $out[$i] = ['corps' => (string)curl_multi_getcontent($ch), 'http' => $http, 'erreur' => $err];
        curl_multi_remove_handle($mh, $ch); curl_close($ch);
    }
    curl_multi_close($mh);
    ksort($out);
    return $out;
}

/** v37.42 : les en-têtes d'une requête — une page de journal est demandée comme le ferait un navigateur. */
/**
 * v37.137 — LA CLÉ BRAVE SEARCH, lue au moment de l'appel (jamais copiée dans une requête mémorisée ni renvoyée au navigateur) :
 * db_config.php (« brave_api_key », « brave_max_appels_mois »), sinon l'environnement, sinon /etc/fm-veille.env (install_veille.sh).
 * → ['cle' => …, 'max_mois' => …] ou null
 */
function cfo_vp_brave_config(): ?array {
    static $c = false;
    if ($c !== false) return $c;
    $dbc = is_file(__DIR__ . '/db_config.php') ? (include __DIR__ . '/db_config.php') : [];
    $dbc = is_array($dbc) ? $dbc : [];
    $env = [];
    $f = getenv('FM_VEILLE_ENV') ?: '/etc/fm-veille.env';
    if (is_readable($f)) foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $l)
        if (preg_match('/^\s*([A-Z_]+)=(.*)$/', $l, $m)) $env[$m[1]] = trim(stripslashes(trim($m[2])), "'\"");
    $cle = (string)($dbc['brave_api_key'] ?? (getenv('BRAVE_API_KEY') ?: ($env['BRAVE_API_KEY'] ?? '')));
    $max = (int)($dbc['brave_max_appels_mois'] ?? (getenv('BRAVE_MAX_APPELS_MOIS') ?: ($env['BRAVE_MAX_APPELS_MOIS'] ?? 1000)));
    //  v37.174 — le débit permis par l'abonnement Brave (gratuit : 1 requête par seconde ; au-delà, HTTP 429)
    $qps = (float)($dbc['brave_qps'] ?? (getenv('BRAVE_QPS') ?: ($env['BRAVE_QPS'] ?? 1)));
    return $c = (preg_match('/^[A-Za-z0-9_\-]{10,200}$/', $cle) ? ['cle' => $cle, 'max_mois' => max(0, $max), 'qps' => max(0.2, min(50.0, $qps ?: 1.0))] : null);
}
/** v37.174 — l'écart entre deux appels Brave (secondes) : 1,1 s à 1 requête/s. FM_BRAVE_PAS_MS : tests. */
function cfo_vp_brave_pas(): float {
    $t = getenv('FM_BRAVE_PAS_MS');
    if ($t !== false && $t !== '') return max(0.0, (float)$t / 1000);
    $b = cfo_vp_brave_config();
    return 1.1 / (float)($b['qps'] ?? 1.0);
}
/** v37.175 — la file d'attente d'une requête : Brave (1 requête/s) et DuckDuckGo (une à la fois, sinon page anti-robot) ; null = en parallèle. */
function cfo_vp_famille_file(array $r): ?string {
    $f = (string)($r['format'] ?? '');
    return $f === 'brave_json' ? 'brave' : ($f === 'html_ddg' ? 'ddg' : null);
}
/** v37.175 — l'écart entre deux appels DuckDuckGo (secondes) : 1,5 s. FM_DDG_PAS_MS : tests. */
function cfo_vp_ddg_pas(): float {
    $t = getenv('FM_DDG_PAS_MS');
    return ($t !== false && $t !== '') ? max(0.0, (float)$t / 1000) : 1.5;
}
/** v37.137 — le moteur « web » Brave (réseaux sociaux, forums, annonces), à la place de DuckDuckGo qui bloque les serveurs. */
function cfo_vp_moteur_brave(): array {
    return ['id' => 'brave_web', 'nom' => 'Brave Search', 'langue' => '*', 'role' => 'web', 'format' => 'brave_json',
            'gabarit' => getenv('FM_BRAVE_GABARIT') ?: 'https://api.search.brave.com/res/v1/web/search?count=20&q={q}'];   // FM_BRAVE_GABARIT : tests
}

function cfo_vp_entetes(array $r): array {
    if (($r['format'] ?? '') === 'brave_json') {
        $b = cfo_vp_brave_config();
        return ['Accept: application/json', 'User-Agent: FinanceMasterVeille/1.0'] + ($b ? [2 => 'X-Subscription-Token: ' . $b['cle']] : []);
    }
    //  v37.160 — YouTube : une vraie page de navigateur, en français, consentement aux cookies déjà donné (sinon : page de consentement)
    if (($r['format'] ?? '') === 'youtube_html')
        return ['User-Agent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
                'Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language: fr,ar;q=0.9,en;q=0.5', 'Cookie: CONSENT=YES+cb; SOCS=CAI'];
    if (($r['format'] ?? '') === 'wp_json')   // v37.226
        return ['User-Agent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 FinanceMaster-Veille/1.0', 'Accept: application/json', 'Accept-Language: ar,fr;q=0.9'];
    return ($r['type'] ?? '') === 'page'
        ? ['User-Agent: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 FinanceMaster-Veille/1.0',
           'Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language: ar,fr;q=0.9,en;q=0.5']
        : ['User-Agent: Mozilla/5.0 (compatible; FinanceMaster-Veille/1.0)',
           'Accept: application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5', 'Accept-Language: fr,ar;q=0.9'];
}

/** v37.42 : sans curl — une requête après l'autre, chacune bornée par le temps qui reste. */
function cfo_vp_telecharger_flux(array $requetes, int $delai, int $budget): array {
    $out = []; $debut = microtime(true);
    foreach ($requetes as $i => $r) {
        $reste = $budget - (microtime(true) - $debut);
        if (!ini_get('allow_url_fopen')) { $out[$i] = ['corps' => '', 'http' => 0, 'erreur' => 'ni curl, ni allow_url_fopen : PHP ne peut pas joindre le web']; continue; }
        if ($reste < 1.0) { $out[$i] = ['corps' => '', 'http' => 0, 'saute' => true,
                                        'erreur' => "non interrogée : temps total épuisé ($budget s — sans curl, les sources passent une à une)"]; continue; }
        $out[$i] = cfo_vp_lire_url($r, max(1, min($delai, (int)floor($reste))));
    }
    return $out;
}

/** Une adresse lue par les flux PHP : code HTTP final (redirections suivies), corps, cause d'un échec en clair. */
function cfo_vp_lire_url(array $r, int $delai): array {
    $url = (string)$r['url'];
    $http = ['method' => 'GET', 'timeout' => $delai, 'follow_location' => 1, 'max_redirects' => 5, 'ignore_errors' => true,
             'protocol_version' => 1.1, 'header' => implode("\r\n", array_merge(cfo_vp_entetes($r), ['Connection: close']))] + (cfo_vp_proxy($url) ?? []);
    $ctx = stream_context_create(['http' => $http, 'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
    $prec = ini_set('default_socket_timeout', (string)$delai);
    $msg = '';
    set_error_handler(function (int $no, string $m) use (&$msg): bool { $msg = $m; return true; });
    $t0 = microtime(true);
    try { $corps = file_get_contents($url, false, $ctx, 0, 4000000); }
    finally { restore_error_handler(); if ($prec !== false) ini_set('default_socket_timeout', $prec); }
    $duree = microtime(true) - $t0;
    $entetes = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    $code = 0;
    foreach ((array)$entetes as $l) if (preg_match('#^HTTP/\S+\s+(\d{3})#', (string)$l, $m)) $code = (int)$m[1];
    return ['corps' => is_string($corps) ? $corps : '', 'http' => $code, 'erreur' => $code ? '' : cfo_vp_cause_flux($msg, $duree, $delai)];
}

/** La cause d'un échec des flux PHP, en clair — les mêmes mots qu'avec curl. */
function cfo_vp_cause_flux(string $msg, float $duree, int $delai): string {
    $m = strtolower($msg);
    if (str_contains($m, 'timed out') || $duree >= $delai - 0.25) return "pas de réponse en $delai s";
    if (preg_match('/getaddrinfo|name or service not known|no address associated|name resolution/', $m)) return 'site introuvable (adresse inconnue)';
    if (str_contains($m, 'refused')) return 'connexion refusée';
    if (preg_match('/ssl|certificate|crypto/', $m)) return 'certificat HTTPS refusé';
    if (str_contains($m, 'redirection limit')) return 'trop de redirections';
    if (str_contains($m, 'reset') || str_contains($m, 'broken pipe')) return 'le site a coupé la connexion';
    $detail = trim((string)preg_replace('/^.*?\):\s*/', '', $msg));
    return 'site injoignable' . ($detail !== '' ? ' (' . mb_substr($detail, 0, 120) . ')' : '');
}

/**
 * Le mandataire (proxy) de sortie, comme curl le lit : http_proxy / https_proxy /
 * no_proxy de l'environnement du PROCESSUS seulement (jamais un en-tête « Proxy: »
 * d'une requête — httpoxy). Sans proxy configuré : null, connexion directe.
 */
function cfo_vp_proxy(string $url): ?array {
    $p = parse_url($url);
    $sch = strtolower((string)($p['scheme'] ?? '')); $h = strtolower((string)($p['host'] ?? ''));
    $px = getenv($sch === 'https' ? 'https_proxy' : 'http_proxy', true);
    if (!is_string($px) || $px === '' || $h === '') return null;
    foreach (explode(',', strtolower((string)getenv('no_proxy', true))) as $np) {
        $np = ltrim(trim($np), '.');
        if ($np !== '' && ($np === '*' || $h === $np || substr($h, -strlen($np) - 1) === '.' . $np)) return null;
    }
    $u = parse_url($px);
    if (!is_array($u) || empty($u['host'])) return null;
    return ['proxy' => 'tcp://' . $u['host'] . ':' . ($u['port'] ?? 80), 'request_fulluri' => $sch === 'http'];
}

/**
 * v37.42 : ce que le PHP du serveur sait faire, et ce qui lui manque — avec la
 * commande exacte pour l'installer. mode_reseau : parallele (curl) |
 * sequentiel (flux PHP, plus lent) | impossible (ni curl, ni allow_url_fopen).
 */
function cfo_vp_prerequis(): array {
    $v = PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION;
    $e = ['curl' => function_exists('curl_multi_init') && function_exists('curl_init'), 'dom' => class_exists('DOMDocument'),
          'simplexml' => function_exists('simplexml_load_string'), 'mbstring' => function_exists('mb_strtolower'),
          'openssl' => extension_loaded('openssl'), 'allow_url_fopen' => (bool)ini_get('allow_url_fopen'), 'pdo_pgsql' => extension_loaded('pdo_pgsql')];
    $paquets = ['curl' => "php$v-curl", 'dom' => "php$v-xml", 'simplexml' => "php$v-xml", 'mbstring' => "php$v-mbstring", 'pdo_pgsql' => "php$v-pgsql"];
    $manquants = [];
    foreach ($paquets as $ext => $paquet) if (!$e[$ext] && !in_array($paquet, $manquants, true)) $manquants[] = $paquet;
    return ['php' => $v, 'extensions' => $e, 'manquants' => $manquants,
            'mode_reseau' => $e['curl'] ? 'parallele' : ($e['allow_url_fopen'] ? 'sequentiel' : 'impossible'),
            'commande' => $manquants ? 'sudo apt-get install -y ' . implode(' ', $manquants) . " && sudo systemctl restart php$v-fpm" : ''];
}
