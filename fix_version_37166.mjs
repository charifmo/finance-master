/* v37.166 Une veille qui ramène plus — bump de version + entrée de changelog. */
import { readFileSync, writeFileSync } from 'node:fs';
const F = 'index.html';
let src = readFileSync(F, 'utf8');
const sub = (label, anchor, replacement) => {
    const n = src.split(anchor).length - 1;
    if (n !== 1) { console.error(`✖ ${label} : ${n} ancre(s), 1 attendue`); process.exit(1); }
    src = src.replace(anchor, replacement);
};
sub('CURRENT_VERSION', `const CURRENT_VERSION = "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi";`, `const CURRENT_VERSION = "37.166 Une veille qui ramène plus";`);
sub('CHANGELOG',
`                    const CHANGELOG = [
        { version: "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi", date: "2026-11-30", changes: [`,
`                    const CHANGELOG = [
        { version: "37.166 Une veille qui ramène plus", date: "2026-12-02", changes: [
            "🔎 « TU DOIS REVOIR LA RECHERCHE EN EFFICACITÉ : ÇA NE RESSORT PRESQUE PAS DE NOUVEAUX RÉSULTATS » — quatre trous bouchés. 1) Le lieu n'était JAMAIS cherché seul dans toute la presse (toujours « lieu + PA / LGV / Grand Stade… ») : un article qui nomme la commune sans ces mots n'était même pas demandé. Le lieu seul passe maintenant en premier, en français et en arabe. 2) Le nom français dans ses autres graphies (« Wahat Sidi Brahim », « Ouahat Sidi Ibrahim », Oulad / Ouled…), comme l'arabe avec et sans hamza.",
            "3) La page Facebook de la commune (et tout groupe ou page précis) : on exigeait que chaque publication répète le nom de la commune — 6 trouvées, 0 gardée. La page est cherchée seule et ses publications comptent comme parlant du lieu. 4) Brave Search, le seul moteur web qui répond depuis le serveur, cherche aussi le lieu lui-même (recherche web ET recherche d'actualités) ; Bing (web), qui ne rendait rien, n'est plus interrogé quand Brave est là. Les pages de recherche des sites ont 12 s au lieu de 8 (elles expiraient).",
        ] },
        { version: "37.165 Chaque ligne au prorata ou à son jour, les 15 j aussi", date: "2026-11-30", changes: [`);
writeFileSync(F, src);
console.log('✔ version 37.166');
