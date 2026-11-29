/**
 * v37.163 — REPORTER UNE CASE AU CYCLE PROCHAIN.
 *
 *   « Je peux soit mettre chaque case du réalisé / prévu comme close, je peux aussi la reporter au cycle prochain. »
 *   ↪ Reporter : la case est close ici (son reste libéré, comme le 🔒) et ce reste devient un flux exceptionnel du cycle
 *   suivant « ↪ Khdra (reste de la semaine du 2 nov.) ». Annuler (ou rouvrir au 🔒) retire le flux.
 *   Paie le 27 ; cycle de novembre 2026 : 27 oct. → 26 nov. ; Khdra 200 / sem (mardi) : 200 dans chaque morceau.
 *     A. semaine du 2 nov. : 120 tapés → reste 80, proposé dans la fenêtre de la case (frise).
 *     B. ↪ : flux de 80 en décembre 2026, case close, 80 libérés ici ; la fenêtre dit « Reporté ».
 *     C. ↪ de nouveau : flux retiré, case rouverte.
 *     D. Pharmacie 300 / cycle, rien dépensé : reporté (300 en décembre), puis rouverte au 🔒 → le report part avec.
 *     E. la Météo : le ↪ de Sorties (catégorie sans ligne) reporte sa semaine ; la case affiche « reporté ».
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(92)} ${ok ? '' : d}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 300)); } };
console.log('\n  REPORTER UNE CASE AU CYCLE PROCHAIN\n  ' + '─'.repeat(92));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'), chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  partie navigateur ignorée'); process.exit(ko ? 1 : 0); }

const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    fx._schemaVersion = 21;
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 11, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], voyageDebut: '', voyageFin: '' });
    fx.soldesInitiaux.categories = [];
    fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 30000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, 27), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur) => ({ ...neutre, label, valeur, jourPrevu: null });
        d.chargesFixes = { creditImmo: Fx('—', 0), creditStudio: Fx('—', 0), syndic: Fx('—', 0), nounou: Fx('—', 0), ecole: Fx('—', 0), femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        d.chargesVariables = {
            alimentation: { ...neutre, label: 'Courses', valeur: 0, periode: 'semaine', categorieId: 'cat_cv_alimentation',
                            details: [{ id: 1, nom: 'Marjane', montant: 400, periode: 'semaine' }, { id: 2, nom: 'Khdra', montant: 200, periode: 'semaine', jour: 1 }, { id: 3, nom: 'Pharmacie', montant: 300, periode: 'cycle' }] },
            sorties: { ...neutre, label: 'Sorties', valeur: 300, periode: 'semaine', categorieId: 'cat_cv_sorties', details: [] },
            factures: { ...neutre, label: 'Factures', valeur: 0, periode: 'mois', details: [], categorieId: 'cat_cv_factures' },
        };
        d.epargne = []; d.depensesIrregulieres = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = []; d.consoRealiseeT0 = an === '2026' ? { 'S2026-11-02': { 'alimentation::2': 120 } } : {}; d.consoClotureT0 = {};
    }
    return fx;
};
const page0 = html.replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"').replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '').replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0], s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fixture()));
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const erreurs = [];
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.clock.setFixedTime(new Date(2026, 10, 12, 10, 0, 0));
page.on('pageerror', e => erreurs.push(String(e)));
await page.route('**/webhook/**', route => route.abort());
await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
await page.waitForTimeout(600);
await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; await new Promise(r => setTimeout(r, 250)); st.activeTab = 'pilotageTheo'; }, ST);
await page.waitForTimeout(500);

const st = (f, ...a) => page.evaluate(([ST, f, a]) => { const s = eval(ST); return (eval(f))(s, ...a); }, [ST, f.toString(), a]);
const decembre = () => st((s) => s.getDepensesCycle(12, 2026).filter(f => f && /^↪/.test(f.nom)).map(f => ({ nom: f.nom, montant: f.montant })));
try {
    await section('A', async () => {
        await page.click('[data-ouvrir-frise]'); await page.waitForSelector('[data-frise]', { timeout: 5000 }); await page.waitForTimeout(300);
        await st((s) => { const F = s.friseCycle; for (const c of F.categories) for (const l of c.lignes) if (l.nom === 'Khdra') s.ouvrirApercuFrise(c, l, l.cellules.find(x => x.du === '2026-11-02')); });
        await page.waitForSelector('[data-frise-apercu-reporter]', { timeout: 5000 });
        const t = (await page.textContent('[data-frise-apercu-reporter-texte]')).replace(/\s+/g, ' ');
        const a = await st((s) => ({ reel: s.apercuFrise.reel, prevu: s.apercuFrise.prevu, reste: s.apercuReste }));
        v('A. Khdra, semaine du 2 nov. : 120 / 200 → reste 80, proposé « Reporter le reste (80 DH) au cycle de Décembre 2026 »', a.reste === 80 && a.prevu - a.reel === 80 && /Reporter le reste \(80/.test(t) && /Décembre 2026/.test(t), JSON.stringify(a) + ' ' + t);
    });
    await section('B', async () => {
        await page.click('[data-frise-apercu-reporter]'); await page.waitForTimeout(400);
        const D = await decembre();
        const e = await st((s) => ({ clos: s.apercuClos, rep: s.reportCaseConso('2026-11-02', 'alimentation::2', 'semaine') }));
        v('B. ↪ : un flux « ↪ Khdra (reste de la semaine du 2 nov.) » de 80 DH en décembre 2026', D.length === 1 && D[0].montant === 80 && /^↪ Khdra \(reste de la semaine du 2 nov/.test(D[0].nom), JSON.stringify(D));
        v('  → la case est close ici (🔒) et le report est noté (80 DH, vers 2026-12)', e.clos === true && e.rep && e.rep.montant === 80 && e.rep.vers === '2026-12', JSON.stringify(e));
        const t = (await page.textContent('[data-frise-apercu-reporter-texte]')).replace(/\s+/g, ' ');
        v('  → la fenêtre dit « Reporté : 80 DH au cycle de Décembre 2026 … annuler »', /Reporté : 80/.test(t) && /annuler/.test(t), t);
        const k = await st((s) => s.friseCycle.categories.flatMap(c => c.lignes).find(l => l.nom === 'Khdra').cellules.find(x => x.du === '2026-11-02').clos);
        v('  → la cellule de la frise est close', k === true, String(k));
    });
    await section('C', async () => {
        await page.click('[data-frise-apercu-reporter]'); await page.waitForTimeout(400);
        const D = await decembre(), e = await st((s) => ({ clos: s.apercuClos, rep: s.reportCaseConso('2026-11-02', 'alimentation::2', 'semaine') }));
        v('C. ↪ de nouveau : le flux de décembre est retiré, la case rouverte', D.length === 0 && e.clos === false && e.rep === null, JSON.stringify([D, e]));
        await page.click('[data-frise-apercu-fermer]'); await page.waitForTimeout(200);
    });
    await section('D', async () => {
        const r = await st((s) => { const reste = s.resteCaseConso(null, 'alimentation::3', 'cycle'); s.basculerReportConso(null, 'alimentation::3', 'cycle', 'Pharmacie'); return reste; });
        await page.waitForTimeout(300);
        const D = await decembre();
        v('D. Pharmacie 300 / cycle, rien dépensé : reporté → 300 DH en décembre', r === 300 && D.length === 1 && D[0].montant === 300 && /^↪ Pharmacie \(reste du cycle de Novembre 2026\)/.test(D[0].nom), r + ' ' + JSON.stringify(D));
        await st((s) => s.basculerClotureConso(null, 'alimentation::3', 'cycle')); await page.waitForTimeout(300);
        const D2 = await decembre(), rep = await st((s) => s.reportCaseConso(null, 'alimentation::3', 'cycle'));
        v('  → rouverte au 🔒 : le report part avec (plus de flux, plus de lien)', D2.length === 0 && rep === null, JSON.stringify([D2, rep]));
    });
    await section('E', async () => {
        await page.click('[data-frise-fermer]').catch(() => st((s) => { s.friseOuverte = false; }));
        await page.waitForTimeout(300);
        const sel = '[data-pulse-reporter][data-poste="sorties"]';
        const n = await page.locator(sel).count();
        if (n) await page.locator(sel).first().click({ force: true }); else await st((s) => s.basculerReportConso(s.meteoFinanciere.semaine ? s.meteoFinanciere.semaine.debut : null, 'sorties', 'semaine', 'Sorties'));
        await page.waitForTimeout(400);
        const D = await decembre();
        const p = n ? await page.getAttribute(sel, 'aria-pressed') : null;
        v('E. Météo : le ↪ de Sorties (sans ligne) reporte sa semaine (≈ 300 DH en décembre) ; le bouton est enfoncé', n > 0 && D.length === 1 && D[0].montant === 300 && /^↪ Sorties/.test(D[0].nom) && p === 'true', n + ' ' + JSON.stringify(D) + ' ' + p);
    });
    v('F. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | ').slice(0, 300));
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(92));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
