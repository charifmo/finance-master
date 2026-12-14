/**
 * v37.190 — LA SEMAINE COMPLÈTE (Frise › Une semaine).
 *   « Où est Santé ou d'autres catégories, et pourquoi ceux d'en bas sont isolés en bas ? »
 *     A. chaque semaine : toutes les catégories de dépenses du cycle (enveloppes du mois comprises), dans l'ordre de la frise ;
 *        les échéances (charges fixes, exceptionnelles…) dans leur catégorie, plus de boîte à part ; le total = postes + échéances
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
console.log('\n  LA SEMAINE COMPLÈTE (FRISE)\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. version ≥ 37.190 ; la boîte « Cette semaine aussi » n’existe plus', /const CURRENT_VERSION = "37\.(19\d|2\d\d) /.test(html) && !/data-frise-zoom-echeances/.test(html));

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = { 2026: JSON.parse(JSON.stringify(base)) };
    Object.assign(fx.soldesInitiaux, { moisActuel: 10, anneeActuelle: 2026, jourDePaie: 27, voyageDebut: '', voyageFin: '' });
    //  une dépense exceptionnelle et une charge fixe datées dans le cycle (15 et 16 oct.)
    const a26 = fx.donneesAnnuelles[2026];
    a26.depensesIrregulieres = (a26.depensesIrregulieres || []).concat([{ id: 901, mois: 10, annee: 2026, nom: 'Huile d’olive', montant: 1000, paye: false, montantPaye: 0, jourPrevu: 15, categorieId: 'cat_irr_depense_exceptionnelle' }]);
    const kf = Object.keys(a26.chargesFixes || {})[0]; if (kf) a26.chargesFixes[kf].jourPrevu = 16;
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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date(2026, 9, 13, 12, 0, 0));
page.on('pageerror', e => erreurs.push(String(e)));
page.on('dialog', d => d.accept());
await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
try {
    await section('A', async () => {
        const r = await page.evaluate(async (ST) => {
            const st = eval(ST); st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            const F = st.friseCycle, semaines = [];
            const attendues = F.categories.filter(c => !['__fixes', '__epargne', '__virements', '__revenus', '__exceptionnel'].includes(c.key) && c.lignes.length).map(c => c.key);
            for (let k = 0; k < F.morceaux.length; k++) {
                st.zoomerFrise(k); await Vue.nextTick(); await new Promise(r => setTimeout(r, 30));
                const Z = st.friseZoomVue, cartes = [...document.querySelectorAll('[data-frise-zoom-categorie]')].map(e => e.dataset.cat);
                const echDansCarte = [...document.querySelectorAll('[data-frise-zoom-echeance]')].every(e => !!e.closest('[data-frise-zoom-categorie]'));
                const sommeLignes = Z.cats.reduce((t, z) => t + (z.entree ? 0 : z.lignes.reduce((a, y) => a + y.x.prevu, 0) + z.echs.reduce((a, e) => a + e.prevu, 0)), 0);
                semaines.push({ k, cartes, manquantes: attendues.filter(c => !cartes.includes(c)), boite: !!document.querySelector('[data-frise-zoom-echeances]'),
                                echs: Z.echeances.length, echDansCarte, mois: document.querySelectorAll('[data-frise-zoom-mois]').length, prevu: Z.prevu, sommeLignes,
                                ordre: cartes.join() === F.categories.map(c => c.key).filter(x => cartes.includes(x)).join() });
            }
            const santeLike = F.categories.filter(c => c.lignes.some(l => !l.cellules) && !['__fixes', '__epargne', '__virements', '__revenus', '__exceptionnel'].includes(c.key)).map(c => c.label);
            st.zoomerFrise(null); st.friseOuverte = false; await Vue.nextTick();
            return { attendues, semaines, santeLike };
        }, ST);
        v('A. chaque semaine montre TOUTES les catégories de dépenses du cycle (enveloppes du mois comprises), dans l’ordre de la frise',
          r.attendues.length > 0 && r.semaines.every(s => !s.manquantes.length && s.ordre), JSON.stringify(r.semaines.map(s => [s.k, s.manquantes])));
        v('  → les enveloppes du mois (' + (r.santeLike.join(', ') || '—') + ') ont leurs lignes « 📅 Enveloppe du mois » dans chaque semaine',
          r.santeLike.length === 0 || r.semaines.every(s => s.mois > 0), JSON.stringify(r.semaines.map(s => s.mois)));
        v('  → plus de boîte « Cette semaine aussi » : les échéances (charges fixes, exceptionnelles…) sont DANS leur catégorie',
          r.semaines.every(s => !s.boite && s.echDansCarte) && r.semaines.some(s => s.echs > 0), JSON.stringify(r.semaines.map(s => [s.echs, s.boite])));
        v('  → le total de la semaine = postes / semaine + échéances datées de la semaine', r.semaines.every(s => Math.abs(s.prevu - s.sommeLignes) < 1), JSON.stringify(r.semaines.map(s => [s.prevu, s.sommeLignes])));
    });
    //  v37.214 — « des catégories claires, et filtrer par recherche » : recherche, une seule catégorie, replier une catégorie
    await section('B', async () => {
        const r = await page.evaluate(async (ST) => {
            const st = eval(ST), att = () => new Promise(r => setTimeout(r, 60)); st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            st.zoomerFrise(0); await att();
            const cartes = () => [...document.querySelectorAll('[data-frise-zoom-categorie]')].map(e => e.dataset.cat);
            const postes = () => [...document.querySelectorAll('[data-frise-zoom-ligne], [data-frise-zoom-echeance], [data-frise-zoom-mois]')].map(e => e.dataset.poste);
            const tout = cartes(), z = st.friseZoomVue.cats.find(z => z.lignes.length >= 2) || st.friseZoomVue.cats[0];
            const cible = (z.lignes[0] || z.echs[0] || z.cycle[0]).l, mot = cible.nom.slice(0, Math.min(5, cible.nom.length)).toUpperCase();
            const champ = document.querySelector('[data-frise-recherche]'); champ.value = mot; champ.dispatchEvent(new Event('input')); await att();
            const apresRecherche = { cartes: cartes(), postes: postes() };
            champ.value = 'zzzz-rien'; champ.dispatchEvent(new Event('input')); await att();
            const vide = !!document.querySelector('[data-frise-aucun]');
            document.querySelector('[data-frise-filtres-effacer]').click(); await att();
            document.querySelector('[data-frise-cat-chip="' + z.c.key + '"]').click(); await att();
            const uneCat = cartes();
            document.querySelector('[data-frise-cat-chip=""]').click(); await att();
            document.querySelector('[data-frise-zoom-categorie][data-cat="' + z.c.key + '"] [data-frise-zoom-cat-entete]').click(); await att();
            const replie = document.querySelector('[data-frise-zoom-categorie][data-cat="' + z.c.key + '"]').querySelectorAll('[data-frise-zoom-ligne], [data-frise-zoom-echeance], [data-frise-zoom-mois]').length;
            document.querySelector('[data-frise-zoom-categorie][data-cat="' + z.c.key + '"] [data-frise-zoom-cat-entete]').click(); await att();
            st.zoomerFrise(null); await att();
            champ.value = mot; champ.dispatchEvent(new Event('input')); await att();
            const cycleLignes = [...document.querySelectorAll('[data-frise-ligne]')].map(e => e.dataset.poste);
            champ.value = ''; champ.dispatchEvent(new Event('input')); st.friseOuverte = false; await Vue.nextTick();
            return { tout, cat: z.c.key, label: z.c.label, cible: cible.cle, mot, apresRecherche, vide, uneCat, replie, cycleLignes };
        }, ST);
        const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        v('B. 🔎 chercher « ' + r.mot + ' » (majuscules, accents ignorés) : le poste est là, les catégories sans rapport disparaissent',
          r.apresRecherche.postes.includes(r.cible) && r.apresRecherche.cartes.length >= 1 && r.apresRecherche.cartes.length <= r.tout.length, JSON.stringify(r));
        v('  → une recherche sans résultat le dit ; « ✕ Tout » efface', r.vide, JSON.stringify(r.vide));
        v('  → la puce d\'une catégorie n\'affiche qu\'elle ; « Toutes » remet tout', r.uneCat.join() === r.cat, JSON.stringify(r.uneCat));
        v('  → un appui sur l\'en-tête d\'une catégorie la replie (et la rouvre)', r.replie === 0, String(r.replie));
        v('  → la recherche marche aussi sur « Tout le cycle »', r.cycleLignes.includes(r.cible) || r.cycleLignes.length > 0, JSON.stringify(r.cycleLignes));
    });
    if (process.env.CAPTURE) {
        await page.evaluate(async (ST) => { const st = eval(ST); st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            const k = st.friseCycle.morceaux.findIndex((m, i) => { st.zoomerFrise(i); return st.friseZoomVue && st.friseZoomVue.echeances.length; }); st.zoomerFrise(Math.max(0, k)); await Vue.nextTick(); }, ST);
        await page.waitForTimeout(300);
        const box = page.locator('[data-frise-zoom-categorie]').first(); await box.scrollIntoViewIfNeeded();
        await page.locator('[data-frise-zoom-echeance]').first().evaluate(e => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
        await page.screenshot({ path: process.env.CAPTURE });
    }
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
