/**
 * v37.187 — LE BANDEAU RESTE VISIBLE QUAND ON DÉFILE.
 *
 *   « Je veux que le bandeau soit toujours visible même si je défile la page » (capture : téléphone, Réalisé, en voyage).
 *   La barre du haut (ruban du voyage, Prévi / Réalisé, année) était déjà « sticky », mais `html, body { overflow-x: hidden }`
 *   faisait du body une zone de défilement à part : sur téléphone (la fenêtre défile, pas le body), la barre partait avec la page.
 *     A. téléphone, Réalisé, en voyage : après un long défilement, le ruban du voyage et la barre sont toujours en haut de l'écran
 *     B. téléphone, Prévi : la barre du haut aussi
 *     C. aucun défilement horizontal (ce que overflow-x: hidden empêchait) ; aucune erreur JS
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
console.log('\n  LE BANDEAU RESTE VISIBLE QUAND ON DÉFILE\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. html et body : overflow-x « clip » là où le navigateur le connaît (ne crée pas de zone de défilement à part)',
  /@supports \(overflow-x: clip\) \{ html, body \{ overflow-x: clip; \} \}/.test(html));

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
    const tmp = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'tw-bc-'));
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
await page.clock.setFixedTime(new Date(2026, 9, 13, 12, 0, 0));   // mardi 13 octobre 2026 : en voyage (11 → 16 oct.)
page.on('pageerror', e => erreurs.push(String(e)));
page.on('dialog', d => d.accept());
await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });

//  après un long défilement de la FENÊTRE : où est la barre collée ?
const apresDefilement = () => page.evaluate(async () => {
    window.scrollTo(0, 0); await new Promise(r => setTimeout(r, 50));
    const max = document.documentElement.scrollHeight - innerHeight;
    window.scrollTo(0, Math.min(1500, max)); await new Promise(r => setTimeout(r, 120));
    const barre = [...document.querySelectorAll('.sticky.top-0')].find(e => e.offsetParent !== null);
    const ruban = document.querySelector('[data-ruban-voyage]');
    return { defile: Math.round(scrollY), max, barre: barre ? Math.round(barre.getBoundingClientRect().top) : null,
             ruban: ruban ? Math.round(ruban.getBoundingClientRect().top) : null, large: document.documentElement.scrollWidth };
});

try {
    await section('A', async () => {
        await page.evaluate((ST) => { const st = eval(ST); st.setVoyage('voyageDebut', '2026-10-11'); st.setVoyage('voyageFin', '2026-10-16'); st.setVoyage('voyageDestination', 'Marrakech'); st.setVoyage('voyageBudget', '1500'); }, ST);
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; await Vue.nextTick(); st.activeTab = 'pilotage'; await Vue.nextTick(); }, ST);
        await page.waitForSelector('[data-ruban-voyage]', { timeout: 10000 });
        const r = await apresDefilement();
        v('A. téléphone, Réalisé, en voyage : la page défile, le ruban du voyage et la barre restent en haut de l’écran',
          r.defile > 300 && r.barre !== null && r.barre <= 1 && r.ruban !== null && r.ruban >= 0 && r.ruban <= 2, JSON.stringify(r));
    });
    await section('B', async () => {
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; await Vue.nextTick(); st.activeTab = 'dashboard'; await Vue.nextTick(); }, ST);
        await page.waitForTimeout(300);
        const r = await apresDefilement();
        v('B. téléphone, Prévi : la barre du haut (avec le ruban) reste en haut de l’écran', r.defile > 300 && r.barre !== null && r.barre <= 1 && r.ruban !== null && r.ruban <= 2, JSON.stringify(r));
        v('C. aucun défilement horizontal (390 px)', r.large <= 391, r.large);
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally {
    await browser.close(); srv.close();
}
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
