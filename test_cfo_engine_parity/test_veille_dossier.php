<?php
declare(strict_types=1);
/**
 * v37.229 — LE DOSSIER PERMANENT D'UN BIEN.
 *
 *   « Est-ce que ce qui se fait ici n'est que du bidouillage ? Reprends toute l'architecture de la recherche si nécessaire. »
 *
 *   Rejouable sans réseau : les archives des journaux remontées page par page (une fois), les articles retenus une seule fois, lus une seule
 *   fois par l'IA (simulée), regroupés par projet, montrés sans rien refaire ; la vraie liste rendue par le serveur le 23/12/2026.
 *   SQLite en mémoire ; le même scénario tourne sur PostgreSQL si FM_TEST_PG_DSN est donné.
 */
require_once __DIR__ . '/../cfo_veille_serveur.php';
require_once __DIR__ . '/../cfo_veille_dossier_lib.php';

$ko = 0; $n = 0;
function v(string $titre, bool $ok, $detail = ''): void {
    global $ko, $n; $n++; if (!$ok) $ko++;
    printf("  %s %-90s %s\n", $ok ? '✅' : '❌', $titre, $ok ? '' : mb_substr(is_string($detail) ? $detail : (string)json_encode($detail, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 0, 700));
}
echo "\n  LE DOSSIER PERMANENT D'UN BIEN\n  " . str_repeat('─', 96) . "\n";
$cfg = json_decode((string)file_get_contents(__DIR__ . '/../veille_sources.json'), true);
$LIEUX = ['Ouahat Sidi Brahim', 'Oulad Belaagid', 'واحة سيدي ابراهيم']; $SUJETS = ['RN9', 'Grand Stade', 'SDAU'];
$T0 = gmmktime(12, 0, 0, 12, 23, 2026); $LISTE = require __DIR__ . '/veille_liste_reelle.php';

function scenario(PDO $pdo, string $nom): void {
    global $cfg, $LIEUX, $SUJETS, $T0, $LISTE;
    echo "\n  ▸ $nom\n"; $U = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
    vdo_schema($pdo); vdo_schema($pdo);   // deux fois : sans effet
    $bien = vdo_ouvrir($pdo, $cfg, $LIEUX, $SUJETS, 'Terrain RN9 (Ouahat Sidi Brahim)', 'Terrain de 2 ha, zone SHL2', $T0);
    v('ouvrir un bien l\'inscrit à la collecte (ses requêtes) et garde sa fiche, sans rien chercher', $bien === vc_cle_bien($LIEUX) && (int)$pdo->query('SELECT COUNT(*) FROM veille_requete_biens')->fetchColumn() > 40
      && $pdo->query('SELECT fiche FROM veille_dossiers')->fetchColumn() === 'Terrain de 2 ha, zone SHL2');

    /* ── 1. Les archives ── */
    //  kech24 : 120 articles nomment la commune (3 pages de 50) ; Hespress : une page ; barlamane : fermé ; attasiaa : en panne ; les autres : rien
    $corps = 'صادق مجلس جماعة واحة سيدي إبراهيم على النقطة المدرجة في جدول الأعمال خلال هذه الدورة.';
    $kech = array_map(fn($i) => ['link' => "https://kech24.com/a-$i.html", 'title' => ['rendered' => "خبر محلي رقم $i من مراكش"], 'date_gmt' => gmdate('Y-m-d\TH:i:s', $T0 - $i * 5 * 86400), 'excerpt' => ['rendered' => ''], 'content' => ['rendered' => "<p>$corps $i</p>"]], range(1, 120));
    $kech[109]['title']['rendered'] = 'مراكش.. المصادقة على إحداث طريق مدارية جديدة';   // vieux de 18 mois : page 3
    $demandes = [];
    $tel = function (array $reqs, int $d, int $b) use (&$demandes, $kech, $T0): array {
        $o = [];
        foreach ($reqs as $i => $r) {
            $demandes[] = $r['url']; parse_str((string)parse_url($r['url'], PHP_URL_QUERY), $q); $p = (int)($q['page'] ?? 1); $pp = (int)$q['per_page'];
            $l = match ($r['domaine']) { 'kech24.com' => array_slice($kech, ($p - 1) * $pp, $pp), 'hespress.com' => array_slice(array_map(fn($x) => ['link' => str_replace('kech24.com', 'www.hespress.com', $x['link']), 'title' => ['rendered' => 'هسبريس: ' . $x['title']['rendered']]] + $x, array_slice($kech, 0, 9)), ($p - 1) * $pp, $pp), default => [] };
            if ($r['domaine'] === 'barlamane.com') $o[$i] = ['http' => 403, 'corps' => 'Forbidden', 'erreur' => ''];
            elseif ($r['domaine'] === 'attasiaa.com') $o[$i] = ['http' => 200, 'corps' => '[{"link":"https://att', 'erreur' => 'pas de réponse en 20 s'];   // coupée en route
            elseif ($p > 1 && !$l) $o[$i] = ['http' => 400, 'corps' => '{"code":"rest_post_invalid_page_number"}', 'erreur' => ''];
            else $o[$i] = ['http' => 200, 'corps' => json_encode($l), 'erreur' => ''];
        }
        return $o;
    };
    $parPassage = []; $k = 0;
    do { $avant = count($demandes); $a = vdo_archives($pdo, $cfg, ['maintenant' => $T0 + $k, 'telecharger' => $tel]); $hotes = array_map(fn($u) => parse_url($u, PHP_URL_HOST), array_slice($demandes, $avant)); $parPassage[] = [count($hotes), count(array_unique($hotes))]; } while ($a['journaux'] && ++$k < 60);
    $kd = array_values(array_filter($demandes, fn($u) => str_contains($u, 'kech24.com')));
    v('les archives remontent page par page, 50 à la fois, bornées par la même date : 3 pages chez Kech24 pour 120 articles', count($kd) === 3 && str_contains($kd[2], 'per_page=50&page=3&after=2024-01-01'), $kd);
    v('  → six journaux au plus par passage, jamais deux demandes au même site', max(array_column($parPassage, 0)) <= 6 && !array_filter($parPassage, fn($x) => $x[0] !== $x[1]), $parPassage);
    $st = $pdo->query("SELECT r.req, a.statut, a.page, a.n FROM veille_archives a JOIN veille_requetes r ON r.id = a.requete_id")->fetchAll(PDO::FETCH_ASSOC); $par = []; foreach ($st as $l) $par[json_decode($l['req'], true)['domaine']][] = $l['statut'] . ':' . $l['n'];
    v('  → Kech24 fini (120), Hespress fini, un site qui refuse est « fermé », un site en panne sera réessayé', in_array('fini:120', $par['kech24.com'], true) && in_array('fini:9', $par['hespress.com'], true) && str_starts_with($par['barlamane.com'][0], 'ferme') && str_starts_with($par['attasiaa.com'][0], 'erreur'), $par);
    $av = count($demandes); vdo_archives($pdo, $cfg, ['maintenant' => $T0 + 3600, 'telecharger' => $tel]); $m1 = count($demandes) - $av; $av = count($demandes); vdo_archives($pdo, $cfg, ['maintenant' => $T0 + 7 * 3600, 'telecharger' => $tel]);
    v('  → une fois finies, plus une seule demande ; le site en panne est réessayé après 6 h', $m1 === 0 && count(array_filter(array_slice($demandes, $av), fn($u) => !str_contains($u, 'attasiaa.com'))) === 0 && count($demandes) > $av, [$m1, array_slice($demandes, $av)]);

    $av = count($demandes); vdo_archives($pdo, $cfg, ['maintenant' => $T0 + 15 * 86400, 'telecharger' => $tel]); $re = array_unique(array_map(fn($u) => preg_replace('/^www\./', '', (string)parse_url($u, PHP_URL_HOST)), array_slice($demandes, $av)));
    v('  → un site qui refusait est réessayé 14 jours plus tard, pas les autres', in_array('barlamane.com', $re, true) && !in_array('kech24.com', $re, true), $re);

    /* ── 2. Retenir ── */
    $rid = fn(string $dom, string $fmt) => (int)array_values(array_filter($pdo->query('SELECT id, req FROM veille_requetes ORDER BY id')->fetchAll(PDO::FETCH_ASSOC), function ($l) use ($dom, $fmt) { $r = json_decode($l['req'], true); return ($r['domaine'] ?? '') === $dom && ($r['format'] ?? '') === $fmt; }))[0]['id'];
    $moteur = (int)$pdo->query("SELECT MIN(id) FROM veille_requetes WHERE req LIKE '%\"canal\":\"moteur\"%'")->fetchColumn();
    $pdo->exec("UPDATE veille_requetes SET n_ok = 3 WHERE req LIKE '%\"domaine\":\"kech24.com\"%' AND req LIKE '%wp_json%'");
    $arts = []; foreach ($LISTE as $i => $x) { $d = preg_replace('/[^a-z0-9]/', '', strtolower($x[1])) . '.ma'; $arts[] = ['titre' => $x[2], 'extrait' => $x[3], 'url' => "https://$d/$i", 'source' => $x[1], 'domaine' => $d, 'portee' => 'locale', 'ts' => strtotime($x[0] . ' 10:00 UTC'), 'specifique' => true, 'langue' => 'ar', 'cite' => $x[3] !== '']; }
    $g = fn($t, $dom, $src, $url, $sp, $j = 3, $portee = 'locale', $ex = '') => ['titre' => $t, 'extrait' => $ex, 'url' => $url, 'source' => $src, 'domaine' => $dom, 'portee' => $portee, 'ts' => $T0 - $j * 86400, 'specifique' => $sp, 'langue' => 'fr'];
    vc_stocker($pdo, $moteur, array_merge($arts, [
        $g('مليونَا درهم لدراسة قنطرة في مراكش', 'hespress.ma', 'Hespress', 'https://news.google.com/rss/articles/HH', true, 11, 'nationale'),          // le même article, vu par Google : autre porte
        $g('Kech24 parle de tout autre chose', 'kech24.com', 'Kech24', 'https://news.google.com/rss/articles/K1', true),                                  // son texte répond : Google se trompe
        $g('Le tracé de la voie express contesté', 'ledesk.ma', 'Le Desk', 'https://news.google.com/rss/articles/D1', true, 30, 'nationale'),              // journal fermé : à l'IA de juger
        $g('LGV Kénitra-Marrakech : un marché de 7,5 milliards de dirhams attribué', 'medias24.com', 'Médias24', 'https://medias24.com/lgv', false, 5, 'nationale'),
        $g('LGV Kénitra-Marrakech : vieux de deux ans et demi', 'medias24.com', 'Médias24', 'https://medias24.com/vieux', false, 900, 'nationale'),
        $g('Marrakech : le festival du film ouvre ses portes au public', 'medias24.com', 'Médias24', 'https://medias24.com/film', false, 5, 'nationale'),
        $g('Terrain à vendre Ouahat Sidi Brahim', 'avito.ma', 'Avito', 'https://avito.ma/terrain_1.htm', true, 2, 'annonces')]), $cfg, $T0);
    $b1 = vdo_alimenter($pdo, $bien, $LIEUX, $SUJETS, $cfg, $T0 + 60); $F = $pdo->query('SELECT * FROM veille_faits')->fetchAll(PDO::FETCH_ASSOC); $de = fn(string $m) => array_values(array_filter($F, fn($f) => str_contains($f['titre'], $m)));
    $lieu = count(array_filter($F, fn($f) => $f['portee'] === 'lieu' && (int)$f['sur'] === 1));
    v('entrent au dossier : les 129 articles des archives et les 25 de la vraie liste, une fois chacun', $lieu === 154, [$lieu, $b1]);
    v('  → l\'article de 18 mois, en page 3 des archives, y est : avant, il n\'était jamais lu', count($de('إحداث طريق مدارية جديدة')) === 2 - 1 && $de('إحداث طريق مدارية جديدة')[0]['genre'] === 'projet', $de('إحداث طريق مدارية جديدة'));
    v('  → Hespress vu par Google : le même article, une seule ligne, le lien du journal', count($de('لدراسة قنطرة')) === 1 && $de('لدراسة قنطرة')[0]['url'] === 'https://hespress.ma/12', $de('لدراسة قنطرة'));
    v('  → Google se trompe sur un journal dont on lit les textes : écarté ; sur un journal fermé : gardé en doute', !$de('tout autre chose') && (int)($de('voie express contesté')[0]['sur'] ?? 1) === 0);
    v('  → la zone : le grand projet récent entre ; le vieux, le festival et l\'annonce, non', count($de('7,5 milliards')) === 1 && $de('7,5 milliards')[0]['portee'] === 'zone' && !$de('deux ans et demi') && !$de('festival du film') && !$de('à vendre'));
    $genre = fn($m) => $de($m)[0]['genre'] ?? '?';
    v('  → les règles, en attendant l\'IA : pont « projet », coupure, accident « divers », rapport cité dans le texte « evoque »', $genre('لدراسة قنطرة') === 'projet' && $genre('انقطاع الكهرباء بجماعة') === 'coupure' && $genre('إنقطاع التيار') === 'coupure' && $genre('انقطاع كهربائي') === 'coupure'
      && $genre('حادثة سير مميتة بين') === 'divers' && $genre('تنهي حياة') === 'divers' && $genre('توشيح') === 'divers' && $genre('10 طرق وقنطرتان') === 'projet' && $genre('Palmeraie Golf') === '', array_map(fn($f) => $f['genre'] . ' ' . $f['titre'], array_filter($F, fn($f) => (int)$f['ts'] > $T0 - 45 * 86400)));
    v('  → alimenter une deuxième fois ne change rien', vdo_alimenter($pdo, $bien, $LIEUX, $SUJETS, $cfg, $T0 + 120)['neufs'] === 0 && (int)$pdo->query('SELECT COUNT(*) FROM veille_faits')->fetchColumn() === count($F));

    $d0 = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T0 + 180); $t0 = array_column($d0['affaires'], 'titre');
    v('SANS IA, le dossier est déjà utile : pont, routes et rocade parmi les projets ; aucune coupure, aucun accident', count(preg_grep('/قنطرة|قنطرتين|قنطرتان|طريق مدارية/u', $t0)) >= 4 && !preg_grep('/كهرب|حادثة|تنهي حياة/u', $t0), $t0);
    v('  → ce qui est en doute ou de la zone attend l\'IA : ni montré, ni compté comme sûr', !preg_grep('/contesté|7,5 milliards/', $t0) && $d0['etat']['articles'] === 154 && $d0['etat']['a_lire'] > 100, $d0['etat']);
    v('  → première visite : « nouveau » = moins de 14 jours ; les archives remontées ne sont pas des nouveautés', $d0['visite_avant'] === null && array_filter($d0['affaires'], fn($a) => $a['nouveau']) && !array_filter($d0['affaires'], fn($a) => $a['nouveau'] && $a['date'] < '2026-12-09'), array_map(fn($a) => [$a['date'], $a['nouveau']], $d0['affaires']));

    /* ── 3. L'IA lit, une fois ── */
    $questions = [];
    $ia = function (string $q) use (&$questions, $U): array {   // l'agent simulé : juge sur les mots, comme on le lui demande
        $questions[] = $q; $notes = []; preg_match_all('/^\[(\d+)\] (.*)$/mu', $q, $m, PREG_SET_ORDER); preg_match('/^A(\d+) = Pont/mu', $q, $pont);
        foreach ($m as $x) {
            $r = ['n' => (int)$x[1], 'p' => 1, 's' => '', 'a' => '', 'r' => 'Vie de la commune.'];
            if (preg_match('/دراسة قنطرة/u', $x[2])) $r = ['p' => 3, 's' => "à l’étude", 'a' => $pont ? 'A' . $pont[1] : 'Pont sur la voie ferrée vers la rocade', 'r' => 'Étude d\'un pont : marché de 2 175 000 DH.'] + $r;
            elseif (preg_match('/10 طرق|طريق مدارية/u', $x[2])) $r = ['p' => 3, 's' => 'voté', 'a' => '10 routes, 2 ponts et une rocade autour du Grand Stade', 'r' => 'Le conseil vote 10 routes et 2 ponts.'] + $r;
            elseif (str_contains($x[2], '7,5 milliards')) $r = ['p' => 2, 's' => 'en chantier', 'a' => 'LGV Kénitra-Marrakech', 'r' => 'Marché attribué.'] + $r;
            elseif (str_contains($x[2], 'contesté')) $r = ['p' => 0, 'r' => 'Autre lieu.'] + $r;
            $notes[] = $r;
        }
        return ['http' => 200, 'corps' => json_encode(['html' => "```json\n" . json_encode(['notes' => $notes], $U) . "\n```", 'session_id' => 'x'], $U), 'erreur' => ''];
    };
    $o = ['maintenant' => $T0 + 300, 'demander' => $ia]; $p1 = vdo_passe_ia($pdo, $cfg, $o); $q1 = $questions[0];
    v('un lot de 20 par passage ; la question porte la fiche du bien, les passages, et demande du JSON seul', $p1['notes'] === 20 && $p1['erreur'] === '' && str_starts_with($q1, 'TÂCHE — ') && str_contains($q1, 'SHL2') && str_contains($q1, '2.175.000') && str_contains($q1, "AUJOURD'HUI : 2026-12-23") && preg_match_all('/^\[\d+\] /m', $q1) === 20, $p1);
    v('  → les projets de la commune d\'abord ; ni coupure ni accident ne dérange l\'IA', str_contains($q1, 'لدراسة قنطرة') && !preg_match('/كهرب|حادثة سير/u', implode('', array_slice(explode('ARTICLES (', $q1), 1))), mb_substr($q1, -900));
    for ($i = 0; $i < 12 && vdo_reste($pdo, $bien); $i++) vdo_passe_ia($pdo, $cfg, ['force' => true] + $o);
    v('  → la question suivante liste les affaires ouvertes, avec leur code', (bool)preg_match('/^A\d+ = 10 routes, 2 ponts/mu', $questions[1]), mb_substr($questions[1], 2500, 900));
    $nq = count($questions); $z = vdo_passe_ia($pdo, $cfg, ['force' => true] + $o);
    v('  → tout est lu une seule fois : plus aucune question ensuite', vdo_reste($pdo, $bien) === 0 && count($questions) === $nq && $z['notes'] === 0 && $nq <= 8, [$nq, $z]);
    $d = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T0 + 400); $A = $d['affaires']; $routes = array_values(array_filter($A, fn($a) => str_starts_with($a['titre'], '10 routes')))[0] ?? null;
    v('UN PROJET, UNE LIGNE : le pont en tête (★★★, à l\'étude, résumé en français), avec sa source', $A[0]['titre'] === 'Pont sur la voie ferrée vers la rocade' && $A[0]['note'] === 3 && $A[0]['stade'] === "à l'étude" && str_contains($A[0]['resume'], '2 175 000') && $A[0]['sources'] === ['Hespress'] && $A[0]['nouveau'], $A[0] ?? null);
    v('  → les 10 routes : un seul projet pour 4 articles de 4 journaux, du premier au dernier', $routes && $routes['n'] === 4 && count($routes['sources']) === 4 && $routes['stade'] === 'voté' && $routes['debut'] < $routes['date'] && $routes['date'] === '2026-11-14', $routes);
    v('  → la LGV est rangée à part (zone) ; l\'article hors sujet disparaît ; la vie locale garde coupures et accidents', (bool)array_filter($A, fn($a) => $a['zone'] && str_starts_with($a['titre'], 'LGV')) && !preg_grep('/contesté/', array_merge(array_column($A, 'titre'), array_column($d['vie'], 'titre'))) , array_column($A, 'titre'));
    v('  → trois projets, pas cinquante lignes', count($A) === 3 && $d['vie_total'] > 100 && count($d['vie']) === 60 && $d['etat']['a_lire'] === 0 && $d['etat']['ecartes'] >= 1, [count($A), $d['vie_total'], $d['etat']]);

    /* ── 4. Ce qui est nouveau, et l'analyse gardée ── */
    vdo_garder_note($pdo, $bien, '<h4>Verdict</h4>', $T0 + 500);
    vdo_ouvrir($pdo, $cfg, $LIEUX, $SUJETS, 'Terrain', 'fiche', $T0 + 3600); $d = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T0 + 3600);
    v('l\'analyse est gardée avec sa date : rouvrir ne refait rien', $d['note']['html'] === '<h4>Verdict</h4>' && $d['note']['le'] === gmdate('Y-m-d\TH:i:s\Z', $T0 + 500) && $d['note']['depuis'] === 0, $d['note']);
    vdo_ouvrir($pdo, $cfg, $LIEUX, $SUJETS, 'Terrain', 'fiche', $T0 + 3 * 86400); $d = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T0 + 3 * 86400);
    v('trois jours après, rien de neuf : plus aucune marque « nouveau »', $d['visite_avant'] !== null && !array_filter($d['affaires'], fn($a) => $a['nouveau']), array_column($d['affaires'], 'nouveau'));
    $T1 = $T0 + 4 * 86400;
    vc_stocker($pdo, $moteur, [['titre' => 'مراكش.. انطلاق دراسة قنطرة السكة الحديدية', 'extrait' => 'انطلقت دراسة قنطرة فوق السكة الحديدية بجماعة واحة سيدي إبراهيم.', 'url' => 'https://alyaoum24.com/9', 'source' => 'Alyaoum24', 'domaine' => 'alyaoum24.com', 'portee' => 'nationale', 'ts' => $T1, 'specifique' => true, 'langue' => 'ar', 'cite' => true]], $cfg, $T1);
    vdo_alimenter($pdo, $bien, $LIEUX, $SUJETS, $cfg, $T1);
    $a1 = vdo_passe_ia($pdo, $cfg, ['maintenant' => $T1 + 60, 'demander' => $ia]); $nq = count($questions); $a2 = vdo_passe_ia($pdo, $cfg, ['maintenant' => $T1 + VDO_ATTENTE_IA + 60, 'demander' => $ia]);
    v('un seul article neuf : l\'IA n\'est pas dérangée tout de suite, elle le lit au bout de 3 h', $a1['notes'] === 0 && $nq === count($questions) - 1 && $a2['notes'] === 1, [$a1, $a2]);
    $d = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T1 + 4 * 3600); $P = $d['affaires'][0];
    v('  → il rejoint le projet du pont (2 articles, 2 journaux), marqué nouveau, et l\'analyse sait qu\'elle a vieilli', $P['titre'] === 'Pont sur la voie ferrée vers la rocade' && $P['n'] === 2 && $P['nouveau'] && $d['note']['depuis'] === 1 && count($d['affaires']) === 3, [$P, $d['note']]);

    /* ── 5. Quand l'IA ne répond pas ── */
    $pdo->exec('UPDATE veille_faits SET ia_le = NULL, essais = 0 WHERE portee = \'lieu\''); $T2 = $T1 + 86400;
    $mort = vdo_passe_ia($pdo, $cfg, ['maintenant' => $T2, 'demander' => fn($q) => ['http' => 0, 'corps' => '', 'erreur' => 'Connection refused']]); $app = 0;
    $compte = function ($q) use (&$app, $ia) { $app++; return $ia($q); };
    $pause = vdo_passe_ia($pdo, $cfg, ['maintenant' => $T2 + 600, 'demander' => $compte]); $d = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T2 + 700);
    v('agent injoignable : dit clairement, une heure de pause, le dossier reste affiché', str_contains($mort['erreur'], 'injoignable') && $app === 0 && str_contains($pause['raison'], 'pause') && count($d['affaires']) >= 3 && str_contains($d['etat']['ia']['erreur'], 'Connection refused'), [$mort, $pause, $d['etat']['ia']]);
    for ($i = 0; $i < 6; $i++) vdo_passe_ia($pdo, ['dossier' => ['ia_par_jour' => 4]] + $cfg, ['maintenant' => $T2 + 7200 + $i, 'demander' => $compte]);
    v('  → le plafond de questions par jour est tenu (4 réglées : 4 au total, l\'échec compris)', $app === 3 && str_contains(vdo_passe_ia($pdo, ['dossier' => ['ia_par_jour' => 4]] + $cfg, ['maintenant' => $T2 + 7300, 'demander' => $compte])['raison'], 'plafond'), $app);
    $reste = vdo_reste($pdo, $bien); $T3 = $T2 + 86400;
    for ($i = 0; $i < 3; $i++) vdo_passe_ia($pdo, $cfg, ['force' => true, 'maintenant' => $T3 + $i, 'demander' => fn($q) => ['http' => 200, 'corps' => json_encode(['html' => 'Bonjour, je suis votre CFO.']), 'erreur' => '']]);
    v('  → un lot auquel il répond trois fois à côté est laissé : il ne bloque pas les suivants', vdo_reste($pdo, $bien) === $reste - 20, [$reste, vdo_reste($pdo, $bien)]);

    /* ── 5 bis. v37.230 — LES DOUBLONS : « 10 routes, 2 ponts et rocade » et « Programme routier, ponts et rocade », le même vote du 12 novembre ── */
    $aff = fn(string $m) => (int)$pdo->query("SELECT COALESCE(MIN(id), 0) FROM veille_affaires WHERE bien = '$bien' AND titre LIKE '%$m%'")->fetchColumn();
    $k10 = $aff('10 routes'); $tr = 'Programme routier, ponts et rocade, Ouahat Sidi Brahim'; $kp = vdo_affaire($pdo, $bien, $tr, $T3); $kl = $aff('LGV'); $kpont = $aff('Pont sur');
    $pdo->exec("INSERT INTO veille_faits (bien, cle, url, domaine, source, titre, ts, ajout, note, resume, stade, affaire, ia_le) VALUES ('$bien', 'dbl', 'https://sawt.ma/1', 'sawt.ma', 'Sawt', 'مجلس الجماعة يصادق', " . ($T0 - 40 * 86400) . ", $T3, 3, 'Le conseil approuve des projets routiers.', 'voté', $kp, $T3)");
    v('le nom de la commune ne se répète plus dans les titres', $pdo->query("SELECT titre FROM veille_affaires WHERE id = $kp")->fetchColumn() === 'Programme routier, ponts et rocade', $kp);
    $pdo->exec("UPDATE veille_faits SET ia_le = $T3 WHERE ia_le IS NULL"); $qd = ''; $T4 = $T3 + 86400;
    $dbl = function (string $json) use (&$qd) { return function (string $q) use (&$qd, $json) { $qd = $q; return ['http' => 200, 'corps' => json_encode(['html' => "```json\n$json\n```"]), 'erreur' => '']; }; };
    $avant = count(vdo_lire($pdo, $bien, $LIEUX, $cfg, $T4)['affaires']);
    $g = vdo_passe_ia($pdo, $cfg, ['maintenant' => $T4, 'demander' => $dbl('{"groupes":[{"t":"10 routes, 2 ponts et une rocade","a":["A' . $k10 . '","A' . $kp . '","A99999"]}]}')]);
    $L4 = vdo_lire($pdo, $bien, $LIEUX, $cfg, $T4)['affaires']; $r10 = array_values(array_filter($L4, fn($a) => $a['titre'] === '10 routes, 2 ponts et une rocade'));
    v('les doublons sont réunis tout seuls quand tout est lu : une carte de moins, les articles des deux ensemble', str_contains($g['raison'], '1 doublon') && count($L4) === $avant - 1 && count($r10) === 1 && $r10[0]['n'] === 5 && in_array('Sawt', $r10[0]['sources'], true), [$g, array_column($L4, 'titre')]);
    v('  → la question ne montre que la liste des projets, avec dates et résumés', str_starts_with($qd, 'TÂCHE — repérer les DOUBLONS') && str_contains($qd, "A$kp · ") && str_contains($qd, 'projets routiers') && !str_contains($qd, 'كهرب'), mb_substr($qd, 0, 900));
    v('  → l\'ancien code mène à l\'affaire réunie', vdo_affaire($pdo, $bien, "A$kp", $T4) === $k10);
    $app2 = 0; $cp = function ($q) use (&$app2) { $app2++; return ['http' => 200, 'corps' => '{"groupes":[]}', 'erreur' => '']; };
    vdo_passe_ia($pdo, $cfg, ['maintenant' => $T4 + 3 * 86400, 'demander' => $cp]); v('  → sans projet nouveau, la question n\'est plus posée', $app2 === 0, $app2);
    $fou = vdo_regrouper($pdo, ['bien' => $bien, 'lieux' => $LIEUX], ['maintenant' => $T4, 'demander' => $dbl('{"groupes":[{"t":"Tout","a":[' . implode(',', array_map(fn($a) => '"A' . substr($a['id'], 1) . '"', array_filter($L4, fn($a) => $a['id'][0] === 'a'))) . ']}]}')]);
    v('  → une réponse qui réunit presque tout est refusée ; une réponse illisible aussi', $fou['reunis'] === 0 && str_contains($fou['erreur'], 'peu crédible') && count(vdo_lire($pdo, $bien, $LIEUX, $cfg, $T4)['affaires']) === count($L4)
      && str_contains(vdo_regrouper($pdo, ['bien' => $bien, 'lieux' => $LIEUX], ['maintenant' => $T4, 'demander' => $dbl('Bonjour')])['erreur'], 'lisibles'), $fou);

    /* ── 6. Rien ne passe d'un bien à l'autre ── */
    $b2 = vdo_ouvrir($pdo, $cfg, ['Tamesloht', 'تامصلوحت'], ['SDAU'], 'Autre terrain', '', $T3); $code = (int)$pdo->query('SELECT MIN(id) FROM veille_affaires')->fetchColumn();
    v('le code d\'une affaire d\'un autre bien est refusé ; le dossier de l\'autre bien est vide', vdo_affaire($pdo, $b2, "A$code", $T3) === null && vdo_affaire($pdo, $bien, "A$code", $T3) === $code && !vdo_lire($pdo, $b2, ['Tamesloht'], $cfg, $T3)['affaires']);
    $x1 = vdo_affaire($pdo, $bien, 'Pont sur la voie ferrée, vers la rocade', $T3); $x2 = vdo_affaire($pdo, $bien, 'Station d\'épuration de la commune', $T3);
    v('  → un titre presque identique rejoint l\'affaire, un titre différent en ouvre une', $x1 === (int)substr($P['id'], 1) && $x2 !== $x1 && $x2 > 0, [$x1, $x2, $P['id']]);
}

/* ── La réponse de l'IA, sous toutes ses formes ── */
$OSB = 'Ouahat Sidi Brahim';
v('titres : la commune en fin de titre est retirée, jamais au point d\'abîmer le titre', vdo_titre("Pont sur la voie ferrée, commune de $OSB", $OSB) === 'Pont sur la voie ferrée' && vdo_titre("Construction de deux pistes rurales à $OSB", $OSB) === 'Construction de deux pistes rurales'
  && vdo_titre("Tramway de Marrakech desservant $OSB", $OSB) === "Tramway de Marrakech desservant $OSB" && vdo_titre("École, $OSB", $OSB) === "École, $OSB" && vdo_titre('Pavage route Hay Al Madaris, Oulad Belaagid', $OSB) === 'Pavage route Hay Al Madaris, Oulad Belaagid');
$rep = '{"notes":[{"n":1,"p":3,"s":"En chantier","a":"A4","r":"Un « pont » de 2 travées"},{"n":2,"p":"1","s":"inconnu","a":"","r":""},{"n":9,"p":3}]}'; $w = vdo_lire_reponse($rep, 3);
v('la réponse de l\'IA : JSON simple ; stade hors liste vidé ; numéro inconnu ignoré', count($w) === 2 && $w[1] === ['p' => 3, 's' => 'en chantier', 'a' => 'A4', 'r' => 'Un « pont » de 2 travées'] && $w[2]['s'] === '' && $w[2]['p'] === 1, $w);
$formes = [json_encode(['html' => '<p>Voici :</p><pre>' . htmlspecialchars($rep) . '</pre>']), json_encode(['output' => "```json\n$rep\n```"]), str_replace('"', '”', '[{"n":1,"p":3,"s":"","a":"","r":"x"}]'), '{"n":1,"p":7,"r":"a",}'];
v('  → enveloppée par n8n, en HTML, en bloc ```json, avec des guillemets typographiques, une virgule de trop, une note folle', !array_filter($formes, fn($f) => (vdo_lire_reponse($f, 3)[1]['p'] ?? 0) !== 3), array_map(fn($f) => vdo_lire_reponse($f, 3), $formes));
v('  → du texte sans notes, une erreur de l\'agent : rien, jamais une note inventée', vdo_lire_reponse('Bonjour', 3) === [] && vdo_lire_reponse('{"html":"","erreur":"quota"}', 3) === [] && vdo_lire_reponse('', 3) === []);

$env = getenv('FM_TEST_PG_DSN');
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
scenario($pdo, 'SQLite');
if ($env) scenario(new PDO($env, getenv('FM_TEST_PG_USER') ?: null, getenv('FM_TEST_PG_PASS') ?: null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]), 'PostgreSQL');
else echo "\n  (PostgreSQL : non joué — FM_TEST_PG_DSN absent)\n";

echo '  ' . str_repeat('─', 96) . "\n" . ($ko === 0 ? "  ✅ TOUT PASSE — $n contrôles\n" : "  ❌ $ko contrôle(s) en échec sur $n\n");
exit($ko === 0 ? 0 : 1);
