/* v37.203 Deux niches au balcon — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.202 Balcon redessiné";`, `const CURRENT_VERSION = "37.203 Deux niches au balcon";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.202 Balcon redessiné", date: "2026-12-10", changes: [`,
`                    const CHANGELOG = [
        { version: "37.203 Deux niches au balcon", date: "2026-12-10", changes: [
            "STUDIO › MESURES › BALCON — le balcon a DEUX niches de 58 cm, une à chaque bout (côté siphon à gauche, à l'autre bout à droite), toutes deux de 130 cm de profondeur. Le plan les dessine en pointillé, chacune marquée « NICHE », avec sa cote de 58 ; la partie devant la baie se déduit (longueur totale − les deux niches).",
            "NOUVELLE MESURE « Balcon : niche gauche, largeur » (58 cm, relevée sur photo) ; la niche droite garde sa mesure ; « du mur côté siphon à la niche droite » vaut 240 (niche gauche + partie devant la baie). La cote de profondeur du balcon est déplacée pour ne plus couvrir la niche gauche. Même plan dans l'Atelier autonome.",
        ] },
        { version: "37.202 Balcon redessiné", date: "2026-12-10", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.203 Deux niches au balcon');
