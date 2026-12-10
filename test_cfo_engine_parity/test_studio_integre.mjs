/**
 * v37.192 — LE STUDIO, SOUS-MODULE DE FINANCE.
 *   « Intègre l'appli Studio à Finance sous l'angle Studio, même vue ; plus ergonomique ; pas de défilement automatique ; pas de liste interminable. »
 *     A. PC : l'onglet Studio a trois sous-onglets (Projet & crédit, Ameublement, Mesures & plans) ; Ameublement et Mesures ouvrent les pages
 *        du Studio DANS Finance (en-tête masqué), chargées seulement à la demande ; le choix du sous-onglet est gardé
 *     B. un choix fait dans l'Ameublement remonte tout seul dans Finance (projetStudio.ameublement, la dépense liée suit le reste à payer)
 *     C. téléphone : les mêmes sous-onglets ; l'iframe tient dans l'écran ; aucun défilement horizontal ; aucune erreur JS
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
console.log('\n  LE STUDIO, SOUS-MODULE DE FINANCE\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. version ≥ 37.192 ; les sous-onglets du Studio sur PC et téléphone', /const CURRENT_VERSION = "37\.(19[2-9]|2\d\d) /.test(html) && (html.match(/data-studio-vues/g) || []).length === 2);

if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = { 2026: JSON.parse(JSON.stringify(base)) };
    fx.donneesAnnuelles[2026].depensesIrregulieres = (fx.donneesAnnuelles[2026].depensesIrregulieres || []).concat([{ id: 777, mois: 12, annee: 2026, nom: 'Paiement Travaux', montant: 80000, paye: false, montantPaye: 0, sourceCompte: 'courant', jourPrevu: 20 }]);
    Object.assign(fx.soldesInitiaux, { moisActuel: 10, anneeActuelle: 2026, jourDePaie: 27, voyageDebut: '', voyageFin: '' });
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
    const tmp = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'tw-am-'));
    fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
    fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + '],theme:{extend:{}}};');
    essai(() => twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' }));
    twCss = essai(() => fs.readFileSync(path.join(tmp, 'out.css'), 'utf8')) || '';
}
const tw = twCss ? '<link rel="stylesheet" href="/tw.css">' : '<style>.sticky{position:sticky}.top-0{top:0}.hidden{display:none}</style>';
let ETAT = {}, VER = 'v0', NPOST = 0, ATEL = {}; const sauvegardes = [];
const STATIQUES = { '/finance/studio/': 'studio/index.html', '/finance/studio/index.html': 'studio/index.html', '/finance/studio/atelier.html': 'studio/atelier.html',
                    '/finance/studio/inline.js': 'studio/inline.js', '/finance/lanceur.js': 'lanceur.js' };
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    const corps = (f) => { let b = ''; req.on('data', c => b += c); req.on('end', () => f(b)); };
    if (p === '/finance/') return s(200, page0.replace('</head>', tw + '</head>'), 'text/html; charset=utf-8');
    if (p === '/tw.css') return s(200, twCss, 'text/css');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fixture()));
    if (STATIQUES[p]) return s(200, fs.readFileSync(path.join(RACINE, STATIQUES[p])), p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8');
    if (p === '/finance/studio/studio_api.php') {
        if (req.method === 'POST') return corps(b => { const j = JSON.parse(b); ETAT = j.etat; VER = 'v' + (++NPOST); s(200, JSON.stringify({ ok: true, version: VER })); });
        return s(200, JSON.stringify({ ok: true, version: VER, etat: ETAT, resume: ETAT.resume || null }));
    }
    if (/\/finance\/studio\/[a-z_]+\.php$/.test(p)) {
        if (req.method === 'POST') return corps(b => { ATEL = JSON.parse(b).etat || {}; s(200, JSON.stringify({ ok: true, version: 'a' + Date.now() })); });
        return s(200, JSON.stringify({ ok: true, version: 'a0', etat: ATEL }));
    }
    if (p === '/finance/save_data.php' && req.method === 'POST') return corps(b => { sauvegardes.push(b); s(200, '{"status":"ok"}'); });
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const erreurs = [], dialogues = [];
const ouvrir = async (opts) => {
    const ctx = await browser.newContext(opts);
    await ctx.route(/^https:\/\//, rt => rt.fulfill({ body: '', contentType: 'text/css' }));
    const page = await ctx.newPage();
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => { dialogues.push(d.message()); d.accept(); });
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    return { ctx, page };
};
const cadre = async (page, id) => { const el = await page.waitForSelector(`[data-studio-frame="${id}"]`, { state: 'attached', timeout: 10000 }); const f = await el.contentFrame();
    await f.waitForFunction(() => document.getElementById('sync') && /à jour|enregistré|serveur/.test(document.getElementById('sync').textContent), null, { timeout: 10000 }); return f; };

try {
    let ctxPC;
    await section('A', async () => {
        const { ctx, page } = await ouvrir({ viewport: { width: 1366, height: 900 } }); ctxPC = ctx;
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'studio'; await Vue.nextTick(); }, ST);
        await page.waitForSelector('[data-studio-vues]:visible');
        const a0 = await page.evaluate(() => ({ vues: [...document.querySelectorAll('[data-studio-vues] [data-studio-vue]')].filter(b => b.offsetParent).map(b => b.dataset.studioVue + ':' + b.textContent.trim()),
            carte: !!document.querySelector('[data-studio-ameublement]'), iframes: document.querySelectorAll('iframe[data-studio-frame]').length }));
        v('A. PC : trois sous-onglets — Projet & crédit, Ameublement, Mesures & plans ; « Projet » montre le simulateur et la carte Ameublement ; aucune page Studio chargée d\'avance',
          a0.vues.join('|') === 'projet:🏢 Projet & crédit|ameublement:🛋️ Ameublement|mesures:📐 Mesures & plans' && a0.carte && a0.iframes === 0, JSON.stringify(a0));
        await page.click('[data-studio-vue="ameublement"]:visible');
        const f = await cadre(page, 'ameublement');
        const a1 = await f.evaluate(() => ({ embed: document.documentElement.classList.contains('embed'), header: getComputedStyle(document.querySelector('header')).display, n: document.querySelectorAll('.it').length, pieces: document.querySelectorAll('#rooms [data-piece]').length }));
        const h = await page.$eval('[data-studio-frame="ameublement"]', e => Math.round(e.getBoundingClientRect().height));
        if (process.env.CAPTURE) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.CAPTURE + '-pc.png' }); }
        v('  → « Ameublement » : le Budget du studio DANS Finance (en-tête masqué), rangé par pièce (une pièce à la fois), à la hauteur de l\'écran',
          a1.embed && a1.header === 'none' && a1.pieces >= 8 && a1.n > 0 && a1.n < 20 && h >= 600 && h <= 900, JSON.stringify([a1, h]));
        //  B. un choix dans l'Ameublement remonte tout seul
        await page.evaluate((ST) => { const st = eval(ST), p = st.projetStudio; delete p.ameublement; p.ameublementLigneId = '777'; }, ST);
        await f.click('.it[data-id="0"]').catch(() => {});
        if (!(await f.$('.it.ouvert[data-id="0"]'))) await f.click('.it[data-id="0"]');
        await f.click('#opts .opt[data-k="mid"]');
        await page.waitForFunction((ST) => { const a = eval(ST).projetStudio.ameublement; return a && a.t === 10000; }, ST, { timeout: 8000 });
        const b = await page.evaluate((ST) => { const st = eval(ST), a = st.projetStudio.ameublement, l = st.donneesAnnuelles[st.anneeAffichage].depensesIrregulieres.find(x => x.id === 777); return { t: a.t, reste: a.reste, ligne: l && l.montant }; }, ST);
        v('B. un choix dans l\'Ameublement (canapé « moyen » : 10 000) remonte TOUT SEUL dans Finance, sans « Reporter » ; la dépense liée suit le reste à payer',
          b.t === 10000 && b.reste === 10000 && b.ligne === 10000 && !dialogues.length, JSON.stringify(b));
        await page.click('[data-studio-vue="projet"]:visible'); await page.waitForTimeout(150);
        const carte = await page.locator('[data-studio-ameublement]:visible').innerText();
        v('  → retour à « Projet & crédit » : la carte Ameublement montre déjà le reste à payer (10 000 DH)', /Reste à payer 10 000 DH/i.test(carte.replace(/[\s\u00a0\u202f]+/g, ' ')), carte.replace(/\s+/g, ' ').slice(0, 300));
        await page.click('[data-studio-vue="mesures"]:visible');
        const fm = await cadre(page, 'mesures');
        const a2 = await fm.evaluate(() => ({ header: getComputedStyle(document.querySelector('header')).display, zones: document.querySelectorAll('#zones [data-zone]').length, n: document.querySelectorAll('.it').length }));
        v('  → « Mesures & plans » : l\'Atelier DANS Finance, les mesures rangées par zone (pas 55 lignes)', a2.header === 'none' && a2.zones >= 6 && a2.n > 0 && a2.n < 20, JSON.stringify(a2));
        const garde = await page.evaluate(() => localStorage.getItem('finance-studio-vue'));
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
        const apres = await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'studio'; await Vue.nextTick(); return st.studioVue; }, ST);
        v('  → le sous-onglet choisi est gardé (rechargement : « Mesures & plans »)', garde === 'mesures' && apres === 'mesures', [garde, apres]);
        await page.evaluate((ST) => eval(ST).choisirStudioVue('projet'), ST);
        await ctx.close();
    });
    await section('C', async () => {
        const { ctx, page } = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeMobileTab = 'studio'; await Vue.nextTick(); }, ST);
        await page.waitForSelector('[data-studio-vues]:visible');
        await page.click('[data-studio-vue="ameublement"]:visible');
        const f = await cadre(page, 'ameublement');
        const c = await page.evaluate(() => { const fr = [...document.querySelectorAll('iframe[data-studio-frame]')]; const e = fr.find(x => x.offsetParent);
            return { n: fr.length, h: e ? Math.round(e.getBoundingClientRect().height) : 0, w: e ? Math.round(e.getBoundingClientRect().width) : 0, deborde: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
        const vues = await f.evaluate(() => getComputedStyle(document.getElementById('vues')).display);
        if (process.env.CAPTURE) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.CAPTURE + '-tel.png' }); }
        v('C. téléphone : les mêmes sous-onglets ; UNE iframe (pas de double chargement), à la largeur et à la hauteur de l\'écran ; les vues Articles / Suivi / Outils dedans',
          c.n === 1 && c.h >= 560 && c.h <= 844 && c.w >= 330 && c.deborde <= 0 && vues !== 'none', JSON.stringify([c, vues]));
        await ctx.close();
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
