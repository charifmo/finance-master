<?php
/**
 * Santé Master — LES CALCULS DÉTERMINISTES (miroir exact de sante_calculs.js).
 *
 *   Le modèle (Médecin-Chef IA) ne calcule rien de tête : ratios lipidiques, HOMA-IR, TyG, SCORE2,
 *   métabolisme de base, bilan énergétique, projection de poids, score de séquençage d'un repas et
 *   règle « syndrome de Gilbert » sont calculés ici, et les mêmes formules tournent dans l'appli.
 *   La parité PHP ↔ JS est vérifiée par test_sante_parite.mjs.
 *
 *   Unités de stockage : celles des comptes rendus marocains — lipides et glycémie en g/L,
 *   bilirubine en mg/L. Les conversions vers mmol/L ou mg/dL sont faites ici, jamais par le modèle.
 *
 *   Ces calculs sont des aides au suivi, pas un diagnostic.
 */

//  v1.16 — les mesures d'un jour reçues de Samsung Health / Health Connect, et leurs bornes de vraisemblance
const SANTE_BORNES_SAMSUNG = ['pas' => [0, 100000], 'kcal_actives' => [0, 10000], 'fc_moy' => [25, 230], 'fc_repos' => [25, 150], 'sommeil_min' => [0, 1440], 'poids' => [20, 400],
    'fc_min' => [25, 230], 'fc_max' => [25, 250], 'distance_km' => [0, 300], 'kcal_totales' => [0, 20000], 'exercice_min' => [0, 1440], 'spo2' => [50, 100],
    'tension_sys' => [60, 260], 'tension_dia' => [30, 160], 'hydratation_ml' => [0, 15000], 'graisse_pct' => [2, 80], 'vfc_ms' => [1, 300],
    //  v1.17
    'vo2max' => [10, 90], 'freq_resp' => [4, 60], 'temperature' => [30, 45], 'glycemie' => [20, 600], 'masse_maigre' => [20, 200], 'tour_taille' => [40, 250], 'kcal_repos' => [500, 5000], 'fc_repos_est' => [25, 150],
    //  v1.33 — le pont Android : phases du sommeil, heures de coucher et de réveil (minutes depuis minuit), ce qui a été mangé
    'sommeil_profond_min' => [0, 1440], 'sommeil_leger_min' => [0, 1440], 'sommeil_rem_min' => [0, 1440], 'sommeil_eveil_min' => [0, 1440],
    'coucher_min' => [0, 1439], 'reveil_min' => [0, 1439],
    'kcal_mangees' => [0, 20000], 'prot_g' => [0, 1000], 'glu_g' => [0, 2000], 'lip_g' => [0, 1000], 'fib_g' => [0, 300], 'sucre_g' => [0, 2000],
    //  v1.44 — pont 2.0 : composition corporelle, étages
    'masse_osseuse' => [0.5, 20], 'eau_corporelle' => [10, 120], 'etages' => [0, 500]];
const SANTE_CHAMPS_SAMSUNG = ['pas', 'kcal_actives', 'fc_moy', 'fc_repos', 'sommeil_min', 'poids', 'fc_min', 'fc_max', 'distance_km', 'kcal_totales', 'exercice_min', 'spo2',
    'tension_sys', 'tension_dia', 'hydratation_ml', 'graisse_pct', 'vfc_ms', 'vo2max', 'freq_resp', 'temperature', 'glycemie', 'masse_maigre', 'tour_taille', 'kcal_repos', 'fc_repos_est',
    'sommeil_profond_min', 'sommeil_leger_min', 'sommeil_rem_min', 'sommeil_eveil_min', 'coucher_min', 'reveil_min', 'kcal_mangees', 'prot_g', 'glu_g', 'lip_g', 'fib_g', 'sucre_g', 'masse_osseuse', 'eau_corporelle', 'etages'];

const SANTE_MOMENTS_HC = ['petit-dejeuner', 'dejeuner', 'diner', 'collation', ''];
/**
 * v1.33 — Ce qui a été mangé ce jour-là, tel que noté dans Samsung Health (Health Connect, NutritionRecord), via le pont.
 * Liste rangée par heure : { h: "HH:MM", moment, nom, kcal, prot, glu, lip, fib }. Valeurs négatives ou absurdes écartées.
 */
function sante_norm_repas_hc($l): array {
    $out = [];
    foreach (array_slice(is_array($l) ? array_values($l) : [], 0, 120) as $x) {
        if (!is_array($x)) continue;
        $e = [];
        $h = (string)($x['h'] ?? '');
        if (preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $h)) $e['h'] = $h;
        $m = (string)($x['moment'] ?? '');
        $e['moment'] = in_array($m, SANTE_MOMENTS_HC, true) ? $m : '';
        $e['nom'] = mb_substr(trim((string)($x['nom'] ?? '')), 0, 80);
        foreach (['kcal' => 10000, 'prot' => 1000, 'glu' => 2000, 'lip' => 1000, 'fib' => 300] as $k => $hi) {
            $v = isset($x[$k]) && is_numeric($x[$k]) ? (float)$x[$k] : null;
            if ($v !== null && $v >= 0 && $v <= $hi) $e[$k] = round($v, $k === 'kcal' ? 0 : 1);
        }
        if ($e['nom'] === '' && !isset($e['kcal'])) continue;
        $out[] = $e;
    }
    usort($out, fn($a, $b) => strcmp($a['h'] ?? '', $b['h'] ?? ''));
    return $out;
}

const SANTE_KCAL_PAR_KG = 7700;   // énergie d'un kilo de masse grasse (approximation usuelle)

function sante_catalogue(): array {
    static $c = null;
    if ($c === null) $c = json_decode((string)file_get_contents(__DIR__ . '/biomarqueurs.json'), true) ?: ['marqueurs' => []];
    return $c;
}
function sante_aliments(): array {
    static $a = null;
    if ($a === null) $a = (json_decode((string)file_get_contents(__DIR__ . '/aliments.json'), true) ?: ['aliments' => []])['aliments'];
    return $a;
}
function sante_num($v): ?float {
    if ($v === null || $v === '' || is_bool($v)) return null;
    if (is_string($v)) $v = str_replace([',', ' ', "\u{202f}", "\u{a0}"], ['.', '', '', ''], $v);
    return is_numeric($v) ? (float)$v : null;
}
function sante_arrondi(?float $v, int $d = 2): ?float { return $v === null ? null : round($v, $d); }

/** Âge révolu à une date (AAAA-MM-JJ). */
function sante_age(?string $naissance, ?string $date = null): ?int {
    if (!$naissance || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $naissance, $n)) return null;
    $date = $date ?: date('Y-m-d');
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $d)) return null;
    $age = (int)$d[1] - (int)$n[1];
    if ((int)$d[2] < (int)$n[2] || ((int)$d[2] === (int)$n[2] && (int)$d[3] < (int)$n[3])) $age--;
    return $age;
}

/** Valeur d'un biomarqueur dans un bilan : { v, u, min, max } ou nombre nu. */
function sante_val(array $bilan, string $cle): ?float {
    $x = $bilan['valeurs'][$cle] ?? null;
    if (is_array($x)) return sante_num($x['v'] ?? null);
    return sante_num($x);
}
/** Bornes : celles du compte rendu si présentes, sinon celles du catalogue. */
function sante_bornes(array $bilan, string $cle): array {
    $x = $bilan['valeurs'][$cle] ?? null; $m = sante_catalogue()['marqueurs'][$cle] ?? [];
    $min = is_array($x) && array_key_exists('min', $x) && $x['min'] !== null ? sante_num($x['min']) : sante_num($m['min'] ?? null);
    $max = is_array($x) && array_key_exists('max', $x) && $x['max'] !== null ? sante_num($x['max']) : sante_num($m['max'] ?? null);
    return [$min, $max];
}
/** bas | haut | normal | inconnu */
/** v1.21 — « à vérifier » : dix fois sous le bas de la norme ou dix fois au-dessus du haut (pourcentage ou autre unité lus à la place du nombre). */
function sante_suspect(float $v, ?float $min, ?float $max): bool {
    return $v > 0 && (($min !== null && $min > 0 && $v < $min / 10) || ($max !== null && $max > 0 && $v > $max * 10));
}
function sante_statut(array $bilan, string $cle): string {
    $v = sante_val($bilan, $cle); if ($v === null) return 'inconnu';
    [$min, $max] = sante_bornes($bilan, $cle);
    if (sante_suspect($v, $min, $max)) return 'suspect';
    if ($min !== null && $v < $min) return 'bas';
    if ($max !== null && $v > $max) return 'haut';
    return 'normal';
}

/* ── Ratios et index ─────────────────────────────────────────────────────── */
function sante_ratio_tg_hdl(?float $tg, ?float $hdl): ?float { return ($tg === null || !$hdl) ? null : sante_arrondi($tg / $hdl, 2); }        // g/L ÷ g/L
function sante_non_hdl(?float $ct, ?float $hdl): ?float { return ($ct === null || $hdl === null) ? null : sante_arrondi($ct - $hdl, 2); }     // g/L
/** HOMA-IR = glycémie (mmol/L) × insuline (µUI/mL) / 22,5 ; glycémie stockée en g/L (× 5,551). */
function sante_homa_ir(?float $glyGL, ?float $insuline): ?float { return ($glyGL === null || $insuline === null) ? null : sante_arrondi($glyGL * 5.551 * $insuline / 22.5, 2); }
/** TyG = ln( TG (mg/dL) × glycémie (mg/dL) / 2 ) ; g/L × 100 = mg/dL. */
function sante_tyg(?float $tgGL, ?float $glyGL): ?float { return ($tgGL === null || $glyGL === null || $tgGL <= 0 || $glyGL <= 0) ? null : sante_arrondi(log($tgGL * 100 * $glyGL * 100 / 2), 2); }

/**
 * SCORE2 (ESC 2021) — risque à 10 ans d'événement cardiovasculaire, HOMME 40-69 ans.
 *   Coefficients et survie de base (0,9605) de la publication ; recalibrage par région.
 *   Vérifié sur l'exemple publié (50 ans, fumeur, PAS 140, CT 5,5, HDL 1,3) : 5,9 % (faible) → 14 % (très haut).
 *   Cholestérol total et HDL stockés en g/L (× 2,586 → mmol/L).
 */
function sante_score2(?int $age, string $sexe, bool $fumeur, ?float $pas, ?float $ctGL, ?float $hdlGL, string $region = 'moderate'): array {
    $manque = [];
    if ($age === null) $manque[] = 'âge';
    if ($pas === null) $manque[] = 'pression artérielle systolique';
    if ($ctGL === null) $manque[] = 'cholestérol total';
    if ($hdlGL === null) $manque[] = 'HDL';
    if ($manque) return ['risque' => null, 'raison' => 'à compléter : ' . implode(', ', $manque)];
    if ($sexe !== 'H') return ['risque' => null, 'raison' => 'formule femme non intégrée'];
    if ($age < 40 || $age > 69) return ['risque' => null, 'raison' => 'SCORE2 couvre 40 à 69 ans'];
    $echelles = ['low' => [-0.5699, 0.7476], 'moderate' => [-0.1565, 0.8009], 'high' => [0.3207, 0.9360], 'very_high' => [0.5836, 0.8294]];
    [$s1, $s2] = $echelles[$region] ?? $echelles['moderate'];
    $ca = ($age - 60) / 5; $cs = ($pas - 120) / 20; $ct = $ctGL * 2.586 - 6; $ch = ($hdlGL * 2.586 - 1.3) / 0.5; $f = $fumeur ? 1 : 0;
    $x = 0.3742 * $ca + 0.6012 * $f + 0.2777 * $cs + 0.1458 * $ct - 0.2698 * $ch
       - 0.0755 * $ca * $f - 0.0255 * $ca * $cs - 0.0281 * $ca * $ct + 0.0426 * $ca * $ch;
    $r = 1 - pow(0.9605, exp($x));
    $cal = 1 - exp(-exp($s1 + $s2 * log(-log(1 - $r))));
    $pct = round($cal * 100, 1);
    // Seuils ESC 2021 selon l'âge (< 50 ans : 2,5 / 7,5 ; 50-69 ans : 5 / 10)
    [$a, $b] = $age < 50 ? [2.5, 7.5] : [5, 10];
    $niveau = $pct < $a ? 'faible à modéré' : ($pct < $b ? 'élevé' : 'très élevé');
    return ['risque' => $pct, 'niveau' => $niveau, 'region' => $region];
}

/* ── Règle « syndrome de Gilbert » ─────────────────────────────────────── */
/**
 * Bilirubine (totale ou libre) au-dessus de la norme, MAIS ASAT, ALAT, GGT normales et bilirubine conjuguée
 * non élevée → profil compatible Gilbert (bénin) : badge informatif, pas d'alerte rouge.
 *   gilbert | alerte | normal | incomplet
 */
function sante_gilbert(array $bilan): array {
    $bt = sante_statut($bilan, 'bili_t'); $bl = sante_val($bilan, 'bili_l');
    if ($bt === 'suspect') return ['statut' => 'incomplet', 'message' => 'Bilirubine totale à vérifier : valeur très éloignée de la norme (unité ou lecture ?).'];
    $hausse = $bt === 'haut' || ($bt === 'inconnu' && $bl !== null && $bl > 10);
    if (!$hausse) return ['statut' => $bt === 'inconnu' ? 'incomplet' : 'normal'];
    $hep = ['asat' => sante_statut($bilan, 'asat'), 'alat' => sante_statut($bilan, 'alat'), 'ggt' => sante_statut($bilan, 'ggt')];
    $bc = sante_statut($bilan, 'bili_c');
    $hautes = array_keys(array_filter($hep, fn($s) => $s === 'haut'));
    if ($hautes || $bc === 'haut')
        return ['statut' => 'alerte', 'message' => 'Bilirubine élevée avec ' . implode(', ', array_merge(array_map('strtoupper', $hautes), $bc === 'haut' ? ['bilirubine conjuguée'] : [])) . ' au-dessus de la norme : à discuter avec le médecin.'];
    if (in_array('inconnu', $hep, true)) return ['statut' => 'incomplet', 'message' => 'Bilirubine élevée : ASAT, ALAT et GGT nécessaires pour conclure.'];
    return ['statut' => 'gilbert', 'message' => '🧬 Profil Gilbert (antioxydant bénin) : bilirubine libre élevée, transaminases et GGT normales.'];
}

/* ── Énergie ─────────────────────────────────────────────────────────── */
/** Métabolisme de base, Mifflin-St Jeor (kcal/j). */
function sante_bmr(?float $kg, ?float $cm, ?int $age, string $sexe = 'H'): ?int {
    if ($kg === null || $cm === null || $age === null) return null;
    return (int)round(10 * $kg + 6.25 * $cm - 5 * $age + ($sexe === 'F' ? -161 : 5));
}
/** Bilan du jour : ingéré − (BMR + actives). Négatif = déficit. */
function sante_bilan_energie(?float $ingere, ?int $bmr, ?float $actives): array {
    if ($ingere === null || $bmr === null) return ['depense' => null, 'net' => null];
    $dep = (int)round($bmr + ($actives ?? 0));
    return ['depense' => $dep, 'net' => (int)round($ingere - $dep)];
}
/**
 * Projection vers le poids cible : pente des pesées des `$jours` derniers jours (moindres carrés) ; à défaut,
 * déficit moyen (kcal/j) ÷ 7 700 kcal/kg. Renvoie la date estimée et la vitesse (kg/semaine).
 */
function sante_projection_poids(array $pesees, ?float $cible, ?float $deficitMoyen = null, ?string $aujourdhui = null, int $jours = 28): array {
    $aujourdhui = $aujourdhui ?: date('Y-m-d');
    $p = array_values(array_filter($pesees, fn($x) => isset($x['date'], $x['kg']) && sante_num($x['kg']) !== null));
    usort($p, fn($a, $b) => strcmp($a['date'], $b['date']));
    if (!$p || $cible === null) return ['date' => null, 'kg_semaine' => null, 'raison' => 'pesée ou objectif manquant'];
    $dernier = $p[count($p) - 1]; $actuel = (float)$dernier['kg'];
    if ($actuel <= $cible) return ['date' => $dernier['date'], 'kg_semaine' => null, 'atteint' => true];
    $t0 = strtotime($aujourdhui . ' 00:00:00 UTC') - $jours * 86400;
    $rec = array_values(array_filter($p, fn($x) => strtotime($x['date'] . ' 00:00:00 UTC') >= $t0));
    $pente = null;   // kg par jour
    if (count($rec) >= 2) {
        $xs = array_map(fn($x) => strtotime($x['date'] . ' 00:00:00 UTC') / 86400, $rec); $ys = array_map(fn($x) => (float)$x['kg'], $rec);
        $n = count($xs); $mx = array_sum($xs) / $n; $my = array_sum($ys) / $n; $num = 0; $den = 0;
        for ($i = 0; $i < $n; $i++) { $num += ($xs[$i] - $mx) * ($ys[$i] - $my); $den += ($xs[$i] - $mx) ** 2; }
        if ($den > 0) $pente = $num / $den;
    }
    $source = 'pesées';
    if (($pente === null || $pente >= 0) && $deficitMoyen !== null && $deficitMoyen < 0) { $pente = $deficitMoyen / SANTE_KCAL_PAR_KG; $source = 'déficit moyen'; }
    if ($pente === null || $pente >= 0) return ['date' => null, 'kg_semaine' => $pente === null ? null : round($pente * 7, 2), 'raison' => 'pas de baisse mesurée'];
    $jrs = (int)ceil(($actuel - $cible) / -$pente);
    return ['date' => gmdate('Y-m-d', strtotime($dernier['date'] . ' 00:00:00 UTC') + $jrs * 86400), 'kg_semaine' => round($pente * 7, 2), 'source' => $source, 'jours' => $jrs];
}

/* ── Repas : valeurs et score de séquençage ─────────────────────────────── */
function sante_aliment(string $nom): ?array {
    $n = sante_norm($nom); $A = sante_aliments();
    foreach ($A as $k => $a) if (sante_norm($k) === $n) return ['nom' => $k] + $a;
    foreach ($A as $k => $a) foreach ($a['alias'] ?? [] as $al) if (sante_norm($al) === $n) return ['nom' => $k] + $a;
    return null;
}
function sante_norm(string $s): string {
    $s = mb_strtolower(trim($s), 'UTF-8');
    $s = strtr($s, ['é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','à'=>'a','â'=>'a','î'=>'i','ï'=>'i','ô'=>'o','û'=>'u','ù'=>'u','ç'=>'c','œ'=>'oe','’'=>"'"]);
    return trim(preg_replace('/[^a-z0-9%]+/', ' ', $s));
}
/** Un élément de repas { nom, g } (+ valeurs fournies si l'aliment est inconnu) → valeurs calculées. */
function sante_item(array $it): array {
    $g = sante_num($it['g'] ?? null) ?? 100; $a = sante_aliment((string)($it['nom'] ?? ''));
    if ($a) {
        $f = $g / 100;
        return ['nom' => $a['nom'], 'g' => $g, 'categorie' => $a['categorie'], 'raffine' => (bool)$a['raffine'], 'connu' => true,
                'kcal' => round($a['kcal'] * $f), 'prot' => round($a['prot'] * $f, 1), 'glu' => round($a['glu'] * $f, 1), 'lip' => round($a['lip'] * $f, 1), 'fib' => round($a['fib'] * $f, 1)];
    }
    return ['nom' => (string)($it['nom'] ?? '?'), 'g' => $g, 'categorie' => (string)($it['categorie'] ?? 'mixte'), 'raffine' => !empty($it['raffine']), 'connu' => false,
            'kcal' => round(sante_num($it['kcal'] ?? null) ?? 0), 'prot' => round(sante_num($it['prot'] ?? null) ?? 0, 1), 'glu' => round(sante_num($it['glu'] ?? null) ?? 0, 1),
            'lip' => round(sante_num($it['lip'] ?? null) ?? 0, 1), 'fib' => round(sante_num($it['fib'] ?? null) ?? 0, 1)];
}
/**
 * Score de séquençage glycémique (0-100) d'un repas, dans l'ORDRE de consommation des éléments :
 *   base 50 ; fibres en premier +20 ; toutes les protéines avant le premier glucide +15 ;
 *   glucide en premier −20 ; marche après le repas +15 ; chaque élément raffiné −10 (au plus −30).
 */
function sante_score_sequencage(array $items, bool $marche): array {
    $cats = array_map(fn($i) => $i['categorie'], $items); $det = [];
    $s = 50;
    $premier = $cats[0] ?? null;
    if ($premier === 'fibres') { $s += 20; $det[] = '+20 fibres en entrée'; }
    if ($premier === 'glucides') { $s -= 20; $det[] = '−20 glucides en premier'; }
    $iG = array_search('glucides', $cats, true); $iPs = array_keys($cats, 'proteines', true);
    if ($iPs && ($iG === false || max($iPs) < $iG)) { $s += 15; $det[] = '+15 protéines avant les glucides'; }
    if ($marche) { $s += 15; $det[] = '+15 marche après le repas'; }
    $raf = count(array_filter($items, fn($i) => !empty($i['raffine'])));
    if ($raf) { $m = min(30, 10 * $raf); $s -= $m; $det[] = '−' . $m . ' raffiné (' . $raf . ')'; }
    return ['score' => max(0, min(100, $s)), 'detail' => $det];
}
function sante_totaux_repas(array $items): array {
    $t = ['kcal' => 0, 'prot' => 0, 'glu' => 0, 'lip' => 0, 'fib' => 0];
    foreach ($items as $i) foreach ($t as $k => $_) $t[$k] += (float)($i[$k] ?? 0);
    return ['kcal' => (int)round($t['kcal']), 'prot' => round($t['prot'], 1), 'glu' => round($t['glu'], 1), 'lip' => round($t['lip'], 1), 'fib' => round($t['fib'], 1)];
}

/* ── Indicateurs d'un bilan (ce que l'appli affiche, ce que le CMO lit) ─────── */
function sante_indicateurs(array $bilan, array $profil = []): array {
    $v = fn($k) => sante_val($bilan, $k);
    $age = sante_age($profil['naissance'] ?? null, $bilan['date'] ?? null);
    return [
        'ratio_tg_hdl' => sante_ratio_tg_hdl($v('tg'), $v('hdl')),
        'non_hdl'      => sante_non_hdl($v('ct'), $v('hdl')),
        'homa_ir'      => sante_homa_ir($v('glycemie'), $v('insuline')),
        'tyg'          => sante_tyg($v('tg'), $v('glycemie')),
        'score2'       => sante_score2($age, (string)($profil['sexe'] ?? 'H'), !empty($profil['fumeur']), sante_num($bilan['pas_systolique'] ?? ($profil['pas_systolique'] ?? null)), $v('ct'), $v('hdl'), (string)($profil['region_score2'] ?? 'moderate')),
        'gilbert'      => sante_gilbert($bilan),
    ];
}

/** v1.4 — PLAN PRÉVU / RÉALISÉ (parité exacte avec suiviPlan de sante_calculs.js). */
const SANTE_JOURS_SEM = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
function sante_jour_semaine(string $d): string { return SANTE_JOURS_SEM[(int)gmdate('N', strtotime($d . ' 12:00:00 UTC')) - 1]; }
function sante_decaler(string $d, int $n): string { return gmdate('Y-m-d', strtotime($d . ' 12:00:00 UTC') + $n * 86400); }
function sante_suivi_plan($plan, $journal, string $date): array {
    $items = is_array($plan) && is_array($plan['items'] ?? null) ? $plan['items'] : [];
    $journal = json_decode(json_encode($journal ?: []), true) ?: [];
    //  v1.8 — jours précis (jours[]) ; périodiques (frequence semaine | mois) rendus à part, cochés une fois dans la période
    $vise = fn($i, $d) => empty($i['frequence']) && (is_array($i['jours'] ?? null) && $i['jours'] ? in_array(sante_jour_semaine($d), $i['jours'], true) : (($i['jour'] ?? '') === 'tous' || ($i['jour'] ?? '') === sante_jour_semaine($d)));
    $duJour = fn($d) => array_values(array_filter($items, fn($i) => $vise($i, $d)));
    $fait = fn($d, $id) => !empty((($journal[$d] ?? [])['plan_fait'] ?? [])[$id]);
    $faitPeriode = function ($i) use ($date, $fait) {
        if (($i['frequence'] ?? '') === 'semaine') { $k0 = (int)gmdate('N', strtotime($date . ' 12:00:00 UTC')) - 1; for ($k = 0; $k < 7; $k++) if ($fait(sante_decaler($date, $k - $k0), $i['id'] ?? '')) return true; return false; }
        $fin = (int)gmdate('t', strtotime($date . ' 12:00:00 UTC'));
        for ($j = 1; $j <= $fin; $j++) if ($fait(substr($date, 0, 8) . sprintf('%02d', $j), $i['id'] ?? '')) return true;
        return false;
    };
    $idx = array_search(sante_jour_semaine($date), SANTE_JOURS_SEM, true);
    $prevus = 0; $faits = 0; $minP = 0; $minF = 0;
    for ($k = 0; $k <= $idx; $k++) {
        $d = sante_decaler($date, $k - $idx);
        foreach ($duJour($d) as $i) { $prevus++; $minP += (float)($i['duree_min'] ?? 0); if ($fait($d, $i['id'] ?? '')) { $faits++; $minF += (float)($i['duree_min'] ?? 0); } }
    }
    return ['jour' => sante_jour_semaine($date), 'du_jour' => array_map(fn($i) => array_merge($i, ['fait' => $fait($date, $i['id'] ?? '')]), $duJour($date)),
            'periodiques' => array_values(array_map(fn($i) => array_merge($i, ['fait' => $faitPeriode($i)]), array_filter($items, fn($i) => in_array($i['frequence'] ?? '', ['semaine', 'mois'], true)))),
            'semaine' => ['du' => sante_decaler($date, -$idx), 'prevus' => $prevus, 'faits' => $faits, 'taux' => $prevus ? (int)round(100 * $faits / $prevus) : null, 'minutes_prevues' => $minP, 'minutes_faites' => $minF]];
}
