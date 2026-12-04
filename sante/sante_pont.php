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
    $se = []; foreach ((array)($etat['seances'] ?? []) as $x) if (is_array($x) && isset($x['id'])) {
        if (($x['source'] ?? '') === 'pont') {
            //  v1.45 — une séance déjà reçue est remise d'aplomb (moyennes sur le temps d'entraînement, mesures du GPS rangé à part)
            if (empty($x['mesures_v']) && !empty($x['parcours_n']) && ($f = sante_parcours_fichier((string)($x['parcours_id'] ?? $x['id']))) && is_file($f)) {
                $g = sante_parcours_mesures((array)json_decode((string)file_get_contents($f), true), (int)$x['duree_s'], (int)($x['fc_pas_s'] ?? 60));
                $x = (sante_norm_seance($x + $g) ?? $x);
            }
            sante_seance_enrichir($x, $taille);
            sante_seance_zones($x, $etat, $fmax);   // v1.49.1 — les zones des séances déjà reçues aussi (comme Samsung Health)
            sante_seance_vraisemblance($x, $kg, $taille, ['age' => $age ?? null, 'sexe' => $etat['profil']['sexe'] ?? 'H', 'jour' => $etat['journal'][$x['date']]['samsung'] ?? []]);
        }
        $se[$x['id']] = $x;
    }
    $min = fn($s) => !empty($s['heure']) ? intdiv((int)strtotime($s['date'] . ' ' . $s['heure'] . ':00 UTC'), 60) : null;
    $n = 0;
    foreach (array_slice($liste, 0, 300) as $x) {
        $x = sante_parcours_ranger((array)$x);
        $s = sante_norm_seance(['source' => 'pont'] + $x);
        if (!$s) continue;
        if (isset($se[$s['id']]) && ($se[$s['id']]['source'] ?? '') === 'pont') sante_seance_garder($s, $se[$s['id']]);   // v1.46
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
        sante_seance_enrichir($s, $taille);   // v1.45
        sante_seance_vraisemblance($s, $kg, $taille, ['age' => $age ?? null, 'sexe' => $etat['profil']['sexe'] ?? 'H', 'jour' => $etat['journal'][$s['date']]['samsung'] ?? []]);
        sante_seance_zones($s, $etat, $fmax);   // v1.49
        $double = null;
        foreach ($se as $id => $y) if ($id !== $s['id'] && ($y['source'] ?? '') !== 'pont' && $y['date'] === $s['date'] && $min($y) !== null && $min($s) !== null
            && abs($min($y) - $min($s)) <= 2 && abs($y['duree_s'] - $s['duree_s']) <= 120) { $double = $id; break; }
        if ($double !== null) {
            $base = $se[$double];
            //  la séance du .zip garde SES vraies valeurs : jamais les estimations du pont (calories / pas « estimés »)
            $estim = ['kcal_estime', 'kcal_recu', 'kcal_methode', 'pas_estime', 'pas_recu',
                      //  v1.45 — les contrôles et corrections du pont portent sur SES valeurs, pas sur celles du .zip
                      'controles', 'vitesse_max_recu', 'cadence_moy', 'distance_src', 'duree_active_src', 'vitesse_max_src', 'mesures_v'];
            if (!empty($s['duree_active_src'])) $estim[] = 'duree_active_s';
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
    //  v1.45 — vitesse et dépense sur le TEMPS D'ENTRAÎNEMENT (sans les pauses) ; le prorata de la journée, lui, suit la durée totale
    $ta = !empty($s['duree_active_s']) && $s['duree_active_s'] >= 60 && $s['duree_active_s'] <= $t ? (float)$s['duree_active_s'] : $t;
    $v = $d / $ta * 60;                                                           // m/min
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
        $attendu = max(0, $kmin) * $ta / 60;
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
    //  v1.45 — distance, temps sans arrêts, vitesse, temps par km, altitude dans le temps, montée / descente
    return array_merge($x, sante_parcours_mesures($pts, (int)($x['duree_s'] ?? 0), (int)($x['fc_pas_s'] ?? 60)));
}

/* ── v1.45 — CE QUE LE PARCOURS GPS DIT DE LA SÉANCE ───────────────────────────────────────────────────────────────────────────
 * Audit « pas de KPI si je ne mets pas la montre ; des choses non cohérentes » : une séance enregistrée par le téléphone seul n'a
 * souvent ni courbe de vitesse, ni tours, ni temps actif dans Health Connect — mais elle a son parcours GPS (la carte de Samsung).
 * On en tire ce que Samsung Health affiche : distance, temps d'entraînement (sans les arrêts), vitesse minute par minute, vitesse
 * maximale (sur 60 s : pas un pic du GPS), temps par km, altitude dans le temps, distance en montée et en descente. ─────────── */
function sante_geo_m(float $la1, float $lo1, float $la2, float $lo2): float {
    $p1 = deg2rad($la1); $p2 = deg2rad($la2); $dp = $p2 - $p1; $dl = deg2rad($lo2 - $lo1);
    $a = sin($dp / 2) ** 2 + cos($p1) * cos($p2) * sin($dl / 2) ** 2;
    return 2 * 6371000 * asin(min(1.0, sqrt($a)));
}
/**
 * $pts : [[lat, lon, altitude|null, secondes depuis le début], …] ; $duree : durée totale (s) ; $pasS : pas de temps des courbes.
 * → distance_gps_m, mouvement_gps_s (arrêt = moins de 1,2 km/h sur une fenêtre d'une minute), vitesse_max_gps_kmh,
 *   montee_m / descente_m (distance parcourue en pente de plus de 2 %, altitude lissée, par tronçons de 100 m),
 *   alt_courbe et gps_vitesse_courbe (un point par $pasS secondes), gps_par_km [[km, temps actif, début, fin]].
 */
function sante_parcours_mesures(array $pts, int $duree, int $pasS): array {
    $pts = array_values(array_filter($pts, fn($p) => is_array($p) && is_numeric($p[0] ?? null) && is_numeric($p[1] ?? null) && is_numeric($p[3] ?? null)));
    usort($pts, fn($a, $b) => $a[3] <=> $b[3]);
    $n = count($pts);
    if ($n < 5 || $duree < 60) return [];
    $pasS = max(10, min(3600, $pasS));
    $t = array_map(fn($p) => (float)$p[3], $pts);
    //  la fenêtre d'une minute (plus large si les points sont espacés)
    $dts = []; for ($i = 1; $i < $n; $i++) $dts[] = $t[$i] - $t[$i - 1];
    sort($dts); $med = $dts[intdiv(count($dts), 2)] ?? 10;
    $demi = max(30.0, 2 * $med);
    $arret = array_fill(0, $n, false);
    for ($i = 0, $a = 0, $b = 0; $i < $n; $i++) {
        while ($t[$a] < $t[$i] - $demi) $a++;
        if ($b < $i) $b = $i;
        while ($b + 1 < $n && $t[$b + 1] <= $t[$i] + $demi) $b++;
        $fen = $t[$b] - $t[$a];
        if ($fen >= $demi * 1.3 && sante_geo_m($pts[$a][0], $pts[$a][1], $pts[$b][0], $pts[$b][1]) / $fen < 0.33) $arret[$i] = true;
    }
    $dist = 0.0; $pause = 0.0; $seg = [];
    for ($i = 1; $i < $n; $i++) {
        $dt = $t[$i] - $t[$i - 1]; if ($dt <= 0) continue;
        $d = sante_geo_m($pts[$i - 1][0], $pts[$i - 1][1], $pts[$i][0], $pts[$i][1]);
        $stop = ($arret[$i] && $arret[$i - 1]) || ($dt > 120 && $d / $dt < 0.33);
        if ($stop) $pause += $dt; else $dist += $d;
        $seg[] = ['d' => $stop ? 0.0 : $d, 'dt' => $dt, 't0' => $t[$i - 1], 't1' => $t[$i], 'stop' => $stop];
    }
    if ($dist < 50) return [];
    $o = ['distance_gps_m' => (int)round($dist), 'mouvement_gps_s' => (int)round(max(0, min($duree, $duree - $pause)))];
    //  vitesse max sur 60 s glissantes (un pic isolé du GPS ne compte pas)
    $cum = [0.0]; foreach ($seg as $k => $s) $cum[] = $cum[$k] + $s['d'];
    $vmax = 0.0;
    for ($i = 0, $j = 0, $m = count($seg); $i < $m; $i++) {
        if ($j < $i) $j = $i;
        while ($j < $m && $seg[$j]['t1'] - $seg[$i]['t0'] < 60) $j++;
        if ($j >= $m) break;
        $vmax = max($vmax, ($cum[$j + 1] - $cum[$i]) / ($seg[$j]['t1'] - $seg[$i]['t0']) * 3.6);
    }
    if ($vmax > 0) $o['vitesse_max_gps_kmh'] = round($vmax, 1);
    //  vitesse et altitude dans le temps, un point par $pasS secondes
    $nb = (int)ceil($duree / $pasS);
    if ($nb >= 2 && $nb <= 400) {
        //  distance ÷ temps COUVERT dans chaque tranche (pas ÷ $pasS : des points toutes les 8 s donnent 7 ou 8 segments par minute,
        //  d'où une courbe en dents de scie) ; une tranche sans point reprend la précédente
        $v = array_fill(0, $nb, 0.0); $tt = array_fill(0, $nb, 0.0);
        foreach ($seg as $s) {   // chaque segment réparti sur les tranches qu'il traverse, au prorata du temps (un long arrêt : 0 partout)
            for ($k = max(0, (int)floor($s['t0'] / $pasS)), $kf = min($nb - 1, (int)floor($s['t1'] / $pasS)); $k <= $kf; $k++) {
                $part = (min($s['t1'], ($k + 1) * $pasS) - max($s['t0'], $k * $pasS)) / $s['dt'];
                if ($part > 0) { $v[$k] += $s['d'] * $part; $tt[$k] += $s['dt'] * $part; }
            }
        }
        $courbe = []; $prec = 0.0;
        foreach ($v as $k => $x) { if ($tt[$k] > 0) $prec = round(min(120, $x / $tt[$k] * 3.6), 1); $courbe[] = $prec; }
        $o['gps_vitesse_courbe'] = $courbe;
        $somme = array_fill(0, $nb, 0.0); $cpt = array_fill(0, $nb, 0);
        foreach ($pts as $p) if (isset($p[2]) && is_numeric($p[2])) { $k = min($nb - 1, max(0, (int)floor($p[3] / $pasS))); $somme[$k] += (float)$p[2]; $cpt[$k]++; }
        if (array_sum($cpt) >= 2) {
            $alt = []; $prec = null;
            foreach ($somme as $k => $x) { if ($cpt[$k]) $prec = round($x / $cpt[$k], 1); $alt[] = $prec; }
            $prem = null; foreach ($alt as $x) if ($x !== null) { $prem = $x; break; }
            $o['alt_courbe'] = array_map(fn($x) => $x ?? $prem, $alt);
        }
    }
    //  montée / descente : altitude lissée (5 points), pente par tronçons de 100 m parcourus
    $alts = []; foreach ($pts as $i => $p) if (isset($p[2]) && is_numeric($p[2])) $alts[$i] = (float)$p[2];
    if (count($alts) >= 5) {
        $cd = [0.0]; for ($i = 1; $i < $n; $i++) $cd[$i] = $cd[$i - 1] + sante_geo_m($pts[$i - 1][0], $pts[$i - 1][1], $pts[$i][0], $pts[$i][1]);
        $cles = array_keys($alts); $lis = [];
        foreach ($cles as $k => $i) { $f = array_slice($cles, max(0, $k - 2), 5); $lis[$i] = array_sum(array_map(fn($x) => $alts[$x], $f)) / count($f); }
        $up = 0.0; $down = 0.0;
        for ($k = 0, $c = count($cles); $k < $c - 1; ) {
            $j = $k + 1; while ($j < $c - 1 && $cd[$cles[$j]] - $cd[$cles[$k]] < 100) $j++;
            $dd = $cd[$cles[$j]] - $cd[$cles[$k]];
            if ($dd >= 20) { $g = ($lis[$cles[$j]] - $lis[$cles[$k]]) / $dd; if ($g > 0.02) $up += $dd; elseif ($g < -0.02) $down += $dd; }
            $k = $j;
        }
        $o['montee_m'] = (int)round($up); $o['descente_m'] = (int)round($down);
    }
    //  temps par km : le temps ACTIF (sans les arrêts) de chaque kilomètre, et ses bornes (pour la FC du km)
    $km = []; $acc = 0.0; $act = 0.0; $tDeb = $t[0];
    foreach ($seg as $s) {
        $reste = $s['d']; $tCour = $s['t0']; $dtSeg = $s['dt'];
        while (!$s['stop'] && $acc + $reste >= 1000 && count($km) < 199) {
            $f = (1000 - $acc) / max(1e-9, $s['d']);
            $tCroise = $tCour + $f * $dtSeg;
            $km[] = [1.0, (int)round($act + ($tCroise - $tCour)), (int)round($tDeb), (int)round($tCroise)];
            $reste -= 1000 - $acc; $acc = 0.0; $act = 0.0; $dtSeg -= $tCroise - $tCour; $tCour = $tCroise; $tDeb = $tCroise;
            $s['d'] = $reste;
        }
        $acc += $reste; if (!$s['stop']) $act += $dtSeg;
    }
    if ($acc >= 50 && $act > 0) $km[] = [round($acc / 1000, 3), (int)round($act), (int)round($tDeb), (int)round($t[$n - 1])];
    if ($km) $o['gps_par_km'] = $km;
    return $o;
}

/**
 * v1.45 — UNE SÉANCE COHÉRENTE, comme Samsung Health : les moyennes se calculent sur le TEMPS D'ENTRAÎNEMENT (sans les pauses),
 * pas sur la durée totale ; ce qui manque se tire du GPS (dit « d'après le GPS ») ; une valeur invraisemblable est signalée ou
 * remplacée, jamais en silence (« controles » : ce que l'appli a vérifié ou corrigé, affiché sous la séance).
 */
/**
 * v1.46 — AUDIT « la séance au téléphone arrive vide » : une séance renvoyée par le pont REMPLAÇAIT la précédente ; une lecture
 * refusée par Health Connect (quota de lectures) effaçait donc des mesures déjà reçues. Désormais : le parcours rangé à part est
 * toujours gardé ; et sur une lecture PARTIELLE (le pont le dit), les vraies mesures déjà reçues sont gardées — jamais une
 * estimation ni une valeur tirée du GPS (elles sont recalculées).
 */
function sante_seance_garder(array &$s, array $a): void {
    if (empty($s['parcours_n']) && !empty($a['parcours_n'])) {
        foreach (['parcours_n', 'parcours_id', 'alt_min', 'alt_max', 'denivele_neg', 'distance_gps_m', 'mouvement_gps_s', 'vitesse_max_gps_kmh',
                  'gps_vitesse_courbe', 'alt_courbe', 'montee_m', 'descente_m', 'gps_par_km'] as $k) if (isset($a[$k]) && !isset($s[$k])) $s[$k] = $a[$k];
        unset($s['parcours_consentement']);
    }
    if (empty($s['lecture_partielle'])) return;
    foreach (['fc_moy', 'fc_min', 'fc_max', 'denivele_m', 'tours', 'pas_courbe', 'appareil', 'appareil_modele', 'vo2max'] as $k) if (isset($a[$k]) && !isset($s[$k])) $s[$k] = $a[$k];
    if (empty($s['fc_courbe']) && !empty($a['fc_courbe'])) { $s['fc_courbe'] = $a['fc_courbe']; if (isset($a['fc_pas_s'])) $s['fc_pas_s'] = $a['fc_pas_s']; }
    if (!isset($s['distance_m']) && isset($a['distance_m']) && empty($a['distance_src'])) $s['distance_m'] = $a['distance_m'];
    if (!isset($s['pas']) && isset($a['pas']) && empty($a['pas_estime'])) { $s['pas'] = $a['pas']; if (!empty($a['pas_seance'])) $s['pas_seance'] = true; }
    if (!isset($s['kcal']) && isset($a['kcal']) && empty($a['kcal_estime'])) { $s['kcal'] = $a['kcal']; if (!empty($a['kcal_type'])) $s['kcal_type'] = $a['kcal_type']; }
    if (!isset($s['duree_active_s']) && isset($a['duree_active_s']) && empty($a['duree_active_src'])) $s['duree_active_s'] = $a['duree_active_s'];
    if (empty($s['vitesse_courbe']) && !empty($a['vitesse_courbe']) && ($a['vitesse_courbe_src'] ?? '') !== 'gps') $s['vitesse_courbe'] = $a['vitesse_courbe'];
    if (!isset($s['vitesse_max_kmh']) && isset($a['vitesse_max_kmh']) && ($a['vitesse_max_src'] ?? '') !== 'gps') $s['vitesse_max_kmh'] = $a['vitesse_max_recu'] ?? $a['vitesse_max_kmh'];
}

/**
 * v1.49 — AUDIT « 97 % en récupération ici, contrôle du poids chez Samsung » : Samsung Health calcule ses zones sur la FC DE RÉSERVE
 * (Karvonen : repos + 30 / 40 / 60 / 90 % de max − repos ; repos 58, max 176 → 93 / 105 / 128 / 164 bpm, ses bornes). La FC au repos :
 * la médiane des 30 jours avant la séance — la mesurée, sinon (v1.49.1) celle ESTIMÉE par le Pont (Samsung n'écrit pas la FC au repos
 * dans Health Connect). Inconnue → % de la FC max. Les minutes à l'arrêt (vitesse nulle, courbes de même longueur) ne comptent pas.
 */
function sante_seance_zones(array &$s, array $etat, ?int $fmax): void {
    if (!$fmax || empty($s['fc_courbe']) || empty($s['date'])) return;
    $rep = []; $est = []; $d0 = gmdate('Y-m-d', strtotime($s['date'] . ' -30 days UTC'));
    foreach ((array)($etat['journal'] ?? []) as $dj => $jj) if (is_string($dj) && $dj >= $d0 && $dj <= $s['date'] && is_array($jj)) {
        if (is_numeric($jj['samsung']['fc_repos'] ?? null)) $rep[] = (float)$jj['samsung']['fc_repos'];
        if (is_numeric($jj['samsung']['fc_repos_est'] ?? null)) $est[] = (float)$jj['samsung']['fc_repos_est'];
    }
    $l = $rep ?: $est; sort($l); $repos = $l ? (int)round($l[intdiv(count($l), 2)]) : null;
    if ($repos !== null && ($repos < 35 || $repos > 100 || $repos >= $fmax - 30)) $repos = null;
    $pas = max(1, (int)($s['fc_pas_s'] ?? 60));
    $vc = (!empty($s['vitesse_courbe']) && count($s['vitesse_courbe']) === count($s['fc_courbe']) && ($s['vitesse_courbe_src'] ?? '') !== 'gps') ? array_values($s['vitesse_courbe']) : null;
    $z = [0, 0, 0, 0, 0];
    foreach (array_values($s['fc_courbe']) as $i => $b) {
        if ($vc && $vc[$i] < 1.0) continue;
        if ($repos !== null) { $r = ($b - $repos) / ($fmax - $repos); $z[$r < 0.3 ? 0 : ($r < 0.4 ? 1 : ($r < 0.6 ? 2 : ($r < 0.9 ? 3 : 4)))] += $pas; }
        else { $p = $b / $fmax; $z[$p < 0.6 ? 0 : ($p < 0.7 ? 1 : ($p < 0.8 ? 2 : ($p < 0.9 ? 3 : 4)))] += $pas; }
    }
    if (array_sum($z) > 0) { $s['zones_s'] = $z; $s['fc_max_ref'] = $fmax; if ($repos !== null) $s['fc_repos_ref'] = $repos; else unset($s['fc_repos_ref']); }
}

function sante_seance_enrichir(array &$s, ?float $taille = null): void {
    $c = [];
    $tot = (int)($s['duree_s'] ?? 0); if ($tot < 60) return;
    $pont = ($s['source'] ?? '') === 'pont';
    $min = fn($x) => sprintf('%d min %02d', intdiv((int)$x, 60), (int)$x % 60);
    //  1. le temps d'entraînement : celui de Health Connect (pauses de la séance), sinon d'après le GPS (arrêts d'une minute)
    if (empty($s['duree_active_s']) && !empty($s['mouvement_gps_s']) && $tot - $s['mouvement_gps_s'] >= 60) { $s['duree_active_s'] = (int)$s['mouvement_gps_s']; $s['duree_active_src'] = 'gps'; }
    //  v1.49 — AUDIT « 45:44 chez Samsung, 1 h 06 ici » : ni pauses dans Health Connect, ni GPS → les minutes SANS MOUVEMENT de la courbe
    //  de vitesse (< 1 km/h ; Samsung n'écrit pas de vitesse pendant une pause), sinon de la courbe de pas (< 40 pas/min), sont retirées
    $pc = max(1, (int)($s['fc_pas_s'] ?? 60));
    //  v1.49.1 — le temps en mouvement compté par le Pont 2.3.3 à la seconde (mesures de vitesse brutes) ; sinon minute par minute
    if (empty($s['duree_active_s']) && !empty($s['mouvement_hc_s']) && $s['mouvement_hc_s'] >= 120 && $tot - $s['mouvement_hc_s'] >= 60) { $s['duree_active_s'] = (int)$s['mouvement_hc_s']; $s['duree_active_src'] = 'vitesse'; }
    if (empty($s['duree_active_s']) && !empty($s['vitesse_courbe']) && ($s['vitesse_courbe_src'] ?? '') !== 'gps') {
        $mv = min($tot, count(array_filter($s['vitesse_courbe'], fn($v) => $v >= 1.0)) * $pc);
        if ($mv >= 120 && $tot - $mv >= 120) { $s['duree_active_s'] = $mv; $s['duree_active_src'] = 'vitesse'; }
    }
    if (empty($s['duree_active_s']) && !empty($s['pas_courbe'])) {
        $mv = min($tot, count(array_filter($s['pas_courbe'], fn($v) => $v * 60 / $pc >= 40)) * $pc);
        if ($mv >= 120 && $tot - $mv >= 120) { $s['duree_active_s'] = $mv; $s['duree_active_src'] = 'pas'; }
    }
    if (in_array($s['duree_active_src'] ?? '', ['vitesse', 'pas'], true)) $c[] = ['code' => 'temps_mouvement', 'texte' => 'Temps d’entraînement d’après ' . ($s['duree_active_src'] === 'vitesse' ? 'la vitesse' : 'les pas')
        . ' : ' . $min($tot - $s['duree_active_s']) . ' sans mouvement retirées de la durée totale (Health Connect n’a pas les pauses de cette séance) — comme « Durée entraînement » de Samsung Health.'];
    if (($s['duree_active_src'] ?? '') === 'gps') $c[] = ['code' => 'temps_gps', 'texte' => 'Temps d’entraînement d’après le GPS : ' . $min($tot - $s['duree_active_s']) . ' d’arrêts retirées de la durée totale (Health Connect n’a pas les pauses de cette séance).'];
    $ta = (int)(!empty($s['duree_active_s']) && $s['duree_active_s'] <= $tot ? $s['duree_active_s'] : $tot);
    //  2. la distance : celle de Health Connect ; sinon celle du GPS ; un écart de plus de 20 % est dit
    if (empty($s['distance_m']) && !empty($s['distance_gps_m'])) { $s['distance_m'] = (int)$s['distance_gps_m']; $s['distance_src'] = 'gps'; }
    //  v1.46 — ni Samsung ni le GPS : la distance d'après les pas et la taille (marche 41,5 % de la taille par pas, course 65 %), dite estimée
    if (($s['distance_src'] ?? '') === 'pas') unset($s['distance_m'], $s['distance_src']);       // recalculée (la taille a pu changer)
    if (empty($s['distance_m']) && !empty($s['pas']) && empty($s['pas_estime']) && $taille && $taille > 100 && $taille < 250
        && preg_match('/marche|course|rando|walk|run|hik|jog|footing/i', (string)($s['nom'] ?? ''))) {
        $s['distance_m'] = (int)round($s['pas'] * $taille / 100 * (preg_match('/course|run|jog|footing/i', (string)$s['nom']) ? 0.65 : 0.415)); $s['distance_src'] = 'pas';
    }
    if (($s['distance_src'] ?? '') === 'pas') $c[] = ['code' => 'distance_pas', 'texte' => 'Distance estimée d’après vos pas et votre taille (≈ ' . number_format($s['distance_m'] / 1000, 2, ',', ' ') . ' km) : ni Samsung ni le parcours GPS ne l’ont transmise à Health Connect. Vitesse et rythme en découlent (estimés).'];
    if (($s['distance_src'] ?? '') === 'gps') $c[] = ['code' => 'distance_gps', 'texte' => 'Distance mesurée sur le parcours GPS (Samsung ne l’a pas écrite dans Health Connect).'];
    elseif (!empty($s['distance_m']) && !empty($s['distance_gps_m']) && abs($s['distance_m'] - $s['distance_gps_m']) > 0.2 * $s['distance_m'])
        $c[] = ['code' => 'distance_ecart', 'texte' => 'Distance de Samsung ' . number_format($s['distance_m'] / 1000, 2, ',', ' ') . ' km, du parcours GPS ' . number_format($s['distance_gps_m'] / 1000, 2, ',', ' ') . ' km : écart de ' . round(100 * abs($s['distance_m'] - $s['distance_gps_m']) / $s['distance_m']) . ' % (celle de Samsung est gardée).'];
    //  3. vitesse moyenne sur le temps d'entraînement (l'export Samsung la donne déjà ainsi : on n'y touche pas)
    if ($pont && !empty($s['distance_m'])) $s['vitesse_kmh'] = round($s['distance_m'] / $ta * 3.6, 1);
    //  4. la courbe de vitesse, la vitesse max : du GPS si Health Connect n'a rien ; un pic du GPS est remplacé (et dit)
    if (empty($s['vitesse_courbe']) && !empty($s['gps_vitesse_courbe'])) { $s['vitesse_courbe'] = $s['gps_vitesse_courbe']; $s['vitesse_courbe_src'] = 'gps'; }
    $ref = $s['vitesse_max_gps_kmh'] ?? (!empty($s['vitesse_courbe']) ? max($s['vitesse_courbe']) : null);
    if ($pont && !empty($s['vitesse_max_kmh']) && !empty($s['vitesse_kmh']) && $ref && !isset($s['vitesse_max_recu'])
        && $s['vitesse_max_kmh'] > max(2 * $s['vitesse_kmh'], $s['vitesse_kmh'] + 6) && $ref < $s['vitesse_max_kmh']) { $s['vitesse_max_recu'] = $s['vitesse_max_kmh']; $s['vitesse_max_kmh'] = round(max($ref, $s['vitesse_kmh']), 1); }
    elseif (empty($s['vitesse_max_kmh']) && $ref) { $s['vitesse_max_kmh'] = round(max($ref, $s['vitesse_kmh'] ?? 0), 1); $s['vitesse_max_src'] = 'gps'; }
    if (isset($s['vitesse_max_recu'])) $c[] = ['code' => 'vitesse_pic', 'texte' => 'Vitesse max reçue ' . number_format($s['vitesse_max_recu'], 1, ',', ' ') . ' km/h : un pic du GPS (plus du double de la moyenne) — remplacée par la meilleure minute, ' . number_format($s['vitesse_max_kmh'], 1, ',', ' ') . ' km/h.'];
    //  5. le temps par km : les tours de Samsung, sinon d'après le GPS (FC du km lue sur la courbe)
    if (empty($s['par_km']) && !empty($s['gps_par_km'])) {
        $k = [];
        foreach ($s['gps_par_km'] as [$km, $d, $t0, $t1]) {
            $fc = null;
            if (!empty($s['fc_courbe'])) { $p = $s['fc_pas_s'] ?? 60; $l = array_slice($s['fc_courbe'], intdiv((int)$t0, $p), max(1, (int)ceil(($t1 - $t0) / $p))); if ($l) $fc = (int)round(array_sum($l) / count($l)); }
            if ($d > 0) $k[] = ['km' => (float)$km, 'duree_s' => (int)$d, 'fc' => $fc];
        }
        if ($k) { $s['par_km'] = $k; $s['par_km_src'] = 'gps'; }
    }
    //  6. cadence (pas par minute d'entraînement) ; la max d'après les pas minute par minute (Pont 2.1)
    if (!empty($s['pas']) && empty($s['pas_estime'])) $s['cadence_moy'] = (int)round($s['pas'] / $ta * 60); else unset($s['cadence_moy']);
    //  v1.49 — la max après une MÉDIANE sur 3 minutes : une minute isolée à 200 pas/min en marchant (un enregistrement de 2 min rangé dans
    //  une seule) disparaît ; un effort soutenu (3 min et plus) reste entier
    if (!empty($s['pas_courbe'])) {
        $p = max(1, (int)($s['fc_pas_s'] ?? 60)); $pc2 = array_values($s['pas_courbe']); $best = max($pc2);
        if ($p <= 60 && count($pc2) >= 3) { $best = 0; for ($i = 1; $i + 1 < count($pc2); $i++) { $t3 = [$pc2[$i - 1], $pc2[$i], $pc2[$i + 1]]; sort($t3); $best = max($best, $t3[1]); } }
        $s['cadence_max'] = (int)round($best * 60 / $p);
        if (!empty($s['cadence_moy']) && $s['cadence_max'] < $s['cadence_moy']) $s['cadence_max'] = $s['cadence_moy'];
    }
    //  7. vraisemblance : foulée, dépense horaire, FC
    $course = (($s['vitesse_kmh'] ?? 0) > 8) || preg_match('/course|run|jog/i', (string)($s['nom'] ?? ''));
    if (!empty($s['pas']) && empty($s['pas_estime']) && !empty($s['distance_m']) && preg_match('/marche|course|rando|walk|run|hik/i', (string)($s['nom'] ?? ''))) {
        $f = $s['distance_m'] / $s['pas'];
        if ($f < 0.35 || $f > ($course ? 2.2 : 1.1)) $c[] = ['code' => 'foulee', 'texte' => 'Longueur de pas de ' . round($f * 100) . ' cm (distance ÷ pas) : peu vraisemblable — la distance ou les pas reçus sont à vérifier.'];
    }
    if (!empty($s['kcal']) && $s['kcal'] / $ta * 3600 > 1500) $c[] = ['code' => 'kcal_h', 'texte' => 'Dépense de ' . round($s['kcal'] / $ta * 3600) . ' kcal/h : au-delà de ce qu’un humain dépense — calories à vérifier.'];
    if (!empty($s['fc_moy']) && !empty($s['fc_max']) && $s['fc_moy'] > $s['fc_max']) $c[] = ['code' => 'fc', 'texte' => 'FC moyenne au-dessus de la FC max : mesures de FC incohérentes.'];
    if ($c) $s['controles'] = $c; else unset($s['controles']);
    $s['mesures_v'] = 2;
}
