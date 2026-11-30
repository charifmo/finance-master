/* v37.167 Les semaines vides du cycle terminé, et la frise — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.166 Les semaines vides : à renseigner";`, `const CURRENT_VERSION = "37.167 Les semaines vides du cycle terminé, et la frise";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.166 Les semaines vides : à renseigner", date: "2026-11-30", changes: [`,
`                    const CHANGELOG = [
        { version: "37.167 Les semaines vides du cycle terminé, et la frise", date: "2026-11-30", changes: [
            "⏮️ « OUI, C'EST ESSENTIEL » — les semaines d'enveloppe laissées vides du cycle de paiement TERMINÉ arrivent dans « Restés sans suite », sous les lignes non réglées : « 🕳️ Semaines d'enveloppe laissées vides », chaque case avec son prévu calculé sur CE cycle-là (son budget, ses exceptions, ses jours). ✓ Dépensé (saisi dans sa semaine), ↪ Reporter vers un cycle de paiement au choix (dépense exceptionnelle, la case est close), 🔒 Rien dépensé. Le résumé du bandeau les compte ; la Météo les surligne quand on remonte dans ce cycle.",
            "📈 « POURQUOI LA FRISE N'AFFICHE PAS ? » — la frise montre maintenant les cases vides écoulées (orange, « ⚠️ »), la case reportée (« ↪ », le détail au survol) et la semaine qui reçoit un report (« +111 », son prévu augmenté).",
            "PREUVE — test_semaines_a_renseigner.mjs (26 contrôles) : au 11 nov., le cycle 8 oct. → 7 nov. laisse 20 cases vides, 7 060 DH sur son budget (2 657 + 1 772 + 1 771 + 860 ; 911 puis 1 594 par semaine) ; Marjane 450 saisie et SORTIES close dans leur semaine sans toucher le cycle en cours ; ESSENCE du 2 au 7 nov. (167) reportée en décembre ; frise : ESSENCE du 8 au 11 « ↪ 111 », semaine du 19 prévue 305 « +111 », Marjane du 8 au 11 « ⚠️ ».",
        ] },
        { version: "37.166 Les semaines vides : à renseigner", date: "2026-11-30", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.167');
