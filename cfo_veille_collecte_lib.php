<?php
declare(strict_types=1);
/**
 * ============================================================================
 *  cfo_veille_collecte_lib.php — LA COLLECTE CONTINUE DE LA VEILLE (v37.134)
 * ----------------------------------------------------------------------------
 *  « À chaque fois je dois ajouter des sites et des mots-clés à l'infini ;
 *    la recherche rate des articles (Le360, Le Desk…) » — plan retenu avec Fable :
 *
 *  • Chaque Recherche Éclair ENREGISTRE ses requêtes (celles que l'appli
 *    fabrique déjà : lieux × sujets, grands projets, site:, pages de recherche
 *    des journaux…), rattachées au bien. Rien à écrire à la main.
 *  • Un cron (cfo_veille_collecte.php) les REJOUE chaque jour, par petits lots,
 *    sans la limite de 20 s de la recherche à la demande : le corpus du bien
 *    s'accumule (Google Actualités ne rend qu'~100 résultats mélangés : rejoué
 *    chaque jour, il finit par tout montrer).
 *  • Option Brave Search (API officielle, clé dans db_config.php) : chaque
 *    requête « moteur » est aussi posée à Brave, dans un plafond d'appels/mois.
 *  • À la Recherche Éclair suivante, le corpus du bien rejoint les candidats ;
 *    le tri par l'IA (0–3) décide, comme avant.
 *  • Les domaines inconnus qui reviennent sont PROPOSÉS (jamais lus d'office).
 *  • Une source qui répond 403 / 429 est mise en pause 24 h : pas de proxy, pas
 *    de rotation d'IP, pas de contournement de captcha.
 *
 *  SQL portable PostgreSQL (production) / SQLite (tests) : dates en secondes
 *  epoch, JSON en TEXT, upserts ON CONFLICT, pas de RETURNING.
 * ============================================================================
 */
require_once __DIR__ . '/cfo_veille_lib.php';

const VC_LOT = 8;                 // requêtes par passage du cron (toutes les 10 min → ~1 100 / jour au plus)
const VC_JOURS_ACTIF = 60;        // un bien non revu depuis 60 jours n'est plus collecté
const VC_PAUSE_BLOCAGE = 86400;   // 403 / 429 : la requête attend 24 h
const VC_MAX_CORPUS = 1200;       // articles du corpus rendus à la revue d'un bien (v37.229 : 300 débordait — 328 nommaient déjà la commune)
const VC_JOURS_BRAVE = 3;         // v37.182 : une requête Brave est rejouée par la collecte tous les 3 jours
const VC_HEURES_PAGES = 3;        // v37.139 : les pages des journaux locaux, relues toutes les 3 heures
//  v37.174 — « TRAVAILLE SUR LA RECHERCHE SÉRIEUSEMENT » : la collecte (cron) posait à Brave une jumelle de CHAQUE requête, chaque jour —
//  le plafond du mois était vidé en quelques jours, et la Recherche Éclair retombait sur DuckDuckGo et Bing (rien depuis un serveur).
//  La collecte n'a plus droit qu'à la MOITIÉ du plafond, étalée jour par jour ; l'autre moitié reste aux Recherches Éclair.
const VC_BRAVE_PART_COLLECTE = 0.5;

/** La base de la collecte : FM_VEILLE_DSN (tests) sinon la base PostgreSQL de l'appli. */
function vc_pdo(?string &$raison = null): ?PDO {
    $dsn = getenv('FM_VEILLE_DSN');
    if ($dsn) {
        try { return new PDO($dsn, getenv('FM_VEILLE_USER') ?: null, getenv('FM_VEILLE_PASS') ?: null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]); }
        catch (Throwable $e) { $raison = $e->getMessage(); return null; }
    }
    if (!function_exists('cfo_vp_pdo')) require_once __DIR__ . '/cfo_veille_serveur.php';
    return cfo_vp_pdo($raison);
}

/** v37.174 : la part du jour de la collecte (cron) : la moitié du plafond du mois, répartie sur ses jours (1 au moins). */
function vc_quota_jour_brave(int $max, ?int $maintenant = null): int {
    $jours = (int)gmdate('t', $maintenant ?? time());
    return max(1, (int)floor($max * VC_BRAVE_PART_COLLECTE / max(1, $jours)));
}
/**
 * v37.181 — la part du jour de la collecte, compte tenu de CE QUI RESTE dans le mois : 1000 appels partis du 1er au 3 décembre (avant la
 * part du jour) ; le plafond relevé à 2000, la collecte reprenait 32 par jour et ne laissait presque rien aux recherches. Elle prend
 * désormais la moitié de ce qui reste, répartie sur les jours restants (sans dépasser sa part normale). Ses propres appels du jour
 * ne la font pas fondre en cours de journée.
 */
function vc_quota_jour_brave_reste(PDO $pdo, int $max, ?int $maintenant = null): int {
    $now = $maintenant ?? time();
    $s = $pdo->prepare('SELECT appels FROM veille_budget WHERE mois = ?'); $s->execute(['c:' . gmdate('Y-m-d', $now)]);
    $auj = (int)($s->fetchColumn() ?: 0);
    $reste = max(0, $max - (vc_brave_utilises($pdo, $now) - $auj));
    $joursRestants = max(1, (int)gmdate('t', $now) - (int)gmdate('j', $now) + 1);
    return max(1, min(vc_quota_jour_brave($max, $now), (int)floor($reste * VC_BRAVE_PART_COLLECTE / $joursRestants)));
}
/** v37.174 : les appels Brave déjà comptés ce mois. */
function vc_brave_utilises(PDO $pdo, ?int $maintenant = null): int {
    $s = $pdo->prepare('SELECT appels FROM veille_budget WHERE mois = ?'); $s->execute([gmdate('Y-m', $maintenant ?? time())]);
    return (int)($s->fetchColumn() ?: 0);
}
/**
 * v37.175 — Brave peut-il encore servir à la collecte AUJOURD'HUI ? (une clé, le mois pas épuisé, la part du jour pas épuisée)
 * Sinon ses tâches ne sont même pas prises : elles bouchaient la file (voir vc_collecter).
 */
function vc_brave_disponible(PDO $pdo, ?array $brave, ?int $maintenant = null, ?int $quotaJour = null): bool {
    if (!$brave || empty($brave['cle'])) return false;
    $now = $maintenant ?? time(); $max = (int)($brave['max_mois'] ?? 1000);
    $q = $quotaJour ?? (int)($brave['quota_jour'] ?? vc_quota_jour_brave_reste($pdo, $max, $now));
    $s = $pdo->prepare('SELECT appels FROM veille_budget WHERE mois = ?'); $s->execute(['c:' . gmdate('Y-m-d', $now)]);
    return vc_brave_utilises($pdo, $now) < $max && (int)($s->fetchColumn() ?: 0) < $q;
}
/** Un compteur (mois « 2026-12 » ou jour de collecte « c:2026-12-05 ») augmenté de $n s'il reste sous $max. */
function vc_compter_brave(PDO $pdo, string $cle, int $n, int $max): bool {
    $pdo->prepare('INSERT INTO veille_budget (mois, appels) VALUES (?, 0) ON CONFLICT DO NOTHING')->execute([$cle]);
    //  les nombres liés en ENTIERS : en texte, SQLite juge « appels + '3' <= '4' » toujours vrai (un calcul comparé à un texte)
    $s = $pdo->prepare('UPDATE veille_budget SET appels = appels + :n WHERE mois = :m AND appels + :n2 <= :max');
    $s->bindValue(':n', $n, PDO::PARAM_INT); $s->bindValue(':n2', $n, PDO::PARAM_INT); $s->bindValue(':m', $cle); $s->bindValue(':max', $max, PDO::PARAM_INT);
    $s->execute();
    return $s->rowCount() > 0;
}
/**
 * v37.137 : réserve $n appels Brave dans le plafond du mois (AVANT l'appel). → true si réservé, false si le plafond ne le permet pas.
 * v37.174 : $quotaJour (collecte) : aussi dans la part du jour de la collecte — les deux, ou rien.
 */
function vc_reserver_brave(PDO $pdo, int $n, int $max, ?int $maintenant = null, ?int $quotaJour = null): bool {
    if ($n <= 0) return true;
    $now = $maintenant ?? time();
    if ($quotaJour === null) return vc_compter_brave($pdo, gmdate('Y-m', $now), $n, $max);
    $pdo->beginTransaction();
    try {
        $ok = vc_compter_brave($pdo, 'c:' . gmdate('Y-m-d', $now), $n, $quotaJour) && vc_compter_brave($pdo, gmdate('Y-m', $now), $n, $max);
        $ok ? $pdo->commit() : $pdo->rollBack();
        return $ok;
    } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
}

/** La clé d'un bien : ses lieux normalisés (la même que la mémoire de la veille). */
function vc_cle_bien(array $lieux): string { return substr(sha1(implode('|', array_map('cfo_vp_norm', $lieux))), 0, 20); }

function vc_schema(PDO $pdo): void {
    $id = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'BIGSERIAL PRIMARY KEY';
    foreach ([
        "CREATE TABLE IF NOT EXISTS veille_biens (bien TEXT PRIMARY KEY, lieux TEXT NOT NULL, sujets TEXT NOT NULL, vu_le BIGINT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS veille_requetes (id $id, cle TEXT UNIQUE NOT NULL, req TEXT NOT NULL, actif INTEGER NOT NULL DEFAULT 1,
            pause_jusqu BIGINT NOT NULL DEFAULT 0, derniere BIGINT, dernier_statut TEXT, n_ok INTEGER NOT NULL DEFAULT 0, n_err INTEGER NOT NULL DEFAULT 0)",
        "CREATE TABLE IF NOT EXISTS veille_requete_biens (requete_id BIGINT NOT NULL, bien TEXT NOT NULL, PRIMARY KEY (requete_id, bien))",
        "CREATE TABLE IF NOT EXISTS veille_jobs (id $id, requete_id BIGINT NOT NULL, jour TEXT NOT NULL, statut TEXT NOT NULL DEFAULT 'attente',
            debut BIGINT, fin BIGINT, n INTEGER, erreur TEXT, UNIQUE (requete_id, jour))",
        "CREATE INDEX IF NOT EXISTS veille_jobs_file ON veille_jobs (statut, id)",
        "CREATE TABLE IF NOT EXISTS veille_articles (id $id, url TEXT UNIQUE NOT NULL, domaine TEXT NOT NULL, titre TEXT NOT NULL, extrait TEXT,
            source TEXT, portee TEXT, langue TEXT, ts BIGINT, specifique INTEGER NOT NULL DEFAULT 0, premier BIGINT NOT NULL, dernier BIGINT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS veille_hits (article_id BIGINT NOT NULL, requete_id BIGINT NOT NULL, premier BIGINT NOT NULL, dernier BIGINT NOT NULL,
            PRIMARY KEY (article_id, requete_id))",
        "CREATE INDEX IF NOT EXISTS veille_hits_req ON veille_hits (requete_id)",
        "CREATE TABLE IF NOT EXISTS veille_domaines (domaine TEXT PRIMARY KEY, statut TEXT NOT NULL DEFAULT 'propose', vu INTEGER NOT NULL DEFAULT 0,
            premier BIGINT NOT NULL, dernier BIGINT NOT NULL, exemple TEXT)",
        "CREATE TABLE IF NOT EXISTS veille_budget (mois TEXT PRIMARY KEY, appels INTEGER NOT NULL DEFAULT 0)",
        //  v37.226 : le texte des articles ouverts (une fois chacun), pour retrouver la phrase qui nomme la commune
        "CREATE TABLE IF NOT EXISTS veille_corps (url TEXT PRIMARY KEY, lu_le BIGINT NOT NULL, statut TEXT NOT NULL, texte TEXT, ts BIGINT)",
    ] as $sql) $pdo->exec($sql);
    if (function_exists('vd_schema')) vd_schema($pdo);   // v37.142 : les sources proposées (migration idempotente)
}

/** Une requête Brave tirée d'une requête « moteur » : sans l'opérateur when: (propre à Google). */
function vc_requete_brave(array $r): ?array {
    if (($r['type'] ?? '') !== 'moteur' || trim((string)($r['q'] ?? '')) === '') return null;
    //  v37.174 : seulement les requêtes qui nomment le LIEU du bien — les requêtes de zone (Marrakech + projets) restent à Google Actualités
    if (empty($r['specifique']) || ($r['format'] ?? '') === 'brave_json') return null;
    $q = trim((string)preg_replace('/\s*\bwhen:\d+[dhmy]\b/i', '', (string)$r['q']));
    return $q === '' ? null : ['type' => 'brave', 'canal' => 'brave', 'nom' => 'Brave Search', 'libelle' => (string)($r['libelle'] ?? $q), 'q' => $q,
                               'langue' => (string)($r['langue'] ?? 'fr'), 'specifique' => !empty($r['specifique'])];
}
function vc_cle_requete(array $r): string { return sha1(($r['type'] ?? '') === 'brave' ? 'brave|' . $r['langue'] . '|' . $r['q'] : (string)($r['url'] ?? '')); }

/**
 * Enregistre le bien et ses requêtes (et leurs jumelles Brave). → [indice de $requetes => id de requête]
 */
function vc_memoriser(PDO $pdo, string $bien, array $lieux, array $sujets, array $requetes, ?int $maintenant = null): array {
    $now = $maintenant ?? time();
    $pdo->prepare('INSERT INTO veille_biens (bien, lieux, sujets, vu_le) VALUES (?, ?, ?, ?)
                   ON CONFLICT (bien) DO UPDATE SET lieux = excluded.lieux, sujets = excluded.sujets, vu_le = excluded.vu_le')
        ->execute([$bien, json_encode(array_values($lieux), JSON_UNESCAPED_UNICODE), json_encode(array_values($sujets), JSON_UNESCAPED_UNICODE), $now]);
    $ins = $pdo->prepare('INSERT INTO veille_requetes (cle, req) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET req = excluded.req, actif = 1');
    $sel = $pdo->prepare('SELECT id FROM veille_requetes WHERE cle = ?');
    $lien = $pdo->prepare('INSERT INTO veille_requete_biens (requete_id, bien) VALUES (?, ?) ON CONFLICT DO NOTHING');
    $ids = []; $vusBrave = [];
    $poser = function (array $r) use ($ins, $sel, $lien, $bien): int {
        $cle = vc_cle_requete($r);
        $ins->execute([$cle, json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        $sel->execute([$cle]); $id = (int)$sel->fetchColumn();
        $lien->execute([$id, $bien]);
        return $id;
    };
    //  v37.182 — « PAS BESOIN DE CENTAINES DE RECHERCHES PAR JOUR » : chaque requête Google qui nomme le lieu avait sa « jumelle » Brave
    //  (14 par bien, rejouées chaque jour en plus des 7 requêtes Brave de la revue) — Google Actualités les fait déjà (98 résultats).
    //  Plus de jumelles ; celles déjà en base ne sont plus rejouées (vc_planifier).
    foreach ($requetes as $i => $r) {
        if (!is_array($r) || empty($r['url'])) continue;
        $ids[$i] = $poser($r);
    }
    //  v37.182 — les requêtes d'anciennes versions de la revue (autre graphie, autre moteur…) restaient actives : 351 requêtes pour 3 biens.
    //  Celles de CE bien qu'il n'utilise plus, et qu'aucun autre bien ne partage, ne sont plus rejouées (leurs articles restent au corpus) ;
    //  une revue qui s'en sert à nouveau les réactive.
    if ($ids) {
        $garde = implode(',', array_map('intval', array_values($ids)));
        $pdo->prepare("UPDATE veille_requetes SET actif = 0 WHERE id IN (SELECT requete_id FROM veille_requete_biens WHERE bien = ?)
                       AND id NOT IN ($garde) AND id NOT IN (SELECT requete_id FROM veille_requete_biens WHERE bien <> ?)")->execute([$bien, $bien]);
    }
    return $ids;
}

/** Les domaines déjà connus (sources réglées, moteurs) : jamais « proposés ». */
function vc_domaines_connus(array $cfg): array {
    $k = [];
    foreach ($cfg['sources'] ?? [] as $s) if (!empty($s['domaine'])) $k[strtolower((string)$s['domaine'])] = true;
    foreach (['news.google.com', 'google.com', 'bing.com', 'duckduckgo.com', 'msn.com', 'youtube.com'] as $d) $k[$d] = true;
    return $k;
}

/** v37.135 : un domaine est « connu » s'il est une source réglée OU l'une de ses variantes (sport.le360.ma, mobile.telquel.ma, www…). */
function vc_domaine_connu(string $d, array $connus): bool {
    $d = strtolower(trim($d));
    if ($d === '') return true;
    if (isset($connus[$d])) return true;
    foreach ($connus as $k => $_) if (str_ends_with($d, '.' . $k)) return true;   // frontière de point : « notle360.ma » n'est pas « le360.ma »
    return false;
}

/** v37.135 : retire des propositions les domaines devenus connus (variantes déjà proposées avant ce correctif). → nombre retiré */
function vc_domaines_nettoyer(PDO $pdo, array $cfg): int {
    $connus = vc_domaines_connus($cfg); $n = 0;
    $del = $pdo->prepare('DELETE FROM veille_domaines WHERE domaine = ?');
    foreach ($pdo->query("SELECT domaine FROM veille_domaines WHERE statut = 'propose'")->fetchAll(PDO::FETCH_COLUMN) as $d)
        if (vc_domaine_connu((string)$d, $connus)) { $del->execute([$d]); $n += $del->rowCount(); }
    return $n;
}

/** Range des articles (format de cfo_vp_bilan) dans le corpus, rattachés à une requête. → nombre d'articles */
function vc_stocker(PDO $pdo, int $requeteId, array $articles, array $cfg, ?int $maintenant = null): int {
    $now = $maintenant ?? time(); $connus = vc_domaines_connus($cfg); $n = 0;
    $up = $pdo->prepare('INSERT INTO veille_articles (url, domaine, titre, extrait, source, portee, langue, ts, specifique, premier, dernier)
                         VALUES (:u, :d, :t, :e, :s, :p, :l, :ts, :sp, :n, :n)
                         ON CONFLICT (url) DO UPDATE SET dernier = excluded.dernier, ts = COALESCE(veille_articles.ts, excluded.ts),
                                                         extrait = COALESCE(veille_articles.extrait, excluded.extrait)');
    //  v37.226 : le passage qui nomme la commune remplace un extrait qui ne la nommait pas
    $cite = $pdo->prepare('UPDATE veille_articles SET extrait = ?, specifique = 1 WHERE url = ?');
    $sel = $pdo->prepare('SELECT id FROM veille_articles WHERE url = ?');
    $hit = $pdo->prepare('INSERT INTO veille_hits (article_id, requete_id, premier, dernier) VALUES (?, ?, ?, ?)
                          ON CONFLICT (article_id, requete_id) DO UPDATE SET dernier = excluded.dernier');
    $dom = $pdo->prepare("INSERT INTO veille_domaines (domaine, vu, premier, dernier, exemple) VALUES (?, 1, ?, ?, ?)
                          ON CONFLICT (domaine) DO UPDATE SET vu = veille_domaines.vu + 1, dernier = excluded.dernier");
    foreach ($articles as $a) {
        $url = (string)($a['url'] ?? ''); $titre = trim((string)($a['titre'] ?? ''));
        if ($titre === '' || !preg_match('#^https?://#i', $url)) continue;
        $url = explode('#', $url, 2)[0];
        $d = (string)($a['domaine'] ?? '') ?: (string)preg_replace('/^www\./', '', strtolower((string)parse_url($url, PHP_URL_HOST)));
        $up->execute([':u' => $url, ':d' => $d, ':t' => mb_substr($titre, 0, 500), ':e' => ($a['extrait'] ?? '') !== '' ? mb_substr((string)$a['extrait'], 0, 400) : null,
                      ':s' => (string)($a['source'] ?? $d), ':p' => (string)($a['portee'] ?? 'autre'), ':l' => (string)($a['langue'] ?? 'fr'),
                      ':ts' => isset($a['ts']) && $a['ts'] ? (int)$a['ts'] : null, ':sp' => !empty($a['specifique']) ? 1 : 0, ':n' => $now]);
        if (!empty($a['cite']) && ($a['extrait'] ?? '') !== '') $cite->execute([mb_substr((string)$a['extrait'], 0, 450), $url]);
        $sel->execute([$url]); $aid = (int)$sel->fetchColumn();
        $hit->execute([$aid, $requeteId, $now, $now]);
        if (!vc_domaine_connu($d, $connus)) $dom->execute([$d, $now, $now, $url]);
        $n++;
    }
    return $n;
}

/** Planifie les requêtes du jour (une fois par requête et par jour). → nombre de tâches ajoutées */
function vc_planifier(PDO $pdo, bool $braveActif, ?int $maintenant = null): int {
    $now = $maintenant ?? time(); $jour = gmdate('Y-m-d', $now);
    //  v37.175 — les tâches d'un JOUR PASSÉ jamais faites sont remplacées par celles du jour (elles s'empilaient : 463 en attente)
    $pdo->prepare("UPDATE veille_jobs SET statut = 'expire', fin = ?, erreur = 'remplacée par la tâche du jour' WHERE statut IN ('attente', 'encours') AND jour < ?")->execute([$now, $jour]);
    //  … et une tâche restée « en cours » plus d'une heure (passage interrompu) revient en attente
    $pdo->prepare("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE statut = 'encours' AND debut < ?")->execute([$now - 3600]);
    $rows = $pdo->query('SELECT DISTINCT r.id, r.req FROM veille_requetes r JOIN veille_requete_biens rb ON rb.requete_id = r.id
                         JOIN veille_biens b ON b.bien = rb.bien WHERE r.actif = 1 AND r.pause_jusqu <= ' . (int)$now . ' AND b.vu_le >= ' . (int)($now - VC_JOURS_ACTIF * 86400))
                ->fetchAll(PDO::FETCH_ASSOC);
    $ins = $pdo->prepare('INSERT INTO veille_jobs (requete_id, jour) VALUES (?, ?) ON CONFLICT DO NOTHING');
    $n = 0;
    foreach ($rows as $r) {
        $req = json_decode((string)$r['req'], true) ?: [];
        if ((($req['type'] ?? '') === 'brave' || ($req['format'] ?? '') === 'brave_json') && !$braveActif) continue;
        if (($req['type'] ?? '') === 'brave') continue;   // v37.182 : les jumelles Brave ne sont plus rejouées (Google Actualités les couvre)
        //  v37.182 — une requête Brave (payante) est rejouée tous les 3 jours, pas chaque jour (étalées : un tiers chaque jour)
        if (($req['format'] ?? '') === 'brave_json' && (intdiv($now, 86400) + (int)$r['id']) % VC_JOURS_BRAVE !== 0) continue;
        //  v37.139 — un article du jour d'un journal local (Marrakech Alaan, 12 nov.) attendait le lendemain : les pages des journaux
        //  (leur recherche, leur accueil) sont relues toutes les 3 heures ; les moteurs, une fois par jour
        //  v37.142 — la fréquence choisie pour une source proposée acceptée : « à la demande » n'est jamais rejouée par le cron
        $freq = (string)($req['frequence'] ?? '');
        if ($freq === 'demande') continue;
        $cle = ((($req['type'] ?? '') === 'page' && $freq !== 'quotidienne') || $freq === '3h') ? $jour . ' ' . str_pad((string)(intdiv((int)gmdate('G', $now), VC_HEURES_PAGES) * VC_HEURES_PAGES), 2, '0', STR_PAD_LEFT) . 'h' : $jour;
        $ins->execute([(int)$r['id'], $cle]); $n += $ins->rowCount();
    }
    return $n;
}

/** Une recherche Brave Search (API officielle) → [http, corps, erreur]. */
function vc_brave_http(string $q, string $langue, array $brave): array {
    $url = rtrim((string)($brave['endpoint'] ?? 'https://api.search.brave.com/res/v1/web/search'), '?') . '?'
         . http_build_query(['q' => $q, 'count' => 20, 'search_lang' => in_array($langue, ['fr', 'ar', 'en'], true) ? $langue : 'fr']);
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15, CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS | CURLPROTO_HTTP, CURLOPT_HTTPHEADER => ['Accept: application/json', 'X-Subscription-Token: ' . $brave['cle']],
        CURLOPT_USERAGENT => 'FinanceMasterVeille/1.0']);
    $corps = curl_exec($ch); $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
    return ['http' => $http, 'corps' => $corps === false ? '' : (string)$corps, 'erreur' => $err];
}
/** La réponse JSON de Brave → articles (format de cfo_vp_bilan). null si ce n'est pas une réponse de recherche. */
function vc_lire_brave(string $corps, array $req, array $cfg): ?array { return cfo_vp_lire_brave($corps, $req, $cfg); }

/**
 * Un passage du cron : prend jusqu'à $o['lot'] tâches en attente, les télécharge, range les articles.
 * $o : lot, delai (s), maintenant, telecharger (callable($requetes,$delai,$budget) — cfo_vp_telecharger par défaut),
 *      brave ([cle, max_mois, endpoint] ou null), brave_http (callable($q,$langue,$brave)).
 * → ['taches' => n, 'articles' => n, 'statuts' => [statut => n], 'brave_appels' => n]
 */
function vc_collecter(PDO $pdo, array $cfg, array $o = []): array {
    $now = $o['maintenant'] ?? time(); $lot = max(1, (int)($o['lot'] ?? VC_LOT)); $delai = max(3, (int)($o['delai'] ?? 15));
    $telecharger = $o['telecharger'] ?? 'cfo_vp_telecharger'; $brave = $o['brave'] ?? null; $braveHttp = $o['brave_http'] ?? 'vc_brave_http';
    //  v37.174 : la part du jour de la collecte (la moitié du plafond du mois, étalée) ; l'écart entre deux appels (1 requête/s)
    $quota = $brave ? (int)($brave['quota_jour'] ?? vc_quota_jour_brave_reste($pdo, (int)($brave['max_mois'] ?? 1000), $now)) : 0;   // v37.181 : selon ce qui reste
    $pause = (float)($o['brave_pause_s'] ?? ($braveHttp === 'vc_brave_http' && function_exists('cfo_vp_brave_pas') ? cfo_vp_brave_pas() : 0.0)); $dejaBrave = false;
    //  v37.175 — « LA COLLECTE NE TOURNE PLUS DEPUIS 2 JOURS » (dernier passage le 3, 463 tâches en attente) : plafond Brave atteint, ses
    //  tâches revenaient « en attente » EN TÊTE de file — chaque passage reprenait les 8 mêmes et ne faisait rien d'autre. Quand Brave
    //  ne peut pas servir aujourd'hui (mois ou part du jour épuisés), ses tâches ne sont plus prises : les autres passent.
    $sansBrave = $brave && !empty($brave['cle']) && !vc_brave_disponible($pdo, $brave, $now, $quota);
    $filtre = $sansBrave ? " AND r.req NOT LIKE '%\"type\":\"brave\"%' AND r.req NOT LIKE '%\"format\":\"brave_json\"%'" : '';
    $jobs = $pdo->query("SELECT j.id, j.requete_id, r.req FROM veille_jobs j JOIN veille_requetes r ON r.id = j.requete_id
                         WHERE j.statut = 'attente'" . $filtre . " ORDER BY j.id LIMIT " . $lot)->fetchAll(PDO::FETCH_ASSOC);
    $bilan = ['taches' => count($jobs), 'articles' => 0, 'statuts' => [], 'brave_appels' => 0];
    if (!$jobs) return $bilan;
    $marquer = $pdo->prepare("UPDATE veille_jobs SET statut = ?, debut = COALESCE(debut, ?), fin = ?, n = ?, erreur = ? WHERE id = ?");
    $req = $pdo->prepare('UPDATE veille_requetes SET derniere = ?, dernier_statut = ?, n_ok = n_ok + ?, n_err = n_err + ?, pause_jusqu = ? WHERE id = ?');
    $pdo->exec("UPDATE veille_jobs SET statut = 'encours', debut = " . (int)$now . " WHERE id IN (" . implode(',', array_map(fn($j) => (int)$j['id'], $jobs)) . ")");
    $web = []; $braves = [];
    foreach ($jobs as $j) { $r = json_decode((string)$j['req'], true) ?: []; $j['r'] = $r; if (($r['type'] ?? '') === 'brave') $braves[] = $j; else $web[] = $j; }
    $finir = function (array $j, string $statut, int $n, string $err) use ($marquer, $req, $now, &$bilan) {
        $bloque = $statut === 'bloque';
        $marquer->execute([$statut, $now, $now, $n, $err !== '' ? mb_substr($err, 0, 300) : null, (int)$j['id']]);
        $req->execute([$now, $statut, in_array($statut, ['ok', 'vide'], true) ? 1 : 0, in_array($statut, ['ok', 'vide'], true) ? 0 : 1, $bloque ? $now + VC_PAUSE_BLOCAGE : 0, (int)$j['requete_id']]);
        $bilan['statuts'][$statut] = ($bilan['statuts'][$statut] ?? 0) + 1;
    };
    //  v37.137 : les requêtes web Brave (réseaux sociaux, forums, annonces) comptent aussi dans le plafond du mois
    $webB = array_values(array_filter($web, fn($j) => ($j['r']['format'] ?? '') === 'brave_json'));
    if ($webB) {
        $ok = $brave && !empty($brave['cle']) && vc_reserver_brave($pdo, count($webB), (int)($brave['max_mois'] ?? 1000), $now, $quota);
        if (!$ok) {
            $ids = array_map(fn($j) => (int)$j['id'], $webB);
            if (!$brave || empty($brave['cle'])) foreach ($webB as $j) $finir($j, 'saute', 0, 'pas de clé Brave');
            else { $pdo->exec("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE id IN (" . implode(',', $ids) . ")");
                   $bilan['statuts']['budget'] = ($bilan['statuts']['budget'] ?? 0) + count($webB); }
            $web = array_values(array_filter($web, fn($j) => ($j['r']['format'] ?? '') !== 'brave_json'));
        } else $bilan['brave_appels'] += count($webB);
    }
    if ($web) {
        $reps = $telecharger(array_map(fn($j) => $j['r'], $web), $delai, $delai + 10);
        foreach ($web as $i => $j) {
            $x = $reps[$i] ?? ['http' => 0, 'corps' => '', 'erreur' => 'pas de réponse'];
            $http = (int)($x['http'] ?? 0);
            //  v37.226 — la recherche dans le texte est fermée par ce journal : sa page de recherche ordinaire est lue à la place
            if (($j['r']['format'] ?? '') === 'wp_json' && !empty($j['r']['secours']) && $http !== 0 && $http !== 429 && cfo_vp_bilan($j['r'], $x, $cfg)['statut'] === 'ferme') {
                $rs = ['format' => '', 'canal' => 'recherche', 'url' => (string)$j['r']['secours'], 'q' => (string)($j['r']['lieux'][0] ?? '')] + $j['r'];
                foreach ((array)($j['r']['lieux'] ?? []) as $l) if (str_ends_with($rs['url'], rawurlencode((string)$l))) $rs['q'] = (string)$l;
                $x = $telecharger([$rs], $delai, $delai + 5)[0] ?? $x; $http = (int)($x['http'] ?? 0); $j['r'] = $rs;
            }
            if ($http === 429 && ($j['r']['format'] ?? '') === 'brave_json') { $pdo->prepare("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE id = ?")->execute([(int)$j['id']]);
                $bilan['statuts']['debit'] = ($bilan['statuts']['debit'] ?? 0) + 1; continue; }   // v37.174 : Brave trop vite → au passage suivant
            if ($http === 403 || $http === 429) { $finir($j, 'bloque', 0, 'HTTP ' . $http . ' : pause 24 h (aucun contournement)'); continue; }
            $b = cfo_vp_bilan($j['r'], $x, $cfg);
            $n = $b['articles'] ? vc_stocker($pdo, (int)$j['requete_id'], $b['articles'], $cfg, $now) : 0;
            $bilan['articles'] += $n;
            $finir($j, $b['statut'], $n, (string)($b['erreur'] ?? ''));
        }
    }
    foreach ($braves as $j) {
        if (!$brave || empty($brave['cle'])) { $finir($j, 'saute', 0, 'pas de clé Brave'); continue; }
        $max = max(0, (int)($brave['max_mois'] ?? 1000));
        //  réservé AVANT l'appel, dans le plafond du mois ET la part du jour de la collecte (v37.174)
        if (!vc_reserver_brave($pdo, 1, $max, $now, $quota)) { $pdo->prepare("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE id = ?")->execute([(int)$j['id']]);
                                   $bilan['statuts']['budget'] = ($bilan['statuts']['budget'] ?? 0) + 1; continue; }
        $bilan['brave_appels']++;
        if ($dejaBrave && $pause > 0) usleep((int)($pause * 1e6));   // v37.174 : 1 requête par seconde (abonnement gratuit)
        $dejaBrave = true;
        $x = $braveHttp((string)$j['r']['q'], (string)($j['r']['langue'] ?? 'fr'), $brave);
        $http = (int)($x['http'] ?? 0);
        //  v37.174 : un 429 de Brave = trop vite, pas un blocage : la tâche revient au passage suivant (plus de pause de 24 h)
        if ($http === 429) { $pdo->prepare("UPDATE veille_jobs SET statut = 'attente', debut = NULL WHERE id = ?")->execute([(int)$j['id']]);
                             $bilan['statuts']['debit'] = ($bilan['statuts']['debit'] ?? 0) + 1; continue; }
        if (in_array($http, [401, 403], true)) { $finir($j, 'bloque', 0, 'Brave HTTP ' . $http); continue; }
        if ($http < 200 || $http >= 300) { $finir($j, 'erreur', 0, 'Brave HTTP ' . $http . ' ' . ($x['erreur'] ?? '')); continue; }
        $arts = vc_lire_brave((string)($x['corps'] ?? ''), $j['r'], $cfg);
        if ($arts === null) { $finir($j, 'illisible', 0, 'réponse Brave inattendue'); continue; }
        $n = $arts ? vc_stocker($pdo, (int)$j['requete_id'], $arts, $cfg, $now) : 0;
        $bilan['articles'] += $n;
        $finir($j, $arts ? 'ok' : 'vide', $n, '');
    }
    return $bilan;
}

/** v37.226 — les textes déjà lus : [url => ['texte', 'ts', 'statut', 'lu_le']]. */
function vc_textes(PDO $pdo, array $urls): array {
    $urls = array_values(array_unique(array_filter(array_map('strval', $urls)))); $out = [];
    foreach (array_chunk($urls, 200) as $paquet) {
        $s = $pdo->prepare('SELECT url, lu_le, statut, texte, ts FROM veille_corps WHERE url IN (' . implode(',', array_fill(0, count($paquet), '?')) . ')');
        $s->execute($paquet);
        foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $l) $out[(string)$l['url']] = ['texte' => (string)($l['texte'] ?? ''), 'ts' => $l['ts'] !== null ? (int)$l['ts'] : null, 'statut' => (string)$l['statut'], 'lu_le' => (int)$l['lu_le']];
    }
    return $out;
}
/** v37.226 — range les textes lus (cfo_vp_ouvrir_articles). */
function vc_ranger_textes(PDO $pdo, array $lus, ?int $maintenant = null): void {
    $s = $pdo->prepare('INSERT INTO veille_corps (url, lu_le, statut, texte, ts) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT (url) DO UPDATE SET lu_le = excluded.lu_le, statut = excluded.statut, texte = excluded.texte, ts = excluded.ts');
    foreach ($lus as $u => $l) $s->execute([(string)$u, $maintenant ?? time(), (string)$l['statut'], $l['texte'] !== '' ? $l['texte'] : null, $l['ts']]);
}
/** v37.226 — un texte est-il à (re)lire ? Jamais lu, ou un échec de plus de 3 jours. */
function vc_texte_a_relire(?array $t, int $now): bool { return $t === null || ($t['statut'] !== 'ok' && $now - $t['lu_le'] > 3 * 86400); }

/**
 * v37.226 — la collecte OUVRE les articles trouvés par la recherche d'un journal ou par le nom exact de la commune, quand rien ne montre où
 * elle est nommée : $max par passage, les plus récents d'abord, une seule fois chacun. → ['ouverts' => n, 'nomment' => n]
 */
function vc_ouvrir_articles(PDO $pdo, array $cfg, int $max = 6, array $o = []): array {
    $now = $o['maintenant'] ?? time(); $bilan = ['ouverts' => 0, 'nomment' => 0];
    $pdo->prepare('DELETE FROM veille_corps WHERE lu_le < ?')->execute([$now - 400 * 86400]);
    $s = $pdo->prepare("SELECT DISTINCT a.url, a.titre, a.extrait, a.portee, a.ts, a.premier, b.lieux FROM veille_articles a
                        JOIN veille_hits h ON h.article_id = a.id JOIN veille_requetes r ON r.id = h.requete_id JOIN veille_requete_biens rb ON rb.requete_id = r.id
                        JOIN veille_biens b ON b.bien = rb.bien LEFT JOIN veille_corps c ON c.url = a.url
                        WHERE a.portee IN ('locale', 'nationale') AND r.req LIKE '%\"specifique\":true%' AND a.premier >= ? AND (a.ts IS NULL OR a.ts >= ?)
                          AND (c.url IS NULL OR (c.statut <> 'ok' AND c.lu_le < ?)) AND b.vu_le >= ?
                        ORDER BY a.premier DESC LIMIT 400");
    $s->execute([$now - 60 * 86400, $now - (int)($cfg['fenetre_jours'] ?? 730) * 86400, $now - 3 * 86400, $now - VC_JOURS_ACTIF * 86400]);
    $arts = []; $lieux = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $l) {
        $lx = json_decode((string)$l['lieux'], true) ?: [];
        $arts[] = ['url' => (string)$l['url'], 'titre' => (string)$l['titre'], 'extrait' => (string)($l['extrait'] ?? ''), 'portee' => (string)$l['portee'], 'ts' => $l['ts'] !== null ? (int)$l['ts'] : null, 'specifique' => true];
        $lieux[(string)$l['url']] = array_values(array_unique(array_merge($lieux[(string)$l['url']] ?? [], $lx)));
    }
    if (!$arts) return $bilan;
    $tous = array_values(array_unique(array_merge(...array_values($lieux))));
    $urls = cfo_vp_a_lire($arts, $tous, $cfg, $max, $now);
    if (!$urls || !function_exists('cfo_vp_ouvrir_articles')) return $bilan;
    $lus = cfo_vp_ouvrir_articles($urls, $cfg, 12, 20, $o['telecharger'] ?? null);
    vc_ranger_textes($pdo, $lus, $now);
    foreach ($lus as $u => $l) { $bilan['ouverts']++; if ($l['texte'] !== '' && cfo_vp_nomme($l['texte'], $lieux[$u] ?? $tous)) $bilan['nomment']++; }
    return $bilan;
}

/**
 * v37.226 — la recherche dans le texte des journaux nationaux est faite une fois par jour par la collecte : une revue lancée moins de 12 h
 * après ne la refait pas (ses articles sont au corpus) ; un site qui l'a toujours fermée n'est plus sollicité. → [indice => raison]
 */
function vc_api_inutiles(PDO $pdo, array $requetes, ?int $maintenant = null): array {
    $now = $maintenant ?? time(); $out = [];
    $s = $pdo->prepare('SELECT derniere, dernier_statut, n_ok, n_err FROM veille_requetes WHERE cle = ?');
    foreach ($requetes as $i => $r) if (is_array($r) && ($r['format'] ?? '') === 'wp_json') {
        $s->execute([vc_cle_requete($r)]); $l = $s->fetch(PDO::FETCH_ASSOC);
        if (!$l) continue;
        if (($r['frequence'] ?? '') === 'quotidienne' && in_array($l['dernier_statut'], ['ok', 'vide'], true) && $now - (int)$l['derniere'] < 12 * 3600) $out[$i] = 'déjà lue par la collecte il y a moins de 12 h — ses articles viennent du corpus';
        elseif ((int)$l['n_ok'] === 0 && (int)$l['n_err'] >= 3) $out[$i] = 'recherche dans le texte fermée par ce site (3 essais) — lu par ses autres portes';
    }
    return $out;
}

/** Le corpus d'un bien : les articles trouvés par SES requêtes, au format de la revue (marqués « memoire » = 1re vue). v37.229 : ceux de la commune d'abord, puis les plus récents. */
function vc_articles_bien(PDO $pdo, string $bien, ?int $maintenant = null, int $fenetreJours = 730, int $max = VC_MAX_CORPUS): array {
    $now = $maintenant ?? time();
    $s = $pdo->prepare('SELECT DISTINCT a.id, a.url, a.domaine, a.titre, a.extrait, a.source, a.portee, a.langue, a.ts, a.specifique, a.premier, COALESCE(a.ts, a.premier) AS quand
                        FROM veille_articles a JOIN veille_hits h ON h.article_id = a.id JOIN veille_requete_biens rb ON rb.requete_id = h.requete_id
                        WHERE rb.bien = ? AND a.dernier >= ? ORDER BY a.specifique DESC, quand DESC, a.id DESC LIMIT ' . $max);
    $s->execute([$bien, $now - $fenetreJours * 86400]);
    $out = [];
    foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $a) {
        $ts = $a['ts'] !== null ? (int)$a['ts'] : null;
        $out[] = ['titre' => (string)$a['titre'], 'extrait' => (string)($a['extrait'] ?? ''), 'url' => (string)$a['url'], 'source' => (string)$a['source'],
                  'domaine' => (string)$a['domaine'], 'portee' => (string)($a['portee'] ?: 'autre'), 'ts' => $ts, 'date' => $ts ? gmdate('Y-m-d', $ts) : null,
                  'specifique' => (bool)$a['specifique'], 'langue' => (string)($a['langue'] ?: 'fr'), 'memoire' => gmdate('Y-m-d', (int)$a['premier'])];
    }
    return $out;
}

/** v37.138 — la 1re fois que CE bien a vu chacune de ces adresses (via ses requêtes). → [url => ts] */
function vc_premieres_vues(PDO $pdo, string $bien, array $urls): array {
    $urls = array_values(array_unique(array_filter(array_map('strval', $urls))));
    if (!$urls) return [];
    $out = [];
    foreach (array_chunk($urls, 200) as $paquet) {
        $s = $pdo->prepare('SELECT a.url, MIN(h.premier) AS p FROM veille_articles a JOIN veille_hits h ON h.article_id = a.id
                            JOIN veille_requete_biens rb ON rb.requete_id = h.requete_id WHERE rb.bien = ? AND a.url IN (' . implode(',', array_fill(0, count($paquet), '?')) . ') GROUP BY a.url');
        $s->execute(array_merge([$bien], $paquet));
        foreach ($s->fetchAll(PDO::FETCH_ASSOC) as $r) $out[(string)$r['url']] = (int)$r['p'];
    }
    return $out;
}
/** v37.138 — les titres que CE bien avait déjà vus avant $depuis (pour reconnaître une « mise à jour » d'une histoire connue). */
function vc_titres_connus(PDO $pdo, string $bien, int $depuis, int $max = 600): array {
    $s = $pdo->prepare('SELECT a.titre, MIN(h.premier) AS p FROM veille_articles a JOIN veille_hits h ON h.article_id = a.id
                        JOIN veille_requete_biens rb ON rb.requete_id = h.requete_id WHERE rb.bien = ? GROUP BY a.id, a.titre HAVING MIN(h.premier) <= ? ORDER BY p DESC LIMIT ' . (int)$max);
    $s->execute([$bien, $depuis]);
    return array_map(fn($r) => (string)$r['titre'], $s->fetchAll(PDO::FETCH_ASSOC));
}
/** v37.138 — la date de la revue PRÉCÉDENTE de ce bien (lue AVANT que la revue en cours ne la remplace), ou null. */
function vc_revue_precedente(PDO $pdo, string $bien): ?int {
    $s = $pdo->prepare('SELECT vu_le FROM veille_biens WHERE bien = ?'); $s->execute([$bien]);
    $v = $s->fetchColumn();
    return $v === false || $v === null ? null : (int)$v;
}

/** L'état de la collecte d'un bien (pour l'écran). */
function vc_etat_bien(PDO $pdo, string $bien): array {
    $q = fn(string $sql, array $p = []) => (function () use ($pdo, $sql, $p) { $s = $pdo->prepare($sql); $s->execute($p); return $s->fetchColumn(); })();
    $req = (int)$q('SELECT COUNT(*) FROM veille_requete_biens WHERE bien = ?', [$bien]);
    $art = (int)$q('SELECT COUNT(DISTINCT h.article_id) FROM veille_hits h JOIN veille_requete_biens rb ON rb.requete_id = h.requete_id WHERE rb.bien = ?', [$bien]);
    $der = $q("SELECT MAX(j.fin) FROM veille_jobs j JOIN veille_requete_biens rb ON rb.requete_id = j.requete_id WHERE rb.bien = ? AND j.statut IN ('ok','vide')", [$bien]);
    return ['requetes' => $req, 'articles' => $art, 'derniere' => $der ? (int)$der : null];
}

/** v37.138 — chercher dans le corpus : tous les mots exigés (titre, extrait ou adresse ; casse et accents ignorés). → 30 au plus, les plus récents */
function vc_chercher(PDO $pdo, array $mots, int $max = 30): array {
    $mots = array_values(array_filter(array_map('cfo_vp_norm', $mots)));
    if (!$mots) return [];
    $out = [];
    foreach ($pdo->query('SELECT url, domaine, titre, extrait, ts, premier FROM veille_articles ORDER BY premier DESC')->fetchAll(PDO::FETCH_ASSOC) as $a) {
        $t = cfo_vp_norm($a['titre'] . ' ' . ($a['extrait'] ?? '') . ' ' . $a['url'] . ' ' . $a['domaine']);
        $ok = true; foreach ($mots as $m) if (mb_strpos($t, $m) === false) { $ok = false; break; }
        if ($ok) { $out[] = $a; if (count($out) >= $max) break; }
    }
    return $out;
}

/** L'état général (commande « etat ») : tâches du jour, corpus, domaines proposés, budget Brave. */
function vc_etat(PDO $pdo, ?int $maintenant = null): array {
    $now = $maintenant ?? time(); $jour = gmdate('Y-m-d', $now);
    $col = fn(string $sql) => $pdo->query($sql)->fetchColumn();
    $jobs = [];
    foreach ($pdo->query("SELECT statut, COUNT(*) AS n FROM veille_jobs WHERE jour LIKE '" . $jour . "%' GROUP BY statut")->fetchAll(PDO::FETCH_ASSOC) as $r) $jobs[$r['statut']] = (int)$r['n'];
    return [
        'biens' => (int)$col('SELECT COUNT(*) FROM veille_biens'),
        'requetes' => (int)$col('SELECT COUNT(*) FROM veille_requetes'),
        'en_pause' => (int)$col('SELECT COUNT(*) FROM veille_requetes WHERE pause_jusqu > ' . (int)$now),
        'jobs_du_jour' => $jobs,
        'articles' => (int)$col('SELECT COUNT(*) FROM veille_articles'),
        'articles_24h' => (int)$col('SELECT COUNT(*) FROM veille_articles WHERE premier >= ' . (int)($now - 86400)),
        //  v37.142 : les sources proposées (« Sources proposées » dans Intelligence Marché ; commande « propositions »)
        'sources_proposees' => function_exists('vd_schema') ? (int)$col("SELECT COUNT(*) FROM veille_sources_decouvertes WHERE statut = 'proposed' AND exclusion IS NULL") : null,
        'sources_acceptees' => function_exists('vd_schema') ? (int)$col("SELECT COUNT(*) FROM veille_sources_decouvertes WHERE statut IN ('accepted', 'one_time')") : null,
        'domaines_proposes' => $pdo->query("SELECT domaine, vu, exemple FROM veille_domaines WHERE statut = 'propose' ORDER BY vu DESC, domaine LIMIT 15")->fetchAll(PDO::FETCH_ASSOC),
        'brave_appels_mois' => (int)($col("SELECT appels FROM veille_budget WHERE mois = '" . gmdate('Y-m', $now) . "'") ?: 0),
        'brave_collecte_jour' => (int)($col("SELECT appels FROM veille_budget WHERE mois = 'c:" . gmdate('Y-m-d', $now) . "'") ?: 0),   // v37.174
        //  v37.137 : la preuve que le cron tourne SANS l'appli — l'heure de la dernière tâche traitée, et combien au total
        //  v37.175 : toute la file (pas seulement le jour) — une file qui grossit sans « dernier passage » récent = collecte bloquée
        'attente_total' => (int)$col("SELECT COUNT(*) FROM veille_jobs WHERE statut = 'attente'"),
        'dernier_passage_cron' => ($dp = $col("SELECT MAX(fin) FROM veille_jobs WHERE statut NOT IN ('attente', 'encours')")) ? gmdate('Y-m-d H:i', (int)$dp) . ' UTC' : null,
        'taches_traitees' => (int)$col("SELECT COUNT(*) FROM veille_jobs WHERE statut NOT IN ('attente', 'encours')"),
    ];
}

/**
 * À la Recherche Éclair : mémorise le bien et ses requêtes, range ce qu'elles viennent de trouver, et rend le corpus du bien.
 * $trouves : [indice de $requetes => articles]. → ['corpus' => articles, 'etat' => vc_etat_bien]
 */
/**
 * v37.182 — les requêtes Brave de la revue DÉJÀ LUES il y a moins de $heures (par la collecte ou une revue précédente) : elles ne
 * repartent pas — leurs articles sont au corpus du bien. → [indice de $requetes => true]
 */
function vc_brave_recents(PDO $pdo, array $requetes, ?int $maintenant = null, int $heures = 24): array {
    $now = $maintenant ?? time(); $out = [];
    $s = $pdo->prepare("SELECT 1 FROM veille_requetes WHERE cle = ? AND derniere >= ? AND dernier_statut IN ('ok', 'vide')");
    foreach ($requetes as $i => $r) if (is_array($r) && ($r['format'] ?? '') === 'brave_json') {
        $s->execute([vc_cle_requete($r), $now - $heures * 3600]);
        if ($s->fetchColumn()) $out[$i] = true;
    }
    return $out;
}

function vc_revue(PDO $pdo, array $lieux, array $sujets, array $requetes, array $trouves, array $cfg, ?int $maintenant = null, array $statuts = []): array {
    //  v37.138 : UNE heure pour toute la revue — la date de la revue et la 1re vue de ce qu'elle range sont la même ; sinon, quelques secondes
    //  d'écart faisaient passer pour « nouveaux » à la revue suivante des articles déjà vus
    $maintenant = $maintenant ?? time();
    vc_schema($pdo);
    $bien = vc_cle_bien($lieux);
    $depuis = vc_revue_precedente($pdo, $bien);   // v37.138 : AVANT que vc_memoriser ne remplace la date
    $ids = vc_memoriser($pdo, $bien, $lieux, $sujets, $requetes, $maintenant);
    foreach ($trouves as $i => $arts) if (isset($ids[$i]) && $arts) vc_stocker($pdo, $ids[$i], $arts, $cfg, $maintenant);
    //  v37.182 — une requête lue par la revue est datée comme par la collecte : la revue suivante (moins de 24 h) ne la relance pas
    $dat = $pdo->prepare('UPDATE veille_requetes SET derniere = ?, dernier_statut = ? WHERE id = ?');
    foreach ($statuts as $i => $st) if (isset($ids[$i]) && in_array($st, ['ok', 'vide'], true)) $dat->execute([$maintenant, $st, $ids[$i]]);
    //  v37.142 : les sources proposées se mettent à jour (jamais activées d'office) ; une erreur ici ne coûte pas la revue
    if (function_exists('vd_mettre_a_jour')) { try { vd_mettre_a_jour($pdo, $cfg, $maintenant); } catch (Throwable $e) { error_log('veille : sources proposées — ' . $e->getMessage()); } }
    return ['corpus' => vc_articles_bien($pdo, $bien, $maintenant), 'etat' => vc_etat_bien($pdo, $bien), 'bien' => $bien, 'depuis' => $depuis];
}

//  v37.142 — les sources proposées (normalisation, agrégation, décisions) : rangées à part, chargées avec la collecte
if (is_file(__DIR__ . '/cfo_veille_decouvertes_lib.php')) require_once __DIR__ . '/cfo_veille_decouvertes_lib.php';
