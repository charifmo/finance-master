/**
 * v37.221 — VOS OBJECTIFS DANS LES LISTES DE COMPTES.
 *
 *   Les listes « Compte source » du Flux, des virements, du Studio (PC et téléphone) parcouraient `epargneNonLiee`, calculée dans
 *   setup() mais jamais rendue par son `return` : Vue avertissait (« accessed during render but is not defined on instance ») et
 *   aucun objectif n'était proposé. Exportée ; et vérifié que l'argent sort bien de l'objectif choisi.
 *   Décor fictif, 12 nov. 2026 : Compte Courant 50 000, Livret 20 000 ; « Tour du monde » (300 / mois) SANS compte, « Coussin »
 *   relié au Livret, « Ancien projet » relié au Livret mais encore désigné par un flux (« ep_24 »).
 *     A. chargement · B. Flux · C. virements · D. Studio · E. dépense scindée · F. Voyage · G. l'objectif relié après coup ·
 *     H. téléphone · I. aucun avertissement « not defined on instance ».
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(70)} ${ok ? '' : d}`); };
console.log('\n  VOS OBJECTIFS DANS LES LISTES DE COMPTES\n  ' + '─'.repeat(80));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')) && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));
if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    process.exit(0);
}

/* ── Le décor ────────────────────────────────────────────────────────── */
const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
fx.donneesAnnuelles['2027'] = JSON.parse(JSON.stringify(fx.donneesAnnuelles['2026']));
fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 50000, icone: '💳' }, { id: 901, label: 'Livret', type: 'epargne', solde: 20000, icone: '🐷' }];
Object.assign(fx.soldesInitiaux, { jourDePaie: 27, moisActuel: 11, anneeActuelle: 2026, voyageDebut: '2026-11-15', voyageFin: '2026-11-20', voyageDestination: 'Fès', voyageBudget: '3000', voyageBudgetAuto: false });
const E = (id, nom, valeur, lie) => ({ id, nom, label: nom, valeur, sourceCompte: 'courant', linkedAccountId: lie, exceptions: [], showExceptions: false });
const D = (id, nom, montant, src) => ({ id, mois: 12, annee: 2026, nom, montant, paye: false, montantPaye: 0, sourceCompte: src, categorieId: 'cat_irr_depense_exceptionnelle' });
for (const an of ['2026', '2027']) Object.assign(fx.donneesAnnuelles[an], {
    epargne: [E(22, 'Tour du monde', 300, null), E(23, 'Coussin', 100, 901), E(24, 'Ancien projet', 0, 901)],
    depensesIrregulieres: an === '2026' ? [D(501, 'Valises', 1000, 'courant'), D(502, 'Vieux flux', 50, 'ep_24')] : [],
    virementsInternes: an === '2026' ? [{ id: 601, mois: 12, sourceCompte: 'courant', destinationCompte: 'cpt_901', montant: 700 }] : [],
    transactionsReelles: [], banqueOperations: {},
});
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/save_data.php') {
        if (req.method === 'POST') { req.resume(); req.on('end', () => s(200, JSON.stringify({ status: 'ok', version: 'v' + Date.now() }))); return; }
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Finance-Version': 'v0', 'X-Finance-Mode': 'postgres' }); return res.end(JSON.stringify(fx));
    }
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const erreurs = [], absentes = new Set();

const ouvrir = async (viewport) => {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(8000);
    await page.clock.setFixedTime(new Date(2026, 10, 12, 10, 0, 0));
    page.on('pageerror', e => erreurs.push(String(e)));
    page.on('console', m => { const x = /Property "([^"]+)" was accessed during render but is not defined/.exec(m.text()); if (x) absentes.add(x[1]); });
    page.on('dialog', d => d.accept());
    await page.goto(`http://127.0.0.1:${srv.address().port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.waitForTimeout(1200);
    return page;
};
//  Les soldes projetés fin 2026 (le Relevé, moteur unique de la projection), le patrimoine affiché, et les comptes écrits sur les lignes
const lire = (page) => page.evaluate((ST) => {
    const st = eval(ST), d = st.donneesAnnuelles[2026], s = st.soldesProjetesJournal, r = (x) => Math.round(Number(x) || 0);
    const dep = (f) => (d.depensesIrregulieres.find(f) || {}).sourceCompte;
    return { cc: r(s.cpt_acc_cc), livret: r(s.cpt_901), poche: 'ep_22' in s ? r(s.ep_22) : null, total: Object.values(s).reduce((t, x) => t + r(x), 0), patrimoine: r(st.patrimoineProjeteGlobal),
        valises: dep(x => x.id === 501), vieux: dep(x => x.id === 502), voyage: dep(x => x.voyage), studio: d.depensesIrregulieres.filter(x => /^Cash Requis Studio/.test(x.nom)).map(x => [x.sourceCompte, r(x.montant)])[0],
        vir: [d.virementsInternes[0].sourceCompte, d.virementsInternes[0].destinationCompte], voyageCompte: st.soldesInitiaux.voyageCompte, bilanPoche: r(st.bilan.lignes.filter(l => l.annee === 2026).at(-1).detailsEpargne.ep_22) };
}, ST);
const options = (loc) => loc.evaluate(e => [...e.options].map(o => o.textContent.trim()));
const affiche = (loc) => loc.evaluate(e => e.selectedIndex < 0 ? '(vide)' : e.options[e.selectedIndex].textContent.trim());
const OBJ = '🎯 Tour du monde';
const propose = (l) => l.includes(OBJ) && !l.some(x => /Coussin|Ancien projet/.test(x));
const choisir = async (page, loc, val) => { await loc.selectOption(val); await page.waitForTimeout(250); };
const ecart = (a, b) => ({ cc: b.cc - a.cc, livret: b.livret - a.livret, poche: b.poche - a.poche, total: b.total - a.total });
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

try {
    /* ══ PC ══ */
    const page = await ouvrir({ width: 1400, height: 1000 });
    const aller = async (onglet) => { await page.evaluate(([ST, o]) => { const st = eval(ST); st.choisirModeAffichage('expert'); st.appMode = 'previsionnel'; st.anneeAffichage = 2026; st.activeTab = o; }, [ST, onglet]); await page.waitForTimeout(400); };
    const s0 = await lire(page);
    v('A. au chargement, « ep_24 » (objectif relié au Livret) est déjà remplacé par le Livret', s0.vieux === 'cpt_901', JSON.stringify(s0));
    v('   le patrimoine projeté = la somme des soldes du Relevé (rien de perdu)', s0.total === s0.patrimoine, JSON.stringify(s0));

    await aller('irregulieres');
    await page.evaluate((ST) => { const st = eval(ST); if (!st.moisOuverts.includes(12)) st.toggleMois(12); }, ST); await page.waitForTimeout(200);
    const src = page.locator('[data-dep-id="501"] select[title="Compte source"]');
    v('B. Flux : la liste propose « 🎯 Tour du monde », pas les objectifs reliés à un compte', propose(await options(src)), JSON.stringify(await options(src)));
    await choisir(page, src, 'ep_22');
    const s1 = await lire(page);
    v('   choisi : les 1 000 sortent de l’objectif, plus du Courant ; le total ne bouge pas', s1.valises === 'ep_22' && egal(ecart(s0, s1), { cc: 1000, livret: 0, poche: -1000, total: 0 }) && s1.total === s1.patrimoine, JSON.stringify([s0, s1]));
    v('   le moteur annuel (Bilan) dit le même solde d’objectif que le Relevé', s1.bilanPoche === s1.poche, JSON.stringify(s1));

    const vir = page.locator('[data-vir-ligne]').first(), de = vir.locator('select[title="Compte source"]'), vers = vir.locator('select[title="Compte destination"]');
    v('C. virement : proposé en source ET en destination', propose(await options(de)) && propose(await options(vers)), JSON.stringify([await options(de), await options(vers)]));
    await choisir(page, de, 'ep_22');
    const s2 = await lire(page);
    v('   objectif → Livret : 700 sortent de l’objectif, plus du Courant', egal(s2.vir, ['ep_22', 'cpt_901']) && egal(ecart(s1, s2), { cc: 700, livret: 0, poche: -700, total: 0 }), JSON.stringify([s1, s2]));
    await choisir(page, de, 'courant'); await choisir(page, vers, 'ep_22');
    const s3 = await lire(page);
    v('   Courant → objectif : 700 arrivent sur l’objectif, plus sur le Livret', egal(s3.vir, ['courant', 'ep_22']) && egal(ecart(s1, s3), { cc: 0, livret: -700, poche: 700, total: 0 }) && s3.bilanPoche === s3.poche, JSON.stringify([s1, s3]));

    await aller('studio');
    await page.evaluate((ST) => { const st = eval(ST); if (st.studioVue !== 'projet') st.choisirStudioVue('projet'); }, ST); await page.waitForTimeout(200);
    const cash = page.locator('div:has(> span:text("Source du Cash Requis")) > select');
    v('D. Studio : « Source du Cash Requis » propose l’objectif', propose(await options(cash)), JSON.stringify(await options(cash)));
    await choisir(page, cash, 'ep_22');
    await page.click('text=Injecter Crédit + Cash Studio'); await page.waitForTimeout(400);
    const s4 = await lire(page);
    v('   injecté : le cash requis sort de l’objectif', !!s4.studio && s4.studio[0] === 'ep_22' && s4.studio[1] > 0 && s4.poche - s3.poche === -s4.studio[1] && s4.livret === s3.livret, JSON.stringify([s3, s4]));

    await aller('irregulieres');
    await page.click('[data-dep-id="501"] button[title="Scinder en sous-parties"]'); await page.waitForTimeout(250);
    const part = page.locator('[data-dep-id="501"] select').filter({ has: page.locator('option[value="cpt_901"]') }).first();
    v('E. dépense scindée : ses parties affichent l’objectif hérité (pas une case vide)', await affiche(part) === OBJ, await affiche(part));
    await choisir(page, part, 'courant');
    v('   passée au Courant, l’objectif n’est plus proposé (la projection suit le compte de la ligne)', !(await options(part)).some(x => x.includes('🎯')), JSON.stringify(await options(part)));
    v('   « Destination du surplus » (téléphone) ne le propose pas : la projection ne déplace pas le surplus', !/epargneNonLiee/.test((/v-model="soldesInitiaux\.destinationSurplus"[\s\S]*?<\/select>/.exec(html) || ['epargneNonLiee'])[0]));

    await page.evaluate((ST) => eval(ST).ouvrirVoyage(), ST); await page.waitForTimeout(400);
    if (await page.$('[data-voyage-creer-ligne]')) { await page.click('[data-voyage-creer-ligne]'); await page.waitForTimeout(400); }
    const paye = page.locator('[data-voyage-compte]');
    v('F. Voyage : « Payé par » propose l’objectif', propose(await options(paye)), JSON.stringify(await options(paye)));
    await choisir(page, paye, 'courant');
    const s5 = await lire(page);
    await choisir(page, paye, 'ep_22');
    const s6 = await lire(page), bilan = await page.textContent('[data-voyage-bilan]');
    v('   choisi : les 3 000 du voyage sortent de l’objectif ; retenu pour le prochain voyage', s6.voyage === 'ep_22' && s6.voyageCompte === 'ep_22' && egal(ecart(s5, s6), { cc: 3000, livret: 0, poche: -3000, total: 0 }) && await affiche(paye) === OBJ, JSON.stringify([s5, s6]));
    v('   le bilan du voyage dit qui paie : « payé par 🎯 Tour du monde (sans compte) »', /payé par 🎯 Tour du monde \(sans compte\)/.test(bilan), bilan.replace(/\s+/g, ' '));
    await page.click('[data-voyage-fermer]');

    /* ── G. l'objectif reçoit un compte ── */
    await aller('parametres');
    const lien = page.locator('[data-ep-sans-compte="1"]').first();
    await choisir(page, lien, '901');
    const s7 = await lire(page);
    v('G. relié au Livret (« Vers : ») : flux, virement, Studio et voyage passent sur le Livret', s7.valises === 'cpt_901' && s7.voyage === 'cpt_901' && s7.voyageCompte === 'cpt_901' && (s7.studio || [])[0] === 'cpt_901' && egal(s7.vir, ['courant', 'cpt_901']), JSON.stringify(s7));
    v('   ce que portait l’objectif est au Livret, au dirham ; total et patrimoine inchangés', !s7.poche && s7.livret - s6.livret === s6.poche && s7.cc === s6.cc && s7.total === s6.total && s7.patrimoine === s6.patrimoine, JSON.stringify([s6, s7]));
    const fn = await page.evaluate((ST) => { const st = eval(ST);
        const d = { comptes: [{ id: 'cc', type: 'liquide' }, { id: 1, type: 'epargne' }, { id: 2, type: 'epargne' }], soldesInitiaux: { voyageCompte: 'ep_9' }, donneesAnnuelles: {
            2026: { epargne: [{ id: 5, linkedAccountId: 1 }, { id: 6, linkedAccountId: 'cc' }, { id: 7, linkedAccountId: 99 }, { id: 8, linkedAccountId: null }],
                    depensesIrregulieres: [{ sourceCompte: 'ep_5', parts: [{ sourceCompte: 'ep_6' }] }, { sourceCompte: 'ep_7' }, { sourceCompte: 'ep_8' }], projetStudio: { compteSourceCash: 'ep_5' } },
            2027: { epargne: [{ id: 5, linkedAccountId: 2 }], depensesIrregulieres: [{ sourceCompte: 'ep_5' }], virementsInternes: [{ sourceCompte: 'ep_6', destinationCompte: 'ep_5' }] } } };
        const n = st.suivrePochesLiees(d), a = d.donneesAnnuelles;
        return [n, a[2026].depensesIrregulieres.map(x => x.sourceCompte), a[2026].depensesIrregulieres[0].parts[0].sourceCompte, a[2026].projetStudio.compteSourceCash, a[2027].depensesIrregulieres[0].sourceCompte, a[2027].virementsInternes[0], d.soldesInitiaux.voyageCompte]; }, ST);
    v('   règle : l’année de la ligne d’abord, le Courant dit « courant », un compte disparu ou aucun compte ne change rien',
      egal(fn, [6, ['cpt_1', 'ep_7', 'ep_8'], 'courant', 'cpt_1', 'cpt_2', { sourceCompte: 'courant', destinationCompte: 'cpt_2' }, 'ep_9']), JSON.stringify(fn));
    for (const o of ['pilotageTheo', 'dashboard', 'irregulieres', 'studio']) await aller(o);
    await page.close();

    /* ══ Téléphone ══ */
    const mob = await ouvrir({ width: 390, height: 844 });
    const m0 = await lire(mob);
    const allerM = async (onglet) => { await mob.evaluate(([ST, o]) => { const st = eval(ST); st.choisirModeAffichage('expert'); st.appMode = 'previsionnel'; st.anneeAffichage = 2026; st.activeMobileTab = o; }, [ST, onglet]); await mob.waitForTimeout(400); };
    await allerM('flux');
    await mob.evaluate((ST) => { const st = eval(ST); st.choisirMoisFlux(12); st.fluxOuvertId = 501; }, ST); await mob.waitForTimeout(300);
    const srcM = mob.locator('[data-dep-id="501"] label:text-is("Source Compte") + select');
    v('H. téléphone, Flux : l’objectif est proposé', propose(await options(srcM)), JSON.stringify(await options(srcM)));
    await choisir(mob, srcM, 'ep_22');
    const m1 = await lire(mob);
    v('   choisi : même effet que sur PC', m1.valises === 'ep_22' && egal(ecart(m0, m1), { cc: 1000, livret: 0, poche: -1000, total: 0 }), JSON.stringify([m0, m1]));
    const virM = mob.locator('[data-vir-ligne]').first(), deM = virM.locator('p:text-is("De") + select'), versM = virM.locator('p:text-is("Vers") + select');
    v('   virement : proposé en source et en destination', propose(await options(deM)) && propose(await options(versM)), JSON.stringify([await options(deM), await options(versM)]));
    await choisir(mob, deM, 'ep_22');
    v('   objectif → Livret : 700 sortent de l’objectif', egal(ecart(m1, await lire(mob)), { cc: 700, livret: 0, poche: -700, total: 0 }), JSON.stringify([m1, await lire(mob)]));
    await allerM('studio');
    const cashM = mob.locator('div:has(> span:text("Source Cash :")) > select');
    v('   Studio : « Source Cash » le propose', propose(await options(cashM)), JSON.stringify(await options(cashM)));
    await allerM('bilan');
    await mob.close();

    v('I. aucune donnée demandée par l’écran et absente (« not defined on instance »)', absentes.size === 0, [...absentes].join(', '));
    v('   aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 2)));
} catch (e) {
    v('exécution sans exception', false, String(e && e.stack || e).slice(0, 500));
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
