/* v37.161 L'Intelligence marché au téléphone — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.160 YouTube dans la veille";`, `const CURRENT_VERSION = "37.161 L'Intelligence marché au téléphone";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.160 YouTube dans la veille", date: "2026-11-28", changes: [`,
`                    const CHANGELOG = [
        { version: "37.161 L'Intelligence marché au téléphone", date: "2026-11-28", changes: [
            "📱 « PAS DE NEWS NI DE RECHERCHE SUR LA VERSION MOBILE » — l'Intelligence marché (actualités de la zone, signaux locaux, annonces, verdict, calibration, sources proposées) vivait dans une ligne du tableau du bureau, que le téléphone n'affiche pas. L'onglet Wealth du téléphone s'ouvre maintenant sur « 🧠 Intelligence marché » : un bouton par actif (« lancer la recherche » / « ✓ recherche faite — ouvrir ») ; et un 🧠 sur chaque actif des listes. Le bloc s'ouvre en plein écran, « ‹ » pour revenir ; les boutons flottants s'effacent pendant ce temps.",
            "UN SEUL BLOC — ce n'est pas une copie : le bloc est devenu un composant (bloc-intel), le même au bureau (sous la ligne du tableau, inchangé) et au téléphone ; une amélioration de l'un vaut pour l'autre. PREUVE — test_intel_mobile.mjs (vrai CSS, 390 px) : la liste des actifs, les 🧠, le plein écran du même bloc, l'analyse lisible sans défilement de côté, le retour ; au bureau, le bloc toujours sous la ligne. Les suites du bureau (presse : 120 contrôles, mémoire : 53, sources : 45) passent sans changement.",
        ] },
        { version: "37.160 YouTube dans la veille", date: "2026-11-28", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.161');
