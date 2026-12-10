/**
 * v37.188 — L'AMEUBLEMENT DU STUDIO, REPORTÉ D'UN APPUI DEPUIS L'APPLI STUDIO.
 *
 *   « Connecte Finance à Studio pour reporter avec un appui l'état de l'engagé et ce qui reste à payer pour le studio. »
 *     A. PC, onglet Studio : un appui lit studio/studio_api.php?resume=1 et affiche engagé, déjà payé, reste à payer, le détail,
 *        les livraisons et le reliquat cash après ameublement ; c'est enregistré (save_data) ; aucun flux créé
 *     A2. v37.189 : la dépense prévue « Paiement Travaux » (80 000) prend le reste à payer, proposée au 1er report, suivie ensuite, remise sur demande
 *     B. appli Studio sans totaux : un message clair, rien d'écrit
 *     C. téléphone : la même carte dans l'onglet Studio ; aucun défilement horizontal ; aucune erreur JS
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
console.log('\n  L’AMEUBLEMENT DU STUDIO DANS FINANCE\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'))
                           && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium']
    .find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

v('0. la carte et le bouton existent sur PC et téléphone ; version ≥ 37.189', (html.match(/data-studio-ameublement/g) || []).length === 2 && (html.match(/data-am-reporter/g) || []).length === 2
  && /const CURRENT_VERSION = "37\.(189|19\d|[2-9]\d\d) /.test(html));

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
let RESUME = null; const sauvegardes = [];
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0.replace('</head>', tw + '</head>'), 'text/html; charset=utf-8');
    if (p === '/tw.css') return s(200, twCss, 'text/css');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fixture()));
    if (p === '/finance/studio/studio_api.php') return s(200, JSON.stringify({ ok: true, version: 'x', resume: RESUME }));
    if (p === '/finance/save_data.php' && req.method === 'POST') { let b = ''; req.on('data', c => b += c); req.on('end', () => { sauvegardes.push(b); s(200, '{"status":"ok"}'); }); return; }
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const erreurs = [], dialogues = [];
const ouvrir = async (opts) => {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => { dialogues.push(d.message()); d.accept(); });
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    return { ctx, page };
};
const visible = (page) => page.locator('[data-studio-ameublement]:visible');
const texte = async (loc) => ((await loc.innerText()) || '').replace(/[\s  ]+/g, ' ');
const RES = { t: 24700, eng: 19700, paye: 10700, reste: 14000, resteEngage: 9000, aEngager: 5000, aChoisir: 34, articles: 38, engages: 3, plafond: 80000, livAvenir: 2, livRetard: 1, prochaineLiv: '2026-12-02', maj: '2026-12-07T10:00:00Z' };
const attendreReste = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-am-reste]')].some(e => e.offsetParent && /14/.test(e.textContent)), null, { timeout: 8000 });

try {
    await section('B', async () => {
        const { ctx, page } = await ouvrir({ viewport: { width: 1366, height: 900 } });
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'studio'; await Vue.nextTick(); }, ST);
        const carte = visible(page); await carte.waitFor({ timeout: 10000 });
        const t0 = await texte(carte);
        v('A. PC, onglet Studio : la carte « Ameublement (appli Studio) », « Lecture de l\'appli Studio… », synchro automatique annoncée', /Ameublement \(appli Studio\)/i.test(t0) && /Lecture de l'appli Studio/.test(t0) && /Synchronisé tout seul/.test(t0), t0.slice(0, 200));
        RESUME = null;
        await carte.locator('[data-am-reporter]').click(); await page.waitForTimeout(500);
        v('B. appli Studio sans totaux : message « ouvre-la une fois », rien d\'écrit', dialogues.some(m => /pas encore calculé ses totaux/.test(m)) && !(await page.evaluate((ST) => !!eval(ST).ameublementStudio, ST)), dialogues.join(' | '));
        await ctx.close();
    });
    await section('A', async () => {
        const { ctx, page } = await ouvrir({ viewport: { width: 1366, height: 900 } });
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'studio'; await Vue.nextTick(); }, ST);
        const carte = visible(page); await carte.waitFor({ timeout: 10000 });
        RESUME = RES;
        const flux = () => page.evaluate((ST) => { const st = eval(ST); return JSON.stringify(st.donneesAnnuelles[st.anneeAffichage].depensesIrregulieres || []); }, ST);
        const fluxAvant = await flux();
        const cash = await page.evaluate((ST) => eval(ST).studioCalc.cashRestant, ST);
        sauvegardes.length = 0;
        await carte.locator('[data-am-reporter]').click();
        await attendreReste(page);
        const t = await texte(carte);
        v('A. un appui : engagé 19 700, déjà payé 10 700, reste à payer 14 000 DH', /Engagé 19 700 DH/i.test(t) && /Déjà payé 10 700 DH/i.test(t) && /Reste à payer 14 000 DH/i.test(t), t.slice(0, 300));
        v('  → détail : dont sur l\'engagé 9 000, pas encore engagé 5 000 (+ 34 à choisir), total 24 700 / plafond 80 000',
          /dont sur l'engagé 9 000 DH/.test(t) && /pas encore engagé \(\+ 34 à choisir\) 5 000 DH/.test(t) && /24 700 DH \/ 80 000 DH/.test(t), t);
        v('  → livraisons : 2 à venir · 1 en retard, prochaine 02/12/2026 ; date du report affichée', /2 livraison\(s\) à venir · 1 en retard/.test(t) && /prochaine 02\/12\/2026/.test(t) && /À jour le \d\d\/\d\d\/\d{4}/.test(t), t);
        const fmt = (n) => new Intl.NumberFormat('fr-FR').format(Math.round(n)).replace(/[  ]/g, ' ') + ' DH';
        v('  → reliquat cash après ameublement = reliquat du Test Trésorerie − 14 000', t.includes('Reliquat cash après ameublement ' + fmt(cash - 14000)), [cash, t.slice(-220)]);
        //  v37.189 — la dépense prévue « Paiement Travaux » (80 000) prend le reste à payer (14 000), proposée au premier report
        const lig = () => page.evaluate((ST) => { const st = eval(ST); const l = st.donneesAnnuelles[st.anneeAffichage].depensesIrregulieres.find(x => x.id === 777); return { m: l.montant, avant: l.montantAvantStudio, lien: st.projetStudio.ameublementLigneId }; }, ST);
        const l1 = await lig();
        v('A2. v37.189 : au 1er report, « Paiement Travaux » (80 000) proposée et remplacée par le reste à payer : 14 000, l\'ancien montant gardé',
          dialogues.some(m => /Paiement Travaux/.test(m) && /14 000 DH/.test(m.replace(/[\u00a0\u202f]/g, ' '))) && l1.m === 14000 && l1.avant === 80000 && l1.lien === '777', JSON.stringify(l1));
        const info = await texte(carte.locator('[data-am-ligne-info]'));
        v('  → la carte le dit : « Paiement Travaux » = 14 000 DH au lieu de 80 000 DH ; la ligne est choisie dans la liste', /Paiement Travaux » = 14 000 DH au lieu de 80 000 DH/.test(info) && (await carte.locator('[data-am-ligne]').inputValue()) === '777', info);
        RESUME = { ...RES, reste: 12500, paye: 12200 };
        await carte.locator('[data-am-reporter]').click(); await page.waitForTimeout(600);
        v('  → report suivant (reste 12 500) : la ligne suit, sans redemander', (await lig()).m === 12500 && dialogues.filter(m => /Paiement Travaux/.test(m)).length === 1, await lig());
        await carte.locator('[data-am-ligne]').selectOption(''); await page.waitForTimeout(300);
        const l3 = await lig();
        v('  → « aucune » : on propose de remettre l\'ancien montant → 80 000, plus de lien', l3.m === 80000 && l3.avant === undefined && l3.lien === '', l3);
        await carte.locator('[data-am-ligne]').selectOption('777'); await page.waitForTimeout(300);
        v('  → la choisir de nouveau dans la liste : 12 500', (await lig()).m === 12500, await lig());
        RESUME = RES; await carte.locator('[data-am-reporter]').click(); await page.waitForTimeout(400);
        await page.waitForTimeout(3000);
        const sv = sauvegardes.map(b => { try { return JSON.parse(b); } catch { return null; } }).filter(Boolean);
        const trouve = (o, prof = 0) => { if (!o || typeof o !== 'object' || prof > 8) return null; if (o.ameublement && o.ameublement.reste === 14000) return o.ameublement; for (const k in o) { const r = trouve(o[k], prof + 1); if (r) return r; } return null; };
        const am = sv.map(x => trouve(x)).find(Boolean);
        const fa = JSON.parse(fluxAvant), fb = JSON.parse(await flux());
        v('  → enregistré avec l\'exercice (save_data) : projetStudio.ameublement ; aucune ligne ajoutée ni retirée, seule « Paiement Travaux » change',
          !!am && am.eng === 19700 && fa.length === fb.length && fb.every((x, i) => x.id === 777 || JSON.stringify(x) === JSON.stringify(fa[i])) && fb.find(x => x.id === 777).montant === 14000, sauvegardes.length + ' envoi(s)');
        await ctx.close();
    });
    await section('D', async () => {
        //  v37.207 — « je ne veux plus appuyer sur un bouton » : la carte se met à jour seule (retour sur la page, onglet Studio)
        const { ctx, page } = await ouvrir({ viewport: { width: 1366, height: 900 } });
        const d0 = dialogues.length; RESUME = { ...RES, reste: 11000 };
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'studio'; await Vue.nextTick(); }, ST);
        const carte = visible(page); await carte.waitFor({ timeout: 10000 });
        await page.waitForFunction(() => [...document.querySelectorAll('[data-am-reste]')].some(e => e.offsetParent && /11/.test(e.textContent)), null, { timeout: 8000 }).catch(() => {});
        const t1 = await texte(carte);
        RESUME = { ...RES, reste: 9000, maj: '2099-01-01T00:00:00Z' };
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.waitForFunction(() => [...document.querySelectorAll('[data-am-reste]')].some(e => e.offsetParent && /9 000/.test(e.textContent.replace(/[\u00a0\u202f]/g, ' '))), null, { timeout: 8000 }).catch(() => {});
        const t2 = await texte(carte);
        v('D. v37.207 : sans aucun appui, la carte lit l\'appli Studio (reste 11 000), puis se remet à jour au retour sur la page (9 000) ; aucune alerte',
          /Reste à payer 11 000 DH/i.test(t1) && /Reste à payer 9 000 DH/i.test(t2) && !dialogues.slice(d0).some(m => /Impossible|pas encore calculé/.test(m)), [t1.slice(0, 160), t2.slice(0, 160)]);
        RESUME = null; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(500);
        v('  → appli Studio sans totaux : rien ne bouge, aucune alerte', /Reste à payer 9 000 DH/i.test(await texte(carte)) && dialogues.length === d0, dialogues.slice(d0).join(' | '));
        await ctx.close();
    });
    await section('C', async () => {
        const { ctx, page } = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeMobileTab = 'studio'; await Vue.nextTick(); }, ST);
        const carte = visible(page); await carte.waitFor({ timeout: 10000 });
        RESUME = RES;
        await carte.locator('[data-am-reporter]').click();
        await attendreReste(page);
        const t = await texte(carte);
        const large = await page.evaluate(() => document.documentElement.scrollWidth);
        v('C. téléphone, onglet Studio : la même carte (engagé, déjà payé, reste à payer) ; aucun défilement horizontal', /Engagé 19 700 DH/i.test(t) && /Reste à payer 14 000 DH/i.test(t) && large <= 391, [large, t.slice(0, 200)]);
        await page.screenshot({ path: process.env.CAPTURE || '/dev/null', fullPage: false }).catch(() => {});
        await ctx.close();
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally {
    await browser.close(); srv.close();
}
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
