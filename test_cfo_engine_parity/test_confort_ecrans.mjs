/**
 * v37.221 — LE CONFORT DE CHAQUE ÉCRAN : ce qui se lit, ce qui se touche, ce qui tient dans l'écran.
 *
 *   « Fai un audit du visuel et praticalité de l'appli en général ». L'audit a trouvé des textes de 7 px, des gris illisibles,
 *   des boutons de 18 px, des montants coupés, des listes vides, des champs sans nom. Cette suite passe TOUS les écrans
 *   (PC 1400 px et téléphone 390 px) avec un décor réaliste et refuse que ces défauts reviennent :
 *     A. rien ne déborde de l'écran ni ne sort de sa carte          B. pas de texte sous 10 px
 *     C. contraste lisible (4,5 ; 3 pour les gros caractères)       D. des boutons assez grands pour le doigt
 *     E. aucune liste déroulante vide, aucun champ sans nom
 *   Puis les gestes ajoutés ce jour-là :
 *     F. téléphone : l'en-tête collé est court, les boutons flottants s'effacent quand on descend et reviennent quand on remonte
 *     H. « Contrôle Budget vs Réel » : ce qui est coché payé ou tapé compte, une seule fois ; le mois est le cycle de paie
 *     G. « D'un coup » : demande confirmation, « Non » ne touche à rien, « Oui » vide la liste, ↩ la remet
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { twCompiler } from './tw_cache.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');

let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(78)} ${ok ? '' : String(d).slice(0, 700)}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 400)); } };
console.log('\n  LE CONFORT DE CHAQUE ÉCRAN\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')) && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

//  v37.222 : une icône mal nommée ne laisse aucun message, juste un trou ; et la police vient de l'appli, jamais d'un autre site
{
    const bloc = html.slice(html.indexOf('const ICONES = {'), html.indexOf('};', html.indexOf('const ICONES = {')));
    const connues = new Set([...bloc.matchAll(/['"]([a-z]+)['"]\s*:\s*['"]</g)].map(m => m[1]));
    const citees = [...html.matchAll(/<ico n="([a-z]+)"/g)].map(m => m[1]).concat([...html.matchAll(/ico: '([a-z]+)', teinte/g)].map(m => m[1]));
    const inconnues = [...new Set(citees)].filter(n => !connues.has(n));
    v(`0. les ${new Set(citees).size} icônes citées sont toutes dessinées`, connues.size > 20 && citees.length > 20 && !inconnues.length, JSON.stringify({ connues: connues.size, inconnues }));
    const police = path.join(RACINE, 'assets/polices/inter.woff2');
    v('0. la police est dans l’appli (fichier présent, licence jointe, aucune adresse extérieure)', fs.existsSync(police) && fs.statSync(police).size > 20000 && fs.existsSync(path.join(RACINE, 'assets/polices/inter-LICENCE.txt')) && !/fonts\.g(oogleapis|static)\.com/.test(html));
}
v('0. les objectifs d’épargne sont bien fournis aux listes « Payé par » / « Verser sur »', /\bepargneNonLiee, epargneNonLieeFinal,/.test(html));
if (!pw || !vueJs || !chartJs || !chromium || !fs.existsSync(twBin)) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js, tailwindcss ou Chromium absent)');
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

// ── un décor réaliste : cycle du 27 nov., en voyage, des achats, des semaines tapées, un mois passé jamais pointé
const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8')), d = fx.donneesAnnuelles['2026'];
    const L = (id, nom, montant, periode) => ({ id, nom, montant, periode, categorieId: 'cat_x_' + id });
    const cat = (label, cle, details, periode = 'semaine') => ({ label, valeur: 0, periode, categorieId: 'cat_cv_' + cle, exceptions: [], details });
    d.chargesVariables = {
        alimentation: cat('Alimentation (Tqdya)', 'alimentation', [L(1, 'khdra', 200, 'semaine'), L(2, 'fakya', 150, 'semaine'), L(3, 'lhrri', 495, 'cycle'), L(4, 'kfta+l7m+djaj', 165, 'quinzaine')]),
        voiture: cat('Voiture', 'voiture', [L(7, 'essence', 300, 'semaine'), L(8, 'ghsil', 60, 'cycle')]),
        sorties: cat('Sorties', 'sorties', [L(9, 'resto wknd', 250, 'semaine')]),
        sante: cat('Santé', 'sante', [L(10, 'psy', 400, 'quinzaine'), L(11, 'medicaments', 200, 'cycle')]),
        factures: { ...cat('Factures', 'factures', [{ id: 20, nom: 'élec', montant: 400, periode: 'cycle' }, { id: 21, nom: 'internet', montant: 500, periode: 'cycle' }], 'mois'), valeur: 900 },
    };
    Object.assign(fx.soldesInitiaux, { jourDePaie: 27, semaineMode: 'jour', moisActuel: 12, anneeActuelle: 2026, voyageDebut: '2026-12-02', voyageFin: '2026-12-28', voyageDestination: 'Marrakech', voyageBudgetAuto: true });
    let id = 70000;
    const T = (date, libelle, montant, categorieId) => ({ id: id++, date, datetime: date + 'T10:00', mois: +date.slice(5, 7), libelle, montant, categorieId, compteId: 1, source: 'manuel' });
    d.transactionsReelles = [T('2026-11-28', 'Marché khdra', 180, 'cat_x_1'), T('2026-12-01', 'Fakya hanout', 135, 'cat_x_2'), T('2026-12-05', 'Restaurant Le Jardin', 1410, 'cat_x_9'), T('2026-12-08', 'Virement recu inconnu', 900, null), T('2026-10-18', 'Essence octobre', 290, 'cat_x_7'), T('2026-11-10', 'Resto novembre', 380, 'cat_x_9')];
    d.consoRealiseeT0 = { 'S2026-11-27': { 'alimentation::1': 190 }, 'S2026-11-30': { 'alimentation::1': 210 } };
    return fx;
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-confort-'));
fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + '],theme:{extend:{}}};');
essai(() => twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' }));
const twCss = essai(() => fs.readFileSync(path.join(tmp, 'out.css'), 'utf8')) || '';
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '')
    .replace('</head>', '<link rel="stylesheet" href="/tw.css"></head>');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/tw.css') return s(200, twCss, 'text/css');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/save_data.php' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json', 'X-Finance-Version': 'v0' }); return res.end(JSON.stringify(fixture())); }
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fixture()));
    if (/\.(css|js)$/.test(p) && fs.existsSync(path.join(RACINE, p.replace('/finance/', '')))) return s(200, fs.readFileSync(path.join(RACINE, p.replace('/finance/', ''))), p.endsWith('.css') ? 'text/css' : 'text/javascript');
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const erreurs = [];
const ouvrir = async (mobile) => {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1400, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date(2026, 11, 22, 12, 0, 0) });
    page.on('pageerror', e => erreurs.push(String(e))); page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.clock.runFor(3000);
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.clock.runFor(2000);
    return page;
};
const agir = async (page, js, ms = 900) => { await page.evaluate(([ST, js]) => { const s = eval(ST); eval(js); }, [ST, js]); await page.clock.runFor(ms); await page.waitForTimeout(60); await page.evaluate(() => document.getAnimations().forEach(a => { try { a.finish(); } catch { /* sans fin */ } })); };

// ── ce qu'on mesure sur un écran
const mesurer = (mob) => {
    const vw = document.documentElement.clientWidth;
    const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('[aria-hidden="true"]'); };
    const court = e => (e.textContent || e.getAttribute('aria-label') || e.title || '').replace(/\s+/g, ' ').trim().slice(0, 40) + ' <' + e.tagName.toLowerCase() + '>';
    const zone = document.querySelector('[data-aujourdhui]') || document.body;
    const tous = [...zone.querySelectorAll('*')].filter(vis);
    const textes = []; const w = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = w.currentNode.textContent.trim(), p = w.currentNode.parentElement; if (t && p && !/SCRIPT|STYLE|OPTION/.test(p.tagName) && vis(p)) textes.push([t, p, parseFloat(getComputedStyle(p).fontSize)]); }
    const cibles = tous.filter(e => /^(BUTTON|A|SELECT|INPUT|SUMMARY)$/.test(e.tagName) || e.getAttribute('role') === 'button');
    const defile = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
    const deborde = tous.filter(e => { const r = e.getBoundingClientRect(); return (r.right > vw + 2 || r.left < -2) && !defile(e); }).map(court);
    // sorti de sa carte : hors ellipse voulue et hors zone qui défile
    const rogne = [];
    for (const e of new Set([...textes.map(x => x[1]), ...cibles])) {
        const r = e.getBoundingClientRect();
        for (let p = e; p && p !== document.body; p = p.parentElement) {
            const s = getComputedStyle(p); if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible') break; if (p === e) continue;
            const q = p.getBoundingClientRect(); if (/auto|scroll/.test(s.overflowX)) break;
            if ((/hidden|clip/.test(s.overflowX) || parseFloat(s.borderRightWidth) > 0) && (r.right > q.right + 2 || r.left < q.left - 2) && s.position !== 'absolute' && getComputedStyle(e).position !== 'absolute') { rogne.push(Math.round(r.right - q.right) + ' px ' + court(e)); break; }
        }
    }
    const rgba = s => { const m = (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); if (m.length < 4) m.push(1); return m; };
    const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    //  le fond derrière un texte : les ancêtres l'un après l'autre ; un ancêtre que le texte dépasse (repère, bulle) n'est pas derrière lui
    const fond = e => {
        const pile = [], c = e.getBoundingClientRect(), cx = (c.left + c.right) / 2, cy = (c.top + c.bottom) / 2; let coupe = false;
        for (let p = e; p; p = p.parentElement) {
            const q = p.getBoundingClientRect(), s = getComputedStyle(p); if (s.overflowX !== 'visible') coupe = true;
            if (!coupe && s.display !== 'inline' && (cx < q.left || cx > q.right || cy < q.top || cy > q.bottom)) continue;
            if (s.backgroundImage !== 'none') return null;
            const b = rgba(s.backgroundColor); if (b[3] > 0) { pile.push(b); if (b[3] >= 1) break; }
        }
        let r = [255, 255, 255]; for (const b of pile.reverse()) r = r.map((x, k) => x * (1 - b[3]) + b[k] * b[3]); return r;
    };
    const pales = [];
    textes.forEach(([t, p, taille]) => {
        const f = fond(p); if (!f || !/[\wÀ-ÿ]/.test(t) || p.closest('[disabled]')) return;
        const st = getComputedStyle(p), c = rgba(st.color), col = c.slice(0, 3).map((x, k) => x * c[3] + f[k] * (1 - c[3])), a = lum(col), b = lum(f);
        const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), gros = taille >= 18.6 || (taille >= 14 && +st.fontWeight >= 700);
        if (ratio < (gros ? 3 : 4.5)) pales.push(ratio.toFixed(1) + ' « ' + t.slice(0, 28) + ' » ' + ((p.className || '').toString().match(/text-[a-z]+-\d+(\/\d+)?/g) || []).join(' '));
    });
    const petit = mob ? 32 : 20;
    return {
        large: document.documentElement.scrollWidth - vw, deborde, rogne: [...new Set(rogne)], pales: [...new Set(pales)],
        minus: [...new Set(textes.filter(x => x[2] < 10 ).map(x => x[2] + ' px ' + x[0].slice(0, 25)))],
        petits: [...new Set(cibles.filter(e => { const r = e.getBoundingClientRect(); return (r.height < petit || r.width < petit) && !(e.tagName === 'INPUT' && /checkbox|radio|range/.test(e.type) && (r.height >= 16 || e.closest('label'))) && !e.closest('[data-petit]') && getComputedStyle(e).display !== 'inline'; }).map(e => { const r = e.getBoundingClientRect(); return Math.round(r.width) + '×' + Math.round(r.height) + ' ' + court(e); }))], cibles: cibles.length,
        vides: [...new Set(cibles.filter(e => e.tagName === 'SELECT' && (e.selectedIndex < 0 || !(e.options[e.selectedIndex].textContent || '').trim())).map(e => court(e.parentElement)))],
        anonymes: [...new Set(cibles.filter(e => !(e.textContent || '').trim() && !e.getAttribute('aria-label') && !e.title && !(e.id && document.querySelector('label[for="' + e.id + '"]')) && !e.closest('label') && !e.placeholder).map(e => e.tagName + ':' + (e.type || '') + ' ' + court(e.parentElement)))],
    };
};
const TEL = {
    'Aujourd’hui': "s.choisirModeAffichage('simple')", 'Bilan': "s.choisirModeAffichage('expert');s.appMode='previsionnel';s.activeMobileTab='bilan'", 'Réglages': "s.activeMobileTab='parametres'", 'Flux': "s.activeMobileTab='flux'", 'Studio': "s.activeMobileTab='studio'", 'Patrimoine': "s.activeMobileTab='wealth'", 'Plus': "s.activeMobileTab='plus'",
    'Budget prévu': "s.ouvrirEcranPC('pilotageTheo')", 'Bilan complet': "s.ouvrirEcranPC('dashboard')", 'Budget structurel': "s.ouvrirEcranPC('parametres')", 'Calendrier': "s.ouvrirEcranPC('irregulieres')", 'Supervision': "s.ouvrirEcranPC('supervision')", 'Paramètres': "s.ouvrirEcranPC('settings')",
    'Pilotage': "s.appMode='reel';s.activeTab='pilotage'", 'Saisie': "s.activeTab='saisie'", 'Contrôle': "s.activeTab='controle'", 'Trésorerie': "s.activeTab='tresorerie'", 'Synthèse': "s.activeTab='syntheseReel'",
    'Frise, ce qui reste': "s.ouvrirFriseReste()",   // v37.233 — en dernier : la fenêtre reste ouverte
};
const PC = {
    'Aujourd’hui': "s.choisirModeAffichage('simple')", 'Budget prévu': "s.choisirModeAffichage('expert');s.appMode='previsionnel';s.activeTab='pilotageTheo'", 'Bilan': "s.activeTab='dashboard'", 'Budget structurel': "s.activeTab='parametres'", 'Calendrier': "s.activeTab='irregulieres'", 'Studio': "s.activeTab='studio'", 'Patrimoine': "s.activeTab='wealth'", 'Supervision': "s.activeTab='supervision'", 'Paramètres': "s.activeTab='settings'",
    'Pilotage': "s.appMode='reel';s.activeTab='pilotage'", 'Saisie': "s.activeTab='saisie'", 'Contrôle': "s.activeTab='controle'", 'Trésorerie': "s.activeTab='tresorerie'", 'Synthèse': "s.activeTab='syntheseReel'",
    'Frise, ce qui reste': "s.ouvrirFriseReste()",   // v37.233 — en dernier : la fenêtre reste ouverte
};
const passer = async (page, vues, mob) => { const R = {}; for (const [nom, js] of Object.entries(vues)) { await agir(page, js); if (nom === 'Aujourd’hui') await page.waitForSelector('[data-aujourdhui]', { timeout: 8000 }); R[nom] = await page.evaluate(mesurer, mob); } return R; };
const juger = (ou, R) => {
    const liste = (cle, max = 0) => Object.entries(R).filter(([, m]) => m[cle].length > max).map(([k, m]) => k + ' : ' + m[cle].slice(0, 4).join(' | ')).join(' ‖ ');
    v(`A. ${ou} : ${Object.keys(R).length} écrans, aucun défilement de côté`, Object.values(R).every(m => m.large <= 1), Object.entries(R).filter(([, m]) => m.large > 1).map(([k, m]) => k + ' +' + m.large).join(', '));
    v(`A. ${ou} : rien ne sort de l'écran`, !liste('deborde'), liste('deborde'));
    v(`A. ${ou} : aucun texte ni champ coupé par sa carte`, !liste('rogne'), liste('rogne'));
    v(`B. ${ou} : aucun texte sous 10 px`, !liste('minus'), liste('minus'));
    v(`C. ${ou} : tout le texte est assez contrasté`, !liste('pales'), liste('pales'));
    const gros = Object.entries(R).filter(([, m]) => m.petits.length > Math.max(3, m.cibles * .12));
    v(`D. ${ou} : les boutons sont assez grands (${mob(ou) ? 32 : 20} px)`, !gros.length, gros.map(([k, m]) => `${k} ${m.petits.length}/${m.cibles} : ` + m.petits.slice(0, 5).join(' | ')).join(' ‖ '));
    v(`E. ${ou} : aucune liste déroulante vide`, !liste('vides'), liste('vides'));
    v(`E. ${ou} : aucun champ ni bouton sans nom`, !liste('anonymes'), liste('anonymes'));
};
const mob = (ou) => ou === 'téléphone';

try {
    const [pc, tel] = await Promise.all([ouvrir(false), ouvrir(true)]);
    await section('écrans', async () => { const [a, b] = await Promise.all([passer(pc, PC, false), passer(tel, TEL, true)]); juger('PC', a); juger('téléphone', b); await Promise.all([pc, tel].map(p => agir(p, 's.friseOuverte=false'))); });
    //  v37.222 : tablette et petite fenêtre — la Météo gardait deux colonnes trop étroites, le nom des comptes disparaissait (« C.. »)
    await section('T', async () => {
        const lus = [];
        for (const [w, h] of [[820, 1180], [1024, 768], [1400, 900]]) {
            await pc.setViewportSize({ width: w, height: h }); await agir(pc, "s.appMode='reel';s.activeTab='pilotage'");
            const r = await pc.evaluate(() => { const L = [...document.querySelectorAll('[data-meteo-atterrissage-nom]')].filter(e => e.offsetParent !== null), z = document.querySelector('[data-meteo]').getBoundingClientRect();
                return { n: L.length, coupes: L.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()), sortis: [...document.querySelectorAll('[data-meteo] [data-liberte] > *')].filter(e => e.getBoundingClientRect().right > z.right + 1).length }; });
            lus.push([w, r]);
        }
        v('T. 820, 1024 et 1400 px : dans la Météo, le nom de chaque compte se lit et rien ne sort de la carte', lus.every(([, r]) => r.n > 0 && !r.coupes.length && !r.sortis), JSON.stringify(lus));
        await agir(pc, "s.showReleveModal=true");
        const o = await pc.evaluate(() => { const x = (s) => { const e = document.querySelector('[data-releve] ' + s); return e ? Math.round(e.getBoundingClientRect().left) : null; }; return { titre: x('h3'), mois: x('[data-releve-periode]'), fermer: x('[data-releve-fermer]') }; });
        v('T. PC : l’en-tête du Relevé se lit de gauche à droite — le titre, les mois, fermer', o.titre !== null && o.titre < o.mois && o.mois < o.fermer, JSON.stringify(o));
        await agir(pc, "s.showReleveModal=false"); await agir(tel, "s.appMode='previsionnel';s.activeMobileTab='bilan';s.showReleveModal=true");
        const poses = await tel.evaluate(() => [...document.querySelectorAll('[data-flottant="cfo"], [data-flottant="releve"]')].filter(e => getComputedStyle(e).pointerEvents !== 'none').length);
        v('T. téléphone : Relevé ouvert, aucun bouton flottant posé sur les montants', poses === 0, String(poses)); await agir(tel, "s.showReleveModal=false");
    });
    await section('F', async () => {
        await agir(tel, "s.appMode='previsionnel';s.activeMobileTab='bilan'"); await tel.evaluate(() => window.scrollTo(0, 0)); await tel.clock.runFor(400);
        const h = await tel.evaluate(() => { const e = [...document.querySelectorAll('.sticky.top-0')].find(x => x.offsetParent !== null); return Math.round(e.getBoundingClientRect().height); });
        v('F. téléphone : l’en-tête collé en haut prend moins de 130 px', h > 30 && h < 130, h + ' px');
        const etat = async (y) => { await tel.evaluate((y) => window.scrollTo(0, y), y); await tel.waitForTimeout(120); await tel.clock.runFor(500); return tel.evaluate(ST => eval(ST).flottantsCaches, ST); };
        const bas = [await etat(300), await etat(900)].pop(), haut = [await etat(700), await etat(300)].pop();
        v('F. les boutons flottants s’effacent en descendant et reviennent en remontant', bas === true && haut === false, JSON.stringify({ bas, haut }));
    });
    for (const [ou, page] of [['PC', pc], ['téléphone', tel]]) await section('G ' + ou, async () => {
        await agir(page, "s.appMode='reel';s.activeTab='pilotage'");
        const lire = () => page.evaluate(ST => { const s = eval(ST); return { restes: s.restesCyclePrecedent.lignes.length, avant: s.trousCyclePrecedent.lignes.length, trous: s.trousARenseigner.lignes.length, demande: document.querySelectorAll('[data-lot-confirmation]').length }; }, ST);
        const toucher = async (sel) => { await page.evaluate(sel => document.querySelector(sel).click(), sel); await page.clock.runFor(900); await page.waitForTimeout(60); };
        const r0 = await lire(); await toucher('[data-lot-demander="avant.clore"]'); const r1 = await lire(); await toucher('[data-lot-non]'); const r2 = await lire();
        v(`G. ${ou} : « D'un coup » demande d'abord, et « Non » ne touche à rien`, r0.avant > 3 && r0.demande === 0 && r1.demande === 1 && r1.avant === r0.avant && r2.demande === 0 && r2.avant === r0.avant, JSON.stringify([r0, r1, r2]));
        await toucher('[data-lot-demander="avant.clore"]'); await toucher('[data-lot-oui]'); const r3 = await lire();
        v(`G. ${ou} : « Oui » règle toute la liste, sans toucher aux paiements`, r3.avant === 0 && r3.restes === r0.restes && r3.demande === 0, JSON.stringify(r3));
        let pas = 0, r4 = r3; while (pas < 4 && r4.avant !== r0.avant) { await page.evaluate(ST => eval(ST).undo(), ST); await page.clock.runFor(900); await page.waitForTimeout(80); r4 = await lire(); pas++; }
        v(`G. ${ou} : ↩ remet la liste entière en UN appui`, r4.avant === r0.avant && pas === 1, JSON.stringify({ r4, pas }));
    });
    await section('H', async () => {
        await agir(pc, "s.appMode='reel';s.activeTab='controle'");
        //  un achat du 28 novembre sur « khdra » (dont deux semaines sont tapées) et un sur « fakya » (rien de tapé)
        await pc.evaluate(async ST => { const s = eval(ST), d = s.donneesAnnuelles[2026], c = (n) => d.chargesVariables.alimentation.details.find(x => x.nom === n).categorieId;
            [['khdra', 180], ['fakya', 135]].forEach(([n, m], i) => d.transactionsReelles.push({ id: 71000 + i, date: '2026-11-28', datetime: '2026-11-28T10:00', mois: 11, libelle: n + ' marché', montant: m, categorieId: c(n), categorieSource: 'vous', compteId: 1, source: 'manuel' }));
            s.forceUpdateCalculations && s.forceUpdateCalculations(); await Vue.nextTick(); }, ST);
        const lire = () => pc.evaluate(ST => { const s = eval(ST), L = s.controleBudgetVsReel, l = (n) => { const x = L.find(y => new RegExp('^(· )?' + n + '$').test(y.label)); return x ? [x.budget, x.realise] : null; };
            return { mois: s.moisControle, periode: s.controlePeriode, khdra: l('khdra'), fakya: l('fakya'), total: s.controleTotaux.realise, prevu: s.controleTotaux.budget,
                     groupes: s.controleGroupes.map(g => [g.cle, g.budget, g.realise]), ecran: [...document.querySelectorAll('[data-controle-groupe]')].length, lignes: document.querySelectorAll('[data-controle-ligne]').length }; }, ST);
        const a = await lire(), somme = (i) => a.groupes.reduce((t, g) => t + g[i], 0);
        v('H. le mois du Contrôle est le cycle de paie (27 nov. → 26 déc.) : un achat du 28 novembre est sur décembre', a.mois === 12 && a.periode === 'du 27 nov. au 26 déc.' && a.fakya && a.fakya[1] === 135, JSON.stringify(a));
        v('H. semaines tapées (190 + 210) et ticket du journal (180) : le plus grand des deux, 400 — pas 580', a.khdra && a.khdra[1] === 400, JSON.stringify(a.khdra));
        v('H. les groupes font exactement les totaux, et rien n’est ouvert au départ', Math.abs(somme(1) - a.prevu) < 1 && Math.abs(somme(2) - a.total) < 1 && a.ecran === a.groupes.length && a.lignes === 0, JSON.stringify(a.groupes));
        //  cocher une charge fixe comme payée : elle entre dans le réalisé, sans opération au journal
        const du = await pc.evaluate(async ST => { const s = eval(ST), d = s.donneesAnnuelles[2026], f = Object.values(d.chargesFixes).find(x => x && Number(x.valeur) > 0 && !(x.trackerRealise || {})['2026-12']);
            f.trackerRealise = Object.assign({}, f.trackerRealise, { '2026-12': { paye: true, montantPaye: 0 } }); s.forceUpdateCalculations && s.forceUpdateCalculations(); await Vue.nextTick(); return Number(f.valeur); }, ST);
        const b = await lire();
        v('H. une charge cochée « payée » compte dans le Réalisé', du > 0 && Math.abs(b.total - a.total - du) < 1, JSON.stringify({ du, avant: a.total, apres: b.total }));
        await pc.evaluate(() => document.querySelector('[data-controle-groupe] button').click()); await pc.clock.runFor(200); const c = await lire();
        v('H. un groupe s’ouvre d’un appui sur ses lignes', c.lignes > 0, JSON.stringify(c.lignes));
    });
    //  v37.223 : une ligne du budget se lit d'un coup d'œil — nom, montant, résumé ; les réglages s'ouvrent d'un appui
    for (const [ou, js] of [['Budget structurel', "s.appMode='previsionnel';s.ouvrirEcranPC('parametres')"], ['Réglages', "s.activeMobileTab='parametres'"]]) await section('L ' + ou, async () => {
        await agir(tel, js); await tel.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; })); await tel.clock.runFor(300);
        const lire = () => tel.evaluate(() => { const L = [...document.querySelectorAll('[data-ligne-budget]')].filter(e => e.offsetParent !== null);
            return { n: L.length, max: Math.max(...L.map(e => Math.round(e.getBoundingClientRect().height))), listes: L.reduce((s, e) => s + e.querySelectorAll('select[data-compte-ligne], [data-supprimer-ligne], [data-periodicite]').length, 0),
                bout: L.filter(e => { const a = e.querySelector('[data-nom]').getBoundingClientRect(), b = e.querySelector('input[type="number"]').getBoundingClientRect(); return b.left < a.left + 40 || Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) > 12; }).length }; });
        const a = await lire();
        v(`L. téléphone, ${ou} : ${a.n} lignes fermées, moins de 112 px chacune, le montant en face du nom, aucun réglage à l’écran`, a.n >= 15 && a.max < 112 && a.listes === 0 && a.bout === 0, JSON.stringify(a));
        const cle = await tel.evaluate(ST => { const s = eval(ST), f = s.donneesAnnuelles[2026].chargesFixes, k = Object.keys(f)[0]; f[k].jourPrevu = 4; f[k].periodicite = { tous: 3, depart: 3 }; return k; }, ST); await tel.clock.runFor(300);
        const b = await tel.evaluate(async (cle) => { const B = [...document.querySelectorAll('[data-regler]')].find(e => e.offsetParent !== null && e.dataset.cle === 'chargesFixes:' + cle), L = B.closest('[data-ligne-budget]'), resume = B.querySelector('.fm-regler-resume').textContent; B.click(); await new Promise(r => Vue.nextTick(r));
            const r = { resume, ouvert: B.getAttribute('aria-expanded'), compte: !!L.querySelector('select[data-compte-ligne]'), rythme: !!L.querySelector('[data-periodicite]'), renommer: !!L.querySelector('[data-renommer-ligne]'), supprimer: !!L.querySelector('[data-supprimer-ligne]'),
                jour: [...L.querySelectorAll('input[type="number"]')].some(e => e.max === '31' && e.value === '4'), sous: Math.round(B.getBoundingClientRect().top - L.querySelector('[data-nom]').getBoundingClientRect().bottom) }; L.querySelector('[data-renommer-ligne]').click(); await new Promise(r => setTimeout(r, 0)); await new Promise(r => Vue.nextTick(r)); r.saisie = !!L.querySelector('[data-nom-edition]'); return r; }, cle).catch(e => ({ e: String(e).slice(0, 200) }));
        await tel.clock.runFor(200);
        v(`L. téléphone, ${ou} : le résumé dit le jour et le rythme, « Régler » ouvre compte, jour, rythme, renommer, supprimer`, /le 4/.test(b.resume) && /trimestre/.test(b.resume) && b.ouvert === 'true' && b.compte && b.rythme && b.renommer && b.supprimer && b.jour && b.sous < 24, JSON.stringify(b));
        await tel.evaluate((cle) => { const B = [...document.querySelectorAll('[data-regler]')].find(e => e.offsetParent !== null && e.dataset.cle === 'chargesFixes:' + cle); if (B.getAttribute('aria-expanded') === 'true') B.click(); document.activeElement && document.activeElement.blur(); }, cle); await tel.clock.runFor(200);
    });
    //  v37.224 : « lignes sans jour » mène droit aux lignes à régler
    for (const [ou, page] of [['PC', pc], ['téléphone', tel]]) await section('J ' + ou, async () => {
        await agir(page, "s.appMode='reel';s.activeTab='pilotage'");
        const avant = await page.evaluate(() => { const b = document.querySelector('[data-regler-jours]'); if (b) b.click(); return !!b; }); await page.clock.runFor(600); await page.waitForTimeout(80); await page.clock.runFor(300);
        const r = await page.evaluate(ST => { const s = eval(ST), e = document.querySelector('[data-cfo-collapse="param-charges-fixes"]'), h = e && e.getBoundingClientRect(); return { mode: s.appMode, vu: !!h && h.top < innerHeight && h.bottom > 0 && e.offsetParent !== null, haut: h && Math.round(h.top), dit: [...(e || document).querySelectorAll('.fm-regler-resume')].some(x => /sans jour/.test(x.textContent)) }; }, ST);
        v(`J. ${ou} : « Choisir leur jour → » ouvre le Budget structurel sur les charges fixes`, avant && r.mode === 'previsionnel' && r.vu && (ou === 'PC' || r.dit), JSON.stringify({ avant, r }));
    });
    await section('L PC', async () => {
        await agir(pc, "s.appMode='previsionnel';s.activeTab='parametres'");
        const r = await pc.evaluate(() => [...document.querySelectorAll('[data-ligne-budget]')].filter(e => e.offsetParent !== null && !e.querySelector('.shadow-inner')).map(e => Math.round(e.getBoundingClientRect().height)));
        v('L. PC : une ligne du budget (compte, jour, rythme, montant) tient en moins de 100 px', r.length >= 10 && Math.max(...r) < 100, JSON.stringify(r));
    });
    //  v37.224 : Studio (Budget et Atelier) — police locale, rien demandé à Google, bandeau lisible en clair et en sombre
    {
        const lire = (f) => fs.readFileSync(path.join(RACINE, 'studio', f), 'utf8'), P = ['index.html', 'atelier.html'].map(lire);
        v('S. Studio : la police vient de l’appli, aucune demande à Google', P.every(x => !/fonts\.googleapis|Outfit/.test(x) && /assets\/polices\/inter\.woff2/.test(x)));
        const lum = (h) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
        const ct = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
        const fonds = P.flatMap(x => [...x.matchAll(/--h[12]:(#[0-9a-f]{6})/g)].map(m => m[1])), faibles = fonds.flatMap(f => ['#ffffff', '#bbf7d0', '#fee2e2', '#fde68a'].map(c => [c, f, +ct(c, f).toFixed(1)])).filter(x => x[2] < 4.5);
        v('S. Studio : blanc, vert, rouge et jaune se lisent sur le bandeau, en clair comme en sombre', fonds.length === 12 && !faibles.length, JSON.stringify([fonds.length, faibles]));
    }
    v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally {
    await browser.close(); srv.close();
}
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
