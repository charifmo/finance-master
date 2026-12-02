/* v37.167 L'IA trie les sources proposées — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.166 Une veille qui ramène plus";`, `const CURRENT_VERSION = "37.167 L'IA trie les sources proposées";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.166 Une veille qui ramène plus", date: "2026-12-02", changes: [`,
`                    const CHANGELOG = [
        { version: "37.167 L'IA trie les sources proposées", date: "2026-12-02", changes: [
            "🤖 « POURQUOI JE DOIS DÉCIDER MANUELLEMENT SUR TOUTES CES SOURCES ALORS QU'UN CHECK AVEC L'IA PEUT DÉCIDER ? » — à l'ouverture de « 🧭 Sources proposées », l'agent (le même qui trie déjà les articles) lit chaque proposition : son site, son type, ses titres d'exemple, et le bien. Il ACCEPTE celles qui couvrent la commune ou la zone (presse locale, page de la commune, organisme public, annonces de la zone), ÉCARTE les autres (homonyme, autre ville, site généraliste, annuaire…) et ne vous laisse que les cas douteux, avec son avis. Chaque choix garde sa raison (« 🤖 acceptée par l'IA : … ») et reste réversible : « Retirer » pour une acceptée, « Accepter quand même » dans « Écartées par l'IA ». Un bouton « 🤖 Faire trier par l'IA » relance le tri. L'IA ne touche jamais une source que vous avez déjà décidée.",
            "⛔ « Passage impossible : accepted → accepted » : un double appui sur Accepter envoyait deux décisions. Les boutons se figent pendant l'envoi, et une source déjà dans l'état voulu n'est plus une erreur.",
        ] },
        { version: "37.166 Une veille qui ramène plus", date: "2026-12-02", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.167');
