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
    'fc_moy' => ['fc_moy', 1, 0], 'fc_min' => ['fc_min', 1, 0], 'fc_max' => ['fc_max', 1, 0], 'fc_repos' => ['fc_repos', 1, 0],
    'exercice_min' => ['exercice_min', 1, 0], 'sommeil_min' => ['sommeil_min', 1, 0], 'poids_kg' => ['poids', 1, 1], 'vfc_ms' => ['vfc_ms', 1, 0], 'spo2' => ['spo2', 1, 1],
];

function sante_pont_est($p): bool { return is_array($p) && ($p['format'] ?? '') === SANTE_PONT_FORMAT && is_array($p['jours'] ?? null); }

/**
 * L'envoi du pont → les appels du moteur, jour par jour. Une valeur hors bornes est écartée (le reste du jour passe) ;
 * un jour invalide (date illisible, dans le futur, plus de 400 jours) est écarté. → ['calls', 'ignores', 'dates']
 */
function sante_pont_calls(array $p, ?int $maintenant = null): array {
    $now = $maintenant ?? time();
    $demain = gmdate('Y-m-d', $now + 86400 + 14 * 3600);              // fuseaux en avance : jusqu'au lendemain
    $limite = gmdate('Y-m-d', $now - 400 * 86400);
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
            if ($v <= 0 && in_array($champ, ['pas', 'sommeil_min', 'distance_km', 'exercice_min'], true)) continue;
            $args[$champ] = $dec ? $v : (int)$v;
        }
        if (count($args) > 1) $calls[] = ['function' => 'sync_samsung_health', 'args' => $args + ['_sans_pas_activite' => true]];
    }
    usort($calls, fn($a, $b) => strcmp($a['args']['date'], $b['args']['date']));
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
