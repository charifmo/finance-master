/**
 * v37.219 — « le voyage se crée par défaut avec la valeur calculée, à chaque modif le calcul change et le voyage est modifié
 * dans les chocs ; où est le calendrier du jour 1 au jour X ? » — et « j'ai fait undo et l'histo est perdu ».
 *   A. le calendrier : 1er appui = départ, 2e appui = retour ; jours numérotés ; la ligne « Voyage » naît dans le Flux au budget calculé ;
 *   B. la destination renomme la ligne ; changer les dates ou suspendre une catégorie recalcule et réécrit la ligne ;
 *   C. un budget tapé est gardé (les dates n'y touchent plus) ; « ↺ Revenir au calculé » ;
 *   D. un retour avant le départ remet les dates dans l'ordre ;
 *   E. une modification après un Annuler ne perd plus les pas annulés ; le bouton « Historique » est écrit en toutes lettres.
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
console.log('\n  VOYAGE · ABSENCE : BUDGET CALCULÉ, CALENDRIER, HISTORIQUE\n  ' + '─'.repeat(80));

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
    if (p === '/finance/sauvegardes.php') {
        if (req.method === 'GET') return s(200, JSON.stringify({ ok: true, sauvegardes: [
            { id: 'ici:manuel_20261221_100000.json.gz', nom: 'manuel_20261221_100000.json.gz', type: 'manuel', quand: '2026-12-21T10:00:00+01:00', octets: 50000, lisible: true, comptes: 2, annees: 1, operations: 12, restaurable: true },
            { id: 'ici:finance_data_20261215_000000.json', nom: 'finance_data_20261215_000000.json', type: 'auto', quand: '2026-12-15T00:00:00+01:00', octets: 2, lisible: true, comptes: 0, annees: 0, operations: 0, restaurable: false }] }));
        let b = ''; req.on('data', c => b += c); req.on('end', () => { const j = JSON.parse(b || '{}'); appelsSauvegarde.push(j);
            if (j.action === 'creer') return s(200, JSON.stringify({ ok: true, id: 'ici:manuel_x.json.gz', nom: 'manuel_x.json.gz', comptes: 2, annees: 1, operations: 12, contenu: ['finance'] }));
            if (j.action === 'restaurer') return s(200, JSON.stringify({ ok: true, comptes: 2, annees: 1, sauvegarde_avant: 'avant-restauration_x.json.gz' }));
            s(400, '{"ok":false}'); }); return;
    }
    return s(200, '{"status":"ok"}');
});
const appelsSauvegarde = [];
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.clock.install({ time: new Date(2026, 9, 13, 12, 0, 0) });   // mardi 13 octobre 2026 (cycle : 27 sept. → 26 oct.)
    const erreurs = []; page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${srv.address().port}/finance/`, { waitUntil: 'load' });
    await page.clock.runFor(3000);
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.clock.runFor(2000);
    const avance = async (ms = 800) => { await page.clock.runFor(ms); await page.waitForTimeout(50); };
    const ligne = () => page.evaluate((ST) => { const st = eval(ST), si = st.soldesInitiaux, L = (st.donneesAnnuelles[2026].depensesIrregulieres || []).filter(d => d.voyage);
        return { n: L.length, nom: L[0] && L[0].nom, montant: L[0] && L[0].montant, mois: L[0] && L[0].mois, jour: L[0] && L[0].jourPrevu, du: si.voyageDebut, au: si.voyageFin, calc: st.voyageBudgetCalcule, auto: st.voyageBudgetAuto }; }, ST);

    // A. le calendrier
    await page.evaluate((ST) => { const st = eval(ST); st.appMode = 'reel'; st.activeTab = 'pilotage'; }, ST);
    await avance();
    const ouvert = await page.evaluate(() => { const b = document.querySelector('[data-ouvrir-voyage]'); if (!b) return false; b.click(); return true; });
    await avance(300);
    v('   v37.220 : « ✈️ Voyage » en tête du Pilotage ouvre l\u2019écran du voyage ; sans dates, le calendrier est déjà déplié', ouvert && await page.isVisible('[data-voyage-fenetre] [data-voyage-cal]'), String(ouvert));
    if (ouvert) { if (!(await page.isVisible('[data-voyage-cal]'))) await page.click('[data-voyage-cal-bouton]'); }
    else await page.evaluate((ST) => eval(ST).ouvrirCalVoyage(), ST);
    await avance(300);
    const cal0 = await page.evaluate((ST) => ({ titre: eval(ST).calVoyage.titre, ouvert: eval(ST).calVoyageOuvert, dom: !!document.querySelector('[data-voyage-cal]') }), ST);
    if (cal0.dom) { await page.click('[data-voyage-jour="2026-10-15"]'); await avance(200); }
    else await page.evaluate((ST) => eval(ST).choisirJourVoyage('2026-10-15'), ST);
    const aide = await page.evaluate(() => (document.querySelector('[data-voyage-cal-aide]') || {}).textContent || '');
    if (cal0.dom) { await page.click('[data-voyage-jour="2026-10-21"]'); await avance(); }
    else await page.evaluate((ST) => eval(ST).choisirJourVoyage('2026-10-21'), ST);
    await avance();
    const a = await ligne();
    const nums = await page.evaluate((ST) => eval(ST).calVoyage.cases.filter(c => c.num).map(c => c.num).join(','), ST);
    v('A. le calendrier s\u2019ouvre sur octobre 2026', cal0.ouvert && /octobre 2026/.test(cal0.titre), JSON.stringify(cal0));
    v('   1er appui = départ (« touche le dernier jour »), 2e = retour : 15 → 21 oct.', /DERNIER jour/.test(aide) && a.du === '2026-10-15' && a.au === '2026-10-21', JSON.stringify([aide, a]));
    v('   les jours du voyage sont numérotés J1 → J7', nums === '1,2,3,4,5,6,7', nums);
    v('   la ligne « Voyage » naît dans le Flux au budget CALCULÉ (> 0), le 15 oct.', a.n === 1 && a.nom === 'Voyage' && a.calc > 0 && a.montant === a.calc && a.mois === 10 && a.jour === 15 && a.auto, JSON.stringify(a));

    // B. destination, dates, catégories
    await page.evaluate((ST) => eval(ST).setVoyage('voyageDestination', 'Marrakech'), ST); await avance();
    const b1 = await ligne();
    v('B. la destination renomme la ligne (« Voyage Marrakech »), même montant', b1.n === 1 && b1.nom === 'Voyage Marrakech' && b1.montant === a.montant, JSON.stringify(b1));
    await page.evaluate((ST) => eval(ST).setVoyage('voyageFin', '2026-10-24'), ST); await avance();
    const b2 = await ligne();
    v('   retour repoussé au 24 : le calcul monte et la ligne suit', b2.calc > b1.calc && b2.montant === b2.calc, JSON.stringify([b1.calc, b2]));
    await page.evaluate((ST) => eval(ST).toggleSuspendreAbsence('sante'), ST); await avance(1500);
    const b3 = await ligne();
    v('   « Santé » suspendue aussi : le calcul monte encore, la ligne suit', b3.calc > b2.calc && b3.montant === b3.calc, JSON.stringify([b2.calc, b3]));
    await page.evaluate((ST) => eval(ST).toggleSuspendreAbsence('sante'), ST); await avance(1500);
    const b4 = await ligne();
    v('   « Santé » remise : retour au montant d\u2019avant', b4.montant === b2.calc, JSON.stringify(b4));

    // C. budget à la main
    await page.evaluate((ST) => eval(ST).setVoyage('voyageBudget', '5000'), ST); await avance();
    await page.evaluate((ST) => eval(ST).setVoyage('voyageFin', '2026-10-22'), ST); await avance(1500);
    const c1 = await ligne();
    const manuel = await page.evaluate(() => !!document.querySelector('[data-voyage-budget-manuel]'));
    v('C. 5 000 tapés : gardés même si les dates changent (« ✏️ fixé à la main »)', c1.montant === 5000 && !c1.auto && c1.au === '2026-10-22' && manuel, JSON.stringify([c1, manuel]));
    await page.evaluate((ST) => eval(ST).remettreBudgetVoyageAuto(), ST); await avance();
    const c2 = await ligne();
    v('   « ↺ Revenir au calculé » : la ligne reprend le calcul', c2.auto && c2.montant === c2.calc && c2.calc > 0 && c2.calc < b2.calc, JSON.stringify(c2));

    // D. retour avant le départ
    await page.evaluate((ST) => eval(ST).setVoyage('voyageFin', '2026-10-10'), ST); await avance();
    const d1 = await ligne();
    v('D. un retour (10 oct.) avant le départ (15) : les dates s\u2019inversent (10 → 15)', d1.du === '2026-10-10' && d1.au === '2026-10-15' && d1.n === 1, JSON.stringify(d1));

    // E. historique
    const e0 = await page.evaluate((ST) => { const st = eval(ST); return { n: st.historiqueListe.length, idx: st.undoCount }; }, ST);
    await page.evaluate((ST) => eval(ST).undo(), ST); await avance(1600);
    await page.evaluate((ST) => eval(ST).undo(), ST); await avance(1600);
    const e1 = await page.evaluate((ST) => ({ redo: eval(ST).redoCount }), ST);
    await page.evaluate((ST) => eval(ST).setVoyage('voyageDestination', 'Tanger'), ST); await avance(1600);
    const e2 = await page.evaluate((ST) => { const st = eval(ST); st.historiqueOuvert = true; return { total: st._history ? null : null }; }, ST);
    await avance(300);
    const e3 = await page.evaluate((ST) => { const st = eval(ST); const L = st.historiqueListe; return { n: L.length, libs: L.slice(0, 4).map(x => x.lib), annules: L.filter(x => x.annule).length, redo: st.redoCount }; }, ST);
    v('E. 2 Annuler puis une modification : rien n\u2019est perdu (pas annulés toujours listés)', e1.redo === 2 && e3.libs.some(l => /Retour à l.état/.test(l)) && /Tanger/.test(e3.libs[0]) && e3.n >= 3, JSON.stringify([e0, e1, e3]));
    await page.evaluate((ST) => { eval(ST).historiqueOuvert = false; }, ST); await avance(200);
    const bouton = await page.evaluate(() => { const b = document.querySelector('[data-historique-bouton]'); return b ? b.textContent.replace(/\s+/g, ' ').trim() : null; });
    v('   le bouton « 🕘 Histo » est écrit en toutes lettres', !!bouton && /Histo/.test(bouton), String(bouton));
    // F. backup / restauration par l'interface
    await page.click('[data-menu-donnees-bouton]'); await avance(200);
    await page.click('[data-menu-sauvegardes]'); await avance(500);
    const f0 = await page.evaluate(() => [...document.querySelectorAll('[data-sauvegarde-ligne]')].map(l => [l.dataset.id, !!l.querySelector('[data-sauvegarde-restaurer]'), l.textContent.replace(/\s+/g, ' ')]));
    v('F. menu ⋯ › « Sauvegardes » : la liste ; la vide est « non restaurable », sans bouton', f0.length === 2 && f0[0][1] && !f0[1][1] && /non restaurable/.test(f0[1][2]), JSON.stringify(f0));
    await page.click('[data-sauvegarde-creer]'); await avance(800);
    const f1 = await page.evaluate(() => (document.querySelector('[data-sauvegardes-message]') || {}).textContent || '');
    v('   « 💾 Faire un backup maintenant » : fait, et dit ce qu\u2019il contient', appelsSauvegarde.some(a => a.action === 'creer') && /Backup fait : 2 comptes/.test(f1), f1);
    await page.click('[data-sauvegarde-restaurer]'); await avance(200);
    const f2 = await page.evaluate(() => (document.querySelector('[data-sauvegarde-confirmation]') || {}).textContent || '');
    const avantConfirm = appelsSauvegarde.filter(a => a.action === 'restaurer').length;
    await page.click('[data-sauvegarde-annuler]'); await avance(200);
    const f3 = await page.evaluate(() => !document.querySelector('[data-sauvegarde-confirmation]'));
    v('   « ↩️ Restaurer » demande d\u2019abord confirmation (rien envoyé) ; « Non » l\u2019annule', /Remplacer TOUTES les données/.test(f2) && /12 opérations/.test(f2) && avantConfirm === 0 && f3, JSON.stringify([f2, avantConfirm, f3]));
    await page.click('[data-sauvegarde-restaurer]'); await avance(200);
    await page.click('[data-sauvegarde-confirmer]'); await avance(400);
    const f4 = appelsSauvegarde.filter(a => a.action === 'restaurer');
    v('   « Oui, restaurer » : envoyé avec la confirmation et le bon id', f4.length === 1 && f4[0].confirmation === 'RESTAURER' && f4[0].id === 'ici:manuel_20261221_100000.json.gz', JSON.stringify(f4));
    v('   aucune erreur JavaScript', !erreurs.length, erreurs.join(' | ').slice(0, 300));
} catch (e) {
    ko++; console.log('  ❌ exception :', String(e).slice(0, 400));
} finally {
    await browser.close(); srv.close();
}
console.log(ko ? `\n  ❌ ${ko} contrôle(s) en échec\n` : '\n  ✅ TOUT PASSE\n');
process.exit(ko ? 1 : 0);
