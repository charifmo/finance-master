<?php
/**
 * Santé Master v1.32 — LE MINI-PONT ANDROID (remplace HC Webhook).
 *
 * Une petite appli Android (android-pont/) demande à Health Connect les TOTAUX PAR JOUR déjà dédoublonnés par Android
 * (aggregate() : pas, distance, calories, fréquence cardiaque…, sommeil et pesées lus séance par séance) et les envoie ici,
 * pour les 30 derniers jours, à chaque synchro. Un jour reçu REMPLACE le jour : plus de morceaux à recoller, plus de
 * dédoublonnage maison (la cause du « 1 000 pas affichés pour 10 000 comptés »).
 *
 * Format (fm_pont_1) :
 *   { "format": "fm_pont_1", "version": "1.0", "appareil": "SM-S926B", "fuseau": "Africa/Casablanca",
 *     "jours": [ { "date": "2026-11-28", "pas": 10432, "distance_m": 7810, "kcal_actives": 412, "kcal_totales": 2380,
 *                  "fc_moy": 78, "fc_min": 52, "fc_max": 141, "fc_repos": 58, "exercice_min": 45, "sommeil_min": 412,
 *                  "poids_kg": 96.8, "vfc_ms": 41, "spo2": 96 }, … ] }
 * Champ absent ou null = rien reçu ce jour-là (la valeur stockée n'est pas touchée).
 */
require_once __DIR__ . '/sante_lib.php';
require_once __DIR__ . '/sante_integrity.php';   // sante_date_ok

const SANTE_PONT_FORMAT = 'fm_pont_1';
//  nom dans l'envoi => [champ du moteur (sync_samsung_health), diviseur, décimales]
const SANTE_PONT_CHAMPS = [
    'pas' => ['pas', 1, 0], 'distance_m' => ['distance_km', 1000, 2], 'kcal_actives' => ['kcal_actives', 1, 0], 'kcal_totales' => ['kcal_totales', 1, 0],
    'fc_moy' => ['fc_moy', 1, 0], 'fc_min' => ['fc_min', 1, 0], 'fc_max' => ['fc_max', 1, 0], 'fc_repos' => ['fc_repos', 1, 0], 'fc_repos_est' => ['fc_repos_est', 1, 0],
    'exercice_min' => ['exercice_min', 1, 0], 'sommeil_min' => ['sommeil_min', 1, 0], 'poids_kg' => ['poids', 1, 1], 'vfc_ms' => ['vfc_ms', 1, 0], 'spo2' => ['spo2', 1, 1],
    //  v1.33 — phases du sommeil, heures de coucher / réveil (minutes depuis minuit), ce qui a été mangé (totaux du jour)
    'sommeil_profond_min' => ['sommeil_profond_min', 1, 0], 'sommeil_leger_min' => ['sommeil_leger_min', 1, 0], 'sommeil_rem_min' => ['sommeil_rem_min', 1, 0],
    'sommeil_eveil_min' => ['sommeil_eveil_min', 1, 0], 'coucher_min' => ['coucher_min', 1, 0], 'reveil_min' => ['reveil_min', 1, 0],
    //  v1.44 — pont 2.0 : VO2 max, composition, métabolisme de base, tension, glycémie, eau bue, respiration, température, étages
    'vo2max' => ['vo2max', 1, 1], 'graisse_pct' => ['graisse_pct', 1, 1], 'masse_maigre_kg' => ['masse_maigre', 1, 1], 'masse_osseuse_kg' => ['masse_osseuse', 1, 1],
    'eau_corporelle_kg' => ['eau_corporelle', 1, 1], 'kcal_repos' => ['kcal_repos', 1, 0], 'tension_sys' => ['tension_sys', 1, 0], 'tension_dia' => ['tension_dia', 1, 0],
    'glycemie' => ['glycemie', 1, 0], 'hydratation_ml' => ['hydratation_ml', 1, 0], 'freq_resp' => ['freq_resp', 1, 1], 'temperature' => ['temperature', 1, 1], 'etages' => ['etages', 1, 0],
    'kcal_mangees' => ['kcal_mangees', 1, 0], 'prot_g' => ['prot_g', 1, 1], 'glu_g' => ['glu_g', 1, 1], 'lip_g' => ['lip_g', 1, 1], 'fib_g' => ['fib_g', 1, 1], 'sucre_g' => ['sucre_g', 1, 1],
];
//  v1.33 — tout l'historique de Health Connect (des années) : un jour de plus de 20 ans est refusé
const SANTE_PONT_JOURS_MAX = 7400;

function sante_pont_est($p): bool { return is_array($p) && ($p['format'] ?? '') === SANTE_PONT_FORMAT && is_array($p['jours'] ?? null); }

/**
 * L'envoi du pont → les appels du moteur, jour par jour. Une valeur hors bornes est écartée (le reste du jour passe) ;
 * un jour invalide (date illisible, dans le futur, plus de 20 ans) est écarté. → ['calls', 'ignores', 'dates']
 */
function sante_pont_calls(array $p, ?int $maintenant = null): array {
    $now = $maintenant ?? time();
    $demain = gmdate('Y-m-d', $now + 86400 + 14 * 3600);              // fuseaux en avance : jusqu'au lendemain
    $limite = gmdate('Y-m-d', $now - SANTE_PONT_JOURS_MAX * 86400);
    $calls = []; $ignores = 0; $vus = [];
    foreach (array_slice((array)$p['jours'], 0, 400) as $j) {
        if (!is_array($j)) { $ignores++; continue; }
        $d = substr((string)($j['date'] ?? ''), 0, 10);
        if (!sante_date_ok($d) || $d > $demain || $d < $limite || isset($vus[$d])) { $ignores++; continue; }
        $vus[$d] = true;
        $args = ['date' => $d];
        foreach (SANTE_PONT_CHAMPS as $nom => [$champ, $div, $dec]) {
            if (!array_key_exists($nom, $j) || $j[$nom] === null || $j[$nom] === '' || !is_numeric($j[$nom])) continue;
            $v = round((float)$j[$nom] / $div, $dec);
            [$lo, $hi] = SANTE_BORNES_SAMSUNG[$champ] ?? [null, null];
            if ($lo !== null && ($v < $lo || $v > $hi)) { $ignores++; continue; }
            //  0 pas / 0 minute de sommeil : une journée sans montre ni téléphone n'est pas une donnée (rien d'écrit)
            if ($v <= 0 && in_array($champ, ['pas', 'sommeil_min', 'distance_km', 'exercice_min', 'kcal_mangees'], true)) continue;
            $args[$champ] = $dec ? $v : (int)$v;
        }
        //  v1.33 — ce qui a été mangé ce jour-là (la liste remplace celle du jour)
        if (is_array($j['repas_hc'] ?? null)) $args['repas_hc'] = sante_norm_repas_hc($j['repas_hc']);
        if (count($args) > 1) $calls[] = ['function' => 'sync_samsung_health', 'args' => $args + ['_sans_pas_activite' => true]];
    }
    usort($calls, fn($a, $b) => strcmp($a['args']['date'], $b['args']['date']));
    //  v1.44 — la taille (Health Connect) va au profil
    if (isset($p['taille_cm']) && is_numeric($p['taille_cm']) && $p['taille_cm'] >= 100 && $p['taille_cm'] <= 250) $calls[] = ['function' => 'sync_samsung_health', 'args' => ['date' => gmdate('Y-m-d', $now), 'taille_cm' => round((float)$p['taille_cm'], 1)]];
    return ['calls' => $calls, 'ignores' => $ignores, 'dates' => array_map(fn($c) => $c['args']['date'], $calls)];
}

/**
 * La case « pas » de la saisie (activité) suivait le plus grand total jamais reçu : un ancien total gonflé y restait.
 * Avec le pont, si la case contient la valeur que la synchro y avait mise (= l'ancien total), elle prend le nouveau total ;
 * une saisie à la main (différente) n'est jamais écrasée.
 */
function sante_pont_activite(array &$etat, string $date, ?float $ancienSamsung, ?float $ancienneActivite): void {
    $nouveau = $etat['journal'][$date]['samsung']['pas'] ?? null;
    if ($nouveau === null) return;
    if ($ancienneActivite === null || $ancienneActivite == 0 || ($ancienSamsung !== null && abs($ancienneActivite - $ancienSamsung) < 0.5))
        $etat['journal'][$date]['activite']['pas'] = (float)$nouveau;
}

/** Le pont a-t-il envoyé récemment ? Alors les envois de HC Webhook sont ignorés (deux sources pour un même jour se battraient). */
function sante_pont_actif(array $etat, ?int $maintenant = null, int $heures = 48): bool {
    $d = (string)($etat['sync_pont']['derniere'] ?? '');
    $t = $d !== '' ? strtotime($d) : false;
    return $t !== false && ($maintenant ?? time()) - $t < $heures * 3600;
}

/* ── v1.33 — LES DEMANDES DU PC AU TÉLÉPHONE ───────────────────────────────────────────────────────────────────────────
 * Une page web ne peut pas réveiller un téléphone. Le pont vérifie toutes les 15 min (le minimum d'Android pour une tâche
 * de fond) ce que l'appli Santé lui demande : « synchronise maintenant », « récupère tout l'historique », et l'intervalle
 * de synchro choisi. Rangé à côté des données (sante_pont_commande.json, ignoré par git).
 */
const SANTE_PONT_INTERVALLES = [15, 30, 60, 120, 240, 360, 720, 1440];
function sante_pont_commande_fichier(): string { return dirname(sante_fichier()) . '/sante_pont_commande.json'; }
function sante_pont_commande_lire(): array {
    $c = json_decode((string)@file_get_contents(sante_pont_commande_fichier()), true);
    $c = is_array($c) ? $c : [];
    $iso = fn($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $v) ? $v : null;
    $i = (int)($c['intervalle_min'] ?? 60);
    return ['demande' => $iso($c['demande'] ?? null), 'historique' => $iso($c['historique'] ?? null),
            'intervalle_min' => in_array($i, SANTE_PONT_INTERVALLES, true) ? $i : 60];
}
/** action : synchroniser | historique | intervalle (+ minutes). → [ok, état ou message d'erreur] */
function sante_pont_commande_appliquer(string $action, $minutes = null, ?int $maintenant = null): array {
    $c = sante_pont_commande_lire();
    $quand = gmdate('Y-m-d\TH:i:s\Z', $maintenant ?? time());
    if ($action === 'synchroniser') $c['demande'] = $quand;
    elseif ($action === 'historique') $c['historique'] = $quand;
    elseif ($action === 'intervalle') {
        $m = (int)$minutes;
        if (!in_array($m, SANTE_PONT_INTERVALLES, true)) return [false, 'intervalle : ' . implode(', ', SANTE_PONT_INTERVALLES) . ' minutes'];
        $c['intervalle_min'] = $m;
    } else return [false, 'action : synchroniser | historique | intervalle'];
    $f = sante_pont_commande_fichier();
    if (@file_put_contents($f . '.tmp', json_encode($c, JSON_PRETTY_PRINT)) === false || !@rename($f . '.tmp', $f)) return [false, "impossible d'écrire " . basename($f)];
    return [true, $c];
}

/* ── v1.36 — LES SÉANCES (marche, course, vélo…) envoyées par le pont ────────────────────────────────────────────────────
 * Même forme que celles de l'export Samsung (.zip) : la même liste, le même affichage. Les zones de FC sont calculées
 * depuis la courbe (FC max = 220 − âge du profil). Une séance déjà là (même jour, début à 2 min près, durée à 2 min près,
 * par ex. lue dans le .zip) est COMPLÉTÉE, pas doublée ; une séance du pont renvoyée remplace la précédente.
 */
function sante_pont_seances(array &$etat, array $liste): int {
    $fmax = null; $age = null;
    if (!empty($etat['profil']['naissance']) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', (string)$etat['profil']['naissance'], $m)) {
        $age = (int)gmdate('Y') - (int)$m[1] - ((gmdate('md') < $m[2] . $m[3]) ? 1 : 0);
        if ($age >= 10 && $age <= 100) $fmax = 220 - $age;
    }
    $kg = null; foreach ((array)($etat['poids'] ?? []) as $p) if (is_array($p) && isset($p['kg'])) $kg = (float)$p['kg'];
    $taille = isset($etat['profil']['taille_cm']) && is_numeric($etat['profil']['taille_cm']) ? (float)$etat['profil']['taille_cm'] : null;
    $se = []; foreach ((array)($etat['seances'] ?? []) as $x) if (is_array($x) && isset($x['id'])) { if (($x['source'] ?? '') === 'pont') sante_seance_vraisemblance($x, $kg, $taille, ['age' => $age ?? null, 'sexe' => $etat['profil']['sexe'] ?? 'H', 'jour' => $etat['journal'][$x['date']]['samsung'] ?? []]); $se[$x['id']] = $x; }
    $min = fn($s) => !empty($s['heure']) ? intdiv((int)strtotime($s['date'] . ' ' . $s['heure'] . ':00 UTC'), 60) : null;
    $n = 0;
    foreach (array_slice($liste, 0, 300) as $x) {
        $x = sante_parcours_ranger((array)$x);
        $s = sante_norm_seance(['source' => 'pont'] + $x);
        if (!$s) continue;
        if (!empty($s['distance_m']) && empty($s['vitesse_kmh'])) $s['vitesse_kmh'] = round($s['distance_m'] / $s['duree_s'] * 3.6, 1);
        //  v1.37 — ce qui manque se déduit des courbes (jamais inventé : seulement si la courbe existe)
        if (!empty($s['fc_courbe'])) {
            $s['fc_moy'] = $s['fc_moy'] ?? (int)round(array_sum($s['fc_courbe']) / count($s['fc_courbe']));
            $s['fc_min'] = $s['fc_min'] ?? min($s['fc_courbe']); $s['fc_max'] = $s['fc_max'] ?? max($s['fc_courbe']);
        }
        if (!empty($s['vitesse_courbe']) && empty($s['vitesse_max_kmh'])) $s['vitesse_max_kmh'] = max($s['vitesse_courbe']);
        //  v1.43 — les tours d'environ 1 km deviennent le tableau « temps par km » (FC du tour d'après la courbe)
        if (empty($s['par_km']) && !empty($s['tours'])) {
            $k = [];
            foreach ($s['tours'] as [$m, $d, $t0]) {
                if ($m < 100 || $m > 1000) continue;
                $fc = null;
                if (!empty($s['fc_courbe'])) { $pas = $s['fc_pas_s'] ?? 60; $l = array_slice($s['fc_courbe'], intdiv($t0, $pas), max(1, intdiv($d, $pas))); if ($l) $fc = (int)round(array_sum($l) / count($l)); }
                $k[] = ['km' => round($m / 1000, 3), 'duree_s' => $d, 'fc' => $fc];
            }
            if ($k) $s['par_km'] = $k;
        }
        sante_seance_vraisemblance($s, $kg, $taille, ['age' => $age ?? null, 'sexe' => $etat['profil']['sexe'] ?? 'H', 'jour' => $etat['journal'][$s['date']]['samsung'] ?? []]);
        if ($fmax && !empty($s['fc_courbe'])) {
            $z = [0, 0, 0, 0, 0];
            foreach ($s['fc_courbe'] as $b) { $p = $b / $fmax; $z[$p < 0.6 ? 0 : ($p < 0.7 ? 1 : ($p < 0.8 ? 2 : ($p < 0.9 ? 3 : 4)))] += $s['fc_pas_s']; }
            $s['zones_s'] = $z; $s['fc_max_ref'] = $fmax;
        }
        $double = null;
        foreach ($se as $id => $y) if ($id !== $s['id'] && ($y['source'] ?? '') !== 'pont' && $y['date'] === $s['date'] && $min($y) !== null && $min($s) !== null
            && abs($min($y) - $min($s)) <= 2 && abs($y['duree_s'] - $s['duree_s']) <= 120) { $double = $id; break; }
        if ($double !== null) {
            $base = $se[$double];
            //  la séance du .zip garde SES vraies valeurs : jamais les estimations du pont (calories / pas « estimés »)
            $estim = ['kcal_estime', 'kcal_recu', 'kcal_methode', 'pas_estime', 'pas_recu'];
            foreach ($s as $k => $v) {
                if (in_array($k, $estim, true) || ($k === 'kcal' && !empty($s['kcal_estime'])) || ($k === 'pas' && !empty($s['pas_estime']))) continue;
                if (!isset($base[$k]) || in_array($k, ['fc_courbe', 'fc_pas_s', 'vitesse_courbe'], true)) $base[$k] = $v;
            }
            $base['id'] = $double; $se[$double] = $base;
        } else $se[$s['id']] = $s;
        $n++;
    }
    $etat['seances'] = array_values($se);
    return $n;
}

/**
 * v1.39-1.40 — VRAISEMBLANCE d'une séance de marche ou de course.
 * AUDIT (v1.40) : Samsung Health n'écrit dans Health Connect les pas et les calories actives qu'en GROS BLOCS (la journée) ;
 * pour une séance, Health Connect renvoie alors la PART DE LA JOURNÉE au prorata du temps (« 211 pas, 33 kcal » pour
 * 52 min = 5 800 pas × 52 / 1440). Une valeur reçue égale à ce prorata (à 15 % près, total du jour connu), ou sous 40 % de
 * l'attendu, est remplacée par une estimation, marquée « estimé », la valeur reçue gardée à côté :
 *  - calories : formule de Keytel d'après la FC moyenne de la séance, l'âge, le poids et le sexe (méthode « fc », proche
 *    de Samsung Health) ; sans FC : équation de l'ACSM d'après la vitesse (méthode « vitesse ») ;
 *  - pas : distance ÷ foulée (taille × 0,415 en marche, × 0,65 en course).
 * Rien n'est estimé sans distance et durée, ni sans poids (calories) ou taille (pas).
 */
function sante_seance_vraisemblance(array &$s, ?float $kg, ?float $taille, array $ctx = []): void {
    $d = (float)($s['distance_m'] ?? 0); $t = (float)($s['duree_s'] ?? 0);
    if ($d <= 0 || $t < 60) return;
    $v = $d / $t * 60;                                                            // m/min
    if ($v < 25 || $v > 600) return;                                              // < 1,5 km/h ou > 36 km/h : pas une marche ni une course
    $course = $v > 134 || preg_match('/course|run|jog/i', (string)($s['nom'] ?? ''));    // > 8 km/h
    $jour = (array)($ctx['jour'] ?? []);
    $prorata = function ($recu, $totalJour) use ($t): bool {
        if ($recu === null || !is_numeric($totalJour) || (float)$totalJour <= 0) return false;
        $p = (float)$totalJour * $t / 86400;
        return abs((float)$recu - $p) <= max(3, 0.15 * $p);
    };
    //  v1.42 — une valeur LUE POUR LA SÉANCE (Pont 1.6+ : enregistrements contenus dans la séance) est une vraie mesure : jamais remplacée
    $kcalSeance = !empty($s['kcal_type']) && isset($s['kcal']) && empty($s['kcal_estime']);
    $pasSeance = !empty($s['pas_seance']) && isset($s['pas']) && empty($s['pas_estime']);
    if ($kg && $kg > 30 && $kg < 300 && !$kcalSeance) {
        $recu = array_key_exists('kcal_recu', $s) ? (float)$s['kcal_recu'] : (isset($s['kcal']) && empty($s['kcal_estime']) ? (float)$s['kcal'] : null);
        $age = $ctx['age'] ?? null; $fc = isset($s['fc_moy']) ? (float)$s['fc_moy'] : null; $femme = ($ctx['sexe'] ?? 'H') === 'F';
        if ($fc && $age) { $kmin = $femme ? (-20.4022 + 0.4472 * $fc - 0.1263 * $kg + 0.074 * $age) / 4.184 : (-55.0969 + 0.6309 * $fc + 0.1988 * $kg + 0.2017 * $age) / 4.184; $methode = 'fc'; }
        else { $kmin = (3.5 + ($course ? 0.2 : 0.1) * $v) * $kg / 1000 * 5; $methode = 'vitesse'; }
        $attendu = max(0, $kmin) * $t / 60;
        if ($attendu > 0 && ($recu === null || !empty($s['kcal_estime']) || $recu < 0.4 * $attendu || $prorata($recu, $jour['kcal_actives'] ?? null))) {
            if ($recu !== null) $s['kcal_recu'] = (int)round($recu);
            $s['kcal'] = (int)round($attendu); $s['kcal_estime'] = true; $s['kcal_methode'] = $methode;
        }
    }
    if (!$pasSeance && $taille && $taille > 100 && $taille < 250 && (isset($s['pas']) || isset($s['pas_recu']) || !empty($s['detail_grossier']))) {
        $recu = array_key_exists('pas_recu', $s) ? (float)$s['pas_recu'] : (isset($s['pas']) ? (float)$s['pas'] : null);
        $attendu = $d / ($taille / 100 * ($course ? 0.65 : 0.415));
        if ($recu === null || !empty($s['pas_estime']) || $recu < 0.4 * $attendu || $prorata($recu, $jour['pas'] ?? null)) { if ($recu !== null) $s['pas_recu'] = (int)round($recu); $s['pas'] = (int)round($attendu); $s['pas_estime'] = true; }
    }
}

/* ── v1.43 — LE PARCOURS GPS d'une séance : rangé à part (sante_parcours/<id>.json, à côté des données), pour que le fichier
 * principal reste léger ; la séance garde parcours_n et l'altitude (min, max, dénivelé positif et négatif). ─────────────── */
function sante_parcours_dossier(): string { return dirname(sante_fichier()) . '/sante_parcours'; }
function sante_parcours_fichier(string $id): ?string { return preg_match('/^[A-Za-z0-9_.:-]{1,64}$/', $id) ? sante_parcours_dossier() . '/' . str_replace(':', '_', $id) . '.json' : null; }
/** Retire le parcours de la séance reçue, le range dans son fichier, et calcule l'altitude. → la séance sans parcours. */
function sante_parcours_ranger(array $x): array {
    $brut = $x['parcours'] ?? null; unset($x['parcours']);
    if (!is_array($brut) || count($brut) < 2 || !is_string($x['id'] ?? null) || !($f = sante_parcours_fichier($x['id']))) return $x;
    $pts = []; $alts = [];
    foreach (array_slice($brut, 0, 600) as $p) {
        if (!is_array($p) || !is_numeric($p[0] ?? null) || !is_numeric($p[1] ?? null)) continue;
        $la = (float)$p[0]; $lo = (float)$p[1];
        if ($la < -90 || $la > 90 || $lo < -180 || $lo > 180) continue;
        $al = isset($p[2]) && is_numeric($p[2]) && $p[2] > -500 && $p[2] < 9000 ? round((float)$p[2], 1) : null;
        $pts[] = [round($la, 5), round($lo, 5), $al, (int)($p[3] ?? 0)];
        if ($al !== null) $alts[] = $al;
    }
    if (count($pts) < 2) return $x;
    if (!is_dir(sante_parcours_dossier())) @mkdir(sante_parcours_dossier(), 0775, true);
    @file_put_contents($f, json_encode($pts));
    $x['parcours_n'] = count($pts); $x['parcours_id'] = $x['id'];     // le fichier garde l'id d'origine (la séance peut fusionner avec celle du .zip)
    if (count($alts) >= 2) {
        $x['alt_min'] = min($alts); $x['alt_max'] = max($alts);
        //  dénivelés : sur l'altitude lissée (moyenne glissante de 5 points), pour ne pas compter le bruit du GPS
        $l = []; $n = count($alts); for ($i = 0; $i < $n; $i++) { $a = array_slice($alts, max(0, $i - 2), 5); $l[] = array_sum($a) / count($a); }
        $up = 0; $down = 0; for ($i = 1; $i < $n; $i++) { $d = $l[$i] - $l[$i - 1]; if ($d > 0) $up += $d; else $down -= $d; }
        if (!isset($x['denivele_m'])) $x['denivele_m'] = round($up);
        $x['denivele_neg'] = round($down);
    }
    return $x;
}
