/**
 * v37.233 — CE QUI RESTE (Frise › 💰 Ce qui reste).
 *   « D'où viennent 4 842 DH ? Je veux voir sur la frise une possibilité de ne voir que ce qui reste, en détail
 *   (catégories et sous-catégories). » — et la carte disait « 10 704 − 5 396 = 4 842 » : il manquait les 466 DH clôturés.
 *     A. le total est celui de la carte ; tout s'additionne jusqu'à lui (origines, catégories, lignes) ; montants à la main
 *     B. la carte et le ⓘ écrivent un calcul qui tombe juste, cases clôturées comprises
 *     C. l'écran : seulement ce qui reste ; le bouton de la carte y mène ; clôturer une case fait baisser le total ; recherche
 *     D. téléphone : rien ne déborde, les cases se touchent
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { twCompiler } from './tw_cache.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');

let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(78)} ${ok ? '' : String(d).slice(0, 600)}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 400)); } };
console.log('\n  CE QUI RESTE (FRISE)\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. la vue, son bouton dans la frise et celui de la carte', /data-frise-vue-reste/.test(html) && /data-pulse-voir-reste/.test(html) && (html.match(/@frise-reste="ouvrirFriseReste\(\)"/g) || []).length === (html.match(/<meteo-financiere\b/g) || []).length);

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/*  Le décor, à la main. Cycle du 27 oct. au 26 nov. (31 j), le 12 nov. Le jour habituel est le dimanche : 4 dimanches
    (1, 8, 15, 22 nov.), le bout du 23 au 26 vaut 0.
      Marjane 600 / sem : 700 (dépassé de 100) · 450 (reste 150) · 300 cette semaine (reste 300) · à venir 600  → reste 1 050
      Khdra   200 / sem : rien saisi (200) · 80 puis clôturé (120 libérés) · cette semaine 200 · à venir 200      → reste   600
      Hri   1 000 / cycle : payé → fini ;  Dentiste 800 / cycle : reste 800 ;  Pharmacie 500 / cycle : 120 puis clôturé (380 libérés)
      Un ticket de 50 rangé dans « Courses », sans sous-catégorie. */
const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    fx._schemaVersion = 21;
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 11, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], voyageDebut: '', voyageFin: '', semaineMode: 'jour', jourHebdo: 6 });
    fx.soldesInitiaux.categories = [];
    fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 30000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, 27), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur, j = null) => ({ ...neutre, label, valeur, jourPrevu: j });
        d.chargesFixes = { creditImmo: Fx('Crédit', 3000, 20), creditStudio: Fx('—', 0), syndic: Fx('—', 0), nounou: Fx('—', 0),
                           ecole: Fx('—', 0), femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        const V = (label, cat, details, periode = 'semaine') => ({ ...neutre, label, valeur: 0, periode, categorieId: cat, details });
        d.chargesVariables = {
            alimentation: V('Courses', 'cat_cv_alimentation', [{ id: 1, nom: 'Marjane', montant: 600, periode: 'semaine' }, { id: 2, nom: 'Khdra', montant: 200, periode: 'semaine' }, { id: 3, nom: 'Hri', montant: 1000, periode: 'cycle' }]),
            sante: V('Santé', 'cat_cv_sante', [{ id: 1, nom: 'Dentiste', montant: 800, periode: 'cycle' }, { id: 2, nom: 'Pharmacie', montant: 500, periode: 'cycle' }], 'mois'),
            sorties: V('Sorties', 'cat_cv_sorties', []), voiture: V('Voiture', 'cat_cv_voiture', []),   // sans budget : l'appli les remettrait à ses valeurs par défaut
            factures: V('Factures', 'cat_cv_factures', [{ id: 1, nom: 'Électricité', montant: 400, periode: 'cycle' }], 'mois'),
        };
        d.epargne = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = [];
        d.depensesIrregulieres = an !== '2026' ? [] : [{ id: 901, mois: 11, annee: 2026, nom: 'Huile', montant: 1000, paye: false, montantPaye: 0, jourPrevu: 15, categorieId: 'cat_irr_depense_exceptionnelle' }];
        d.consoRealiseeT0 = an !== '2026' ? {} : {
            'S2026-10-27': { 'alimentation::1': 700, 'alimentation::3': 1000 },
            'S2026-11-02': { 'alimentation::1': 450, 'alimentation::2': 80, 'sante::2': 120 },
            'S2026-11-09': { 'alimentation::1': 300 },
        };
        d.consoClotureT0 = an !== '2026' ? {} : { 'S2026-11-02': { 'alimentation::2': true } };
    }
    return fx;
};
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
//  le vrai CSS Tailwind de l'appli (compilé une fois, en cache) : le collage dépend des classes réelles
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
let twCss = '';
if (fs.existsSync(twBin)) {
    const tmp = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'tw-sc-'));
    fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
    fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + '],theme:{extend:{}}};');
    essai(() => twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' }));
    twCss = essai(() => fs.readFileSync(path.join(tmp, 'out.css'), 'utf8')) || '';
}
const tw = twCss ? '<link rel="stylesheet" href="/tw.css">' : '<style>.sticky{position:sticky}.top-0{top:0}.hidden{display:none}</style>';
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0.replace('</head>', tw + '</head>'), 'text/html; charset=utf-8');
    if (p === '/tw.css') return s(200, twCss, 'text/css');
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
const ouvrir = async (options) => {
    const ctx = await browser.newContext(options), page = await ctx.newPage();
    await page.clock.setFixedTime(new Date(2026, 10, 12, 10, 0, 0));
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    //  Pharmacie : close pour le cycle, par le geste de l'appli
    await page.evaluate(async (ST) => { const st = eval(ST); st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
        const l = st.friseCycle.categories.flatMap(c => c.lignes).find(l => l.cle === 'sante::2'); if (!l.clos) st.basculerClotureFrise(l); st.friseOuverte = false; await Vue.nextTick(); }, ST);
    return page;
};
const lire = (page) => page.evaluate(async (ST) => {
    const st = eval(ST); st.calculationTick++; st.ouvrirFriseReste(); await Vue.nextTick();
    const V = st.friseResteVue, L = st.liberteCycle, S = (l, f) => l.reduce((t, x) => t + f(x), 0);
    return { total: V.total, budget: V.budget, depense: V.depense, eco: V.eco, plafond: V.plafond, finis: V.finis, carte: L.reste, resteBudget: L.resteBudget,
             origines: Object.fromEntries(V.origines.map(o => [o.cle, o.montant])),
             groupes: V.groupes.map(g => ({ cle: g.cle, total: g.total, cats: g.cats.map(z => ({ key: z.c.key, reste: z.reste, somme: S(z.lignes, y => y.reste) + S(z.moins, m => m.montant), moins: z.moins.map(m => [m.nom, m.montant]),
                 lignes: Object.fromEntries(z.lignes.map(y => [y.l.nom, [y.reste, y.cases.map(k => k.etat + ' ' + k.reste).join(', ')]])) })) })) };
}, ST);
const page = await ouvrir({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
try {
    await section('A', async () => {
        const r = await lire(page), g = Object.fromEntries(r.groupes.map(x => [x.cle, x])), c = Object.fromEntries(g.courant.cats.map(x => [x.key, x])), o = r.origines, J = JSON.stringify(r);
        v('A. le total est celui de la carte « Reste à dépenser » : 2 350 DH', r.total === 2350 && r.carte === 2350 && r.resteBudget === 2350, J);
        v('  → budget 5 500 − dépensé 2 650 − clôturé 500', r.budget === 5500 && r.depense === 2650 && r.eco === 500, J);
        v('  → les origines s’additionnent : ' + JSON.stringify(o), o.vide === 200 && o.moins === 150 && o.encours === 500 && o.avenir === 800 && o.cycle === 800 && o.exces === -100 && Object.values(o).reduce((a, b) => a + b, 0) === r.total, J);
        v('  → les catégories s’additionnent, et dans chacune ses lignes', g.courant.cats.reduce((t, z) => t + z.reste, 0) === r.total && g.courant.cats.every(z => z.somme === z.reste), J);
        v('  → Marjane 1 050 (150 + 300 + 600), Khdra 600 (vide 200, cette semaine 200, à venir 200)', c.alimentation.lignes.Marjane[0] === 1050 && c.alimentation.lignes.Marjane[1] === 'moins 150, encours 300, avenir 600'
          && c.alimentation.lignes.Khdra[0] === 600 && c.alimentation.lignes.Khdra[1] === 'vide 200, encours 200, avenir 200', J);
        v('  → les postes finis (Hri) ou clôturés (Pharmacie) ne sont pas dans la liste, seulement comptés', !c.alimentation.lignes.Hri && !c.sante.lignes.Pharmacie && c.sante.lignes.Dentiste[0] === 800 && r.finis >= 2, J);
        v('  → à part, en plus : le reste à payer 4 400 (crédit 3 000, huile 1 000, électricité 400)', g.payer.total === 4400 && g.payer.cats.length === 3, J);
        const t = await page.evaluate(async (ST) => { const st = eval(ST); st.donneesAnnuelles[2026].transactionsReelles.push({ id: 'tk1', date: '2026-11-03', libelle: 'Divers', montant: 2580, categorieId: 'cat_cv_alimentation', type: 'depense' }); st.calculationTick++; await Vue.nextTick(); return null; }, ST).then(() => lire(page));
        const al = t.groupes[0].cats.find(z => z.key === 'alimentation');
        v('  → 50 DH de plus au journal, sans sous-catégorie : dits à part, et tout s’additionne encore', al && al.moins.some(m => /sans sous-catégorie/.test(m[0]) && m[1] === -50) && al.somme === al.reste && t.total === 2300 && Object.values(t.origines).reduce((a, b) => a + b, 0) === t.total, JSON.stringify(t));
        await page.evaluate(async (ST) => { const st = eval(ST); st.donneesAnnuelles[2026].transactionsReelles = []; st.calculationTick++; st.friseOuverte = false; await Vue.nextTick(); }, ST);
    });
    await section('B', async () => {
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; await new Promise(r => setTimeout(r, 200)); }, ST);
        if (!await page.locator('[data-pulse-voir-reste]').first().isVisible().catch(() => false)) await page.evaluate(async (ST) => { const st = eval(ST); for (const [m, t] of [['reel', 'pilotage'], ['previsionnel', 'pilotageTheo']]) { st.appMode = m; await new Promise(r => setTimeout(r, 200)); st.activeTab = t; await new Promise(r => setTimeout(r, 200)); if (document.querySelector('[data-pulse-voir-reste]')) break; } }, ST);
        const n = (s) => (String(s).replace(/[\u202f\u00a0\s]/g, '').match(/\d+/g) || []).map(Number);
        const carte = await page.locator('[data-pulse-calcul-clair]').first().textContent(), c = n(carte);
        v('B. la carte : « ' + carte.trim().replace(/\s+/g, ' ') + ' » tombe juste', c.length === 4 && c[0] === c[1] - c[2] - c[3] && c[3] === 500, carte);
        await page.locator('[data-liberte-calcul]').first().click(); await page.waitForTimeout(200);
        const bulle = await page.locator('[data-rx-calcul-budget]').first().textContent(), clos = await page.locator('[data-rx-calcul-clos]').count();
        v('  → et le ⓘ montre la ligne « Clôturé 🔒 ou reporté ↪ »', clos >= 1 && /500/.test(bulle), bulle);
        await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await page.waitForTimeout(150);
    });
    await section('C', async () => {
        await page.locator('[data-pulse-voir-reste]').first().click(); await page.waitForTimeout(250);
        const e = await page.evaluate(() => ({ reste: !!document.querySelector('[data-frise-reste]'), lignes: [...document.querySelectorAll('[data-frise-reste-ligne]')].map(x => x.dataset.poste), cycle: document.querySelectorAll('[data-frise-ligne], [data-frise-zoom]').length,
            total: document.querySelector('[data-frise-reste-montant]').textContent, onglet: document.querySelector('[data-frise-vue-reste]').getAttribute('aria-pressed') + document.querySelector('[data-frise-vue-cycle]').getAttribute('aria-pressed') }));
        v('C. le bouton de la carte ouvre la frise sur « Ce qui reste », et rien d’autre', e.reste && e.cycle === 0 && e.onglet === 'truefalse' && /2.?350/.test(e.total) && e.lignes.includes('alimentation::1') && !e.lignes.includes('alimentation::3'), JSON.stringify(e));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-pc.png' });
        await page.locator('[data-frise-reste-ligne][data-poste="alimentation::2"] [data-frise-reste-case][data-etat="vide"]').click(); await page.waitForTimeout(250);
        await page.locator('[data-frise-apercu-cloturer]').click(); await page.waitForTimeout(250);
        const f = await page.evaluate(async (ST) => { const st = eval(ST); st.fermerApercuFrise && st.fermerApercuFrise(); await Vue.nextTick(); return { total: st.friseResteVue.total, carte: st.liberteCycle.reste, vide: document.querySelectorAll('[data-frise-reste-case][data-etat="vide"]').length, origine: !!document.querySelector('[data-origine="vide"]') }; }, ST);
        v('  → clôturer la semaine vide de Khdra : le reste passe de 2 350 à 2 150, partout', f.total === 2150 && f.carte === 2150 && f.vide === 0 && !f.origine, JSON.stringify(f));
        await page.locator('[data-frise-recherche]').fill('dentiste'); await page.waitForTimeout(150);
        const s = await page.evaluate(() => [...document.querySelectorAll('[data-frise-reste-ligne]')].map(x => x.dataset.poste).join());
        v('  → la recherche ne garde que ce poste', s === 'sante::1', s);
        await page.locator('[data-frise-recherche]').fill(''); await page.locator('[data-frise-vue-semaine]').click(); await page.waitForTimeout(150);
        const z = await page.evaluate(() => [!!document.querySelector('[data-frise-zoom]'), !!document.querySelector('[data-frise-reste]')].join());
        await page.locator('[data-frise-vue-cycle]').click(); await page.waitForTimeout(150);
        const y = await page.evaluate(() => [document.querySelectorAll('[data-frise-ligne]').length > 0, !!document.querySelector('[data-frise-reste]')].join());
        v('  → les deux autres vues marchent toujours', z === 'true,false' && y === 'true,false', z + ' / ' + y);
        const p = await page.evaluate(async (ST) => { const st = eval(ST); st.comptes[0].solde = 6000; st.donneesAnnuelles[2026].revenus.salaire.base = 0; st.calculationTick++; st.ouvrirFriseReste(); await Vue.nextTick(); return { plafond: st.friseResteVue.plafond, carte: st.liberteCycle.reste, bandeau: !!document.querySelector('[data-frise-reste-plafond]') }; }, ST);
        v('  → compte trop bas : la vue dit combien il peut vraiment payer', p.plafond === p.carte && p.plafond !== null && p.plafond < 2150 && p.bandeau, JSON.stringify(p));
    });
    await section('D', async () => {
        const m = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
        await lire(m); await m.waitForTimeout(250);
        const d = await m.evaluate(() => { const b = document.querySelector('[data-frise-reste]'); return { vue: !!b, deborde: [...b.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length, petits: [...b.querySelectorAll('[data-frise-reste-case]')].filter(e => e.getBoundingClientRect().height < 32).length, onglets: Math.round(document.querySelector('[data-frise-vue]').getBoundingClientRect().right) }; });
        v('D. au téléphone : la vue s’ouvre, rien ne déborde, chaque case fait au moins 32 px', d.vue && d.deborde === 0 && d.petits === 0 && d.onglets <= 390, JSON.stringify(d));
        if (process.env.CAPTURE) { await m.screenshot({ path: process.env.CAPTURE + '-tel.png' }); await m.locator('[data-frise-reste-cat]').nth(1).scrollIntoViewIfNeeded(); await m.waitForTimeout(150); await m.screenshot({ path: process.env.CAPTURE + '-tel2.png' }); }
    });
    //  Le cas réel : un voyage en cours, des postes aux deux semaines, des opérations au journal, une case reportée, deux modes de semaine
    await section('E', async () => {
        const p = await ouvrir({ viewport: { width: 1280, height: 900 } }), cas = [];
        const verifier = async (nom) => { const r = await lire(p), S = (l) => l.reduce((a, b) => a + b, 0), c = r.groupes.find(g => g.cle === 'courant') || { cats: [] };
            cas.push({ nom, total: r.total, carte: r.resteBudget, calcul: r.budget - r.depense - r.eco, origines: S(Object.values(r.origines)), cats: S(c.cats.map(z => z.reste)), lignes: c.cats.every(z => z.somme === z.reste), autre: r.origines.autre || 0, moins: S(c.cats.flatMap(z => z.moins).filter(m => /sous-catégorie|une seule fois/.test(m[0])).map(m => m[1])) }); };
        const faire = (js) => p.evaluate(async ([ST, js]) => { const st = eval(ST), d = st.donneesAnnuelles[2026]; eval(js); st.calculationTick++; await Vue.nextTick(); }, [ST, js]);
        await faire("d.chargesVariables.sante.details.push({ id: 3, nom: 'Psy', montant: 400, periode: 'quinzaine' }); d.consoRealiseeT0['S2026-11-09']['sante::3'] = 450"); await verifier('aux deux semaines');
        await faire("st.soldesInitiaux.voyageDebut = '2026-11-05'; st.soldesInitiaux.voyageFin = '2026-11-20'; st.soldesInitiaux.voyageDestination = 'Marrakech'"); await verifier('voyage');
        await faire("['2026-11-04', '2026-11-11'].forEach((date, i) => d.transactionsReelles.push({ id: 'v' + i, date, libelle: 'x', montant: 333, categorieId: i ? 'cat_cv_sante' : 'cat_cv_alimentation', type: 'depense' }))"); await verifier('journal');
        await faire("st.soldesInitiaux.semaineMode = 'prorata'"); await verifier('prorata');
        await faire("d.consoClotureT0['S2026-10-27'] = { 'alimentation::2': true }"); await verifier('clôture');
        await p.clock.setFixedTime(new Date(2026, 10, 24, 10, 0, 0)); await faire(''); await verifier('à 3 jours de la paie');
        v('E. voyage, postes aux deux semaines, journal, prorata, clôture, fin de cycle : le total reste celui de la carte', cas.every(c => c.total === c.carte && c.total === c.calcul), JSON.stringify(cas));
        v('  → et chaque fois les origines, les catégories et les lignes s’additionnent jusqu’à lui', cas.every(c => c.origines === c.total && Math.abs(c.cats - c.total) <= 2 && c.lignes), JSON.stringify(cas));
        v('  → sans gros « autre écart » inexpliqué', cas.every(c => Math.abs(c.autre - c.moins) <= 2), JSON.stringify(cas));
        if (process.env.DETAIL) console.log(cas);
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
