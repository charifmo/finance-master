/* v37.205 Choisir = prévu — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.204 Semaines vides à renseigner";`, `const CURRENT_VERSION = "37.205 Choisir = prévu";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.204 Semaines vides à renseigner", date: "2026-12-10", changes: [`,
`                    const CHANGELOG = [
        { version: "37.205 Choisir = prévu", date: "2026-12-10", changes: [
            "🛋️ « J'AI FAIT PLEIN DE CHANGEMENTS ET LE RESTE NE CHANGE PAS — JE DOIS PAS ENGAGER AVANT QUE TU COMMENCES LE CALCUL, IL FAUT JUSTE CHOISIR POUR MARQUER PRÉVU » — Studio › Ameublement : choisir Bas, Moyen, Haut ou un montant suffit, le total ET le reste à payer suivent tout de suite. Sur un article déjà engagé, changer le choix change aussi le montant engagé (avant : l'engagé figé gagnait, le choix ne faisait plus rien).",
            "DEUX FAUTES DE CALCUL CORRIGÉES — 1) une date de livraison engageait l'article toute seule ; elle est maintenant notée (calendrier, « À livrer ») sans rien engager. 2) « Déjà payé » laissé vide comptait l'article comme TOUT PAYÉ : il compte maintenant 0 (« Tout est payé » le solde d'un appui). Tes engagements existants sans « déjà payé » repassent donc à 0 payé : le « déjà payé » et le reste à payer redeviennent justes ; saisis ce que tu as vraiment versé.",
            "Partout pareil : l'appli Studio seule, le serveur (une date seule est gardée sans montant), l'export tableur, le fichier pour Claude et le Suivi en PDF.",
        ] },
        { version: "37.204 Semaines vides à renseigner", date: "2026-12-10", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.205 Choisir = prévu');
