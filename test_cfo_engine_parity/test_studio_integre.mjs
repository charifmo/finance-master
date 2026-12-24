/**
 * v37.192 — LE STUDIO, SOUS-MODULE DE FINANCE. v37.193 — NATIF : plus d'iframe, le thème de Finance, le bandeau fixe masqué (sauf le ruban du voyage).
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
                    '/finance/studio/inline.js': 'studio/inline.js', '/finance/studio/core.js': 'studio/core.js', '/finance/lanceur.js': 'lanceur.js' };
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
    await ctx.route(/^https:\/\//, rt => { const u = rt.request().url(); const j = /jspdf\.umd\.min\.js$/.test(u) && (essai(() => require.resolve('jspdf/dist/jspdf.umd.min.js')) || process.env.JSPDF);
        return j && fs.existsSync(j) ? rt.fulfill({ body: fs.readFileSync(j, 'utf8'), contentType: 'text/javascript' }) : rt.fulfill({ body: '', contentType: 'text/css' }); });
    const page = await ctx.newPage();
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => { dialogues.push(d.message()); d.accept(); });
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    return { ctx, page };
};
const pret = async (page, sel) => page.waitForFunction((s) => { const e = [...document.querySelectorAll(s)].find(x => x.offsetParent); return e && /enregistré/.test(e.textContent); }, sel, { timeout: 10000 });
const bandeau = (page) => page.evaluate(() => ({ kpi: [...document.querySelectorAll('*')].some(e => e.offsetParent && /^Patrimoine/i.test((e.textContent || '').trim()) && e.closest('.sticky')),
    fond: getComputedStyle(document.querySelector('[data-studio-am], [data-studio-me]') || document.body).color, iframes: [...document.querySelectorAll('iframe')].filter(f => f.offsetParent && !f.hasAttribute('data-me-plans')).length }));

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
        const kpi0 = (await bandeau(page)).kpi;
        await page.click('[data-studio-vue="ameublement"]:visible');
        await pret(page, '[data-am-sync]');
        const a00 = await page.evaluate(() => ({ onglet: document.querySelector('[data-am-vue][aria-selected="true"]').dataset.amVue, liste: !!document.querySelector('[data-am-apayer]'), total: document.querySelector('[data-am-reste-total]').textContent, articles: document.querySelectorAll('[data-am-it]').length }));
        v('  → v37.231 : l\'Ameublement s\'ouvre sur « À payer » : le reste à payer en haut, la liste dessous, pas tous les articles', a00.onglet === 'payer' && a00.liste && !a00.articles && /tout est payé/.test(a00.total), JSON.stringify(a00));
        await page.click('[data-am-vue="articles"]');
        const a1 = await page.evaluate(() => ({ n: [...document.querySelectorAll('[data-am-it]')].filter(e => e.offsetParent).length, pieces: document.querySelectorAll('[data-am-pieces] [data-am-piece]').length,
            fond: getComputedStyle(document.querySelector('[data-am-resume]')).backgroundColor }));
        const bd = await bandeau(page);
        if (process.env.CAPTURE) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.CAPTURE + '-pc.png' }); }
        v('  → « Ameublement » : natif (aucune iframe), carte blanche de Finance ; l\'onglet « Tous » montre tous les articles, avec le choix de la pièce',
          bd.iframes === 0 && a1.fond === 'rgb(255, 255, 255)' && a1.pieces >= 8 && a1.n >= 30, JSON.stringify(a1));
        v('  → le bandeau fixe (patrimoine, chiffres) disparaît dans l\'Ameublement ; il est bien là dans « Projet »', kpi0 && !bd.kpi, JSON.stringify([kpi0, bd]));
        //  B. un choix dans l'Ameublement remonte tout seul ; la fiche s'ouvre sous la ligne, sans faire bouger l'écran
        await page.evaluate((ST) => { const st = eval(ST), p = st.projetStudio; delete p.ameublement; p.ameublementLigneId = '777'; }, ST);
        await page.click('[data-am-piece=""]:visible');
        const y0 = await page.$eval('[data-am-it="0"]', e => Math.round(e.getBoundingClientRect().top));
        await page.click('[data-am-it="0"]');
        const y1 = await page.$eval('[data-am-it="0"]', e => Math.round(e.getBoundingClientRect().top));
        const sous = await page.evaluate(() => { const l = document.querySelector('[data-am-it="0"]'), f = document.querySelector('[data-am-fiche]'); return !!f && l.parentElement.contains(f) && f.getBoundingClientRect().top >= l.getBoundingClientRect().bottom - 1; });
        v('  → toucher un article ouvre sa fiche JUSTE EN DESSOUS ; la ligne ne bouge pas à l\'écran', sous && Math.abs(y1 - y0) <= 1, JSON.stringify([y0, y1, sous]));
        await page.click('[data-am-opt="mid"]');
        await page.waitForFunction((ST) => { const a = eval(ST).projetStudio.ameublement; return a && a.t === 10000; }, ST, { timeout: 8000 });
        const b = await page.evaluate((ST) => { const st = eval(ST), a = st.projetStudio.ameublement, l = st.donneesAnnuelles[st.anneeAffichage].depensesIrregulieres.find(x => x.id === 777); return { t: a.t, reste: a.reste, ligne: l && l.montant }; }, ST);
        v('B. un choix dans l\'Ameublement (canapé « moyen » : 10 000) remonte TOUT SEUL dans Finance, sans « Reporter » ; la dépense liée suit le reste à payer',
          b.t === 10000 && b.reste === 10000 && b.ligne === 10000 && !dialogues.length, JSON.stringify(b));
        await pret(page, '[data-am-sync]');
        v('  → le choix est enregistré dans le Studio (même serveur que la page Studio seule)', ETAT && ETAT.ch && ETAT.ch['0'] && ETAT.ch['0'].k === 'mid', JSON.stringify(ETAT && ETAT.ch));
        await page.click('[data-am-offres-btn]');
        const liens = await page.$$eval('[data-am-offres] a[href^="http"]', l => l.length);
        await page.fill('[data-am-pyv]', '9500'); await page.fill('[data-am-pya]', '3000'); await page.click('[data-am-engager]');
        await page.waitForFunction((ST) => { const a = eval(ST).projetStudio.ameublement; return a && a.eng === 9500; }, ST, { timeout: 8000 });
        const e = await page.evaluate((ST) => { const a = eval(ST).projetStudio.ameublement; return { eng: a.eng, paye: a.paye, reste: a.reste, etat: document.querySelector('[data-am-engage-etat]').textContent.replace(/\s+/g, ' ') }; }, ST);
        v('  → la fiche : les liens d\'offres s\'ouvrent ; « Engager » 9 500 dont 3 000 payés remonte dans Finance (reste 6 500)', liens >= 3 && e.eng === 9500 && e.paye === 3000 && e.reste === 6500 && /reste 6.500 DH/.test(e.etat), JSON.stringify([liens, e]));
        const dans3 = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.toISOString().slice(0, 10); });
        await page.fill('[data-am-pyl]', dans3); await page.click('[data-am-engager]');
        await page.click('[data-am-vue="livrer"]'); await page.waitForSelector('[data-am-cal]');
        const cal = await page.evaluate((d) => ({ jour: !!document.querySelector(`[data-am-cal-jour="${d}"]:not([disabled])`), ligne: (document.querySelector('[data-am-liv]') || {}).textContent || '',
            cote: (() => { const a = document.querySelector('[data-am-suivi]').getBoundingClientRect(), b = document.querySelector('[data-am-cal]').getBoundingClientRect(); return b.left > a.right - 1 && Math.abs(b.top - a.top) < 2; })() }), dans3);
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-pc-cal.png' });
        await page.click('[data-am-livre-id="0"]'); await page.waitForTimeout(100);
        const livre = await page.evaluate(() => (document.querySelector('[data-am-suivi]') || {}).textContent || '');
        v('  → « À livrer » : la ligne dit le nom du jour (pas « dans 3 j ») et ce qu\'il reste à payer, le petit calendrier à côté ; « ✓ Livré » la range', cal.jour && new RegExp(new Date(dans3 + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' })).test(cal.ligne) && /reste 6.500 DH/.test(cal.ligne) && cal.cote && /Tout est livré/.test(livre) && /Déjà livrés · 1/.test(livre), JSON.stringify([cal, livre.replace(/\s+/g, ' ').slice(0, 200)]));
        await page.click('[data-am-vue="articles"]'); if (!(await page.$('[data-am-fiche]'))) await page.click('[data-am-it="0"]');
        //  v37.197 — la date seule s'enregistre ; v37.205 : elle n'engage RIEN et ne compte rien comme payé (le prix choisi reste le prévu)
        await page.click('[data-am-annuler]'); await page.waitForFunction((ST) => !eval(ST).projetStudio.ameublement.eng, ST, { timeout: 8000 });
        await page.fill('[data-am-pyv]', ''); await page.fill('[data-am-pya]', '');
        await page.fill('[data-am-pyl]', dans3); await page.dispatchEvent('[data-am-pyl]', 'change');
        await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
        const dSeule = await page.evaluate((ST) => { const a = eval(ST).projetStudio.ameublement; return { eng: a.eng, paye: a.paye, reste: a.reste, t: a.t, cal: document.querySelector('[data-studio-am]').__vueParentComponent.proxy.calLiv.length === 1, engager: document.querySelector('[data-am-engager]').textContent.trim() }; }, ST);
        v('  → choisir SEULEMENT la date de livraison l\'enregistre SANS engager : engagé 0, payé 0, reste à payer 10 000 (le prix choisi), au calendrier', ETAT.paye && JSON.stringify(ETAT.paye['0']) === JSON.stringify({ l: dans3 })
          && !dSeule.eng && !dSeule.paye && dSeule.reste === 10000 && dSeule.t === 10000 && dSeule.cal && dSeule.engager === 'C\'est acheté', JSON.stringify([ETAT.paye, dSeule]));
        //  v37.205 — choisir = prévu, tout de suite : « Haut » change le total et le reste à payer, sans rien engager
        const hautPrix = await page.$eval('[data-am-opt="hi"]', b => Number(b.textContent.replace(/\D/g, '')));
        await page.click('[data-am-opt="hi"]');
        await page.waitForFunction(([ST, h]) => eval(ST).projetStudio.ameublement.reste === h, [ST, hautPrix], { timeout: 8000 }).catch(() => {});
        const hb = await page.evaluate((ST) => { const a = eval(ST).projetStudio.ameublement; return { t: a.t, reste: a.reste, eng: a.eng }; }, ST);
        v('  → v37.205 : « Haut » choisi (pas engagé) : total ET reste à payer suivent tout de suite', hautPrix > 10000 && hb.t === hautPrix && hb.reste === hautPrix && !hb.eng, JSON.stringify([hautPrix, hb]));
        //  sur un article engagé, changer le choix change le montant engagé (avant : l'engagé figé gagnait)
        await page.fill('[data-am-pyv]', ''); await page.fill('[data-am-pya]', '1000'); await page.click('[data-am-engager]');
        await page.waitForFunction((ST) => eval(ST).projetStudio.ameublement.eng > 0, ST, { timeout: 8000 });
        await page.click('[data-am-opt="mid"]');
        await page.waitForFunction((ST) => eval(ST).projetStudio.ameublement.eng === 10000, ST, { timeout: 8000 }).catch(() => {});
        const em = await page.evaluate((ST) => { const a = eval(ST).projetStudio.ameublement; return { t: a.t, eng: a.eng, paye: a.paye, reste: a.reste }; }, ST);
        v('  → v37.205 : article engagé (1 000 payés) puis « Moyen » : engagé 10 000, payé 1 000, reste 9 000', em.t === 10000 && em.eng === 10000 && em.paye === 1000 && em.reste === 9000, JSON.stringify(em));
        const dans5 = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toISOString().slice(0, 10); });
        await page.fill('[data-am-pyl]', dans5); await page.dispatchEvent('[data-am-pyl]', 'change');
        await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
        v('  → changer la date d\'un article engagé s\'enregistre tout seul (sans « Corriger »)', ETAT.paye['0'].l === dans5 && ETAT.paye['0'].v === 10000, JSON.stringify(ETAT.paye));
        //  v37.231 — « je ne sais pas combien il me reste à payer, et les items à payer » : un chiffre, et la liste qui fait ce chiffre
        const num = (s) => Number(String(s).replace(/\D/g, ''));
        await page.evaluate(async () => { const vm = document.querySelector('[data-studio-am]').__vueParentComponent.proxy; vm.st.ch['1'] = { k: 'own', v: 1550 }; vm.st.paye['2'] = { v: 800, a: 800 }; await Vue.nextTick(); });
        await page.click('[data-am-vue="payer"]');
        const lire = () => page.evaluate(() => { const t = (e) => e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; return { total: t(document.querySelector('[data-am-reste-total]')), onglet: t(document.querySelector('[data-am-vue="payer"]')),
            groupes: [...document.querySelectorAll('[data-am-pay-groupe]')].map(e => e.dataset.amPayGroupe + ':' + t(e.querySelector('[data-am-pay-total]'))), lignes: [...document.querySelectorAll('[data-am-pay]')].map(e => [e.dataset.amPay, t(e.querySelector('[data-am-pay-reste]')), t(e)]),
            finance: document.querySelector('[data-studio-am]').__vueParentComponent.proxy.C.budget.resume().reste }; });
        const ap1 = await lire();
        if (process.env.CAPTURE) { await page.waitForTimeout(300); await page.screenshot({ path: process.env.CAPTURE + '-pc-payer.png' }); }
        v('  → v37.231 : « Il te reste à payer » = la somme des lignes = le reste à payer reporté dans Finance ; achetés d\'abord, puis pas encore achetés ; un article payé n\'y est pas',
          num(ap1.total) === 10550 && ap1.finance === 10550 && ap1.lignes.reduce((s, l) => s + num(l[1]), 0) === 10550 && ap1.lignes.map(l => l[0]).join() === '0,1' && /prix 10.000 DH · payé 1.000 DH/.test(ap1.lignes[0][2]) && ap1.groupes.map(g => g.split(':')[0]).join() === 'achetes,prevus' && /À payer ?2/.test(ap1.onglet), JSON.stringify(ap1));
        const dt = await page.evaluate(() => { const t = (s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, L = '[data-am-pay="0"] '; return { groupe: t('[data-am-pay-groupe="achetes"]'), prix: t(L + '[data-am-pay-prix]'), verse: t(L + '[data-am-pay-verse]'), infos: t(L + '[data-am-pay-infos]'), budget: t('[data-am-budget]'), detail: t('[data-am-detail]'), colonnes: getComputedStyle(document.querySelector(L + '[data-am-pay-prix]')).display !== 'none' }; });
        v('  → v37.232 : « 3 942 DH, c\'est quoi ? » : le titre dit « il reste à verser » et écrit le calcul ; la ligne montre prix, payé, pièce et livraison ; le haut dit prix − payé, achetés, à acheter, plafond',
          /Commandés, pas finis de payer · 1 article/.test(dt.groupe) && /il reste à verser 9.000 DH/.test(dt.groupe) && /Prix 10.000 DH − déjà payé 1.000 DH = reste 9.000 DH/.test(dt.groupe) && num(dt.prix) === 10000 && num(dt.verse) === 1000 && dt.colonnes && /^Salon/.test(dt.infos) && /livraison \d\d\/\d\d$/.test(dt.infos)
          && /Prix de tout 12.350 DH − déjà payé 1.800 DH/.test(dt.budget) && /2 achetés \(10.800 DH\) · 1 à acheter \(1.550 DH\)/.test(dt.detail) && /plafond/.test(dt.detail), JSON.stringify(dt));
        await page.click('[data-am-pay-ouvrir="0"]'); await page.fill('[data-am-pay-montant]', '9 500'); await page.click('[data-am-pay-valider]');
        const trop = await page.evaluate(() => [(document.querySelector('[data-am-pay-erreur]') || {}).textContent || '', document.querySelector('[data-studio-am]').__vueParentComponent.proxy.st.paye['0'].a]);
        await page.fill('[data-am-pay-montant]', '2 000'); await page.click('[data-am-pay-valider]'); await page.waitForTimeout(100); const ap2 = await lire();
        v('  → une partie : 2 000 payés sur les 9 000 → il reste 7 000 ; plus que le reste est refusé, sans rien écrire', /Il ne reste que 9.000 DH/.test(trop[0]) && trop[1] === 1000 && num(ap2.lignes[0][1]) === 7000 && num(ap2.total) === 8550, JSON.stringify([trop, ap2]));
        await page.click('[data-am-pay-ok="1"]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]'); const ap3 = await lire(), e3 = JSON.parse(JSON.stringify(ETAT.paye['1'] || null));
        v('  → « ✓ Payé » sur un article pas encore acheté : acheté et payé d\'un appui, enregistré, il quitte la liste', ap3.lignes.map(l => l[0]).join() === '0' && num(ap3.total) === 7000 && e3 && e3.v === 1550 && e3.a === 1550, JSON.stringify([ap3, e3]));
        await page.click('[data-am-paye-annuler]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]'); const ap4 = await lire();
        v('  → « Annuler » remet exactement comme avant', ap4.lignes.map(l => l[0]).join() === '0,1' && num(ap4.total) === 8550 && !ETAT.paye['1'], JSON.stringify([ap4, ETAT.paye]));
        //  les autres onglets redisent la même chose, sans autre total
        await page.click('[data-am-vue="articles"]'); await page.click('[data-am-filtre="engages"]'); await page.waitForTimeout(150);
        const g = await page.evaluate(() => { const t = s => (document.querySelector(s) || {}).textContent || ''; return { resume: t('[data-am-resume-filtre]').replace(/\s+/g, ' '), ligne: t('[data-am-it="0"] [data-am-ligne-reste]'), paye: t('[data-am-it="2"] [data-am-ligne-paye]'), filtres: [...document.querySelectorAll('[data-am-filtre]')].map(e => e.dataset.amFiltre), etat: t('[data-am-it="0"] [data-am-ligne-etat]'), puce: t('[data-am-filtre-total="engages"]'), piece: t('[data-am-piece="Salon"] [data-am-piece-total]') }; });
        v('  → « Tous » › Achetés : une seule ligne de total, le reste sur la ligne, « ✓ payé » sur l\'autre ; « à payer » et « à livrer » ne sont plus des filtres', /2 articles/.test(g.resume) && /reste 7.000 DH à payer/.test(g.resume) && /7.000/.test(g.ligne) && /payé/.test(g.paye) && !g.filtres.includes('apayer') && !g.filtres.includes('livrer'), JSON.stringify(g));
        v('  → v37.232 : les totaux par catégorie et par pièce sont là ; la ligne redit le prix d\'achat, le payé et le reste', num(g.puce) === 10800 && /déjà payé 3.800 DH/.test(g.resume) && /reste/.test(g.piece) && /Acheté 10.000 DH.*payé 3.000 DH, reste 7.000 DH/.test(g.etat), JSON.stringify(g));
        await page.evaluate(async () => { const vm = document.querySelector('[data-studio-am]').__vueParentComponent.proxy; delete vm.st.ch['1']; delete vm.st.paye['2']; vm.st.paye['0'].a = 1000; await Vue.nextTick(); });
        await page.click('[data-am-filtre="tous"]'); await page.waitForTimeout(150);
        //  v37.198 — plusieurs livraisons : rangées par semaine ; v37.231 : « Sans date » aussi, et un jour du calendrier filtre la liste
        const j4 = await page.evaluate(async () => { const vm = document.querySelector('[data-studio-am]').__vueParentComponent.proxy; let j4 = '';
            for (let k = 1; k <= 6; k++) { const d = new Date(); d.setDate(d.getDate() + [0, 0, 4, 6, 8, 10, 16][k]);   /* v37.224 : aujourd'hui … dans 16 jours — les trois groupes existent quel que soit le jour de la semaine */ vm.st.paye[String(k)] = { v: 1000, d: '2026-12-01', l: d.toISOString().slice(0, 10) }; if (k === 6) j4 = vm.st.paye['6'].l; }
            vm.st.paye['7'] = { v: 300, a: 300 }; vm.calJour = null; vm.calMois = j4.slice(0, 7); await Vue.nextTick(); return j4; });
        await page.click('[data-am-vue="livrer"]');
        const s = await page.evaluate(() => ({ groupes: [...document.querySelectorAll('[data-am-suivi-groupe]')].map(e => e.dataset.amSuiviGroupe), n: document.querySelectorAll('[data-am-liv]').length,
            jours: [...document.querySelectorAll('[data-am-liv-jour]')].map(e => e.textContent.replace(/\s+/g, ' ').trim()), restes: [...document.querySelectorAll('[data-am-liv-reste]')].map(e => e.textContent.trim()), resume: document.querySelector('[data-am-liv-resume]').textContent.replace(/\s+/g, ' ') }));
        if (process.env.CAPTURE) { await page.waitForTimeout(200); await page.screenshot({ path: process.env.CAPTURE + '-pc-suivi.png' }); }
        v('  → À livrer : « Cette semaine », « Semaine prochaine », « Plus tard », « Sans date », avec le nom du jour et le reste à payer de chacun', s.groupes.join() === 'semaine,prochaine,tard,sansdate' && s.n === 8 && s.jours.every(j => /^(Demain|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche|Aujourd|pas de date)/i.test(j)) && s.restes.filter(r => /^reste /.test(r)).length === 7 && s.restes[7] === '✓ payé' && /8 articles à livrer · prix 16.300 DH · déjà payé 1.300 DH · reste 15.000 DH à payer/.test(s.resume), JSON.stringify(s));
        await page.click(`[data-am-cal-jour="${j4}"]`); const sj = await page.evaluate(() => [document.querySelectorAll('[data-am-liv]').length, !!document.querySelector('[data-am-cal-toutes]')]); await page.click('[data-am-cal-toutes]');
        v('  → toucher un jour du calendrier ne montre que ses livraisons ; « Toutes ✕ » remet la liste', sj[0] === 1 && sj[1] && (await page.$$('[data-am-liv]')).length === 8, JSON.stringify(sj));
        await page.click('[data-am-vue="outils"]');
        //  v37.199 — le Suivi en PDF, téléphone et PC (jsPDF servi en local à la place du CDN)
        const jsPdfLocal = essai(() => require.resolve('jspdf/dist/jspdf.umd.min.js')) || (process.env.JSPDF && fs.existsSync(process.env.JSPDF) ? process.env.JSPDF : null);
        if (jsPdfLocal) {
            //  v37.206 — deux articles choisis mais pas engagés : le PDF les liste dans « À engager », au dirham près du « reste à engager »
            const ae = await page.evaluate(() => { let c = document.querySelector('[data-am-resume]').__vueParentComponent; while (c && !(c.proxy && c.proxy.donneesSuivi)) c = c.parent;
                const am = c.proxy, libres = am.calc.L.filter(am.C.budget.libre).slice(0, 2); libres.forEach(it => { am.st.ch[it.id] = { k: 'lo' }; });
                const d = am.donneesSuivi(); window.__aeIds = libres.map(it => it.id);
                return { n: d.aEngager.length, somme: d.aEngager.reduce((s, a) => s + a.prix, 0), total: d.T.aEngager, tuile: d.T.ne + '/' + d.T.nTotal }; });
            v('  → PDF : « À engager » détaille le reste à engager (somme = total), la tuile Engagé dit « N sur M articles »', ae.n === 2 && ae.somme === ae.total && ae.total > 0, JSON.stringify(ae));
            const pdfs = {};
            for (const f of ['tel', 'pc']) {
                const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(`[data-am-pdf="${f}"]`)]);
                const chemin = await dl.path(); const b = fs.readFileSync(chemin).toString('latin1'); if (process.env.CAPTURE) fs.copyFileSync(chemin, process.env.CAPTURE + '-suivi-' + f + '.pdf');
                pdfs[f] = { nom: dl.suggestedFilename(), pdf: b.startsWith('%PDF'), pages: (b.match(/\/Type \/Page\b/g) || []).length, livraisons: /Livraisons/.test(b), semaine: /CETTE SEMAINE/.test(b), aEngager: /\(. engager\)/.test(b), format: (/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(b) || []).slice(1).map(Number).map(Math.round) };
            }
            v('  → Suivi en PDF : « téléphone » (page étroite) et « PC » (A4), du vrai texte avec les livraisons par semaine',
              pdfs.tel.pdf && pdfs.pc.pdf && pdfs.tel.aEngager && pdfs.tel.livraisons && pdfs.pc.semaine && pdfs.tel.format[0] < 300 && pdfs.pc.format[0] === 595 && /telephone/.test(pdfs.tel.nom) && !dialogues.some(m => /PDF/.test(m)), JSON.stringify(pdfs));
            await page.evaluate(() => { let c = document.querySelector('[data-am-resume]').__vueParentComponent; while (c && !(c.proxy && c.proxy.donneesSuivi)) c = c.parent; (window.__aeIds || []).forEach(id => delete c.proxy.st.ch[id]); });
        } else console.log('  ⏭️  PDF non testé (jspdf absent : npm i --no-save jspdf@2.5.1, ou JSPDF=chemin du jspdf.umd.min.js)');
        await page.click('[data-am-vue="articles"]');
        await page.evaluate(async () => { const vm = document.querySelector('[data-studio-am]').__vueParentComponent.proxy; for (let k = 1; k <= 7; k++) delete vm.st.paye[String(k)]; await Vue.nextTick(); });
        if (!(await page.$('[data-am-fiche]'))) await page.click('[data-am-it="0"]');
        await page.click('[data-am-annuler]'); await page.waitForFunction((ST) => eval(ST).projetStudio.ameublement.reste === 10000, ST, { timeout: 8000 });
        //  v37.200 — la fiche se modifie : nom, description, pièce, prix
        await page.click('[data-am-modifier]');
        await page.fill('[data-am-ed-nom]', 'Canapé convertible 3 places'); await page.fill('[data-am-ed-note]', 'Velours vert'); await page.fill('[data-am-ed-hi]', '13000');
        await page.click('[data-am-ed-ok]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
        const ed = await page.evaluate(() => ({ ligne: document.querySelector('[data-am-it="0"]').textContent.replace(/\s+/g, ' '), fiche: document.querySelector('[data-am-fiche]').textContent.replace(/\s+/g, ' ').slice(0, 160) }));
        v('  → « ✏️ Modifier » : le nouveau nom, la description et le prix haut sont enregistrés (seulement les différences) et affichés',
          /Canapé convertible 3 places/.test(ed.ligne) && /Velours vert/.test(ed.fiche) && /13 000 DH/.test(ed.fiche) && ETAT.mod && ETAT.mod['0'] && ETAT.mod['0'].name === 'Canapé convertible 3 places' && ETAT.mod['0'].hi === 13000 && ETAT.mod['0'].lo === undefined && ETAT.mod['0'].room === undefined, JSON.stringify([ed, ETAT.mod]));
        await page.click('[data-am-modifier]'); await page.click('[data-am-ed-origine]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
        const orig = await page.evaluate(() => document.querySelector('[data-am-it="0"]').textContent);
        v('  → « ↺ Remettre la fiche d\'origine » rend le nom d\'origine', /Canapé d'angle/.test(orig) && !(ETAT.mod && ETAT.mod['0']), JSON.stringify(ETAT.mod));
        //  v37.215 — « le bouton supprimer a disparu » : il est sur la fiche de TOUT article ; un article de départ se remet d'un appui
        {
            const n0 = await page.evaluate(() => [...document.querySelectorAll('[data-am-it]')].filter(e => e.offsetParent).length);
            const vu = await page.evaluate(() => { const b = document.querySelector('[data-am-fiche] [data-am-suppr]'); return !!(b && b.offsetParent); });
            await page.click('[data-am-fiche] [data-am-suppr]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
            const sup = await page.evaluate(() => ({ ligne: !!document.querySelector('[data-am-it="0"]'), n: [...document.querySelectorAll('[data-am-it]')].filter(e => e.offsetParent).length,
                bloc: (document.querySelector('[data-am-supprimes]') || {}).textContent || '' }));
            v('  → « 🗑️ Supprimer » est sur la fiche d\'un article de départ ; il disparaît de la liste, le serveur le garde (mod.x) et « 1 article supprimé · les remettre » apparaît',
              vu && !sup.ligne && sup.n === n0 - 1 && ETAT.mod && ETAT.mod['0'] && ETAT.mod['0'].x === true && /1 article supprimé/.test(sup.bloc.replace(/\s+/g, ' ')) && /Supprimer « /.test(dialogues[dialogues.length - 1] || ''), JSON.stringify([vu, sup, n0, ETAT.mod]));
            await page.click('[data-am-supprimes] summary'); await page.click('[data-am-remettre="0"]'); await page.waitForTimeout(900); await pret(page, '[data-am-sync]');
            const rem = await page.evaluate(() => ({ ligne: !!document.querySelector('[data-am-it="0"]'), bloc: !!document.querySelector('[data-am-supprimes]') }));
            v('  → « ↺ Remettre » le rend à sa place, et plus rien n\'est gardé dans mod', rem.ligne && !rem.bloc && !(ETAT.mod && ETAT.mod['0']), JSON.stringify([rem, ETAT.mod]));
        }
        await page.click('[data-studio-vue="projet"]:visible'); await page.waitForTimeout(150);
        const carte = await page.locator('[data-studio-ameublement]:visible').innerText();
        v('  → retour à « Projet & crédit » : la carte Ameublement montre déjà le reste à payer (10 000 DH)', /Reste à payer 10 000 DH/i.test(carte.replace(/[\s\u00a0\u202f]+/g, ' ')), carte.replace(/\s+/g, ' ').slice(0, 300));
        await page.click('[data-studio-vue="mesures"]:visible');
        await pret(page, '[data-me-sync]');
        const a2 = await page.evaluate(() => ({ zones: document.querySelectorAll('[data-me-zones] [data-me-zone]').length, n: [...document.querySelectorAll('[data-me-it]')].filter(e => e.offsetParent).length }));
        const id = await page.$eval('[data-me-it]', e => e.dataset.meIt);
        await page.click(`[data-me-it="${id}"]`);
        await page.fill('[data-me-val]', '101,5');
        await page.waitForTimeout(1200);
        const gp = await page.evaluate((id) => ({ cotes: document.querySelectorAll('svg[data-me-plan] [data-cote]').length, lignes: [...document.querySelectorAll('[data-me-it]')].filter(e => e.offsetParent).length,
            txt: (document.querySelector(`svg[data-me-plan] [data-cote="${id}"]`) || {}).textContent || '', sticky: getComputedStyle(document.querySelector('[data-me-cockpit]')).position }), id);
        v('  → « Mesures & plans » : natif, par pièce (pas 55 lignes) ; UN grand plan de la pièce avec TOUTES ses cotes ; la saisie s\'y affiche et est enregistrée',
          a2.zones >= 7 && a2.n > 0 && a2.n < 20 && gp.cotes === gp.lignes && /101,5/.test(gp.txt) && gp.sticky === 'sticky' && ATEL.v && ATEL.v[id] && ATEL.v[id].val === '101.5', JSON.stringify([a2, gp, ATEL.v && ATEL.v[id]]));
        const autre = await page.$$eval('svg[data-me-plan] [data-cote]', l => l[l.length - 1].getAttribute('data-cote'));
        await page.dispatchEvent(`svg[data-me-plan] [data-cote="${autre}"] line, svg[data-me-plan] [data-cote="${autre}"] rect, svg[data-me-plan] [data-cote="${autre}"] circle`, 'click');
        const choisie = await page.evaluate((a) => ({ ligne: document.querySelector(`[data-me-it="${a}"]`).getAttribute('aria-pressed'), fiche: document.querySelector('[data-me-fiche]').textContent }), autre);
        v('  → toucher une cote SUR LE PLAN la choisit : la ligne de la liste s\'allume et la fiche montre cette mesure', choisie.ligne === 'true', JSON.stringify(choisie).slice(0, 300));
        //  v37.201 — les mesures du balcon relevées sur photo sont inscrites au relevé (une fois)
        await page.click('[data-me-zone="Balcon"]'); await page.waitForTimeout(1200);
        const bal = await page.evaluate(() => ({ cotes: [...document.querySelectorAll('svg[data-me-plan] [data-cote]')].map(g => g.getAttribute('data-cote') + '=' + g.textContent.trim()) }));
        if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-pc-balcon.png' });
        v('  → Balcon : les 4 mesures relevées sur photo (240, niches 58 et 58, 130 cm) sont inscrites au relevé et dessinées sur le plan',
          ATEL.v && ATEL.v.bal_long_baie && ATEL.v.bal_long_baie.val === '240' && ATEL.v.bal_niche_g && ATEL.v.bal_niche_g.val === '58' && ATEL.v.bal_pilier.val === '58' && ATEL.v.bal_bout.val === '130' && /photo/.test(ATEL.v.bal_bout.note) && bal.cotes.some(c => /bal_long_baie=240/.test(c)), JSON.stringify([bal, ATEL.v && ATEL.v.bal_bout]));
        if (process.env.CAPTURE) { await page.click('[data-me-zone="Chambre"]'); await page.waitForTimeout(300); await page.screenshot({ path: process.env.CAPTURE + '-pc-mesures.png' }); }
        await page.click('[data-me-vue="plans"]');
        const pl = await page.waitForSelector('iframe[data-me-plans]', { timeout: 5000 }); const fp = await pl.contentFrame();
        await fp.waitForFunction(() => document.querySelector('.tabs'), null, { timeout: 10000 });
        const p3 = await fp.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), releve: getComputedStyle(document.querySelector('.tabs [data-t=releve]')).display, plan: document.querySelector('.tabs [data-t=plan]').getAttribute('aria-selected') }));
        v('  → la vue Plans : les plans et la fiche (thème clair), sans le relevé ni les meubles (déjà dans Finance)', p3.theme === 'light' && p3.releve === 'none' && p3.plan === 'true', JSON.stringify(p3));
        await page.click('[data-me-vue="releve"]');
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
        await pret(page, '[data-am-sync]');
        const bd = await bandeau(page);
        const c = await page.evaluate(() => { const top = document.querySelector('.sticky.top-0'); return { deborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            haut: top ? Math.round(top.getBoundingClientRect().height) : -1, resume: Math.round(document.querySelector('[data-am-resume]').getBoundingClientRect().top), vues: !!document.querySelector('[data-am-vues]') }; });
        if (process.env.CAPTURE) { await page.waitForTimeout(400); await page.screenshot({ path: process.env.CAPTURE + '-tel.png' }); }
        v('C. téléphone : Ameublement natif, sans bandeau fixe (le résumé est en haut de l\'écran) ; vues Articles / Suivi / Outils ; aucun défilement horizontal',
          bd.iframes === 0 && !bd.kpi && c.haut <= 1 && c.resume < 200 && c.vues && c.deborde <= 0, JSON.stringify([bd, c]));
        await page.evaluate(async () => { const vm = document.querySelector('[data-studio-am]').__vueParentComponent.proxy, d = '2026-12-23';
            [['3', 3350, 1850, d], ['4', 600, 250, '2026-12-22'], ['5', 200, 0, ''], ['6', 1000, 0, d], ['8', 150, 150, d]].forEach(([id, v, a, l]) => { vm.st.paye[id] = Object.assign({ v }, a ? { a } : {}, l ? { l } : {}); }); vm.st.paye['3'].s = 'Imperial Home'; vm.st.ch['9'] = { k: 'own', v: 900 }; vm.st.ch['10'] = { k: 'own', v: 650 }; await Vue.nextTick(); });
        for (const o of ['payer', 'livrer', 'articles', 'outils']) { await page.click(`[data-am-vue="${o}"]`); await page.waitForTimeout(150);
            const m = await page.evaluate(() => ({ d: document.documentElement.scrollWidth - document.documentElement.clientWidth, petits: [...document.querySelectorAll('[data-am-apayer] button, [data-am-suivi] button, [data-am-vues] button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 32).length,
                premier: Math.round((document.querySelector('[data-am-pay]') || document.body).getBoundingClientRect().bottom) }));
            if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '-tel-' + o + '.png' });
            v(`  → téléphone, onglet « ${o} » : rien ne dépasse, boutons assez grands${o === 'payer' ? ', le premier article à payer est visible sans défiler' : ''}`, m.d <= 0 && !m.petits && (o !== 'payer' || m.premier < 600), JSON.stringify(m)); }
        await page.click('[data-am-vue="livrer"]'); await page.waitForSelector('[data-am-suivi]');
        await page.click('[data-am-vue="outils"]'); await page.waitForSelector('[data-am-ajout]');
        await page.click('[data-studio-vue="mesures"]:visible'); await pret(page, '[data-me-sync]');
        const d = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (process.env.CAPTURE) { await page.click('[data-me-zone="Chambre"]'); await page.waitForTimeout(300); await page.screenshot({ path: process.env.CAPTURE + '-tel-mesures.png' }); await page.evaluate(() => window.scrollBy(0, 300)); await page.waitForTimeout(200); await page.screenshot({ path: process.env.CAPTURE + '-tel-mesures2.png' }); }
        v('  → Mesures sur téléphone : natif, aucun défilement horizontal', d <= 0 && (await bandeau(page)).iframes === 0, d);
        await ctx.close();
    });
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
