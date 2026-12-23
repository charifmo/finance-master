/**
 * v37.218 — « undo et redo ne marchent pas bien, n'affichent pas quelle opération est dans l'historique, pas de bon tampon ».
 * Vérifie, sur un téléphone de 390 px :
 *   A. taper dans UN champ (trois valeurs à 150 ms d'intervalle) = UN seul pas ; un autre champ après une pause = un nouveau pas ;
 *   B. chaque pas a un libellé (rubrique, nom, champ, avant → après) et une heure hh:mm:ss ;
 *   C. le bouton 🕘 ouvre la liste : « ← ici » sur l'état actuel, un appui sur une ligne y revient, les pas d'après sont grisés ;
 *   D. Annuler / Rétablir disent ce qu'ils ont fait (bandeau) et remettent les bonnes valeurs.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(70)} ${ok ? '' : d}`); };
console.log('\n  ANNULER / RÉTABLIR : UN HISTORIQUE LISIBLE\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')) && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));
if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    process.exit(0);
}
const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
if (!fx.donneesAnnuelles[2027]) fx.donneesAnnuelles[2027] = JSON.parse(JSON.stringify(fx.donneesAnnuelles[2026]));   // v37.224 : le cycle de janvier vit dans 2027
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/save_data.php') {
        if (req.method === 'POST') { req.resume(); req.on('end', () => s(200, JSON.stringify({ status: 'ok', version: 'v' + Date.now() }))); return; }
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Finance-Version': 'v0', 'X-Finance-Mode': 'postgres' }); return res.end(JSON.stringify(fx));
    }
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const erreurs = []; page.on('pageerror', e => erreurs.push(String(e)));
    await page.goto(`http://127.0.0.1:${srv.address().port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.waitForTimeout(1200);
    const n0 = await page.evaluate((ST) => eval(ST).undoCount, ST);
    const base0 = await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].revenus.salaire.base, ST);

    //  A. une saisie qui continue dans le même champ = un pas
    for (const x of [1, 12, 123]) { await page.evaluate(({ ST, x }) => { eval(ST).donneesAnnuelles[2026].revenus.salaire.base = x; }, { ST, x }); await page.waitForTimeout(150); }
    const nA = await page.evaluate((ST) => eval(ST).undoCount, ST);
    await page.waitForTimeout(1700);
    const solde0 = await page.evaluate((ST) => eval(ST).comptes[0].solde, ST);
    await page.evaluate((ST) => { eval(ST).comptes[0].solde = 4242; eval(ST).handleDataChange(); }, ST);
    await page.waitForTimeout(300);
    const nB = await page.evaluate((ST) => eval(ST).undoCount, ST);
    v('A. trois valeurs tapées dans un champ = 1 pas ; un autre champ après une pause = 1 pas de plus', nA === n0 + 1 && nB === n0 + 2, JSON.stringify({ n0, nA, nB }));

    //  B. les libellés
    const lib = await page.evaluate((ST) => ({ undo: eval(ST).libUndo, titre: document.querySelector('[data-historique-bouton-mobile]') ? 'ok' : null }), ST);
    v('B. « Annuler » sait ce qu\'il annule : Comptes « … » : solde … → 4 242 DH', /^Comptes « .+ » : solde .+ → 4 242 DH$/.test(lib.undo), JSON.stringify(lib));

    //  C. la liste
    await page.click('[data-historique-bouton-mobile]'); await page.waitForTimeout(200);
    const L = await page.evaluate(() => [...document.querySelectorAll('[data-historique-etape]')].map(b => ({ i: +b.dataset.historiqueEtape, c: !!b.dataset.courant, t: b.textContent.replace(/\s+/g, ' ').trim() })));
    const etapeSal = L.find(e => /Revenus 2026/.test(e.t));
    v('C. 🕘 : la liste, du plus récent au plus ancien, avec l\'heure (hh:mm:ss) et « ← ici » sur le dernier pas',
      L.length === nB + 1 && L[0].c && /← ici/.test(L[0].t) && L.every(e => /^\d\d:\d\d:\d\d/.test(e.t)) && etapeSal && /montant .* → 123 DH/.test(etapeSal.t), JSON.stringify(L.slice(0, 3)));
    //  un appui sur le pas d'avant les revenus y revient
    await page.click(`[data-historique-etape="${etapeSal.i - 1}"]`); await page.waitForTimeout(400);
    const C2 = await page.evaluate((ST) => ({ base: eval(ST).donneesAnnuelles[2026].revenus.salaire.base, solde: eval(ST).comptes[0].solde, toast: (document.querySelector('[data-undo-toast]') || {}).textContent || '',
        ici: (document.querySelector('[data-historique-etape][data-courant]') || {}).dataset?.historiqueEtape, grises: [...document.querySelectorAll('[data-historique-etape] .line-through')].length }), ST);
    v('  → un appui sur une ligne y revient : valeurs d\'avant, 2 pas grisés, le bandeau le dit',
      C2.base === base0 && C2.solde === solde0 && Number(C2.ici) === etapeSal.i - 1 && C2.grises === 2 && /Revenu avant/.test(C2.toast), JSON.stringify(C2));

    //  D. Rétablir puis Annuler, avec le bandeau
    await page.evaluate((ST) => eval(ST).redo(), ST); await page.waitForTimeout(300);
    const D1 = await page.evaluate((ST) => ({ base: eval(ST).donneesAnnuelles[2026].revenus.salaire.base, toast: (document.querySelector('[data-undo-toast]') || {}).textContent || '' }), ST);
    await page.evaluate((ST) => eval(ST).redo(), ST); await page.waitForTimeout(300);
    await page.evaluate((ST) => eval(ST).undo(), ST); await page.waitForTimeout(300);
    const D2 = await page.evaluate((ST) => ({ solde: eval(ST).comptes[0].solde, toast: (document.querySelector('[data-undo-toast]') || {}).textContent || '' }), ST);
    v('D. Rétablir remet 123 (« ↪️ Rétabli : Revenus… ») ; Annuler retire le solde (« ↩️ Annulé : Comptes… »)',
      D1.base === 123 && /↪️ Rétabli : Revenus 2026/.test(D1.toast) && D2.solde === solde0 && /↩️ Annulé : Comptes/.test(D2.toast), JSON.stringify([D1, D2]));
    //  E. v37.221 — UN APPUI, UN GESTE : ce que l'appli change toute seule (total recalculé, budget du voyage, nom recopié, IA) n'est pas un pas
    const E = await page.evaluate(async (ST) => {
        const s = () => eval(ST), dors = (ms) => new Promise(r => setTimeout(r, ms)), D = () => s().donneesAnnuelles[s().moisBudgetaire.an], out = {};   // v37.224 : l'année du cycle, celle du voyage
        while (s().canRedo) { s().redo(); await dors(60); }
        await dors(1700);
        const cv = () => Object.values(D().chargesVariables)[0];
        //  un voyage pendant ce cycle, budget calculé : modifier une ligne du budget fait aussi bouger le montant du voyage
        cv().details = [{ id: 501, nom: 'marché', montant: 200, periode: 'semaine', categorieId: cv().categorieId }, { id: 502, nom: 'souk', montant: 100, periode: 'semaine', categorieId: cv().categorieId }];
        s().handleDataChange(); await dors(400);
        const b = s().moisBudgetaire, deb = new Date(b.an, b.mois - 1, 3), iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        s().setVoyage('voyageDestination', 'Agadir'); s().setVoyage('voyageDebut', iso(deb)); s().setVoyage('voyageFin', iso(new Date(b.an, b.mois - 1, 14))); await dors(1900);
        const ligneV = () => Object.values(s().donneesAnnuelles).flatMap(d => d.depensesIrregulieres || []).find(x => x.voyage);
        const n0 = s().undoCount; out.voyage0 = ligneV() && ligneV().montant;
        for (const x of [2, 25, 250]) { cv().details[0].montant = x; s().handleDataChange(); await dors(120); }
        await dors(300);
        out.pas = s().undoCount - n0; out.lib = s().libUndo; out.voyage1 = ligneV() && ligneV().montant; out.total1 = cv().valeur;
        s().undo(); await dors(300);
        out.retour = cv().details[0].montant; out.voyage2 = ligneV() && ligneV().montant;
        await dors(1700);
        //  un renommage (le nom est recopié dans les catégories)
        s().redo(); await dors(1700); const n1 = s().undoCount, f = () => Object.values(D().chargesFixes)[0], nom0 = f().label;
        f().label = nom0 + ' bis'; s().handleDataChange(); await dors(300); out.pasNom = s().undoCount - n1;
        //  un changement automatique qui arrive plus tard ne prend pas la place du geste
        await dors(1700); D().depensesIrregulieres[0].note = 'posée par l’appli'; s().changementAuto(); await dors(200);
        out.pasAuto = s().undoCount - n1; s().undo(); await dors(300); out.nom = f().label === nom0;
        return out; }, ST);
    v('E. modifier un montant pendant un voyage = UN pas (le total et le budget du voyage suivent)', E.pas === 1 && /marché/.test(E.lib) && /200 DH → 250 DH/.test(E.lib) && E.voyage0 !== E.voyage1, JSON.stringify(E));
    v('  → un seul ↩ remet le montant ET le budget du voyage', E.retour === 200 && E.voyage2 === E.voyage0, JSON.stringify(E));
    v('  → renommer = un pas ; un changement automatique arrivé après n\'en fait pas un, et ↩ annule bien le renommage', E.pasNom === 1 && E.pasAuto === 1 && E.nom, JSON.stringify(E));
    const larg = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    v('aucun défilement horizontal, aucune erreur JavaScript', larg && !erreurs.length, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
