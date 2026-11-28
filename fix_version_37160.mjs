/* v37.160 YouTube dans la veille — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.159 Moins d'annonces, plus claires";`, `const CURRENT_VERSION = "37.160 YouTube dans la veille";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.159 Moins d'annonces, plus claires", date: "2026-11-28", changes: [`,
`                    const CHANGELOG = [
        { version: "37.160 YouTube dans la veille", date: "2026-11-28", changes: [
            "▶ « AMÉLIORE LA RECHERCHE EN AJOUTANT D'AUTRES SOURCES, COMME YOUTUBE » — YouTube figurait parmi les sources, mais n'était interrogé qu'à travers Bing et DuckDuckGo (« site:youtube.com … »), qui n'en rendent presque rien. Désormais, à chaque Recherche Éclair et dans la collecte quotidienne : la recherche de YouTube elle-même, triée par date, pour chaque lieu du bien (en français, en arabe et son autre orthographe) — 3 à 4 recherches de plus, sous le plafond des 60.",
            "LA LECTURE — la page de résultats est lue dans ses données (titre, chaîne, description, « il y a 3 jours » / « منذ أسبوعين » convertis en date) ; chaque vidéo qui NOMME le lieu rejoint « 💬 Ce qui se dit localement — signaux non vérifiés », datée, marquée « ▶ YouTube », avec son lien. Une page de consentement ou de blocage est dite « échec » dans le diagnostic de la recherche, jamais inventée.",
            "PREUVE — test_veille_youtube.php (hors ligne, page reconstituée au format de YouTube) : les recherches par lieu, le plafond, 11 dates relatives (français, anglais, arabe, chiffres arabes), 4 vidéos lues (publicité ignorée, guillemets et accolades dans les titres), page de consentement → échec, les signaux (les vidéos qui nomment le lieu, la plus récente d'abord, pas celle sans rapport).",
        ] },
        { version: "37.159 Moins d'annonces, plus claires", date: "2026-11-28", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.160');
