/* v37.209 Le voyage se voit dans l'épargne — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.208 Téléphone aligné sur le PC";`, `const CURRENT_VERSION = "37.209 Le voyage se voit dans l'épargne";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.208 Téléphone aligné sur le PC", date: "2026-12-10", changes: [`,
`                    const CHANGELOG = [
        { version: "37.209 Le voyage se voit dans l'épargne", date: "2026-12-10", changes: [
            "✈️ « POURQUOI, MÊME SUSPENDU POUR VOYAGE, JE GAGNE RIEN ? » — l'absence allégeait le Pilotage (« +4 925 DH d'économie »), mais le Surplus et le potentiel d'épargne gardaient les courses et les sorties entières : le gain ne se voyait nulle part pour épargner. Le cycle du voyage compte maintenant le même budget revu partout.",
            "« RIEN NE MONTRE COMBIEN JE DEVRAIS ÉPARGNER » — la carte Voyage montre son BILAN : économisé sur la conso, le voyage lui-même (et le compte qui le paie), le net, le potentiel d'épargne du cycle, l'épargne déjà programmée, et « tu peux mettre X de plus de côté ce cycle » (avec un rappel de renflouer le compte qui paie le voyage). « Adapter l'épargne au potentiel » tient compte du voyage.",
            "PREUVE — test_voyage_saisie.mjs : le potentiel d'épargne du cycle monte exactement de l'économie du voyage et redescend sans voyage ; le bilan est affiché et juste (65 contrôles).",
        ] },
        { version: "37.208 Téléphone aligné sur le PC", date: "2026-12-10", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.209');
