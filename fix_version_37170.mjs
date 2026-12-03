/* v37.170 Un CFO qui parle comme un humain — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.169 Les nouveaux d'abord, les annonces de l'axe";`, `const CURRENT_VERSION = "37.170 Un CFO qui parle comme un humain";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.169 Les nouveaux d'abord, les annonces de l'axe", date: "2026-12-03", changes: [`,
`                    const CHANGELOG = [
        { version: "37.170 Un CFO qui parle comme un humain", date: "2026-12-03", changes: [
            "🗣️ « MON CFO EST PLUTÔT ROBOTIQUE ; PLEIN DE CHAMPS AVEC DES TIRETS _ ; COMME S'IL NE COMPRENAIT PAS LE CONTEXTE » — ses consignes lui IMPOSAIENT « 3 paragraphes minimum, 3 recommandations chiffrées à chaque tour, cite la source » : d'où les blocs « 1. 2. 3. (Source : matrice_cash_flow_calculee…) » même pour un simple « je viens de corriger ». Réécrites : il répond d'abord à la question, la longueur suit la question (une confirmation = quelques lignes : ce qui a changé, si c'est bon, la suite), il suit la conversation au lieu de tout reprendre, et il ne cite plus jamais un nom technique. Si un nom technique passe quand même, la bulle le retire ou le traduit (« votre Relevé », « l'alimentation du Courant »).",
            "✅ « oui » → « Aucune simulation n'était en attente » : il demandait « Souhaitez-vous que je simule ? » sans rien préparer. Il simule maintenant directement ce qu'il recommande ; et un « oui » à une proposition non simulée lance la simulation au lieu de tomber dans le vide.",
        ] },
        { version: "37.169 Les nouveaux d'abord, les annonces de l'axe", date: "2026-12-03", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.170');
