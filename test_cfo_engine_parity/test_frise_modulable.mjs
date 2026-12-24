/**
 * v37.236 — LA FRISE MODULABLE, ET LE VRAI CHIFFRE.
 *   « Il doit y avoir un filtre par compte, l'affichage par compte, un truc global pour que ce ne soit pas mélangé, et filtrer par
 *   type de charge. » — « Repense la frise pour que ce soit modulable mais ne la rends pas complexe. » — « Pourquoi il y a 0 ici ? »
 *     A. budget dépassé : la carte et la frise disent de combien (avant : 0), et le calcul écrit tombe juste
 *     B. à dépenser / à payer / à recevoir : trois montants ; par compte, leurs sommes redonnent les mêmes totaux
 *     C. les filtres (type, catégorie, compte) valent pour les trois vues, et les totaux suivent ce qui est affiché
 *     D. la même dépense tapée une semaine et au journal la semaine d'à côté : l'appli demande
 *     E. en voyage, la carte dit ce qui reste sur le voyage
 *     F. téléphone : rien ne déborde, tout se touche ; le rangement est retenu, les filtres repartent à zéro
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
console.log('\n  LA FRISE MODULABLE, ET LE VRAI CHIFFRE\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. un réglage (par type / par compte), et les trois vues lisent la même frise', /data-frise-par-type/.test(html) && /data-frise-par-compte/.test(html) && /friseBlocs/.test(html) && /friseZoomBlocs/.test(html));

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/*  Le décor, à la main. Cycle du 27 oct. au 26 nov., le 20 nov. ; trois comptes.
      Vie courante (Courant)  : Courses 1 200 / 1 200, fini ; Voiture 2 240 − 2 195 − 120 clôturés = −75 → dépassé de 75
      À payer                 : Courant 3 000 (crédit) + 700 (réparation) ; Assafa 400 (électricité) + 1 000 (travaux) ; Exploitation 50 (syndic) → 5 150
      À recevoir              : 20 000 (salaire, Courant)
      Essence : 500 au journal le 4 nov. (2ᵉ semaine), 500 tapés la 3ᵉ, 500 au journal le 18 nov. → la même dépense, ou deux ? */
const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    fx._schemaVersion = 21;
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 11, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], voyageDebut: '', voyageFin: '', semaineMode: 'jour', jourHebdo: 6 });
    fx.soldesInitiaux.categories = [];
    fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 30000, icone: '💳' }, { id: 'acc_as', label: 'Compte Assafa', type: 'liquide', solde: 35000, icone: '🏦' }, { id: 'acc_ex', label: 'Compte Exploitation', type: 'liquide', solde: 500, icone: '🏪' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, 27), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur, j = null) => ({ ...neutre, label, valeur, jourPrevu: j });
        d.chargesFixes = { creditImmo: Fx('Crédit', 3000, 20), creditStudio: Fx('—', 0), syndic: { ...Fx('Syndic magasin', 50, 24), compte: 'cpt_acc_ex' }, nounou: Fx('—', 0),
                           ecole: Fx('—', 0), femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        const V = (label, cat, details, periode = 'semaine') => ({ ...neutre, label, valeur: 0, periode, categorieId: cat, details });
        d.chargesVariables = {
            alimentation: V('Courses', 'cat_cv_alimentation', [{ id: 1, nom: 'Marché', montant: 300, periode: 'semaine' }]),
            sante: V('Santé', 'cat_cv_sante', []), sorties: V('Sorties', 'cat_cv_sorties', []),
            voiture: V('Voiture', 'cat_cv_voiture', [{ id: 1, nom: 'essence picanto', montant: 500, periode: 'semaine' }, { id: 2, nom: 'Ghsil voiture', montant: 60, periode: 'semaine' }]),
            factures: { ...V('Factures', 'cat_cv_factures', [{ id: 1, nom: 'Électricité', montant: 400, periode: 'cycle' }], 'mois'), compte: 'cpt_acc_as' },
        };
        d.epargne = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = []; d.depensesIrregulieres = an !== '2026' ? [] : [{ id: 901, mois: 11, annee: 2026, nom: 'Travaux', montant: 1000, paye: false, montantPaye: 0, jourPrevu: 24, categorieId: 'cat_irr_depense_exceptionnelle', sourceCompte: 'cpt_acc_as' },
            { id: 902, mois: 11, annee: 2026, nom: 'Réparation', montant: 700, paye: false, montantPaye: 0, jourPrevu: 25, categorieId: 'cat_irr_depense_exceptionnelle', sourceCompte: 'courant' }];
        d.consoRealiseeT0 = an !== '2026' ? {} : {
            'S2026-10-27': { 'voiture::1': 600, 'voiture::2': 60, 'alimentation::1': 300 },
            'S2026-11-02': { 'alimentation::1': 300 },
            'S2026-11-09': { 'voiture::1': 500, 'alimentation::1': 300 },
            'S2026-11-16': { 'voiture::2': 35, 'alimentation::1': 300 },
        };
        d.consoClotureT0 = an !== '2026' ? {} : { 'S2026-11-02': { 'voiture::2': true }, 'S2026-11-09': { 'voiture::2': true } };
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
    await page.clock.setFixedTime(new Date(2026, 10, 20, 10, 0, 0));
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    //  l'essence des 2ᵉ et 4ᵉ semaines est au journal (la catégorie de la ligne est créée par l'appli : on la lit)
    await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026]; st.calculationTick++; await Vue.nextTick();
        const cat = d.chargesVariables.voiture.details[0].categorieId; window.__cat = cat;
        d.transactionsReelles.push(...['2026-11-04', '2026-11-18'].map((date, i) => ({ id: 'j' + i, date, libelle: 'Station', montant: 500, categorieId: cat, type: 'depense' })));
        st.calculationTick++; await Vue.nextTick(); }, ST);
    return page;
};
const lire = (page) => page.evaluate(async (ST) => {
    const st = eval(ST); st.calculationTick++; st.ouvrirFriseReste(); await Vue.nextTick();
    const V = st.friseResteVue, L = st.liberteCycle, S = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);
    return { total: V.total, resume: V.resume, calcul: V.budget - V.depense - V.eco - V.voyage.total, origines: S(V.origines, o => o.montant), carte: L.reste, depassement: L.depassement, rythme: L.rythme, doutes: V.doutes.map(x => [x.cle, x.montant, x.quand, x.jour, x.ops.length]), dn: L.doutes,
             groupes: V.groupes.map(g => ({ cle: g.cle, titre: g.titre, total: g.total, montants: g.montants || null, cats: g.cats.map(z => z.c.key + ':' + z.reste).join(' ') })), blocs: st.friseBlocs.map(b => b.titre + ' | ' + b.cats.map(c => c.key + ' ' + c.engage + '/' + c.budget).join(', ')) };
}, ST);
const faire = (page, js) => page.evaluate(async ([ST, js]) => { const st = eval(ST), d = st.donneesAnnuelles[2026], cat = window.__cat; eval(js); st.calculationTick++; await Vue.nextTick(); }, [ST, js]);
const propre = (t) => String(t || '').replace(/[\u202f\u00a0\s]+/g, ' ').trim();
const page = await ouvrir({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
const cap = async (p, nom) => { if (process.env.CAPTURE) { await p.waitForTimeout(150); await p.screenshot({ path: process.env.CAPTURE + '-' + nom + '.png' }); } };
const clic = async (p, sel) => { await p.locator(sel).first().click(); await p.waitForTimeout(120); };
try {
    await section('A', async () => {
        const r = await lire(page), J = JSON.stringify(r);
        v('A. le budget est dépassé de 75 : la frise dit −75, et son calcul tombe juste', r.total === -75 && r.calcul === -75 && r.origines === -75 && r.depassement === 75 && r.rythme === 'depasse', J);
        v('  → le moteur garde 0 (on ne dépense pas moins que rien)', r.carte === 0, J);
        const e = propre(await page.locator('[data-resume="depenser"]').textContent());
        v('  → écrit « Dépassé de 75 DH »', /Dépassé de ?75 DH/.test(e), e);
        await page.evaluate(async (ST) => { const st = eval(ST); st.friseOuverte = false; for (const [m, t] of [['reel', 'pilotage'], ['previsionnel', 'pilotageTheo']]) { st.appMode = m; await new Promise(r => setTimeout(r, 200)); st.activeTab = t; await new Promise(r => setTimeout(r, 200)); if (document.querySelector('[data-pulse-voir-reste]')) break; } }, ST);
        const m = propre(await page.locator('[data-pulse-montant]').first().textContent()), c = propre(await page.locator('[data-pulse-calcul-depasse]').first().textContent()), n = (c.replace(/(\d) (?=\d{3})/g, '$1').match(/\d+/g) || []).map(Number);
        v('  → la carte écrit −75 DH, plus 0 : « ' + c + ' »', /^− ?75 ?DH/.test(m) && n.length === 4 && n[0] - n[1] - n[2] === -n[3] && n[3] === 75, m + ' / ' + c);
        await cap(page, 'carte');
        await clic(page, '[data-pulse-voir-reste]');
        v('  → « Le détail › » y mène, même quand il ne reste rien', await page.locator('[data-frise-reste]').isVisible());
    });
    await section('B', async () => {
        const r = await lire(page), J = JSON.stringify(r);
        v('B. trois montants séparés : −75 à dépenser, 5 150 à payer, 20 000 à recevoir', r.resume.depenser === -75 && r.resume.payer === 5150 && r.resume.recevoir === 20000, J);
        await cap(page, 'type');
        await clic(page, '[data-frise-par-compte]');
        const c = await lire(page), g = Object.fromEntries(c.groupes.map(x => [x.titre, x.montants])), K = JSON.stringify(c), S = (k) => c.groupes.reduce((t, x) => t + (x.montants[k] || 0), 0);
        v('  → par compte : Courant −75 / 3 700 / 20 000 ; Assafa 1 400 à payer ; Exploitation 50', JSON.stringify(g) === JSON.stringify({ 'Compte Courant': { depenser: -75, payer: 3700, recevoir: 20000 }, 'Compte Assafa': { depenser: null, payer: 1400, recevoir: null }, 'Compte Exploitation': { depenser: null, payer: 50, recevoir: null } }), K);
        v('  → la somme des comptes redonne les trois totaux, inchangés', S('depenser') === -75 && S('payer') === 5150 && S('recevoir') === 20000 && JSON.stringify(c.resume) === JSON.stringify(r.resume), K);
        const t = propre(await page.locator('[data-frise-reste-groupe]').nth(1).textContent());
        v('  → l’écran : le compte, son solde d’aujourd’hui, ce qu’il doit payer', /Compte Assafa/.test(t) && /aujourd’hui 35 000 DH/.test(t) && /à payer 1 400 DH/.test(t), t);
        await cap(page, 'compte');
        await clic(page, '[data-frise-reste-groupe-titre]');
        v('  → un appui plie le bloc du compte, un autre le rouvre', await page.locator('[data-frise-reste-groupe]').first().locator('[data-frise-reste-cat]').count() === 0);
        await clic(page, '[data-frise-reste-groupe-titre]');
    });
    await section('C', async () => {
        await clic(page, '[data-frise-compte-chip="cpt_acc_as"]');
        const a = await lire(page);
        v('C. un compte (Assafa) : 1 400 à payer, rien d’autre', a.resume.payer === 1400 && a.resume.depenser === null && a.resume.recevoir === null && a.groupes.length === 1, JSON.stringify(a));
        await clic(page, '[data-frise-par-type]');
        const actif = propre(await page.locator('[data-frise-filtre-actif]').textContent()), b = await lire(page);
        v('  → rangée par type, le filtre du compte reste visible avec son ✕ : « ' + actif + ' »', /Assafa ✕/.test(actif) && b.resume.payer === 1400 && b.groupes.map(g => g.cle).join() === 'payer', JSON.stringify(b));
        const chips = await page.evaluate(() => [...document.querySelectorAll('[data-frise-cat-chip]')].map(e => e.dataset.friseCatChip).join());
        v('  → les boutons ne proposent que ce qui existe sur ce compte', chips === ',factures,__exceptionnel', chips);
        await clic(page, '[data-frise-cat-chip="factures"]');
        const f = await lire(page), txt = propre(await page.locator('[data-frise-reste] [data-frise-filtre-texte]').textContent());
        v('  → deux filtres à la fois : Factures + Assafa = 400 ; « ' + txt + ' »', f.resume.payer === 400 && /Factures · Assafa/.test(txt), JSON.stringify(f));
        await clic(page, '[data-frise-vue-cycle]');
        const cy = await page.evaluate(() => [...document.querySelectorAll('[data-frise-categorie]')].map(e => e.dataset.cat).join());
        await clic(page, '[data-frise-vue-semaine]');
        const se = await page.evaluate(() => [...document.querySelectorAll('[data-frise-zoom-categorie]')].map(e => e.dataset.cat).join());
        v('  → les mêmes filtres dans « le cycle » et « une semaine »', cy === 'factures' && se === 'factures', cy + ' / ' + se);
        await clic(page, '[data-frise-cat-chip=""]'); await clic(page, '[data-frise-filtre-actif]');
        await clic(page, '[data-frise-cat-chip="@courant"]');
        const w = await page.evaluate((ST) => { const z = eval(ST).friseZoomVue; return { cats: z.cats.map(c => c.c.key).sort().join(), somme: z.cats.reduce((t, c) => t + c.prevu, 0), prevu: z.prevu, reel: z.reel, ech: z.prevuEch }; }, ST);
        v('  → « 🛒 Vie courante » d’un bouton : la semaine n’additionne qu’elle', w.cats === 'alimentation,voiture' && w.somme === w.prevu && w.ech === 0, JSON.stringify(w));
        await clic(page, '[data-frise-vue-reste]');
        const vc = await lire(page);
        v('  → et « ce qui reste » donne −75, sans rien à payer', vc.total === -75 && vc.calcul === -75 && vc.resume.payer === null, JSON.stringify(vc));
        await clic(page, '[data-frise-cat-chip=""]'); await clic(page, '[data-frise-vue-cycle]'); await clic(page, '[data-frise-par-compte]');
        const pc = await page.evaluate((ST) => ({ blocs: eval(ST).friseBlocs.map(b => b.titre + ': ' + b.cats.map(c => c.key).join(' ')), titres: [...document.querySelectorAll('[data-frise-groupe]')].map(e => e.dataset.groupe).join(), fixes: eval(ST).friseBlocs.flatMap(b => b.cats).filter(c => c.key === '__fixes').map(c => c.budget) }), ST);
        v('  → le cycle par compte : les charges fixes se partagent (3 000 et 50), chacune chez son compte', pc.titres === 'cpt:cpt_acc_cc,cpt:cpt_acc_as,cpt:cpt_acc_ex' && pc.fixes.join() === '3000,50', JSON.stringify(pc));
        await cap(page, 'cycle-compte');
        await page.evaluate(async (ST) => { const st = eval(ST); st.friseCompteFiltre = 'cpt_acc_as'; st.friseOuverte = false; await Vue.nextTick(); st.friseOuverte = true; await Vue.nextTick(); }, ST);
        const re = await page.evaluate((ST) => { const st = eval(ST); return [st.friseParCompte, st.friseCompteFiltre, st.friseCatFiltre].join('|'); }, ST);
        v('  → rouverte : le rangement est retenu, les filtres repartent à zéro', re === 'true||', re);
        await clic(page, '[data-frise-par-type]');
    });
    await section('D', async () => {
        const r = await lire(page);
        v('D. 500 tapés du 9 au 15 et 500 au journal le 4 nov. : l’appli demande', r.doutes.length === 1 && r.doutes[0][0] === 'voiture::1' && r.doutes[0][1] === 500 && /9.15/.test(r.doutes[0][2]) && /4 nov/.test(r.doutes[0][3]) && r.dn.n === 1, JSON.stringify(r.doutes));
        await cap(page, 'doute');
        await clic(page, '[data-frise-doute-deux]');
        const a = await lire(page);
        v('  → « ce sont deux dépenses » : la question ne revient pas, le compte ne bouge pas', a.doutes.length === 0 && a.total === -75, JSON.stringify(a));
        await faire(page, "d.transactionsReelles.forEach(t => { delete t.pasDoublon; })"); await lire(page);
        await clic(page, '[data-frise-doute-meme]');
        const b = await lire(page), op = await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].transactionsReelles.length, ST);
        v('  → « c’est la même » : comptée une fois, il reste 425 ; l’opération du journal est gardée', b.total === 425 && b.carte === 425 && b.calcul === 425 && b.doutes.length === 0 && op === 2, JSON.stringify(b));
        await faire(page, "d.consoRealiseeT0['S2026-11-09']['voiture::1'] = 480"); const c = await lire(page);
        v('  → un montant différent (480 et 500) n’est pas une même dépense : pas de question', c.doutes.length === 0, JSON.stringify(c.doutes));
        await faire(page, "d.consoRealiseeT0['S2026-11-09']['voiture::1'] = 500");
    });
    await section('E', async () => {
        await faire(page, "st.friseOuverte = false; d.depensesIrregulieres.push({ id: 950, mois: 11, annee: 2026, nom: 'Voyage', montant: 6000, paye: false, montantPaye: 0, jourPrevu: 19, categorieId: 'cat_irr_l_voyage', sourceCompte: 'courant' }); Object.assign(st.soldesInitiaux, { voyageDepId: 950, voyageDebut: '2026-11-19', voyageFin: '2026-11-28', voyageDestination: 'Marrakech' }); d.transactionsReelles.push({ id: 'vy', date: '2026-11-19', libelle: 'Hôtel', montant: 1500, categorieId: 'cat_irr_l_voyage', type: 'depense' })");
        await page.waitForTimeout(200);
        const x = await page.evaluate((ST) => { const st = eval(ST); return JSON.stringify([st.rubanVoyage, st.liberteCycle.voyage, st.soldesInitiaux.voyageDebut, st.soldesInitiaux.voyageFin, st.donneesAnnuelles[2026].depensesIrregulieres.map(x => x.id), document.querySelectorAll('[data-pulse-voyage]').length, st.soldesInitiaux.voyageDepId]); }, ST);
        const t = propre(await page.evaluate(() => (document.querySelector('[data-pulse-voyage]') || {}).textContent || ''));
        v('E. en voyage : « ' + t + ' »', /budget du voyage : il y reste 4 500 DH/.test(t), x);
    });
    await section('F', async () => {
        const m = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
        const mesurer = () => m.evaluate(() => { const b = document.querySelector('[data-frise]'), V = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
            const chips = b.querySelector('[data-frise-cats-filtre]');
            return { deborde: [...b.querySelectorAll('*')].filter(e => V(e) && !chips.contains(e) && !e.closest('[data-frise-zoom-semaines]') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90)).slice(0, 3),
                     petits: [...b.querySelectorAll('[data-frise-filtres] button, [data-frise-cats-filtre] button, [data-frise-reste] button')].filter(e => V(e) && e.getBoundingClientRect().height < 31.5).map(e => e.textContent.trim().slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().height)),
                     tuiles: [...b.querySelectorAll('[data-resume] p:last-child')].filter(e => e.scrollWidth > e.clientWidth + 1).length }; });
        await lire(m); await m.waitForTimeout(200);
        const a = await mesurer(); await cap(m, 'tel-type');
        await clic(m, '[data-frise-par-compte]'); await m.waitForTimeout(150);
        const b = await mesurer(); await cap(m, 'tel-compte');
        await clic(m, '[data-frise-vue-cycle]'); const c = await mesurer(); await cap(m, 'tel-cycle');
        await clic(m, '[data-frise-vue-semaine]'); const d = await mesurer(); await cap(m, 'tel-semaine');
        const ok = [a, b, c, d].every(x => !x.deborde.length && !x.tuiles && (!twCss || !x.petits.length));
        v('F. au téléphone, par type et par compte, dans les trois vues : rien ne déborde, tout se touche', ok, JSON.stringify([a, b, c, d]));
        const h = await m.evaluate(() => Math.round(document.querySelector('[data-frise-cats-filtre]').getBoundingClientRect().bottom));
        v('  → les réglages tiennent en haut de l’écran (' + h + ' px)', h < 215, h);
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
