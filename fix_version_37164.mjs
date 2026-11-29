/* v37.164 Le jour habituel dans la configuration des charges — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.163 Reporter une case au cycle prochain";`, `const CURRENT_VERSION = "37.164 Le jour habituel dans la configuration des charges";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.163 Reporter une case au cycle prochain", date: "2026-11-29", changes: [`,
`                    const CHANGELOG = [
        { version: "37.164 Le jour habituel dans la configuration des charges", date: "2026-11-29", changes: [
            "📅 « POURQUOI LA CONFIG DU JOUR PRÉVU EST SEULEMENT SUR LA FRISE ? ELLE DOIT ÊTRE AUSSI SUR LA CONFIG DES CHARGES » — dans Paramètres › Consommation variable (PC et téléphone) : le réglage « Bouts de semaine coupés par la paie : au jour habituel / au prorata » et le jour par défaut ; un 📅 à côté du rythme de chaque catégorie « / sem » sans ligne et de chaque ligne « / sem » (vide = le jour de la catégorie, sinon le jour par défaut, sinon le prorata). C'est le même réglage que la frise : changé ici, la frise, le coût du cycle et la Météo suivent.",
            "PREUVE — test_semaines_jour.mjs, section G : le réglage visible dans la configuration ; Marjane (lundi) et Khdra (mardi) lus sur leur 📅 ; Marjane remise par défaut → 400, 400, 400, 400, 0 dans la frise ; Sorties au mardi → 300 dans chaque morceau, 1 500 au cycle ; « au prorata » retire le réglage.",
        ] },
        { version: "37.163 Reporter une case au cycle prochain", date: "2026-11-29", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.164');
