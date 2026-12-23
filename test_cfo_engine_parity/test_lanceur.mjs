/**
 * v37.99 — « 🧩 MES APPLIS » : passer de Finance à Santé (puis Psy, Voyage…) d'un toucher.
 *   Vrais fichiers servis par PHP (php -S) : lanceur.js, apps.json, accueil.html, Finance, Santé.
 */
import fs from 'node:fs';
import { twCompiler } from './tw_cache.mjs';   // v37.109 : Tailwind compilé une fois pour toutes les suites
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(64)} ${ok ? '' : d}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 300)); } };
console.log('\n  🧩 MES APPLIS — LE LANCEUR\n  ' + '─'.repeat(80));

const apps = JSON.parse(fs.readFileSync(path.join(RACINE, 'apps.json'), 'utf8'));
const fin = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8'), san = fs.readFileSync(path.join(RACINE, 'sante/index.html'), 'utf8');
v('A. apps.json : Finance, Santé, Studio, Psy « bientôt », et Voyage (v37.220 : ouvert, …/#voyage) ; un bouton 🧩 dans chaque appli',
  apps.applis.map(a => a.id).join(',') === 'finance,sante,studio,psy,voyage' && apps.applis.filter(a => a.bientot).map(a => a.id).join() === 'psy' && apps.applis.find(a => a.id === 'voyage').url === './#voyage'
  && /data-lanceur /.test(fin) && /fetch\('lanceur\.js'/.test(fin) && /data-lanceur /.test(san) && /fetch\('\.\.\/lanceur\.js'/.test(san));
try { new Function(fs.readFileSync(path.join(RACINE, 'lanceur.js'), 'utf8')); v('  → lanceur.js se lit sans erreur de syntaxe', true); } catch (e) { v('  → lanceur.js se lit sans erreur de syntaxe', false, String(e)); }

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js');
const chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  partie navigateur ignorée'); console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`); process.exit(ko === 0 ? 0 : 1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanceur-'));
//  Tailwind reconstruit (Finance + Santé) : sans lui, ni menu à gauche ni tiroir — la disposition ne se vérifie pas
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
const twCss = essai(() => {
    if (!fs.existsSync(twBin)) return null;
    fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
    fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + ',' + JSON.stringify(path.join(RACINE, 'sante/index.html')) + '],theme:{extend:{}}};');
    twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' });
    const css = fs.readFileSync(path.join(tmp, 'out.css'), 'utf8');
    return css.length > 10000 ? css : null;
});
const twJs = twCss ? '(function(){var s=document.createElement("style");s.textContent=' + JSON.stringify(twCss) + ';document.head.appendChild(s);})();' : '';
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: path.join(tmp, 'sante.json') }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 50; i++) { try { await fetch(U + 'apps.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const erreurs = [];
const preparer = async (ctx, { sansApps = false } = {}) => {
    const page = await ctx.newPage();
    page.on('pageerror', e => erreurs.push(page.url() + ' — ' + String(e)));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: twJs, contentType: 'text/javascript' }));
    await page.route(/^https:\/\/(?!unpkg\.com|cdn\.tailwindcss\.com|cdn\.jsdelivr\.net\/npm\/chart\.js)/, r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    //  v37.220 : de vraies données (celles des autres tests) — sans elles, le bandeau « ⛔ Tes données ne sont pas chargées » (v37.219) couvre le haut de l'écran
    await page.route('**/save_data.php**', r => r.request().method() === 'POST' ? r.fulfill({ body: '{"status":"ok"}', contentType: 'application/json' })
        : r.fulfill({ body: fs.readFileSync(path.join(RACINE, 'test_cfo_engine_parity/fixture.json'), 'utf8'), contentType: 'application/json', headers: { 'X-Finance-Version': 'v0', 'X-Finance-Mode': 'postgres' } }));
    await page.route('**/webhook/**', r => r.abort());
    if (sansApps) await page.route('**/apps.json', r => r.fulfill({ status: 404, body: '' }));
    return page;
};
const tuiles = (page) => page.$$eval('[data-lanceur-panneau] [data-lanceur-appli]', l => l.map(x => x.getAttribute('data-lanceur-appli') + (x.hasAttribute('data-lanceur-ici') ? '*' : '') + (x.hasAttribute('data-lanceur-bientot') ? '~' : '')));

try {
    await section('B', async () => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await ctx.addInitScript(() => { try { localStorage.setItem('fm_mode_affichage', 'simple'); } catch (e) {} });
        const page = await preparer(ctx);
        await page.goto(U, { waitUntil: 'load' });
        await page.waitForFunction(() => window.Lanceur && document.querySelector('[data-aujourdhui]'), null, { timeout: 30000 });
        await page.click('[data-aujourdhui] [data-lanceur]');
        await page.waitForSelector('[data-lanceur-panneau]');
        const T = await tuiles(page);
        v('B. Finance (téléphone, écran Aujourd’hui) : 🧩 ouvre « Mes applis » — Finance (ici), Santé, Studio, Psy bientôt, Voyage',
          JSON.stringify(T) === JSON.stringify(['finance*', 'sante', 'studio', 'psy~', 'voyage']), JSON.stringify(T));
        await page.click('[data-lanceur-panneau] [data-lanceur-appli="psy"]'); await page.waitForTimeout(300);
        v('  → une tuile « bientôt » ne mène nulle part', new URL(page.url()).pathname === '/' && await page.isVisible('[data-lanceur-panneau]'), page.url());
        //  v37.220 : la tuile ✈️ Voyage ouvre l'écran du voyage, sur place (sans recharger la page)
        await page.evaluate(() => { window.__memePage = true; });
        await page.click('[data-lanceur-panneau] [data-lanceur-appli="voyage"]');
        await page.waitForSelector('[data-voyage-fenetre]', { state: 'visible', timeout: 5000 }).catch(() => {});
        v('  → la tuile « ✈️ Voyage » ouvre l’écran du voyage sur place ; le panneau se ferme, l’adresse reste propre',
          await page.isVisible('[data-voyage-fenetre]') && !(await page.$('[data-lanceur-panneau]')) && await page.evaluate(() => window.__memePage === true && location.hash === ''), page.url());
        await page.click('[data-voyage-fermer]');
        await page.click('[data-aujourdhui] [data-lanceur]'); await page.waitForSelector('[data-lanceur-panneau]');
        await page.keyboard.press('Escape'); await page.waitForTimeout(100);
        v('  → Échap ferme le panneau', !(await page.$('[data-lanceur-panneau]')), '');
        await page.click('[data-aujourdhui] [data-lanceur]'); await page.waitForSelector('[data-lanceur-panneau]');
        await Promise.all([page.waitForURL('**/sante/'), page.click('[data-lanceur-panneau] [data-lanceur-appli="sante"]')]);
        await page.waitForFunction(() => window.Lanceur && document.querySelector('#app') && document.querySelector('#app').__vue_app__, null, { timeout: 30000 });
        v('C. un toucher sur Santé : on arrive dans Santé Master', /Santé Master/.test(await page.title()), await page.title());
        //  Santé : le même habillage que Finance — le menu (tiroir sur le téléphone), la rangée d'applis
        const horsEcran = async () => { const b = await page.locator('[data-barre-sante]').boundingBox(); return !!b && b.x + b.width <= 1; };
        if (twCss) v('  → Santé sur le téléphone : menu replié (hors de l\u2019écran), un bouton ☰ ; la barre du haut dit l\u2019onglet', await horsEcran() && await page.isVisible('[data-menu-sante]') && /Tableau de bord/.test(await page.textContent('[data-titre-onglet]')), '');
        await page.click('[data-menu-sante]'); await page.waitForTimeout(400);
        const R = await page.$$eval('[data-barre-sante] [data-lanceur-barre] [data-lanceur-appli]', l => l.map(x => x.getAttribute('data-lanceur-appli') + (x.hasAttribute('data-lanceur-ici') ? '*' : '') + (x.hasAttribute('data-lanceur-bientot') ? '~' : '')));
        v('  → ☰ ouvre le menu sombre : la rangée « Mes applis » (Santé entourée) et les 5 onglets', await page.isVisible('[data-barre-sante] [data-onglet="analyses"]') && JSON.stringify(R) === JSON.stringify(['finance', 'sante*', 'studio', 'psy~', 'voyage']), JSON.stringify(R));
        await page.click('[data-barre-sante] [data-onglet="analyses"]'); await page.waitForTimeout(500);
        if (twCss) v('  → un onglet choisi : le menu se referme, la barre du haut suit', await horsEcran() && /Analyses/.test(await page.textContent('[data-titre-onglet]')), '');
        await page.click('[data-menu-sante]'); await page.waitForTimeout(400);
        await page.click('[data-barre-sante] [data-lanceur]'); await page.waitForSelector('[data-lanceur-panneau]');
        const T2 = await tuiles(page);
        v('  → dans Santé, 🧩 « Mes applis » : Santé est « ici »', JSON.stringify(T2) === JSON.stringify(['finance', 'sante*', 'studio', 'psy~', 'voyage']), JSON.stringify(T2));
        await Promise.all([page.waitForURL(U), page.click('[data-lanceur-panneau] [data-lanceur-appli="finance"]')]);
        v('  → retour à Finance d’un toucher', new URL(page.url()).pathname === '/', page.url());
        await page.goto(U + 'sante/', { waitUntil: 'load' }); await page.goto(U + '#voyage', { waitUntil: 'load' });
        await page.waitForSelector('[data-voyage-fenetre]', { state: 'visible', timeout: 15000 }).catch(() => {});
        v('  → …/#voyage depuis une autre appli : Finance s’ouvre directement sur l’écran du voyage', await page.isVisible('[data-voyage-fenetre]'), page.url());
        await ctx.close();
    });
    await section('D', async () => {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        await ctx.addInitScript(() => { try { localStorage.setItem('fm_mode_affichage', 'expert'); } catch (e) {} });
        const page = await preparer(ctx, { sansApps: true });
        await page.goto(U, { waitUntil: 'load' });
        await page.waitForSelector('[data-barre] [data-lanceur-barre] [data-lanceur-appli]', { timeout: 30000 });
        const R = await page.$$eval('[data-barre] [data-lanceur-barre] [data-lanceur-appli]', l => l.map(x => x.getAttribute('data-lanceur-appli') + (x.hasAttribute('data-lanceur-ici') ? '*' : '')));
        v('D. ordinateur, mode expert : la rangée d\u2019applis en haut du menu de Finance (Finance entourée) ; sans apps.json, Finance et Santé quand même', JSON.stringify(R) === JSON.stringify(['finance*', 'sante']), JSON.stringify(R));
        await page.evaluate(() => { document.querySelector('#app').__vue_app__._instance.setupState.isSidebarCollapsed = true; });
        await page.waitForTimeout(300);
        await page.click('nav [data-lanceur]'); await page.waitForSelector('[data-lanceur-panneau]');
        const T = await tuiles(page);
        v('  → menu replié : le bouton 🧩 ouvre « Mes applis »', JSON.stringify(T) === JSON.stringify(['finance*', 'sante']), JSON.stringify(T));
        await page.keyboard.press('Escape');
        //  le menu déplié à nouveau : la rangée revient (l'appli redessine son menu)
        await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.isSidebarCollapsed = false; });
        await page.waitForTimeout(500);
        const R2 = await page.$$eval('[data-barre] [data-lanceur-barre] [data-lanceur-appli]', l => l.length);
        v('  → menu replié puis déplié : la rangée se remplit à nouveau', R2 === 2, String(R2));
        const c2 = await browser.newContext({ viewport: { width: 1300, height: 900 } });
        const ps = await preparer(c2);
        await ps.goto(U + 'sante/', { waitUntil: 'load' });
        await ps.waitForSelector('[data-barre-sante] [data-lanceur-barre] [data-lanceur-appli]', { timeout: 30000 });
        const box = await ps.locator('[data-barre-sante]').boundingBox();
        if (twCss) v('E0. Santé sur ordinateur : le menu vertical sombre à gauche, toujours visible (comme Finance)', box && box.x === 0 && box.width >= 250 && box.height >= 800 && await ps.isVisible('[data-barre-sante] [data-onglet="cmo"]') && !(await ps.isVisible('[data-menu-sante]')), JSON.stringify(box));
        await c2.close();
        await ctx.close();
    });
    await section('E', async () => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const page = await preparer(ctx);
        await page.goto(U + 'accueil.html', { waitUntil: 'load' });
        await page.waitForSelector('[data-lanceur-page] [data-lanceur-appli]');
        const T = await page.$$eval('[data-lanceur-page] [data-lanceur-appli]', l => l.map(x => x.getAttribute('data-lanceur-appli') + (x.getAttribute('href') ? '→' + new URL(x.href).pathname : '')));
        v('E. accueil.html (à mettre sur l’écran d’accueil du téléphone) : les 5 tuiles, liens vers /, /sante/ et /studio/', JSON.stringify(T) === JSON.stringify(['finance→/', 'sante→/sante/', 'studio→/studio/', 'psy', 'voyage→/']), JSON.stringify(T));
        await ctx.close();
    });
    v('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally {
    await browser.close();
    php.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(ko === 0 ? '\n  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `\n  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
