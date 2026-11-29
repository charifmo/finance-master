/* v37.163 Reporter une case au cycle prochain — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.162 Les bouts de semaine au jour habituel";`, `const CURRENT_VERSION = "37.163 Reporter une case au cycle prochain";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.162 Les bouts de semaine au jour habituel", date: "2026-11-29", changes: [`,
`                    const CHANGELOG = [
        { version: "37.163 Reporter une case au cycle prochain", date: "2026-11-29", changes: [
            "↪ « JE PEUX SOIT METTRE CHAQUE CASE DU RÉALISÉ / PRÉVU COMME CLOSE, JE PEUX AUSSI LA REPORTER AU CYCLE PROCHAIN » — à côté du 🔒, un ↪ : dans la fenêtre d'une case de la frise (« Reporter le reste (80 DH) au cycle de Décembre ») et sur chaque case de la Météo. La case est close ici (son reste est libéré, comme le 🔒) et ce reste — prévu moins ce qui est compté, figé au moment du report — devient une dépense exceptionnelle du cycle suivant : « ↪ Khdra (reste de la semaine du 2 nov.) », à régler comme les autres. Toucher de nouveau ↪ (ou rouvrir la case au 🔒) annule le report et retire la dépense : jamais compté deux fois.",
            "PREUVE — test_report_case.mjs (vrai navigateur, 10 contrôles) : Khdra 120 / 200 → reste 80 proposé, reporté (80 DH en décembre, case close, cellule de la frise close), annulé (rien en décembre, case rouverte) ; Pharmacie 300 / cycle reportée puis rouverte au 🔒 (le report part avec) ; le ↪ de la Météo sur Sorties (catégorie sans ligne).",
        ] },
        { version: "37.162 Les bouts de semaine au jour habituel", date: "2026-11-29", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.163');
