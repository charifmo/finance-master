/* v37.159 Moins d'annonces, plus claires — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.158 Copier une année, en choisissant quoi";`, `const CURRENT_VERSION = "37.159 Moins d'annonces, plus claires";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.158 Copier une année, en choisissant quoi", date: "2026-11-27", changes: [`,
`                    const CHANGELOG = [
        { version: "37.159 Moins d'annonces, plus claires", date: "2026-11-28", changes: [
            "🤫 « C'EST TROP LOURD CES ANNONCES, EN PLUS JE NE SAIS PAS CE QU'ELLES FONT CONCRÈTEMENT, ET C'EST QUOI CE BOUTON D'ANNULER EN HAUT DE LA PAGE ? » — au Calendrier, l'en-tête d'un mois ne porte plus qu'une petite pastille « 🤖 2 » (le détail au survol) ; dans le mois, une ligne discrète par effet, dite en clair : « Épargne « Epargne urgence » : 14 250 DH versés ce mois au lieu de 5 000 DH », « Virement ajouté : … », « Ancien virement supprimé (remplacé) : … », « Virement remplacé par l'épargne « … » : … », « Doublon supprimé : … » ; qui l'a fait et quand, au survol.",
            "LE BOUTON DU HAUT — « ↩ Annuler la copie de 2026 » devient un rappel discret : « 📋 copié de 2026 le jj/mm/aaaa · défaire · ✕ », expliqué au survol (« vous avez copié des lignes de 2026 vers 2027 avec Copier vers… ») ; « défaire » demande d'abord (les changements faits depuis dans l'année seraient perdus) ; « ✕ » garde la copie et efface le rappel. Au passage : ce rappel ne pouvait pas s'afficher (une fonction au nom commençant par « _ » n'est pas lisible depuis l'écran) — corrigé.",
            "PREUVE — test_operations_auto.mjs (pastille et lignes en clair) ; test_copie_annee.mjs (section F : le rappel, sa bulle, « défaire » qui demande — refusé, rien ne bouge —, « ✕ » qui garde la copie).",
        ] },
        { version: "37.158 Copier une année, en choisissant quoi", date: "2026-11-27", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.159');
