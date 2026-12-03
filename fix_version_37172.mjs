/* v37.172 Un analyste foncier dédié — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.171 Une vraie note d'analyste";`, `const CURRENT_VERSION = "37.172 Un analyste foncier dédié";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.171 Une vraie note d'analyste", date: "2026-12-03", changes: [`,
`                    const CHANGELOG = [
        { version: "37.172 Un analyste foncier dédié", date: "2026-12-03", changes: [
            "🧠 « Sélection par pertinence indisponible (réponse sans notes lisibles) » ET « L'agent a répondu sans contenu exploitable » : les demandes de la veille partaient avec toutes les consignes du CFO budgétaire (ton de conversation, « recherche web en dernier recours »…) et TOUT votre budget en contexte. L'agent s'y perdait ou échouait. La veille a maintenant ses propres consignes — un analyste foncier, sans le budget — servies par le serveur : un simple git pull suffit, rien à refaire dans n8n.",
            "🔁 Si l'agent échoue quand même, la note est relancée une fois sur une conversation neuve (sans les longues analyses précédentes), et la carte affiche la VRAIE cause renvoyée par n8n au lieu de « sans contenu exploitable ». Pareil pour le tri : « l'agent n'a rien répondu : … » avec la cause.",
        ] },
        { version: "37.171 Une vraie note d'analyste", date: "2026-12-03", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.172');
