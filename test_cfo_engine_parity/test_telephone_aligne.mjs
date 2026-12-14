/**
 * v37.208 — LE TÉLÉPHONE ALIGNÉ SUR LE PC.
 *
 *   « je ne vois pas ça dans la version portable, fais un audit full pour aligner » (le bloc « Restés sans suite »).
 *   Le bloc existait sur téléphone (Réalisé › Pilotage) mais tout en bas, sous la météo ; et six écrans du PC n'avaient
 *   aucun équivalent complet sur téléphone. Vérifie, sur un téléphone de 390 px, au mercredi 11 nov. 2026 :
 *     • la carte « restés sans suite » du Bilan, et son appui qui descend au bloc, ouvert ;
 *     • le raccourci en haut du Pilotage réalisé ;
 *     • « ☰ Plus » : les six écrans du PC s'ouvrent, sans défilement horizontal ni erreur, et « ‹ Plus » y revient ;
 *     • « Gérer les comptes » mène à Réglages ;  • sur PC, rien de tout ça ne s'affiche.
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

let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(64)} ${ok ? '' : d}`); };
console.log('\n  TÉLÉPHONE ALIGNÉ SUR LE PC (MENU PLUS, RESTÉS SANS SUITE)\n  ' + '─'.repeat(80));

/* ── A. Statique ─────────────────────────────────────────────────────── */
v('« Gérer les comptes » du téléphone ne vise plus activeTab', !/activeTab = 'parametres'" class="(text-\[8px\]|mt-2 text-\[9px\])/.test(html));
v('menu Plus et raccourcis présents', /data-nav-plus/.test(html) && /data-restes-raccourci/.test(html) && /data-alerte-restes-bilan/.test(html));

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
    console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/* ── B. Le comptage de référence et le décor ──────────────────────────── */
//  Chaque jour du cycle, un par un : combien de jours ? (v37.65 : semaines = jours ÷ 7)
const semainesCycle = (mois, an, jdp) => { let n = 0; for (let d = new Date(an, mois - 2, jdp); d <= new Date(an, mois - 1, jdp - 1); d.setDate(d.getDate() + 1)) n++; return n / 7; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
//  Les débuts des morceaux du cycle M : son premier jour, puis chaque lundi (v37.65)
const debutsCycle = (mois, an, jdp) => { const out = []; for (let d = new Date(an, mois - 2, jdp), d0 = d.getTime(); d <= new Date(an, mois - 1, jdp - 1); d.setDate(d.getDate() + 1)) if (d.getTime() === d0 || d.getDay() === 1) out.push(iso(d)); return out; };
const nf = (n) => new Intl.NumberFormat('fr-FR').format(n).replace(/\s/g, '');
const sansEsp = (t) => String(t || '').replace(/\s/g, '');

const JDP = 8;
//  Deux horloges FIXES, deux cycles : 5 semaines (8 oct. → 7 nov. 2026) et 4 semaines (8 sept. → 7 oct. 2026)
//  Deux horloges FIXES dans le cycle du 8 oct. au 7 nov. 2026 (31 jours : 4 + 7 + 7 + 7 + 6) :
//    mercredi 21 oct. → deux morceaux ÉCOULÉS (8-11 et 12-18 oct.), la semaine en cours 19-25 ;
//    dimanche 18 oct. 23 h → un seul : la semaine 12-18 n'est écoulée que LUNDI.
const SCENARIOS = [
    { nom: 'mercredi 21 oct.', maintenant: new Date(2026, 9, 21, 10, 0, 0), mois: 11, an: 2026 },
    { nom: 'dimanche 18 oct., 23 h', maintenant: new Date(2026, 9, 18, 23, 0, 0), mois: 11, an: 2026 },
    //  v37.167 : mercredi 11 nov. — le cycle d'octobre-novembre (8 oct. → 7 nov.) est TERMINÉ : ses semaines vides vont dans « Restés sans suite »
    { nom: 'mercredi 11 nov.', maintenant: new Date(2026, 10, 11, 10, 0, 0), mois: 12, an: 2026 },
];
const fixture = (sc) => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [sc.an - 1, sc.an, sc.an + 1]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: sc.mois, anneeActuelle: sc.an, jourDePaie: JDP,
        compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], voyageDebut: '', voyageFin: '' });
    fx.comptes = [{ id: 1, label: 'Compte Courant', type: 'courant', solde: 90000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, JDP), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur) => ({ ...neutre, label, valeur, jourPrevu: null });
        d.chargesFixes = { creditImmo: Fx('LOYER', 6000), creditStudio: Fx('—', 0), syndic: Fx('—', 0), nounou: Fx('—', 0), ecole: Fx('—', 0),
                           femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        const V = (label, valeur, periode, details = []) => ({ ...neutre, label, valeur, periode, details });
        d.chargesVariables = {
            //  Marjane et L7m à la semaine (L7m hérite), Hri une fois par cycle
            alimentation: V('COURSES', 1231, 'semaine', [{ id: 1, nom: 'Marjane', montant: 600, periode: 'semaine', categorieId: 'cat_marjane' },
                                                          { id: 2, nom: 'L7m', montant: 400, categorieId: 'cat_l7m' }, { id: 3, nom: 'Hri', montant: 1000, periode: 'cycle', categorieId: 'cat_hri' }]),
            sorties: V('SORTIES', 400, 'semaine'), voiture: V('ESSENCE', 860, 'mois'), sante: V('—', 0, 'semaine'),
            factures: { ...V('FACTURES', 399, 'mois', [{ id: 11, nom: 'tel', montant: 99 }, { id: 12, nom: 'eau', montant: 300 }]), categorieId: 'cat_cv_factures' },
        };
        d.epargne = []; d.depensesIrregulieres = []; d.virementsInternes = []; d.transactionsReelles = []; d.consoRealiseeT0 = {};
    }
    return fx;
};

let fxCourant = null; let VP = null;
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss'); let twCss = '';
{ const tmp = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'tw-a-'));
  fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
  fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + '],theme:{extend:{}}};');
  twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' });
  twCss = fs.readFileSync(path.join(tmp, 'out.css'), 'utf8'); }
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0.replace('</head>', '<link rel="stylesheet" href="/tw.css"></head>'), 'text/html; charset=utf-8');
    if (p === '/tw.css') return s(200, twCss, 'text/css');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fxCourant));
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const ouvrir = async (sc) => {
    fxCourant = fixture(sc);
    const page = await browser.newPage({ viewport: { width: VP.width, height: VP.height }, isMobile: !!VP.isMobile, hasTouch: !!VP.hasTouch });
    await page.clock.setFixedTime(sc.maintenant);
    const erreurs = []; page.on('pageerror', e => erreurs.push(String(e)));
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
    await page.waitForTimeout(600);
    await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; await new Promise(r => setTimeout(r, 250)); st.activeTab = 'pilotage'; }, ST);
    await page.waitForTimeout(500);
    return { page, erreurs };
};
const attendre = (page, ms = 200) => page.waitForTimeout(ms);

const etat = (page) => page.evaluate((ST) => {
    const st = eval(ST);
    const T = JSON.parse(JSON.stringify(st.consoTrousDuCycle));
    const R = st.trousARenseigner;
    return { T, engage: st.consoEngageeT0, eco: st.consoEcoT0, env: st.enveloppeConsoRestante, budget: st.budgetConsoCycle, renseigne: st.consoT0Renseigne,
             lignes: R.lignes.map(l => [l.lundi, l.cle, l.prevu]), total: R.total, cibles: (R.cibles || []).map(c => c.val),
             dom: [...document.querySelectorAll('[data-trou-ligne]')].map(e => e.dataset.lundi + '|' + e.dataset.cle),
             totalDom: (document.querySelector('[data-trous-total]') || {}).textContent || '' };
}, ST);
const somme = (o) => Object.values(o || {}).reduce((s, v) => s + v, 0);
const S8 = '2026-10-08', S12 = '2026-10-12', S19 = '2026-10-19';
const M = 'alimentation::1', L = 'alimentation::2';
try {
    VP = { width: 390, height: 844, isMobile: true, hasTouch: true };
    const { page, erreurs } = await ouvrir(SCENARIOS[2]);
    await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; st.activeMobileTab = 'bilan'; }, ST);
    await attendre(page, 800);
    const carte = await page.$('[data-alerte-restes-bilan]');
    v('Bilan téléphone : carte des restés', !!carte, '');
    console.log('   titre:', await page.evaluate(() => (document.querySelector('[data-alerte-restes-bilan]')||{}).textContent?.replace(/\s+/g,' ').trim()));
    if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/bilan.png' });
    if (carte) { await carte.click(); await attendre(page, 1500);
        const r = await page.evaluate((ST) => { const st = eval(ST); const e = document.querySelector('[data-restes-precedent]'); return { mode: st.appMode, tab: st.activeTab, top: e && Math.round(e.getBoundingClientRect().top), open: e && e.open }; }, ST);
        console.log('   après clic:', JSON.stringify(r)); v('le clic descend au bloc', r.mode === 'reel' && r.top !== null && r.top < 300 && r.top > -50 && r.open, JSON.stringify(r));
        if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/restes.png' });
        await page.evaluate(() => window.scrollTo(0, 0)); await attendre(page, 300);
        v('raccourci en haut du pilotage réalisé', !!(await page.$('[data-restes-raccourci]')));
        if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/pilotage.png' });
    }
    await page.evaluate((ST) => { const st = eval(ST); st.appMode = 'previsionnel'; st.activeMobileTab = 'bilan'; }, ST); await attendre(page, 500);
    await page.click('[data-nav-plus]'); await attendre(page, 500);
    const n = await page.$$eval('[data-ecran-pc]', l => l.length);
    v('menu Plus : 6 écrans', n === 6, String(n));
    if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/plus.png' });
    for (const id of ['pilotageTheo', 'dashboard', 'parametres', 'irregulieres', 'supervision', 'settings']) {
        const e0 = erreurs.length;
        await page.click(`[data-ecran-pc][data-id="${id}"]`); await attendre(page, 1200);
        const r = await page.evaluate((id) => ({ barre: !!document.querySelector('[data-ecran-pc-barre]'), actif: (document.querySelector('[data-ecran-pc-actif]')||{}).dataset?.ecranPcActif,
            sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, mobile: !!document.querySelector('.mobile-app-layout'), nav: !!document.querySelector('[data-nav-plus]'),
            larges: [...document.querySelectorAll('[data-ecran-pc-actif] *')].filter(x => x.getBoundingClientRect().right > 392 && getComputedStyle(x).position !== 'fixed' && x.getBoundingClientRect().width > 0).filter(x => !(x.parentElement && x.parentElement.getBoundingClientRect().right > 392)).slice(0, 12).map(x => x.parentElement.tagName + '.' + String(x.parentElement.className).slice(0, 70) + ' > ' + x.tagName + ' r=' + Math.round(x.getBoundingClientRect().right) + ' «' + (x.textContent||'').trim().slice(0,25) + '»') }), id);
        console.log('  ', id, JSON.stringify(r), erreurs.slice(e0, e0 + 2));
        v(`écran ${id} ouvert, sans défilement horizontal, sans erreur`, r.barre && r.actif === id && !r.mobile && r.nav && r.sw <= 392 && erreurs.length === e0, JSON.stringify(r));
        if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/pc-' + id + '.png' });
        await page.click('[data-ecran-pc-retour]'); await attendre(page, 400);
        v(`  retour au menu (${id})`, !!(await page.$('[data-mobile-plus]')));
    }
    //  v37.211 — Flux : rangés par mois, repliables ; une ligne courte qui s'ouvre ; la projection des comptes
    await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; st.activeMobileTab = 'flux';
        const d = st.donneesAnnuelles[st.anneeAffichage];
        d.depensesIrregulieres.push({ id: 901, mois: 3, annee: st.anneeAffichage, nom: 'Assurance auto', montant: 4200, sourceCompte: 'courant', jourPrevu: 5 },
                                    { id: 902, mois: 3, annee: st.anneeAffichage, nom: 'Prime', montant: -3000, sourceCompte: 'courant' },
                                    { id: 903, mois: 11, annee: st.anneeAffichage, nom: 'Paiement Travaux', montant: 9000, sourceCompte: 'courant', jourPrevu: 20 });
        st.handleDataChange && st.handleDataChange(); }, ST);
    await attendre(page, 700);
    const f1 = await page.evaluate(() => ({ mois: [...document.querySelectorAll('[data-flux-mois]')].map(e => e.dataset.mois),
        ouverts: [...document.querySelectorAll('[data-flux-mois]')].filter(e => e.querySelector('[data-flux-ligne]')).map(e => e.dataset.mois),
        tot3: (document.querySelector('[data-flux-mois="3"] [data-flux-mois-total], [data-mois="3"] [data-flux-mois-total]') || {}).textContent || '',
        edition: document.querySelectorAll('[data-flux-edition]').length,
        proj: document.querySelectorAll('[data-projection-compte]').length, projTot: (document.querySelector('[data-projection-total]') || {}).textContent || '' }));
    console.log('   flux:', JSON.stringify(f1));
    v('Flux : un bloc par mois (mars, novembre), seul le mois en cours (novembre) est ouvert, aucune fiche ouverte',
      f1.mois.join() === '3,11' && f1.ouverts.join() === '11' && f1.edition === 0 && /4\s?200/.test(f1.tot3) && /3\s?000/.test(f1.tot3), JSON.stringify(f1));
    //  v37.213 — la projection est en haut, discrète : une ligne qui déplie le détail ; avant / après la paie
    await page.click('[data-projection-ligne]'); await attendre(page, 250);
    const p1 = await page.evaluate(() => ({ n: document.querySelectorAll('[data-projection-mobile] [data-projection-compte]').length, ligne: (document.querySelector('[data-projection-ligne]') || {}).textContent || '' }));
    v('Projection : une ligne discrète en haut (« fin déc. 2026 · avant paie »), un appui déplie le détail par compte', p1.n >= 1 && /fin déc\. 2026 · avant paie/.test(p1.ligne) && !(await page.$('[data-flux-mois-filtre] ~ [data-projection-mobile]')), JSON.stringify(p1));
    //  v37.212 — « pourquoi les 2 chiffres diffèrent ? » : au 31 décembre, la projection = le Patrimoine Global Projeté du PC, compte par compte
    const pj = await page.evaluate((ST) => { const st = eval(ST); st.moisCibleProjection = 12; st.anneeCibleProjectionComptes = st.anneeAffichage;
        const d = st.detailsComptesFinal, cp = st.comptesProjetes;
        return { total: st.projectionMobile.total, pc: Math.round(st.patrimoineProjeteGlobal), egal: cp.every(c => !(('cpt_' + c.id) in d) || Math.round(d['cpt_' + c.id]) === c.soldeProjecte) }; }, ST);
    await attendre(page, 200);
    const pjTxt = await page.evaluate(() => (document.querySelector('[data-projection-total]') || {}).textContent || '');
    v('Projection au 31 déc. = Patrimoine Global Projeté du PC (même total, mêmes comptes)', pj.total === pj.pc && pj.egal && pjTxt.replace(/\s/g, '').includes(String(pj.pc).replace(/\B(?=(\d{3})+(?!\d))/g, '')), JSON.stringify([pj, pjTxt]));
    const av = await page.evaluate((ST) => eval(ST).projectionJournal.total, ST);
    await page.click('[data-projection-apres]'); await attendre(page, 300);
    const ap = await page.evaluate((ST) => ({ t: eval(ST).projectionJournal.total, ligne: (document.querySelector('[data-projection-ligne]') || {}).textContent || '' }), ST);
    v('  → « Après la paie » ajoute le salaire du jour de paie (+20 000) ; la ligne le dit', ap.t - av === 20000 && /après paie/.test(ap.ligne), JSON.stringify([av, ap]));
    await page.click('[data-projection-avant]'); await page.click('[data-projection-ligne]'); await attendre(page, 200);
    await page.click('[data-mois="3"] [data-flux-mois-entete]'); await attendre(page, 250);
    const n3 = await page.$$eval('[data-mois="3"] [data-flux-ligne]', l => l.length);
    await page.click('[data-mois="3"] [data-flux-ligne]'); await attendre(page, 250);
    const ed = await page.evaluate(() => ({ n: document.querySelectorAll('[data-flux-edition]').length, nom: (document.querySelector('[data-flux-edition] input[type="text"]') || {}).value }));
    await page.click('[data-mois="3"] [data-flux-mois-entete]'); await attendre(page, 250);
    const ferme = await page.$$eval('[data-mois="3"] [data-flux-ligne]', l => l.length);
    v('Flux : un appui ouvre mars (2 lignes), un appui sur une ligne ouvre sa fiche, un autre appui replie le mois', n3 === 2 && ed.n === 1 && ferme === 0, JSON.stringify([n3, ed, ferme]));
    await page.click('[data-flux-filtre="11"]'); await attendre(page, 250);
    const seul = await page.$$eval('[data-flux-mois]', l => l.map(e => e.dataset.mois));
    await page.click('[data-flux-ajouter]'); await attendre(page, 400);
    const aj = await page.evaluate((ST) => { const d = eval(ST).donneesAnnuelles[eval(ST).anneeAffichage].depensesIrregulieres, n = d[d.length - 1];
        return { mois: n.mois, ouvert: !!document.querySelector('[data-dep-id="' + n.id + '"] [data-flux-edition]') }; }, ST);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (process.env.OUT) await page.screenshot({ path: process.env.OUT + '/flux.png' });
    if (process.env.OUT) { await page.click('[data-flux-filtre="0"]'); await page.evaluate(() => window.scrollTo(0, 0)); await page.click('[data-projection-ligne]'); await attendre(page, 300); await page.screenshot({ path: process.env.OUT + '/flux-haut.png' }); await page.click('[data-projection-ligne]'); }
    v('Flux : la barre des mois n\'affiche que novembre ; « + Ajouter » crée en novembre et ouvre la fiche ; pas de défilement de côté', seul.join() === '11' && aj.mois === 11 && aj.ouvert && sw <= 392, JSON.stringify([seul, aj, sw]));
    await page.click('[data-flux-filtre="0"]');
    // Gérer les comptes
    await page.click('[data-nav-plus]'); await page.evaluate((ST) => { eval(ST).activeMobileTab = 'bilan'; }, ST); await attendre(page, 400);
    const gc = await page.$('button:has-text("Gérer les comptes")');
    if (gc) { await gc.click(); await attendre(page, 400); v('Gérer les comptes → Réglages', await page.evaluate((ST) => eval(ST).activeMobileTab, ST) === 'parametres'); }
    else console.log('   (pas de bouton Gérer les comptes visible)');
    await page.close();
    VP = { width: 1400, height: 1100 };
    const o2 = await ouvrir(SCENARIOS[2]);
    await o2.page.evaluate((ST) => { eval(ST).appMode = 'previsionnel'; eval(ST).activeTab = 'dashboard'; }, ST); await attendre(o2.page, 800);
    const h0 = await o2.page.evaluate(() => (document.querySelector('[data-projection-valeur]') || {}).textContent.replace(/\s/g, ''));
    await o2.page.focus('[data-projection-entete]'); await o2.page.waitForTimeout(150);
    v('PC : l\'en-tête dit l\'horizon (« fin déc. 2026 · avant paie ») ; les choix sont dans son détail', /fin déc\. 2026 · avant paie/.test(await o2.page.textContent('[data-projection-lib]')) && await o2.page.isVisible('[data-projection-choix-mois]'));
    await o2.page.selectOption('[data-projection-choix-annee]', '2027'); await o2.page.selectOption('[data-projection-choix-mois]', '6'); await o2.page.waitForTimeout(400);
    const h1 = await o2.page.evaluate((ST) => ({ t: (document.querySelector('[data-projection-valeur]') || {}).textContent.replace(/\s/g, ''), v: eval(ST).projectionJournal.total }), ST);
    await o2.page.click('[data-projection-paie]'); await o2.page.waitForTimeout(300);
    const h2 = await o2.page.evaluate((ST) => ({ v: eval(ST).projectionJournal.total, b: (document.querySelector('[data-projection-paie]') || {}).textContent.trim() }), ST);
    await o2.page.click('[data-projection-paie]'); await o2.page.selectOption('[data-projection-choix-mois]', '12'); await o2.page.selectOption('[data-projection-choix-annee]', '2026');
    v('PC : en haut, on choisit le mois et l\'année (fin juin 2027) et « avant / après paie » ; le chiffre suit', h1.t !== h0 && h2.b === 'après paie' && h2.v - h1.v === 20000, JSON.stringify([h0, h1, h2]));
    v('PC : pas de barre téléphone ni bouton Plus', !(await o2.page.$('[data-ecran-pc-barre]')) && !(await o2.page.$('[data-nav-plus]')));
    if (process.env.OUT) await o2.page.screenshot({ path: process.env.OUT + '/pc-dash.png' });
    v('PC sans erreur', o2.erreurs.length === 0, o2.erreurs.join(' | ').slice(0, 300));
} catch (err) {
    v('exécution sans exception', false, String(err && err.stack || err).slice(0, 500));
}
await browser.close(); srv.close();
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
