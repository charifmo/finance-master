/**
 * v37.235 — CE QU'IL Y A DANS UNE CATÉGORIE (Frise › 💰 Ce qui reste).
 *   « Ici il me dit Voiture, mais c'est quoi dans Voiture ? Je dois voir les sous-catégories. » La carte Voiture montrait
 *   « 925 DH », une seule sous-catégorie, et une ligne « Saisi et journal : compté une seule fois + 1 000 DH » — qui cachait
 *   1 000 DH d'essence dépensés mais jamais retirés : des semaines étaient tapées, d'autres au journal, et le total de la
 *   catégorie prenait le plus grand des deux sur tout le cycle.
 *     A. le compte se fait case par case, et le même partout (carte, Météo, frise, Contrôle) ; montants à la main
 *     B. ce qui ne doit PAS être compté deux fois ne l'est pas (même semaine, ticket sans sous-catégorie, ligne au cycle)
 *     C. l'écran : toutes les sous-catégories de la catégorie, dépassées et finies comprises ; la recherche les trouve
 *     D. téléphone : rien ne déborde, tout se touche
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
console.log('\n  CE QU’IL Y A DANS UNE CATÉGORIE (CE QUI RESTE)\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. la vue nomme les sous-catégories dépassées et finies', /data-frise-reste-depassee/.test(html) && /data-frise-reste-finie\b/.test(html) && !/compté une seule fois', montant/.test(html));

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/*  Le décor, à la main. Cycle du 27 oct. au 26 nov., le 20 nov. ; 4 semaines (le bout du 23 au 26 vaut 0).
      Essence 500 / sem (2 000) : 600 tapés · 500 au journal · 500 tapés · 500 au journal → 2 100 dépensés, dépassé de 100
      Ghsil    60 / sem   (240) : 60 tapés · rien, clôturé (60) · rien, clôturé (60) · 35 tapés → 95 dépensés, 120 libérés, reste 25
      Voiture : 2 240 − 2 195 − 120 = −75   (avant : 2 240 − 1 195 − 120 = 925) */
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
            alimentation: V('Courses', 'cat_cv_alimentation', [{ id: 1, nom: 'Marché', montant: 300, periode: 'semaine' }]),
            sante: V('Santé', 'cat_cv_sante', []), sorties: V('Sorties', 'cat_cv_sorties', []),
            voiture: V('Voiture', 'cat_cv_voiture', [{ id: 1, nom: 'essence picanto', montant: 500, periode: 'semaine' }, { id: 2, nom: 'Ghsil voiture', montant: 60, periode: 'semaine' }]),
            factures: V('Factures', 'cat_cv_factures', []),
        };
        d.epargne = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = []; d.depensesIrregulieres = [];
        d.consoRealiseeT0 = an !== '2026' ? {} : {
            'S2026-10-27': { 'voiture::1': 600, 'voiture::2': 60, 'alimentation::1': 300 },
            'S2026-11-02': { 'alimentation::1': 300 },
            'S2026-11-09': { 'voiture::1': 500, 'alimentation::1': 300 },
            'S2026-11-16': { 'voiture::2': 35 },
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
    const V = st.friseResteVue, L = st.liberteCycle, S = (l, f) => l.reduce((t, x) => t + f(x), 0), F = st.friseCycle.categories.find(c => c.key === 'voiture'), M = L.categories.find(c => c.key === 'voiture');
    const z = V.groupes.flatMap(g => g.cats).find(z => z.c.key === 'voiture');
    const G = (st.controleGroupes || []).find(g => g.cle === 'v:voiture') || {};
    return { cat: window.__cat, carte: L.resteBudget, total: V.total, calcul: V.budget - V.depense - V.eco, meteo: M.engage, meteoReste: M.reste, postes: M.prevu.map(p => p.engage), frise: F.engage,
             cellules: F.lignes.map(l => S(l.cellules || [], x => x.reel)), controle: G.realise, moisControle: st.moisControle,
             z: z ? { reste: z.reste, somme: S(z.lignes, y => y.reste) + S(z.moins, m => m.montant), lignes: z.lignes.map(y => [y.l.cle, y.reste]), moins: z.moins.map(m => [m.nom, m.montant, m.seule ? m.detail : '', (m.cases || []).map(k => k.x.reel + '/' + k.x.prevu).join()]), finies: z.finies.map(y => [y.l.cle, y.etat]) } : null };
}, ST);
const faire = (page, js) => page.evaluate(async ([ST, js]) => { const st = eval(ST), d = st.donneesAnnuelles[2026], cat = window.__cat; eval(js); st.calculationTick++; await Vue.nextTick(); }, [ST, js]);
const page = await ouvrir({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
try {
    await section('A', async () => {
        await page.evaluate(async (ST) => { const st = eval(ST); st.moisControle = 11; await Vue.nextTick(); }, ST);
        const r = await lire(page), J = JSON.stringify(r);
        v('A. Essence 1 100 tapés + 1 000 au journal, dans d’autres semaines = 2 100 ; Ghsil 95', r.postes.join() === '2100,95' && r.cellules.join() === '2100,95', J);
        v('  → Voiture : 2 195 dépensés dans la Météo, la frise et le Contrôle', r.meteo === 2195 && r.frise === 2195 && r.controle === 2195, J);
        v('  → il reste 2 240 − 2 195 − 120 clôturés = −75 (avant : 925)', r.meteoReste === -75 && r.z && r.z.reste === -75, J);
        v('  → la carte suit : Courses 300 − 75 = 225 (300 cette semaine), et son calcul tombe juste', r.carte === 225 && r.total === 225 && r.calcul === 225, J);
        v('  → la catégorie s’additionne sans ligne obscure', r.z && r.z.somme === -75 && r.z.moins.every(m => !/une seule fois|Remboursements/.test(m[0])), J);
        v('  → l’essence dépassée : − 100, sa semaine 600/500, et d’où vient le compte', r.z && r.z.moins.length === 1 && r.z.moins[0][1] === -100 && r.z.moins[0][3] === '600/500' && /1.?100 tapés \+ 📒 1.?000 au journal/.test(r.z.moins[0][2]), J);
    });
    await section('B', async () => {
        await faire(page, "d.transactionsReelles.push({ id: 'd1', date: '2026-10-29', libelle: 'Station', montant: 600, categorieId: cat, type: 'depense' })");
        const a = await lire(page);
        v('B. le ticket d’une semaine déjà tapée ne s’ajoute pas : 2 195', a.meteo === 2195 && a.frise === 2195 && a.controle === 2195, JSON.stringify(a));
        await faire(page, "Object.assign(d.transactionsReelles.find(t => t.id === 'd1'), { categorieId: 'cat_cv_voiture', libelle: 'Divers', categorieSource: 'vous' })");
        const b = await lire(page);
        v('  → un ticket « Voiture » sans sous-catégorie peut être un montant tapé : toujours 2 195', b.meteo === 2195 && b.z.somme === b.z.reste, JSON.stringify(b));
        await faire(page, "d.transactionsReelles.find(t => t.id === 'd1').montant = 1300");
        const c = await lire(page);   // au journal 1 000 rangés + 1 300 sans sous-catégorie ; tapé sans ticket : 1 195 → 1 000 + 1 300
        v('  → 1 300 DH : plus que le tapé (1 195) → 2 300, les 105 de trop sont dits à part', c.meteo === 2300 && c.z.somme === c.z.reste && c.z.moins.some(m => /sans sous-catégorie/.test(m[0]) && m[1] === -105), JSON.stringify(c));
        await faire(page, "d.transactionsReelles = d.transactionsReelles.filter(t => t.id !== 'd1'); d.chargesVariables.voiture.details[0].periode = 'cycle'; d.chargesVariables.voiture.details[0].montant = 2000");
        const e = await lire(page);
        v('  → une ligne au cycle n’a qu’une case : le plus grand du tapé (1 100) et du journal (1 000)', e.postes.includes(1100) && e.meteo === 1195 && e.z.somme === e.z.reste, JSON.stringify(e));
        await faire(page, "d.chargesVariables.voiture.details[0].periode = 'semaine'; d.chargesVariables.voiture.details[0].montant = 500");
        const f = await lire(page);
        v('  → retour au départ : 2 195, −75', f.meteo === 2195 && f.z.reste === -75, JSON.stringify(f));
    });
    const ecran = (p) => p.evaluate(() => { const c = document.querySelector('[data-frise-reste-cat][data-cat="voiture"]'); const t = (e) => e ? e.textContent.replace(/[\u202f\u00a0\s]+/g, ' ').trim() : '';
        return { texte: t(c), lignes: [...(c ? c.querySelectorAll('[data-frise-reste-ligne], [data-frise-reste-depassee], [data-frise-reste-finie]') : [])].map(e => e.dataset.poste).sort().join(), depassee: t(c && c.querySelector('[data-frise-reste-depassee]')) }; });
    await section('C', async () => {
        const a = await ecran(page);
        v('C. la carte Voiture nomme toutes ses sous-catégories', a.lignes === 'voiture::1,voiture::2' && /essence picanto/.test(a.texte) && /Ghsil voiture/.test(a.texte) && /dépassé de 75 DH/.test(a.texte), JSON.stringify(a));
        v('  → et le calcul se lit : 2 195 / 2 240 dépensés, − 120 clôturés 🔒 → dépassé de 75', /2 195 \/ 2 240 DH dépensés/.test(a.texte) && /− 120 DH clôturés 🔒/.test(a.texte), JSON.stringify(a));
        v('  → l’essence : combien, dépassé de combien, quelle semaine', /2 100 \/ 2 000 DH/.test(a.depassee) && /100 DH ?dépassé/.test(a.depassee) && /600 \/ 500/.test(a.depassee), JSON.stringify(a));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-pc.png' });
        await page.locator('[data-frise-reste-depassee] [data-frise-reste-case]').first().click(); await page.waitForTimeout(200);
        const t = await page.locator('[data-frise-apercu-titre]').first().textContent();
        v('  → la toucher ouvre ses opérations', /essence picanto/.test(t), t);
        await page.evaluate(async (ST) => { const st = eval(ST); st.fermerApercuFrise(); await Vue.nextTick(); }, ST);
        await page.locator('[data-frise-recherche]').fill('essence'); await page.waitForTimeout(150);
        const s = await ecran(page);
        v('  → la recherche « essence » la trouve, seule', s.lignes === 'voiture::1', JSON.stringify(s));
        await page.locator('[data-frise-recherche]').fill('');
        await faire(page, "d.consoClotureT0['S2026-11-16'] = { 'voiture::2': true }");
        const f = await ecran(page);
        v('  → Ghsil clôturé jusqu’au bout : encore visible, « 🔒 Ghsil voiture 95 / 240 », avec ce qui est fini', f.lignes === 'voiture::1,voiture::2' && /🔒 Ghsil voiture 95 \/ 240/.test(f.texte) && /dépassé de 100 DH/.test(f.texte), JSON.stringify(f));
        await page.locator('[data-frise-reste-finie]').first().click(); await page.waitForTimeout(200);
        v('  → et se touche aussi', /Ghsil/.test(await page.locator('[data-frise-apercu-titre]').first().textContent()));
    });
    await section('D', async () => {
        const m = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: process.env.CAPTURE ? 2 : 1 });
        await faire(m, "d.consoClotureT0['S2026-11-16'] = { 'voiture::2': true }"); await lire(m); await m.waitForTimeout(250);
        const d = await m.evaluate(() => { const b = document.querySelector('[data-frise-reste]'); return { deborde: [...b.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length, petits: [...b.querySelectorAll('[data-frise-reste-case], [data-frise-reste-finie]')].filter(e => e.getBoundingClientRect().height < 32).length, n: b.querySelectorAll('[data-frise-reste-case], [data-frise-reste-finie]').length }; });
        v('D. au téléphone : rien ne déborde, chaque bouton fait au moins 32 px', d.deborde === 0 && (!twCss || d.petits === 0) && d.n >= 2, JSON.stringify(d));
        if (process.env.CAPTURE) { await m.locator('[data-frise-reste-cat][data-cat="voiture"]').scrollIntoViewIfNeeded(); await m.waitForTimeout(150); await m.screenshot({ path: process.env.CAPTURE + '-tel.png' }); }
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
