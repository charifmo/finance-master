/* v37.169 Les nouveaux d'abord, les annonces de l'axe — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.168 Le tri par l'IA ne s'étouffe plus";`, `const CURRENT_VERSION = "37.169 Les nouveaux d'abord, les annonces de l'axe";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.168 Le tri par l'IA ne s'étouffe plus", date: "2026-12-02", changes: [`,
`                    const CHANGELOG = [
        { version: "37.169 Les nouveaux d'abord, les annonces de l'axe", date: "2026-12-03", changes: [
            "🆕 « LA RECHERCHE TOUJOURS NON EFFICACE, AUCUN RÉSULTAT » — les 50 actualités que l'IA note étaient choisies au score seul : les mêmes articles connus (ils nomment la commune) reprenaient les places chaque jour, et ce que la collecte de la nuit venait de trouver n'arrivait jamais jusqu'à l'IA. Les articles vus pour la PREMIÈRE fois depuis l'analyse précédente ont maintenant la moitié des places, en tête. La carte le dit : « 🆕 N trouvés depuis la dernière analyse, montrés en priorité à l'IA ».",
            "🏷️ « Aucun prix observé » — les annonces exigeaient le nom de la commune, que les portails n'écrivent presque jamais (« Terrain 2 ha route de Casablanca, Marrakech ») : 0 annonce lue. Avito, Mubawab, Sarouty… sont maintenant aussi cherchés pour les terrains de Marrakech sur l'axe du bien (RN9, et la « route de … » lue dans la fiche). Le circuit des annonces trie ensuite : terrains seuls, prix extraits, comparable ou simple indication selon la surface.",
        ] },
        { version: "37.168 Le tri par l'IA ne s'étouffe plus", date: "2026-12-02", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.169');
