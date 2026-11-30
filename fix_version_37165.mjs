/* v37.165 Chaque ligne au prorata ou à son jour, les « / 15 j » aussi — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.164 Le jour habituel dans la configuration des charges";`, `const CURRENT_VERSION = "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.164 Le jour habituel dans la configuration des charges", date: "2026-11-29", changes: [`,
`                    const CHANGELOG = [
        { version: "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi", date: "2026-11-30", changes: [
            "📅 « JE VEUX QUE CHAQUE CASE PUISSE ÊTRE SOIT AU PRORATA SOIT PAR JOUR » — le 📅 de chaque ligne « / sem » (et de chaque catégorie « / sem » sans ligne) propose : par défaut (ce que dit le réglage), 📅 prorata, ou un jour précis. Une ligne au prorata le reste même quand le réglage général est « au jour habituel » (et inversement, un jour posé s'applique toujours). Même choix dans l'éditeur de la frise (double-clic sur un nom).",
            "⏱️ « POURQUOI TU AS ÉCARTÉ LES CYCLES DE 15 J ?! » — une ligne « / 15 j » a maintenant son 📅 : au prorata (≈ semaines ÷ 2 fois, ex. 2,2 → 775 pour 350 sur 31 jours) ou ENTIÈRE, une fois par quinzaine (2 × 350 = 700, chaque case de quinzaine = 350). Sans choix : entière avec le réglage « jour habituel », prorata sinon. Le coût du cycle, la frise, la Météo et le serveur suivent.",
            "📱 « CORRIGE L'AFFICHAGE DE LA FRISE QUAND LE CYCLE EST PETIT, ÇA DEVIENT ILLISIBLE SUR MOBILE » — au téléphone, chaque colonne de la frise garde une largeur minimale (un bout de 1 à 4 jours coupé par la paie n'est plus un trait illisible) ; les autres se partagent le reste au prorata de leurs jours, la semaine en cours et le trait « aujourd'hui » suivent. Sur PC, rien ne change. PREUVE — test_semaines_jour.mjs, section I.",
            "🖥️ Affichage : les lignes de calcul passent sur une colonne (deux seulement sur très grand écran) — le 📅 n'est plus coupé. PREUVE — test_semaines_jour.mjs, sections H : Marjane « prorata » au jour habituel → 343, 400, 400, 400, 228 ; Psy / 15 j : défaut 700, prorata 775, entière 700, cases 350 / 350 ; serveur identique.",
        ] },
        { version: "37.164 Le jour habituel dans la configuration des charges", date: "2026-11-29", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.165');
