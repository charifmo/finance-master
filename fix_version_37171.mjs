/* v37.171 Une vraie note d'analyste — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.170 Un CFO qui parle comme un humain";`, `const CURRENT_VERSION = "37.171 Une vraie note d'analyste";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.170 Un CFO qui parle comme un humain", date: "2026-12-03", changes: [`,
`                    const CHANGELOG = [
        { version: "37.171 Une vraie note d'analyste", date: "2026-12-03", changes: [
            "🧭 « JE VEUX REVOIR LA COPIE DE CETTE RECHERCHE POUR QUE CE SOIT UNE VRAIE INTELLIGENCE, MIEUX QUE DES RECHERCHES PERSO SUR INTERNET » — l'Intelligence Marché ne résume plus la presse : elle rend une NOTE D'ANALYSTE. Verdict avec le sens (↑ = ↓ ?), la raison et la confiance ; ce qui a changé depuis la note précédente ; un tableau des catalyseurs — chaque projet avec son stade réel (annoncé, à l'étude, budgété, appel d'offres, en chantier, livré), son lien avec la parcelle, son horizon, son effet et sa fiabilité (recoupé par plusieurs sources, source unique, non vérifié) ; la valeur face aux comparables et ce qui manque pour la valider ; les risques qui ont un indice (emprise, zonage, zone inondable, indivision) ; trois scénarios à 3–5 ans avec leur déclencheur, sans chiffre inventé ; ce qu'il faut surveiller ; et qui contacter.",
            "🤖 « Tri par l'IA impossible — réponse sans verdicts lisibles » : depuis les nouvelles consignes de ton, l'agent répondait parfois en phrases au lieu du JSON demandé. Les tâches de l'appli (« TÂCHE — ») sont maintenant exemptées de ces règles : JSON seul. L'appli lit aussi les réponses imparfaites (bloc de code, guillemets typographiques, « accepter / écarter » en toutes lettres, simple liste « [1] A — … ») et, si rien n'est lisible, relance une fois avec un rappel.",
        ] },
        { version: "37.170 Un CFO qui parle comme un humain", date: "2026-12-03", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.171');
