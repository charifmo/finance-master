/* v37.168 Le tri par l'IA ne s'étouffe plus — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.167 L'IA trie les sources proposées";`, `const CURRENT_VERSION = "37.168 Le tri par l'IA ne s'étouffe plus";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.167 L'IA trie les sources proposées", date: "2026-12-02", changes: [`,
`                    const CHANGELOG = [
        { version: "37.168 Le tri par l'IA ne s'étouffe plus", date: "2026-12-02", changes: [
            "🎯 « Sélection par pertinence indisponible (Failed to fetch) — tri habituel » : le tri des actualités par l'IA réutilisait TOUJOURS la même conversation de l'agent, qui recharge ses 8 derniers messages. Chaque tri emportait donc les listes de 50 articles des tris précédents : la demande grossissait à chaque recherche jusqu'à casser. Chaque tri (actualités et sources proposées) part maintenant dans une conversation neuve, sans historique, et une coupure réseau est retentée une fois avant de se rabattre sur le tri habituel.",
        ] },
        { version: "37.167 L'IA trie les sources proposées", date: "2026-12-02", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.168');
