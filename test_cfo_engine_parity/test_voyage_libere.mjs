/**
 * v37.234 — LE VOYAGE ET « CE QUI RESTE » DISENT LA MÊME CHOSE.
 *   « C'est contradictoire, non ? » : le voyage (2 → 28 déc.) disait « Alimentation : tout suspendu », et « Ce qui reste » y gardait
 *   2 224 DH à dépenser — la part des jours d'avant le départ. Et « Voiture », décochée, affichait quand même −560 DH.
 *     A. en voyage jusqu'à la paie : le reste des lignes suspendues est libéré ; tout s'additionne ; montants à la main
 *     B. l'écran du voyage et la frise montrent la même somme, le calcul de la carte aussi
 *     C. les cases du voyage n'ont qu'une source quand il déborde sur l'année suivante
 *     D. rien n'est figé : achat tapé après coup, retour avant la paie, pas encore parti, dépassement, rien de déclaré
 *     E. téléphone : rien ne déborde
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
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(78)} ${ok ? '' : String(d).slice(0, 900)}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 400)); } };
console.log('\n  VOYAGE ET RESTE À DÉPENSER : D\u2019ACCORD\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/*  Le décor, à la main. Cycle du 27 nov. au 26 déc. (30 j), le 24 déc. Voyage du 2 au 28 déc. : là 5 jours (27 nov. → 1ᵉʳ déc.).
    Jour habituel : le dimanche (29 nov., 6, 13, 20 déc.) ; la semaine du 30 nov. est entamée ici, donc due ; les suivantes sautent.
      Alimentation (tout suspendu) : khdra 200/sem → 200 + 200 ; lhrri 1 500/cycle × 5/30 → 250 ; kfta 500/15 j → 500 (la 2ᵉ saute) = 1 150
                                     dépensé 40 + 200 = 240                                                        → 910 libérés
      Sorties (en partie) : resto 300/cycle suspendu, loisir pesé week-end : 2/9 × 70 % + 3/21 × 30 % = 19,84 % → 60 ; sport 200 = 260
                                     dépensé 50 (sport)                                                            →  60 libérés, reste 150
      Voiture (continue) : essence 300/sem × 4 = 1 200, dépensé 300                                                → reste 900
      Santé (continue) : dentiste 800/cycle, dépensé 100                                                           → reste 700
    Budget 3 410 − dépensé 690 − libéré 970 = 1 750.   Les charges de 2027 n'ont AUCUNE case réglée (Voiture y est suspendue d'office). */
const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    fx._schemaVersion = 21;
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 12, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], semaineMode: 'jour', jourHebdo: 6,
        voyageDebut: '2026-12-02', voyageFin: '2026-12-28', voyageDestination: 'Marrakech', voyageBudgetAuto: true });
    fx.soldesInitiaux.categories = [];
    fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 30000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an], ici = an === '2026';
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, 27), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur, j = null) => ({ ...neutre, label, valeur, jourPrevu: j });
        d.chargesFixes = { creditImmo: Fx('Crédit', 3000, 20), creditStudio: Fx('—', 0), syndic: Fx('—', 0), nounou: Fx('—', 0),
                           ecole: Fx('—', 0), femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        const V = (label, cat, details, periode = 'semaine', plus = {}) => ({ ...neutre, label, valeur: 0, periode, categorieId: cat, details, ...plus });
        d.chargesVariables = {
            alimentation: V('Alimentation', 'cat_cv_alimentation', [{ id: 1, nom: 'khdra', montant: 200, periode: 'semaine' }, { id: 2, nom: 'lhrri', montant: 1500, periode: 'cycle' }, { id: 3, nom: 'kfta', montant: 500, periode: 'quinzaine' }]),
            sorties: V('Sorties', 'cat_cv_sorties', [{ id: 1, nom: 'resto', montant: 300, periode: 'cycle' }, { id: 2, nom: 'sport', montant: 200, periode: 'cycle', ...(ici ? { suspendreAbsence: false } : {}) }], 'mois'),
            voiture: V('Voiture', 'cat_cv_voiture', [{ id: 1, nom: 'essence', montant: 300, periode: 'semaine' }], 'semaine', ici ? { suspendreAbsence: false } : {}),
            sante: V('Santé', 'cat_cv_sante', [{ id: 1, nom: 'dentiste', montant: 800, periode: 'cycle' }], 'mois'),
            factures: V('Factures', 'cat_cv_factures', [{ id: 1, nom: 'Électricité', montant: 400, periode: 'cycle' }], 'mois'),
        };
        d.epargne = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = []; d.depensesIrregulieres = [];
        d.consoRealiseeT0 = !ici ? {} : {
            'S2026-11-27': { 'alimentation::1': 40, 'voiture::1': 300, 'sante::1': 100, 'sorties::2': 50 },
            'S2026-11-30': { 'alimentation::1': 200 },
        };
        d.consoClotureT0 = {};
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
    await page.clock.setFixedTime(new Date(2026, 11, 24, 11, 21, 0));
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    return page;
};
//  modifier les données (geste), lire tous les écrans, puis remettre
const lire = (page, geste = null) => page.evaluate(async ([ST, geste]) => {
    const st = eval(ST), avant = geste ? JSON.stringify([st.donneesAnnuelles[2026], st.soldesInitiaux]) : null;
    if (geste) { eval('(' + geste + ')')(st, st.donneesAnnuelles[2026]); }
    st.calculationTick++; st.ouvrirFriseReste(); await Vue.nextTick();
    const V = st.friseResteVue, L = st.liberteCycle, H = st.voyageHors, S = (l, f) => l.reduce((t, x) => t + f(x), 0), P = st.voyagePostes;
    const r = { total: V.total, budget: V.budget, depense: V.depense, eco: V.eco, declare: V.declare, voyage: V.voyage.total, cats: Object.fromEntries(V.voyage.cats.map(c => [c.cle, c.montant])), carte: L.reste, resteBudget: L.resteBudget, calcul: L.calcul.voyage,
        jusqua: H.jusquaPaie, hors: JSON.parse(JSON.stringify(H.parCat)), libere: H.libere, bilan: st.voyageBilan && { eco: st.voyageBilan.eco, libere: st.voyageBilan.libere, voyage: st.voyageBilan.voyage, net: st.voyageBilan.net },
        origines: V.origines.reduce((t, o) => t + o.montant, 0), comptes: S(Object.values(st.enveloppeConsoParCompte || {}), x => x), env: st.enveloppeConsoRestante, gain: st.economieVoyage, parCat: Object.fromEntries(L.categories.map(c => [c.key, [c.engage, c.reste, c.resteReel]])),
        courant: (V.groupes.find(g => g.cle === 'courant') || { cats: [] }).cats.map(z => ({ key: z.c.key, reste: z.reste, somme: S(z.lignes, y => y.reste) + S(z.moins, m => m.montant), lignes: z.lignes.map(y => y.l.nom + ' ' + y.reste).join(), moins: z.moins.map(m => m.nom + ' ' + m.montant).join() })),
        postes: Object.fromEntries(P.liste.map(c => [c.key, [c.etat, c.eco]])), calc: P.total };
    if (avant) { const [d, si] = JSON.parse(avant); st.donneesAnnuelles[2026] = d; st.soldesInitiaux = si; st.calculationTick++; await Vue.nextTick(); }
    st.friseOuverte = false; await Vue.nextTick();
    return r;
}, [ST, geste ? String(geste) : null]);
const juste = (r) => r.total === r.carte && r.total === r.env && r.origines === r.total && r.courant.every(z => z.somme === z.reste) && r.courant.reduce((t, z) => t + z.reste, 0) === r.total;
const txt = (page, sel) => page.locator(sel).first().textContent().then(t => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim());
const page = await ouvrir({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
try {
    await section('A', async () => {
        const r = await lire(page), J = JSON.stringify(r), c = Object.fromEntries(r.courant.map(z => [z.key, z]));
        v('A. en voyage jusqu\u2019à la paie : 3 410 de budget − 690 dépensés − 970 libérés = 1 750 DH', r.jusqua && r.budget === 3410 && r.depense === 690 && r.voyage === 970 && r.eco === 0 && r.total === 1750, J);
        v('  → Alimentation « tout suspendu » n\u2019est plus dans ce qui reste ; ses 910 DH sont dits libérés', !c.alimentation && r.cats.alimentation === 910 && r.parCat.alimentation[1] === 0 && r.parCat.alimentation[2] === 0, J);
        v('  → Sorties « en partie » : resto libéré (60), sport reste (150)', r.cats.sorties === 60 && c.sorties && c.sorties.reste === 150 && c.sorties.lignes === 'sport 150', J);
        v('  → Voiture (900) et Santé (700), qui continuent, ne bougent pas', c.voiture.reste === 900 && c.sante.reste === 700 && !('voiture' in r.cats) && !('sante' in r.cats), J);
        v('  → le même chiffre partout : carte, frise, moteur, par compte ; origines et catégories s\u2019additionnent', juste(r) && r.comptes === r.total, J);
        v('  → le gain du voyage remonté au compte = réduction du budget + somme libérée', r.bilan && r.gain === r.bilan.eco + 970, J);
    });
    await section('B', async () => {
        const r = await lire(page);
        v('B. le bilan du voyage : économisé + 970 libérés − le voyage = net', r.bilan.libere === 970 && r.bilan.net === r.bilan.eco + 970 - r.bilan.voyage, JSON.stringify(r.bilan));
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; st.activeTab = 'pilotage'; st.ouvrirVoyage(); await Vue.nextTick(); }, ST);
        const h = await txt(page, '[data-voyage-hors][data-cat="alimentation"]');
        v('  → l\u2019écran du voyage l\u2019explique : « ' + h + ' »', /Avant le départ : 240 DH dépensés sur 1 150 DH · 910 DH libérés/.test(h) && !/reste/.test(h), h);
        v('  → sa ligne « Pas dépensé avant le départ » : la même somme que la frise', /970 DH/.test(await txt(page, '[data-voyage-libere]')));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-voyage-pc.png' });
        await page.evaluate(async (ST) => { const st = eval(ST); st.voyageOuvert = false; await Vue.nextTick(); }, ST); await page.waitForTimeout(200);
        const k = await txt(page, '[data-pulse-calcul-clair]'), nb = (k.replace(/(\d) (?=\d{3})/g, '$1').match(/\d+/g) || []).map(Number);
        v('  → la carte écrit un calcul juste : « ' + k + ' »', nb.join() === '1750,3410,690,970' && /libérés par le voyage/.test(k), k);
        await page.evaluate(async (ST) => { const st = eval(ST); st.ouvrirFriseReste(); await Vue.nextTick(); }, ST); await page.waitForTimeout(150);
        v('  → la frise aussi, avec le bloc « Libéré par le voyage »', /970 DH libérés par le voyage/.test(await txt(page, '[data-frise-reste-calcul]')) && /910/.test(await txt(page, '[data-frise-reste-voyage-cat][data-cat="alimentation"]')));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-reste-pc.png' });
        await page.click('[data-frise-reste-vers-voyage]'); await page.waitForTimeout(200);
        v('  → son bouton ouvre le voyage, par-dessus la frise', await page.evaluate(() => { const f = document.querySelector('[data-voyage-fenetre]'); if (!f) return false; const b = f.getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!e && f.contains(e); }));
        await page.evaluate(async (ST) => { const st = eval(ST); st.voyageOuvert = false; st.friseReste = false; await Vue.nextTick(); }, ST); await page.waitForTimeout(150);
        const f = await page.evaluate(() => { const t = (s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/[\s\u202f\u00a0]+/g, ' ').trim() : null; };
            return [t('[data-frise-categorie][data-cat="alimentation"] [data-frise-cat-libere]'), t('[data-frise-ligne][data-poste="alimentation::2"] [data-frise-enveloppe]'), t('[data-frise-ligne][data-poste="sante::1"] [data-frise-enveloppe]')]; });
        v('  → la frise du cycle : « 910 DH libérés » sur la catégorie, « ✈️ 0 / 250 DH · 250 libérés » sur lhrri, rien sur le dentiste', /910 DH libérés/.test(f[0]) && /✈️ 0 \/ 250 DH · 250 libérés/.test(f[1]) && !/libéré/.test(f[2]), JSON.stringify(f));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-cycle-pc.png' });
        await page.evaluate(async (ST) => { const st = eval(ST); st.friseOuverte = false; await Vue.nextTick(); }, ST);
    });
    await section('C', async () => {
        const r = await lire(page);
        v('C. Voiture décochée : 0 économisé, même si 2027 n\u2019a jamais été réglée (avant : −300)', r.postes.voiture[0] === 'rien' && r.postes.voiture[1] === 0, JSON.stringify(r.postes));
        const t = await page.evaluate(async (ST) => { const st = eval(ST), P = () => { const c = st.voyagePostes.liste.find(c => c.key === 'voiture'); return [c.etat, c.eco]; };
            const jan = () => st.donneesAnnuelles[2027].chargesVariables.voiture.suspendreAbsence, o = []; st.toggleSuspendreAbsence('voiture'); await Vue.nextTick(); o.push([...P(), jan()]); st.toggleSuspendreAbsence('voiture'); await Vue.nextTick(); o.push([...P(), jan()]); return o; }, ST);
        v('  → cochée : 3 dimanches (13, 20, 27 déc.) = 900 ; décochée : 0, et 2027 suit', JSON.stringify(t) === '[["tout",900,true],["rien",0,false]]', JSON.stringify(t));
        const l = await page.evaluate(async (ST) => { const st = eval(ST), P = () => st.voyagePostes.liste.find(c => c.key === 'sorties').lignes.map(l => l.nom + ' ' + l.suspendue).join(); const o = [P()]; st.toggleSuspendreLigne('sorties', 'sorties::2'); await Vue.nextTick(); o.push(P()); st.toggleSuspendreLigne('sorties', 'sorties::2'); await Vue.nextTick(); o.push(P()); return o; }, ST);
        v('  → une ligne (sport) cochée puis décochée : elle seule change', JSON.stringify(l) === '["resto true,sport false","resto true,sport true","resto true,sport false"]', JSON.stringify(l));
    });
    await section('D', async () => {
        const a = await lire(page, (st, d) => { d.consoRealiseeT0['S2026-11-27']['alimentation::3'] = 500; });
        v('D. kfta 500 payée avant le départ, tapée après coup : dépensé +500, libéré −500, le reste ne bouge pas', a.depense === 1190 && a.voyage === 470 && a.total === 1750 && juste(a), JSON.stringify(a));
        const b = await lire(page, (st) => { st.soldesInitiaux.voyageFin = '2026-12-25'; });
        v('  → de retour le 26, avant la paie : rien n\u2019est libéré, Alimentation attend de nouveau', !b.jusqua && b.voyage === 0 && b.courant.some(z => z.key === 'alimentation' && z.reste > 0) && b.hors.alimentation.reste === b.parCat.alimentation[1] && juste(b), JSON.stringify(b));
        const c = await lire(page, (st) => { st.soldesInitiaux.voyageDebut = '2026-12-25'; });
        v('  → pas encore parti (départ demain) : rien n\u2019est libéré', !c.jusqua && c.voyage === 0 && c.courant.some(z => z.key === 'alimentation') && juste(c), JSON.stringify(c));
        const e = await lire(page, (st, d) => { d.consoRealiseeT0['S2026-11-27']['alimentation::3'] = 1800; }), al = e.courant.find(z => z.key === 'alimentation');
        v('  → Alimentation dépassée (2 040 pour 1 150) : −890 pèse toujours, tout s\u2019additionne', al && al.reste === -890 && !('alimentation' in e.cats) && e.voyage === 60 && e.total === 860 && juste(e), JSON.stringify(e));
        const g = await lire(page, (st, d) => { d.consoClotureT0['S2026-11-27'] = { 'alimentation::1': true }; });
        v('  → khdra clôturée 🔒 (160) : comptée une seule fois, 160 clôturés + 810 libérés', g.eco === 160 && g.voyage === 810 && g.total === 1750 && juste(g), JSON.stringify(g));
        const f = await lire(page, (st, d) => { d.consoRealiseeT0 = { 'S2026-11-27': { 'sante::1': 100 } }; d.chargesVariables.alimentation.details.shift(); }), fs = f.courant.find(z => z.key === 'sorties');
        v('  → rien de saisi dans Alimentation et Sorties : 0 dépensé, 750 et 60 libérés ; sport estimé à 180 au 27ᵉ jour sur 30 (reste 20)', f.parCat.alimentation.join() === '0,0,0' && f.cats.alimentation === 750 && f.cats.sorties === 60 && fs && fs.reste === 20 && /Rien de saisi/.test(fs.moins) && f.voyage === 810 && juste(f), JSON.stringify(f));
        const h = await lire(page, (st, d) => { d.consoRealiseeT0 = {}; d.chargesVariables.alimentation.details.shift(); delete d.chargesVariables.voiture; });
        v('  → rien de saisi nulle part : l\u2019estimation au temps ne porte que sur ce qui continue (1 000 DH × 3 j / 30 = 100)', !h.declare && h.env === 100 && h.comptes === 100 && h.total === 100 && h.carte === 100, JSON.stringify(h));
        const z = await lire(page, (st) => { st.soldesInitiaux.voyageDebut = ''; st.soldesInitiaux.voyageFin = ''; });
        v('  → sans voyage : aucun « libéré », nulle part', !z.jusqua && z.voyage === 0 && z.libere === 0 && z.budget > 3410 && juste(z), JSON.stringify(z));
        const r = await lire(page); v('  → tout remis : 1 750 DH', r.total === 1750 && r.voyage === 970, JSON.stringify(r));
    });
    await section('E', async () => {
        const tel = await ouvrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.CAPTURE ? 2 : 1, isMobile: true, hasTouch: true });
        const deborde = (sel) => tel.evaluate((sel) => { const f = document.querySelector(sel); if (!f) return 'absent'; const m = [...f.querySelectorAll('*')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('[data-frise-cats-filtre]') && !e.closest('.overflow-x-auto')); return m.slice(0, 3).map(e => e.outerHTML.slice(0, 120)).join(' | '); }, sel);
        await tel.evaluate(async (ST) => { const st = eval(ST); st.ouvrirFriseReste(); await Vue.nextTick(); }, ST); await tel.waitForTimeout(250);
        const a = await deborde('[data-frise-reste]'), b = await tel.locator('[data-frise-reste-vers-voyage]').boundingBox();
        v('E. téléphone : « Ce qui reste » tient dans l\u2019écran, le bouton du voyage se touche (≥ 32 px)', a === '' && b && b.height >= 32, a + JSON.stringify(b));
        if (process.env.CAPTURE) await tel.screenshot({ path: process.env.CAPTURE + '-reste-tel.png' });
        await tel.click('[data-frise-reste-vers-voyage]'); await tel.waitForTimeout(250);
        await tel.locator('[data-voyage-hors][data-cat="alimentation"]').scrollIntoViewIfNeeded();
        v('  → l\u2019écran du voyage aussi', await deborde('[data-voyage-fenetre]') === '', await deborde('[data-voyage-fenetre]'));
        if (process.env.CAPTURE) { await tel.screenshot({ path: process.env.CAPTURE + '-voyage-tel.png' }); await tel.locator('[data-voyage-libere]').scrollIntoViewIfNeeded(); await tel.screenshot({ path: process.env.CAPTURE + '-voyage2-tel.png' }); }
    });
    v('aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 2).join(' | '));
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
