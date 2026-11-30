/* v37.166 Les semaines vides : à renseigner — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi";`, `const CURRENT_VERSION = "37.166 Les semaines vides : à renseigner";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi", date: "2026-11-30", changes: [`,
`                    const CHANGELOG = [
        { version: "37.166 Les semaines vides : à renseigner", date: "2026-11-30", changes: [
            "🕳️ « NON : ON AVAIT DIT QUE TU LE SURLIGNES ET QUE TU ME DIS EN HAUT, COMME ALERTE : VOICI LES RÉSIDUS, SONT-ILS PAYÉS OU REPORTÉS ? » — une ligne laissée vide dans une semaine écoulée ne compte PLUS son prévu (l'appli ne suppose plus « dépensé normalement », règle v37.31 retirée) : elle vaut 0 en attendant, elle est surlignée dans la Météo (« ⚠️ à renseigner ») et listée en haut du Pilotage, dans « 🕳️ À renseigner — semaines écoulées sans saisie ».",
            "DEUX NOTIONS, DEUX BANDEAUX — le CYCLE DE PAIEMENT (de la paie à la veille de la suivante) : ses lignes datées non réglées arrivent au cycle suivant dans « ⏮️ Restés sans suite » (v37.152). Ses SOUS-CYCLES DE DÉPENSE (les semaines des enveloppes, coupées par la paie) : leurs cases restées vides arrivent dans « 🕳️ À renseigner », pendant le cycle.",
            "TROIS GESTES par case — ✓ Dépensé : le montant tapé (prérempli au prévu) devient la saisie de la semaine. ↪ Reporter, OÙ ON VEUT (« c'est moi qui choisis ») : sur une semaine suivante du même cycle (le reste s'ajoute au prévu de cette case-là ; le budget du cycle ne bouge pas) ou sur un cycle de paiement, celui-ci ou un suivant (le reste devient une dépense exceptionnelle, la case est close). 🔒 Rien dépensé : la case est close, son prévu libéré. La semaine en cours annonce ce qui sera à renseigner à sa clôture.",
            "PREUVE — nouvelle suite test_semaines_a_renseigner.mjs (vrai navigateur, horloges fixes mercredi 21 et dimanche 18 oct. 2026, 21 contrôles) : 911 + 1 594 de cases vides, engagé 0, enveloppe entière ; bandeau (8 cases, 2 505 DH, cibles 19 · 26 oct. · 2 nov. puis cycles) ; Marjane 450 et L7m au prévu (engagé 850) ; SORTIES close (228 libérés) ; ESSENCE 111 reportée sur la semaine du 19 (194 + 111 = 305, puis annulée) ; Marjane au cycle de décembre et L7m à ce cycle (deux dépenses exceptionnelles). Remplace « semaine écoulée sans saisie = son prévu » ; Clôture, Reste à dépenser et Semaine saisie en partie recalculées à la main sur la nouvelle règle, sans en affaiblir aucune. Rayons X : date figée (fixture et horloge), la suite ne dépend plus du jour.",
        ] },
        { version: "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi", date: "2026-11-30", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.166');
