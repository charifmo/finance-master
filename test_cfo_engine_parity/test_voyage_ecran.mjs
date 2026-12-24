/**
 * v37.220 — « pourquoi il y a ici payé payé ? il faut revoir ce bug ! ça aussi (/ 15 j, / cycle) rentre dans le voyage ; par défaut je suspends
 * toute une catégorie, puis je peux personnaliser et décocher des sous-catégories ; donner au voyage une vraie place ; pourquoi les salaires
 * sont en bas alors qu'ils sont reçus au début ? pas clair, les cycles, sous-cycles, semaines ».
 *   A. l'écran du voyage : cases à trois états (tout · en partie · rien), lignes, budget = la somme des lignes ;
 *   B. les lignes / 15 j et / cycle suivent le voyage : une quinzaine entière dedans = 0, rien à payer ;
 *   C. la frise : revenus d'abord, groupes, axe à trois étages (cycle, quinzaines, semaines), cases alignées sur l'axe ;
 *   D. « ☐ À payer » / « ☑ Payé » : l'état vrai, jamais « payé » sur ce qui ne l'est pas ;
 *   E. on y entre de partout ; l'historique nomme la case touchée ; Annuler la remet.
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
console.log('\n  L\'ÉCRAN DU VOYAGE · LA FRISE DU CYCLE LISIBLE\n  ' + '─'.repeat(80));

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
const L = (id, nom, montant, periode) => ({ id, nom, montant, periode, categorieId: 'cat_x_' + id });
fx.donneesAnnuelles['2026'].chargesVariables = {
    alimentation: { label: 'Alimentation', valeur: 0, periode: 'semaine', categorieId: 'cat_cv_alimentation', exceptions: [], details: [L(1, 'khdra', 200, 'semaine'), L(2, 'fakya', 150, 'semaine'), L(3, 'lhrri', 495, 'cycle'), L(4, 'kfta', 165, 'quinzaine')] },
    voiture: { label: 'Voiture', valeur: 0, periode: 'semaine', categorieId: 'cat_cv_voiture', exceptions: [], details: [L(7, 'essence', 300, 'semaine'), L(8, 'ghsil', 60, 'cycle')] },
    sante: { label: 'Santé', valeur: 0, periode: 'semaine', categorieId: 'cat_cv_sante', exceptions: [], details: [L(10, 'psy', 400, 'quinzaine'), L(11, 'medicaments', 200, 'cycle')] },
    factures: { label: 'Factures', valeur: 900, periode: 'mois', categorieId: 'cat_cv_factures', exceptions: [], details: [{ id: 20, nom: 'élec', montant: 400, periode: 'cycle' }, { id: 21, nom: 'internet', montant: 500, periode: 'cycle' }] },
};
//  le voyage de la capture : 2 → 28 déc., cycle 27 nov. → 26 déc., aujourd'hui le 22
Object.assign(fx.soldesInitiaux, { jourDePaie: 27, semaineMode: 'jour', voyageDebut: '2026-12-02', voyageFin: '2026-12-28', voyageDestination: 'Marrakech', voyageBudgetAuto: true });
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
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.setDefaultTimeout(8000);
    await page.clock.install({ time: new Date(2026, 11, 22, 12, 0, 0) });
    const erreurs = [], alertes = []; page.on('pageerror', e => erreurs.push(String(e)));
    page.on('console', m => { if (m.type() === 'warning' && /Vue warn/.test(m.text()) && /voyage|frise/i.test(m.text())) alertes.push(m.text().slice(0, 200)); });
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${srv.address().port}/finance/`, { waitUntil: 'load' });
    await page.clock.runFor(3000);
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.clock.runFor(2000);
    const avance = async (ms = 800) => { await page.clock.runFor(ms); await page.waitForTimeout(50); };
    const etat = () => page.evaluate((ST) => { const st = eval(ST), P = st.voyagePostes, dep = (st.donneesAnnuelles[2026].depensesIrregulieres || []).find(d => d.voyage), F = st.friseCycle;
        return JSON.parse(JSON.stringify({ calc: st.voyageBudgetCalcule, total: P.total, ligne: dep && dep.montant, lib: st.libUndo, nbCycles: P.nbCycles,
            cat: Object.fromEntries(P.liste.map(c => [c.key, { etat: c.etat, eco: c.eco, somme: c.lignes.reduce((t, l) => t + l.eco, 0), lignes: Object.fromEntries(c.lignes.map(l => [l.nom, [l.suspendue, l.eco]])) }])),
            frise: Object.fromEntries((F ? F.categories : []).map(c => [c.key, { budget: c.budget, etat: c.etatVoyage || null, lignes: Object.fromEntries(c.lignes.map(l => [l.nom, { env: l.enveloppe, cel: (l.cellules || []).map(x => x.prevu), susp: (l.cellules || []).map(x => !!x.suspendu), q: (l.quinzaines || []).map(q => [q.prevu, !!q.suspendu]) }])) }])) })); }, ST);
    const cocher = async (sel) => { await page.click(sel); await avance(2000); };
    const boite = (cat) => page.getAttribute(`[data-voyage-cat][data-cat="${cat}"]`, 'aria-checked');

    // A. l'écran du voyage
    await page.evaluate((ST) => { const st = eval(ST); st.choisirModeAffichage('expert'); st.appMode = 'reel'; st.activeTab = 'pilotage'; }, ST); await avance();
    v('A. le voyage en tête du Pilotage : une carte « Voyage à Marrakech · 27 j » (l\u2019ancien bloc replié n\u2019est plus là)',
      /Voyage à Marrakech · 27 j/.test(await page.textContent('[data-voyage-carte]')) && !(await page.$('details[data-voyage]')));
    await page.click('[data-voyage-carte]'); await avance(300);
    if (await page.$('[data-voyage-creer-ligne]')) await cocher('[data-voyage-creer-ligne]');
    const a0 = await etat();
    v('   d\u2019office : Alimentation et Voiture entièrement cochées, Santé non', await boite('alimentation') === 'true' && await boite('voiture') === 'true' && await boite('sante') === 'false', JSON.stringify(a0.cat));
    v('   le budget calculé = la somme des catégories = la somme de leurs lignes = la ligne du Flux',
      a0.calc > 0 && a0.calc === a0.total && a0.ligne === a0.calc && Object.values(a0.cat).reduce((t, c) => t + c.eco, 0) === a0.calc && Object.values(a0.cat).every(c => c.eco === c.somme), JSON.stringify(a0));
    v('   les factures ne sont pas dans la liste (elles continuent)', !('factures' in a0.cat), Object.keys(a0.cat).join());
    await page.click('[data-voyage-deplier][data-cat="alimentation"]'); await avance(200);
    await cocher('[data-voyage-ligne-case][data-poste="alimentation::1"]');
    const a1 = await etat();
    v('   khdra décochée : la catégorie passe « en partie » (–), le budget baisse exactement de khdra, le reste ne bouge pas',
      await boite('alimentation') === 'mixed' && a1.cat.alimentation.etat === 'partiel' && !a1.cat.alimentation.lignes.khdra[0] && a0.calc - a1.calc === a0.cat.alimentation.lignes.khdra[1] && a1.ligne === a1.calc
      && a1.cat.alimentation.lignes.fakya[1] === a0.cat.alimentation.lignes.fakya[1] && a1.cat.voiture.eco === a0.cat.voiture.eco, JSON.stringify([a0, a1]));
    v('   l\u2019historique nomme la case : « ✈️ Voyage « khdra » : continue normalement »', /Voyage « khdra » : continue normalement/.test(a1.lib), a1.lib);
    await page.click('[data-voyage-deplier][data-cat="sante"]'); await avance(200);
    await cocher('[data-voyage-ligne-case][data-poste="sante::10"]');
    const a2 = await etat();
    v('   psy seule cochée dans une catégorie qui continue : Santé « en partie », le budget monte de psy', await boite('sante') === 'mixed' && a2.calc - a1.calc === a2.cat.sante.lignes.psy[1] && a2.cat.sante.lignes.psy[1] > 0 && a2.cat.sante.lignes.medicaments[1] === 0, JSON.stringify(a2.cat.sante));
    await cocher('[data-voyage-cat][data-cat="alimentation"]');
    const a3 = await etat();
    v('   la case « en partie » touchée : toute la catégorie se coche (khdra comprise)', await boite('alimentation') === 'true' && a3.cat.alimentation.lignes.khdra[0] && a3.cat.alimentation.eco === a0.cat.alimentation.eco, JSON.stringify(a3.cat.alimentation));
    await cocher('[data-voyage-ligne-case][data-poste="sante::11"]');
    v('   psy puis medicaments cochées une à une : la catégorie devient « tout »', await boite('sante') === 'true');
    await cocher('[data-voyage-cat][data-cat="sante"]');
    v('   touchée encore : plus rien de suspendu dans Santé', await boite('sante') === 'false' && (await etat()).cat.sante.eco === 0);
    await cocher('[data-voyage-tout]');
    v('   « Tout cocher » : tout est suspendu', (await page.$$eval('[data-voyage-cat]', l => l.map(x => x.getAttribute('aria-checked')).join())) === (await page.$$eval('[data-voyage-cat]', l => l.map(() => 'true').join())), JSON.stringify(await page.$$eval('[data-voyage-cat]', l => l.map(x => x.dataset.cat + ':' + x.getAttribute('aria-checked')))));
    await page.evaluate((ST) => eval(ST).undo(), ST); await avance(2500);
    const a4 = await etat();
    v('   Annuler : la case d\u2019avant revient, et le budget avec', await boite('sante') === 'false' && a4.calc === a0.calc && a4.ligne === a0.calc, JSON.stringify([a4.calc, a4.ligne, a0.calc]));

    // B. / 15 j et / cycle dans le voyage (cycle du 27 nov. : 1re quinzaine 27 nov. → 13 déc., 2e 14 → 26 déc., entièrement en voyage)
    await page.evaluate((ST) => { eval(ST).friseOuverte = true; }, ST); await avance();
    a4.frise = (await etat()).frise;
    await page.evaluate((ST) => { eval(ST).friseOuverte = false; }, ST); await avance(300);
    const f = a4.frise.alimentation;
    v('B. « / 15 j » : la 2ᵉ quinzaine est entièrement en voyage → 0, « suspendu » ; la 1ʳᵉ reste due (165)', JSON.stringify(f.lignes.kfta.q) === JSON.stringify([[165, false], [0, true]]) && f.lignes.kfta.env === 165, JSON.stringify(f.lignes.kfta));
    v('   « / cycle » : lhrri ne garde que les jours de présence (5 j sur 30 : 495 → 82 ou 83)', [82, 83].includes(f.lignes.lhrri.env), JSON.stringify(f.lignes.lhrri));
    v('   « / sem » : les semaines entièrement en voyage tombent à 0, celles où l\u2019on est là restent dues', JSON.stringify(f.lignes.khdra.cel.slice(0, 2)) === '[200,200]' && f.lignes.khdra.cel.slice(2).every(x => x === 0) && f.lignes.khdra.susp.slice(2).every(Boolean), JSON.stringify(f.lignes.khdra));
    v('   Santé continue : psy garde ses deux quinzaines (400 + 400)', JSON.stringify(a4.frise.sante.lignes.psy.q) === JSON.stringify([[400, false], [400, false]]), JSON.stringify(a4.frise.sante));
    v('   le total de chaque catégorie de la frise = la somme de ses lignes (± 1)', ['alimentation', 'voiture', 'sante'].every(k => Math.abs(a4.frise[k].budget - Object.values(a4.frise[k].lignes).reduce((t, l) => t + (l.env || l.cel.reduce((x, y) => x + y, 0)), 0)) <= 1), JSON.stringify(a4.frise));

    // C. la frise
    await page.click('[data-voyage-vers-frise]'); await page.evaluate((ST) => { eval(ST).friseZoom = null; }, ST); await avance(800);
    const c = await page.evaluate(() => {
        const t = (e) => e ? e.textContent.replace(/\s+/g, ' ').trim() : '';
        return { cats: [...document.querySelectorAll('[data-frise-categorie]')].map(e => e.dataset.cat), groupes: [...document.querySelectorAll('[data-frise-groupe]')].map(e => e.dataset.groupe),
                 etages: [...document.querySelectorAll('[data-frise-etage]')].map(e => e.dataset.friseEtage), quinz: [...document.querySelectorAll('[data-frise-axe-quinzaine]')].map(e => [t(e), parseFloat(e.style.width)]),
                 sem: [...document.querySelectorAll('[data-frise-morceau]')].map(e => parseFloat(e.style.width)), qKfta: [...document.querySelectorAll('[data-frise-quinzaines][data-poste="alimentation::4"] [data-frise-quinzaine]')].map(e => [t(e), parseFloat(e.style.width), e.dataset.etat]),
                 qPsy: [...document.querySelectorAll('[data-frise-quinzaines][data-poste="sante::10"] [data-frise-quinzaine]')].map(e => [t(e), parseFloat(e.style.width), e.dataset.etat]),
                 cycle: t(document.querySelector('[data-frise-etage="cycle"]')), rythmes: [...document.querySelectorAll('[data-frise-ligne][data-poste^="alimentation"] [data-frise-rythme]')].map(t),
                 voyage: [...document.querySelectorAll('[data-frise-cat-voyage]')].map(e => e.closest('[data-frise-categorie]').dataset.cat + ':' + e.dataset.etat), texte: t(document.querySelector('[data-frise]')) };
    });
    v('C. les revenus en PREMIER, puis la vie courante, puis ce qui part tout seul', c.cats[0] === '__revenus' && c.groupes[0] === 'entrees' && c.groupes[1] === 'courant' && c.groupes[2] === 'office' && c.cats.indexOf('alimentation') < c.cats.indexOf('factures'), JSON.stringify([c.cats, c.groupes]));
    v('   l\u2019axe a trois étages : le cycle, ses 2 quinzaines, ses 5 semaines', c.etages.join() === 'cycle,quinzaine,semaine' && c.quinz.length === 2 && c.sem.length === 5 && /27 nov\..*Le cycle · 30 jours.*26 déc\./.test(c.cycle), JSON.stringify(c));
    v('   les quinzaines d\u2019une ligne sont pile sous celles de l\u2019axe', c.qKfta.length === 2 && c.qKfta.every((q, i) => Math.abs(q[1] - c.quinz[i][1]) < 0.01), JSON.stringify([c.qKfta, c.quinz]));
    v('   chaque ligne dit son rythme (2 × / sem, 1 × / 15 j, 1 × / cycle)', [...c.rythmes].sort().join('|') === '/ 15 j|/ cycle|/ sem|/ sem', c.rythmes.join('|'));
    v('   ✈️ sur les catégories suspendues, pas sur Santé', c.voyage.includes('alimentation:tout') && c.voyage.includes('voiture:tout') && !c.voyage.some(x => /^(sante|factures|__revenus):/.test(x)), c.voyage.join());

    // D. à payer / payé
    //  v37.234 : en voyage jusqu'à la paie, la 1ʳᵉ quinzaine de kfta (suspendue) n'attend plus de paiement : libérée. Psy (non suspendue) reste à payer.
    v('D. rien n\u2019est payé : aucun « payé » affiché sur une ligne ; psy dit « ☐ À payer » ; kfta : « ✈️ 165 libérés », puis « ✈️ suspendu »',
      c.qPsy.every(q => q[2] === 'apayer' && /☐ À payer/.test(q[0])) && c.qPsy.length === 2 && c.qKfta[0][2] === 'voyage' && /✈️ 165 libérés/.test(c.qKfta[0][0]) && !/À payer|Payé/.test(c.qKfta[0][0]) && c.qKfta[1][2] === 'voyage' && /✈️ suspendu/.test(c.qKfta[1][0]) && !/À payer|Payé/.test(c.qKfta[1][0]) && (await page.$$('[data-frise-quinzaine-annuler]')).length === 0, JSON.stringify([c.qKfta, c.qPsy]));
    await page.click('[data-frise-quinzaines][data-poste="sante::10"] [data-frise-quinzaine-payee]'); await avance();
    const q1 = await page.evaluate(() => { const e = document.querySelector('[data-frise-quinzaines][data-poste="sante::10"] [data-frise-quinzaine]'); return [e.dataset.etat, e.textContent.replace(/\s+/g, ' ').trim()]; });
    v('   cochée : « ☑ Payé », 400 / 400', q1[0] === 'paye' && /400 \/ 400/.test(q1[1]) && /☑ Payé/.test(q1[1]), JSON.stringify(q1));
    await page.click('[data-frise-quinzaines][data-poste="sante::10"] [data-frise-quinzaine-annuler]'); await avance();
    v('   décochée : « ☐ À payer » revient', (await page.getAttribute('[data-frise-quinzaines][data-poste="sante::10"] [data-frise-quinzaine]', 'data-etat')) === 'apayer');

    // E. on y entre de partout
    await page.click('[data-frise-voyage-regler]'); await avance(300);
    const e1 = await page.isVisible('[data-voyage-fenetre]'); await page.keyboard.press('Escape'); await avance(200);
    const ferme = !(await page.$('[data-voyage-fenetre]'));
    await page.evaluate((ST) => { const st = eval(ST); st.friseOuverte = false; st.choisirModeAffichage('simple'); }, ST); await avance(500);
    await page.click('[data-auj-voyage]'); await avance(300); const e2 = await page.isVisible('[data-voyage-fenetre]'); await page.click('[data-voyage-fermer]'); await avance(200);
    await page.click('[data-auj-vers-voyage]'); await avance(300); const e3 = await page.isVisible('[data-voyage-fenetre]'); await page.click('[data-voyage-fermer]'); await avance(200);
    await page.evaluate(() => { location.hash = '#voyage'; }); await page.waitForTimeout(150); await avance(300);
    const e4 = await page.isVisible('[data-voyage-fenetre]'), h = await page.evaluate(() => location.hash);
    v('E. l\u2019écran s\u2019ouvre depuis la frise, Aujourd\u2019hui (carte et bouton) et la tuile ✈️ (#voyage) ; Échap le ferme', e1 && ferme && e2 && e3 && e4 && h === '', JSON.stringify([e1, ferme, e2, e3, e4, h]));
    await page.click('[data-voyage-fermer]');
    v('   au téléphone, « Plus » l\u2019a en premier', /data-mobile-voyage @click="ouvrirVoyage\(\)"/.test(html) && html.indexOf('data-mobile-voyage') < html.indexOf('Tous les écrans du PC'));
    v('F. aucune erreur JavaScript, aucun avertissement de l\u2019écran', erreurs.length === 0 && alertes.length === 0, JSON.stringify([erreurs.slice(0, 2), alertes.slice(0, 2)]));
} catch (e) {
    v('exécution sans exception', false, String(e && e.stack || e).slice(0, 500));
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
