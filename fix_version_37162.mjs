/* v37.162 Les bouts de semaine au jour habituel — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.161 L'Intelligence marché au téléphone";`, `const CURRENT_VERSION = "37.162 Les bouts de semaine au jour habituel";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.161 L'Intelligence marché au téléphone", date: "2026-11-28", changes: [`,
`                    const CHANGELOG = [
        { version: "37.162 Les bouts de semaine au jour habituel", date: "2026-11-29", changes: [
            "📅 « LE PRÉVU D'UNE FIN DE CYCLE QUI N'EST PAS UNE SEMAINE ENTIÈRE EST CATASTROPHIQUE : JE NE VAIS PAS ACHETER 170 DH DE LÉGUMES AU LIEU DE 200 SUR 3 JOURS, NI PAYER 350 À UN PSY » — nouveau réglage dans la frise du cycle : « Bouts de semaine coupés par la paie : au jour habituel / au prorata des jours ». Au jour habituel (dimanche par défaut, réglable), une ligne « / sem » tombe UN jour, entière : le bout de semaine qui contient ce jour prend tout, l'autre rien ; le cycle coûte le nombre réel de ces jours (4 ou 5) au lieu de jours ÷ 7. Le jour se règle aussi ligne par ligne (double-clic sur un nom dans la frise : lun. … dim., ou « au prorata ») ; un jour posé sur une ligne s'applique toujours.",
            "UN SEUL CALCUL — le coût du cycle (coutVariableDuCycle, et son miroir serveur cfo_cout_variable_cycle), les parts de chaque morceau (prevuHebdoLignes : frise, défauts des semaines écoulées, alertes « À surveiller ») et la Météo de la semaine suivent la même règle. Sans le réglage, rien ne change (les 118 suites Finance passent telles quelles). PREUVE — test_semaines_jour.mjs : cycle du 27 oct. au 26 nov. (6+7+7+7+4) — prorata 343 / 400 ; au jour habituel 400, 400, 400, 400, 0 et 4 × 400 au cycle ; samedi par défaut ; une ligne au lundi 0, 400, 400, 400, 400 ; le serveur calcule les mêmes coûts.",
        ] },
        { version: "37.161 L'Intelligence marché au téléphone", date: "2026-11-28", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.162');
