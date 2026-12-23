/**
 * v37.108 — LE VOYAGE : UNE LIGNE À SON NOM, UNE CASE À LA SAISIE.
 *
 *   « Quand je déclare une période de voyage, j'ai un truc à cocher dans chaque saisie avec un rappel en haut « tu es en voyage » ;
 *   si je coche, ça part dans la case exceptionnelle du voyage, créée automatiquement quand je dis que je serai en voyage vers
 *   telle destination pour telle période ; si je ne coche pas, le traitement normal reste. »
 *
 *   Décor : vos catégories (celui de la catégorisation), horloge au mardi 13 oct. 2026.
 *     A. la ligne créée · B. le rappel et la case · C. décochée : normal · D. cochée : le voyage, elle reste cochée, l'apprentissage
 *     n'est pas pollué · E. le budget se consomme · F. hors des dates · G. la destination change · H. effacer ; la frise.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');


let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(78)} ${ok ? '' : String(d).slice(0, 600)}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 400)); } };
console.log('\n  LE VOYAGE : UNE LIGNE À SON NOM, UNE CASE À LA SAISIE\n  ' + '─'.repeat(80));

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
    console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

/* ── Le décor : vos catégories ───────────────────────────────────────── */
const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 10, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant',
                                       assurances_tracker: [], voyageDebut: '', voyageFin: '' });
    //  Une catégorie restée au registre, plus portée par aucune ligne
    fx.soldesInitiaux.categories = [{ id: 'cat_cv_alimentation__dmarjane_lait', label: 'Marjane Lait', type: 'charge_variable_detail', parent: 'cat_cv_alimentation', archive: false }];
    fx.comptes = [{ id: 1, label: 'Compte Courant', type: 'courant', solde: 9000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    const L = (nom, montant, periode) => ({ nom, montant, ...(periode ? { periode } : {}) });
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Fx = (label, valeur) => ({ ...neutre, label, valeur, jourPrevu: null });
        d.chargesFixes = { creditImmo: Fx('Crédit Immo + Assur', 5000), creditStudio: Fx('Crédit Studio', 2000), syndic: Fx('Syndic', 300), nounou: Fx('Nounou', 2500),
                           ecole: Fx('École', 1500), femmeMenage: Fx('Femme de ménage', 1200), habitsCharif: Fx('Habits Charif', 300), habitsBebe: Fx('Habits Bébé', 300), jouets: Fx('Jouets', 200) };
        const V = (label, valeur, periode, details) => ({ ...neutre, label, valeur, periode, details });
        d.chargesVariables = {
            alimentation: V('Alimentation (Tqdya)', 0, 'semaine', [L('samak', 75), L('l7m', 75), L('kfta', 150), L('djaj', 40), L('sqata', 150), L('khdra', 200), L('dessert', 100),
                                                                 L('Œufs', 50), L('Marjane ', 400), L('Nuggets', 100), L('lhrri', 1200, 'cycle')]),
            sorties: V('Sorties', 0, 'semaine', [L('cafe Resto Wknd', 400), L('Cafe Charif', 100), L('barber', 60, 'quinzaine')]),
            voiture: V('Voiture', 0, 'semaine', [L('essence picanto', 300), L('diesel skoda', 350), L('Ghsil voiture', 40)]),
            sante: V('Santé', 0, 'semaine', [L('Medicam (reste à charge)', 200, 'cycle'), L('Medecin (reste à charge)', 500, 'cycle'), L('Psy', 500, 'quinzaine'), L('psy charif', 300, 'cycle'), L('complement', 500, 'cycle')]),
            factures: { ...V('Factures', 0, 'mois', [L('elect', 200), L('tel', 99), L('internet', 250), L('eau', 300), L('netflix', 98), L('IA', 500), L('chatgpt', 200)]), categorieId: 'cat_cv_factures' },
        };
        d.epargne = [{ id: 1, nom: 'Alimentation depenses annuels', valeur: 1000, sourceCompte: 'courant', exceptions: [] },
                     { id: 2, nom: 'Épargne courses', valeur: 500, sourceCompte: 'courant', exceptions: [] }];
        d.depensesIrregulieres = []; d.virementsInternes = []; d.consoRealiseeT0 = {};
        //  Deux « Marjane » rangés AUTOMATIQUEMENT par l'ancien moteur dans la catégorie mère,
        //  un « café » dans Sorties, et le « mcdonald s » resté Non catégorisé
        d.transactionsReelles = an !== '2026' ? [] : [
            { id: 501, datetime: '2026-10-10T21:08', date: '2026-10-10', mois: 10, libelle: 'Marjane', montant: 176, categorieId: 'cat_cv_alimentation', compteId: 1, source: 'manuel' },
            { id: 502, datetime: '2026-10-10T21:09', date: '2026-10-10', mois: 10, libelle: 'Marjane', montant: 80, categorieId: 'cat_cv_alimentation', compteId: 1, source: 'manuel' },
            { id: 503, datetime: '2026-10-13T11:03', date: '2026-10-13', mois: 10, libelle: 'mcdonald s', montant: 65, categorieId: 'cat_misc', compteId: 1, source: 'manuel' },
        ];
    }
    return fx;
};
const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fixture()));
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';

const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
await page.clock.setFixedTime(new Date(2026, 9, 13, 12, 0, 0));   // mardi 13 octobre 2026 (cycle : 27 sept. → 26 oct.)
const erreurs = []; page.on('pageerror', e => erreurs.push(String(e)));
page.on('dialog', d => d.accept());
await page.route('**/webhook/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ output: '{"id": null, "confiance": "basse", "raison": "test"}' }) }));
await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
await page.waitForFunction((ST) => { const st = eval(ST); return (st.donneesAnnuelles[2026]?.transactionsReelles || []).some(t => t.id === 501); }, ST, { timeout: 30000 });
await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; await Vue.nextTick(); st.activeTab = 'saisie'; await Vue.nextTick(); }, ST);
const CHAMP = 'input[placeholder="Ex: 200 courses"]';
await page.waitForSelector(CHAMP, { state: 'visible', timeout: 10000 });
const VOY = 'cat_irr_l_voyage_marrakech';
const deps = () => page.evaluate((ST) => JSON.parse(JSON.stringify(eval(ST).donneesAnnuelles[2026].depensesIrregulieres.filter(d => d.voyage || /Voyage/.test(d.nom || '')))), ST);
const tx = (lib) => page.evaluate(({ ST, lib }) => JSON.parse(JSON.stringify(eval(ST).donneesAnnuelles[2026].transactionsReelles.filter(t => t.libelle === lib).pop() || null)), { ST, lib });
const saisir = async (texte) => { await page.fill(CHAMP, texte); await page.waitForFunction(({ ST, texte }) => { const st = eval(ST); return st.saisieRapide === texte && st.saisieForm.montant > 0; }, { ST, texte }, { timeout: 5000 });
    await page.locator(CHAMP).press('Enter'); await page.waitForFunction((ST) => eval(ST).saisieRapide === '', ST, { timeout: 5000 }); };

try {
    await section('A', async () => {
        await page.evaluate((ST) => { const st = eval(ST); st.setVoyage('voyageDebut', '2026-10-11'); st.setVoyage('voyageFin', '2026-10-16'); st.setVoyage('voyageDestination', 'Marrakech'); st.setVoyage('voyageBudget', '3000'); }, ST);
        const d = await deps();
        const cat = await page.evaluate((ST) => (eval(ST).soldesInitiaux.categories || []).find(c => c.id === 'cat_irr_l_voyage_marrakech') || null, ST);
        v('A. voyage déclaré (Marrakech, 11 → 16 oct., budget 3 000) : « Voyage Marrakech » créée dans le Flux, au 11 oct., avec sa catégorie',
          d.length === 1 && d[0].nom === 'Voyage Marrakech' && d[0].mois === 10 && d[0].jourPrevu === 11 && d[0].montant === 3000 && d[0].categorieId === VOY && !!cat, JSON.stringify([d, cat]));
    });
    await section('P', async () => {
        //  v37.119 — « j'ai mis khdra 200 / sem et il calcule 180 cette semaine » : l'absence (11 → 16 oct.) ne retire que ses jours
        const f = await page.evaluate(async (ST) => { const st = eval(ST);
            st.donneesAnnuelles[2026].chargesVariables.alimentation.details.find(x => x.nom === 'khdra').id = 555;
            st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            const fc = st.friseCycle, c = fc.categories.find(x => x.key === 'alimentation'), l = c.lignes.find(x => x.nom === 'khdra');
            return { morceaux: fc.morceaux.map(m => m.debut + '|' + m.jours), prevus: l.cellules.map(x => x.prevu), cle: l.cle }; }, ST);
        const P = Object.fromEntries(f.morceaux.map((m, i) => [m.split('|')[0], f.prevus[i]]));
        v('P. khdra 200 / sem, voyage du 11 au 16 oct. : les semaines sans voyage gardent 200 ; celle du 5 oct. (1 jour absent) ≈ 171, celle du 12 oct. (5 jours absents) ≈ 57',
          P['2026-09-28'] === 200 && P['2026-10-19'] === 200 && Math.abs(P['2026-10-05'] - 171) <= 1 && Math.abs(P['2026-10-12'] - 57) <= 1, JSON.stringify(f));
        //  v37.122 — « où sont les charges variables comme Factures ? je dois pouvoir tout voir »
        const fa = await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026];
            d.transactionsReelles.push({ id: 9701, datetime: '2026-10-12T10:00', date: '2026-10-12', mois: 10, libelle: 'facture inwi', montant: 99, categorieId: 'cat_cv_factures', compteId: 1, source: 'manuel', categorieSource: 'vous' });
            st.calculationTick++; await Vue.nextTick();
            const c = st.friseCycle.categories.find(x => x.key === 'factures');
            const r = c ? { label: c.label, budget: c.budget, engage: c.engage, lignes: c.lignes.map(l => [l.nom, l.enveloppe, l.engage]) } : null;
            d.transactionsReelles = d.transactionsReelles.filter(t => t.id !== 9701); st.calculationTick++; await Vue.nextTick();
            return r; }, ST);
        const noms = fa ? fa.lignes.map(l => l[0]) : [];
        v('  → la frise montre aussi les FACTURES : une ligne par facture (élec, tel, internet, eau, netflix, IA, chatgpt), réglé / prévu ; l\'opération restée dans « Factures » : « Autres factures »',
          !!fa && /Factures/.test(fa.label) && ['elect', 'tel', 'internet', 'eau', 'netflix', 'IA', 'chatgpt'].every(n => noms.includes(n)) && fa.budget === 1647
          && (fa.lignes.find(l => /^Autres factures/.test(l[0])) || [])[2] === 99 && fa.engage === 99, JSON.stringify(fa));
        //  v37.132 — « tout est répertorié et non répertorié à la fois » : l'aperçu de « Autres factures » ne montre QUE ce qui est resté
        //  dans « Factures » (pas l'opération rangée dans IA) ; une facture cochée dans le Réalisé, sans opération, le dit
        const ap = await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026], fv = d.chargesVariables.factures, ia = fv.details.find(x => x.nom === 'IA'), eau = fv.details.find(x => x.nom === 'eau');
            d.transactionsReelles.push({ id: 9702, datetime: '2026-10-12T10:00', date: '2026-10-12', mois: 10, libelle: 'facture inwi', montant: 99, categorieId: 'cat_cv_factures', compteId: 1, source: 'manuel', categorieSource: 'vous' },
                                       { id: 9703, datetime: '2026-10-13T10:00', date: '2026-10-13', mois: 10, libelle: 'Claude', montant: 120, categorieId: ia.categorieId, compteId: 1, source: 'manuel', categorieSource: 'vous' });
            st.toggleItemPaid(eau, st.dueDetailDuCycle ? st.dueDetailDuCycle(eau, fv) : Number(eau.montant));
            st.calculationTick++; await Vue.nextTick();
            const c = st.friseCycle.categories.find(x => x.key === 'factures'), L = (n) => c.lignes.find(l => l.nom === n || (n === 'autres' && /^Autres factures/.test(l.nom)));
            st.ouvrirApercuFrise(c, L('autres'), null); await Vue.nextTick();
            const autres = st.apercuFriseOps.ops.map(o => o.t.libelle);
            st.ouvrirApercuFrise(c, L('IA'), null); await Vue.nextTick();
            const iaOps = st.apercuFriseOps.ops.map(o => o.t.libelle);
            //  v37.133 : cochée dans le Réalisé → une VRAIE opération du journal (modifiable), plus un montant à part
            st.ouvrirApercuFrise(c, L('eau'), null); await Vue.nextTick(); await new Promise(r => setTimeout(r, 50));
            const note = document.querySelector('[data-frise-apercu-realise]')?.textContent.replace(/\s+/g, ' ').trim() || '', engageEau = L('eau').engage;
            const eauOps = st.apercuFriseOps.ops.map(o => [o.t.libelle, o.montant, o.t.source, o.t.categorieId === eau.categorieId]);
            st.fermerApercuFrise(); st.toggleItemPaid(eau, engageEau); st.calculationTick++; await Vue.nextTick();
            const apresDecoche = d.transactionsReelles.filter(t => t.source === 'realise').length;
            //  un ANCIEN montant coché (d'avant la v37.133, sans opération) : l'aperçu le dit, et le bouton en fait une opération
            const mb = st.moisBudgetaire, k = mb.an + '-' + String(mb.mois).padStart(2, '0');
            eau.trackerRealise = { ...(eau.trackerRealise || {}), [k]: { paye: false, montantPaye: 70, dateReelle: d.transactionsReelles.length ? undefined : undefined } };
            st.calculationTick++; await Vue.nextTick();
            const c2 = st.friseCycle.categories.find(x => x.key === 'factures'), eauL = c2.lignes.find(l => l.nom === 'eau');
            st.ouvrirApercuFrise(c2, eauL, null); await Vue.nextTick(); await new Promise(r => setTimeout(r, 50));
            const ancienne = document.querySelector('[data-frise-apercu-realise]')?.textContent.replace(/\s+/g, ' ').trim() || '';
            document.querySelector('[data-frise-apercu-vers-journal]')?.click(); await Vue.nextTick(); await new Promise(r => setTimeout(r, 50));
            const converti = { ops: st.apercuFriseOps.ops.map(o => [o.t.libelle, o.montant, o.t.source]), note: !!document.querySelector('[data-frise-apercu-realise]'),
                               tracker: JSON.stringify((eau.trackerRealise || {})[k] || null), engage: st.friseCycle.categories.find(x => x.key === 'factures').lignes.find(l => l.nom === 'eau').engage };
            st.fermerApercuFrise();
            d.transactionsReelles = d.transactionsReelles.filter(t => t.source !== 'realise'); delete eau.trackerRealise;
            d.transactionsReelles = d.transactionsReelles.filter(t => t.id !== 9702 && t.id !== 9703); st.calculationTick++; await Vue.nextTick();
            return { autres, iaOps, note, engageEau, eauOps, apresDecoche, ancienne, converti, autresEngage: L('autres') ? L('autres').engage : null }; }, ST);
        v('  → v37.132 : l\u2019aperçu « Autres factures » : seulement « facture inwi » (restée dans Factures) — « Claude » est sous IA, pas aux deux endroits ; « eau » cochée dans le Réalisé : « réglés dans le Réalisé, sans opération »',
          JSON.stringify(ap.autres) === '["facture inwi"]' && JSON.stringify(ap.iaOps) === '["Claude"]', JSON.stringify(ap));
        v('  → v37.133 : « eau » cochée dans le Réalisé = une OPÉRATION du journal (« eau », 300 DH, sa catégorie) — modifiable — et plus de montant à part ; décochée : l\u2019opération disparaît',
          ap.engageEau === 300 && JSON.stringify(ap.eauOps) === '[["eau",300,"realise",true]]' && ap.note === '' && ap.apresDecoche === 0, JSON.stringify(ap));
        v('  → un ANCIEN montant coché (70 DH, sans opération) : l\u2019aperçu le dit ; « 📝 En faire une opération du journal » → l\u2019opération « eau » 70 DH, plus rien à part, toujours 70 comptés',
          /70\s?DH réglés dans le Réalisé/.test(ap.ancienne) && JSON.stringify(ap.converti.ops) === '[["eau",70,"realise"]]' && !ap.converti.note && !/montantPaye":70/.test(ap.converti.tracker) && ap.converti.engage === 70, JSON.stringify(ap));
        await page.waitForSelector('[data-cat="factures"] [data-frise-ligne]', { state: 'attached', timeout: 5000 });
        //  v37.143 — ✏️ depuis la frise : une PETITE FENÊTRE (nom, montant, rythme) ; « Tout le budget › » ouvre le Budget Structurel
        await page.click('[data-frise-ligne][data-poste="alimentation::555"] [data-frise-vers-prevu]');
        await page.waitForSelector('[data-prevu-frise]', { state: 'visible', timeout: 5000 });
        const pf0 = await page.evaluate(() => ({ titre: document.querySelector('[data-prevu-frise-titre]').textContent, nom: document.querySelector('[data-prevu-frise-nom]').value, montant: document.querySelector('[data-prevu-frise-montant]').value }));
        await page.fill('[data-prevu-frise-montant]', 'abc'); await page.click('[data-prevu-frise-enregistrer]');
        const pfErr = await page.textContent('[data-prevu-frise-erreur]').catch(() => '');
        await page.fill('[data-prevu-frise-montant]', '275'); await page.click('[data-prevu-frise-rythme="quinzaine"]');
        const pfAp = await page.textContent('[data-prevu-frise-apercu]');
        await page.click('[data-prevu-frise-enregistrer]'); await page.waitForTimeout(250);
        const pf = await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026].chargesVariables.alimentation.details.find(x => String(x.id) === '555');
            return { montant: d.montant, periode: d.periode, ouverte: !!document.querySelector('[data-prevu-frise]'), frise: st.friseOuverte }; }, ST);
        v('  → v37.143 : ✏️ sur « khdra » dans la frise : une petite fenêtre (nom, montant, rythme) ; montant invalide refusé ; 275 / 15 j enregistré sur place, la frise reste ouverte',
          /khdra/.test(pf0.titre) && pf0.nom === 'khdra' && /Montant/.test(pfErr) && /fois/.test(pfAp) && pf.montant === 275 && pf.periode === 'quinzaine' && !pf.ouverte && pf.frise, JSON.stringify([pf0, pfErr, pfAp, pf]));
        await page.click('[data-frise-ligne][data-poste="alimentation::555"] [data-frise-vers-prevu]');
        await page.click('[data-prevu-frise-budget]');
        await page.waitForSelector('[data-cv-detail="alimentation::555"][data-surligne]', { state: 'visible', timeout: 5000 }).catch(() => { });
        const bs = await page.evaluate((ST) => ({ mode: eval(ST).appMode, tab: eval(ST).activeTab, frise: eval(ST).friseOuverte, el: !!document.querySelector('[data-cv-detail="alimentation::555"][data-surligne]'),
            focus: document.activeElement && document.activeElement.closest && !!document.activeElement.closest('[data-cv-detail="alimentation::555"]') }), ST);
        v('  → « Tout le budget › » dans la fenêtre : Budget Structurel, la ligne khdra surlignée, son montant prêt à changer',
          bs.mode === 'previsionnel' && bs.tab === 'parametres' && !bs.frise && bs.el && bs.focus, JSON.stringify(bs));
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; st.activeTab = 'saisie'; await Vue.nextTick(); st.friseOuverte = true; await Vue.nextTick(); }, ST);
        await page.waitForSelector('[data-frise-categorie="__exceptionnel"], [data-frise-categorie][data-cat="__exceptionnel"]', { state: 'attached', timeout: 5000 }).catch(() => { });
        await page.dblclick('[data-cat="__exceptionnel"] [data-frise-ligne] [data-frise-nom]');
        await page.waitForSelector('[data-dep-id][data-surligne]', { state: 'visible', timeout: 5000 }).catch(() => { });
        const ex = await page.evaluate((ST) => { const st = eval(ST), dep = st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.voyage), el = document.querySelector('[data-dep-id][data-surligne]');
            return { mode: st.appMode, tab: st.activeTab, el: el ? el.getAttribute('data-dep-id') : null, id: String(dep.id), ouvert: st.moisOuverts.includes(10) }; }, ST);
        v('  → double-clic sur « Voyage Marrakech » (dépense exceptionnelle) : Calendrier Pluriannuel, son mois déplié, la ligne surlignée',
          ex.mode === 'previsionnel' && ex.tab === 'irregulieres' && ex.el === ex.id && ex.ouvert, JSON.stringify(ex));
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; await Vue.nextTick(); st.activeTab = 'saisie'; await Vue.nextTick(); }, ST);
        await page.waitForSelector(CHAMP, { state: 'visible', timeout: 10000 });
    });
    await section('B', async () => {
        await page.waitForSelector('[data-saisie-voyage-bandeau]', { state: 'visible', timeout: 5000 });
        const b = (await page.textContent('[data-saisie-voyage-bandeau]')).replace(/\s+/g, ' ');
        v('B. à la saisie : « ✈️ Vous êtes en voyage — Marrakech (du 11 oct. au 16 oct.) », la case « Dépense du voyage » (v37.176 : COCHÉE d’office)',
          /✈️ Vous êtes en voyage — Marrakech/.test(b) && /du 11 oct\. au 16 oct\./.test(b) && /Dépense du voyage → « Voyage Marrakech »/.test(b) && (await page.isChecked('[data-saisie-voyage-bandeau] [data-saisie-voyage]')), b);
    });
    await section('C', async () => {
        await page.uncheck('[data-saisie-voyage-bandeau] [data-saisie-voyage]');
        await saisir('45 diesel');
        const t = await tx('diesel');
        v('C. case décochée (pour cette saisie) : « 45 diesel » suit le traitement normal (diesel skoda, par les règles)', t && /diesel_skoda/.test(t.categorieId) && t.categorieSource !== 'voyage', JSON.stringify(t));
        v('  → v37.176 : après l’enregistrement, la case est RECOCHÉE pour la saisie suivante', await page.isChecked('[data-saisie-voyage-bandeau] [data-saisie-voyage]'));
    });
    await section('D', async () => {
        await page.check('[data-saisie-voyage-bandeau] [data-saisie-voyage]');
        await page.fill(CHAMP, '120 diesel');
        await page.waitForFunction((ST) => eval(ST).saisieForm.montant === 120, ST, { timeout: 5000 });
        const puce = (await page.textContent('[data-saisie-cat-voyage]')).trim();
        await page.locator(CHAMP).press('Enter'); await page.waitForFunction((ST) => eval(ST).saisieRapide === '', ST, { timeout: 5000 });
        const t = await tx('diesel');
        v('D. case cochée : la pastille dit « ✈️ Voyage Marrakech » ; enregistrée dans la ligne du voyage (source « voyage »), rien à vérifier',
          /✈️ Voyage Marrakech/.test(puce) && t.montant === 120 && t.categorieId === VOY && t.categorieSource === 'voyage' && !t.aVerifier && t.compteId === 1, JSON.stringify([puce, t]));
        await saisir('60 restaurant');
        const r = await tx('restaurant');
        v('  → la case reste cochée : « 60 restaurant » va aussi au voyage (pas besoin de recocher)', await page.isChecked('[data-saisie-voyage-bandeau] [data-saisie-voyage]') && r.categorieId === VOY, JSON.stringify(r));
        const c = await page.evaluate((ST) => { const x = eval(ST).categoriserLibelle('diesel'); return x.id; }, ST);
        v('  → l’apprentissage n’est pas pollué : « diesel » reste diesel skoda pour les règles (pas « Voyage Marrakech »)', /diesel_skoda/.test(c || ''), c);
    });
    await section('E', async () => {
        const e = await page.evaluate(async (ST) => { const st = eval(ST); st.calculationTick++; await Vue.nextTick(); const dep = st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.voyage);
            return { paye: st.isItemPaid(dep, 3000), regle: st.getPaidAmount(dep, 3000), lignes: st.atterrissageCycle.comptes.flatMap(c => (c.lignes || []).map(l => [l.libelle, Math.round(l.montant)])).filter(([x]) => /Voyage/.test(x)) }; }, ST);
        v('E. le budget du voyage se consomme : 180 DH réglés sur 3 000, le Relevé n’attend plus que 2 820', e.paye === false && e.regle === 180 && e.lignes.some(([x, m]) => /Voyage Marrakech/.test(x) && m === 2820), JSON.stringify(e));
    });
    await section('R', async () => {
        //  v37.114 — le ruban du voyage, en tête de l'appli : visible, sans rien recouvrir, réductible
        const texte = async () => (await page.textContent('[data-ruban-voyage]')).replace(/\s+/g, ' ');
        await page.waitForSelector('[data-ruban-voyage]', { state: 'visible', timeout: 5000 });
        const t1 = await texte();
        v('R. en voyage : le ruban en tête — « ✈️ En voyage — Marrakech · jour 3/6 », 180 / 3 000 DH prévus (6 %), reste 2 820, dans le rythme (1 500 prévus à ce jour), aujourd’hui 180',
          /✈️ Tu es en voyage — Marrakech · jour 3\/6/.test(t1) && /180 \/ 3\s000 DH prévus \(6 %\)/.test(t1) && /reste 2\s820 DH/.test(t1) && /dans le rythme \(1\s500 prévus à ce jour\)/.test(t1) && /aujourd’hui 180 DH/.test(t1)
          && await page.getAttribute('[data-ruban-voyage]', 'data-etat') === 'ok', t1);
        const place = await page.evaluate(() => { const r = document.querySelector('[data-ruban-voyage]'), b = r.getBoundingClientRect(), tete = r.parentElement;
            const sous = r.nextElementSibling ? r.nextElementSibling.getBoundingClientRect() : null;
            return { h: Math.round(b.height), dansTete: tete.classList.contains('sticky'), recouvre: sous ? sous.top < b.bottom - 1 : true, haut: Math.round(b.top) }; });
        v('  → fin (≤ 40 px), dans l’en-tête collant, rien en dessous n’est recouvert (il pousse, il ne masque pas)', place.h > 0 && place.h <= 40 && place.dansTete && !place.recouvre, JSON.stringify(place));
        await page.click('[data-ruban-voyage-reduire]');
        await page.waitForSelector('[data-ruban-voyage-mini]', { state: 'visible', timeout: 3000 });
        const mini = (await page.textContent('[data-ruban-voyage-mini]')).replace(/\s+/g, ' ').trim();
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; st.activeTab = 'dashboard'; await Vue.nextTick(); }, ST);
        await page.waitForSelector('[data-ruban-voyage]', { state: 'visible', timeout: 5000 });
        const miniAilleurs = !!(await page.$('[data-ruban-voyage-mini]')) && !(await page.$('[data-ruban-voyage-titre]'));
        v('  → ▴ le réduit en pastille « ✈️ 6 % ▾ » ; retenu ailleurs dans l’appli (Prévisionnel)', mini === '✈️ 6 % ▾' && miniAilleurs, JSON.stringify([mini, miniAilleurs]));
        await page.click('[data-ruban-voyage-mini]');
        await page.waitForSelector('[data-ruban-voyage-titre]', { state: 'visible', timeout: 3000 });
        //  dépassé : rouge, « dépassé de … »
        await page.evaluate(async (ST) => { const st = eval(ST); st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.voyage).montant = 150; st.calculationTick++; await Vue.nextTick(); }, ST);
        const t2 = await texte(), e2 = await page.getAttribute('[data-ruban-voyage]', 'data-etat');
        await page.evaluate(async (ST) => { const st = eval(ST); st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.voyage).montant = 300; st.calculationTick++; await Vue.nextTick(); }, ST);
        const t3 = await texte(), e3 = await page.getAttribute('[data-ruban-voyage]', 'data-etat');
        await page.evaluate(async (ST) => { const st = eval(ST); st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.voyage).montant = 3000; st.calculationTick++; await Vue.nextTick(); }, ST);
        v('  → budget de 150 : « dépassé de 30 DH » (rouge) ; budget de 300 : au-dessus du rythme (150 prévus à ce jour, orange)',
          e2 === 'depasse' && /dépassé de 30 DH/.test(t2) && e3 === 'avance' && /au-dessus du rythme \(150 prévus à ce jour\)/.test(t3), JSON.stringify([e2, t2, e3, t3]));
        //  v37.220 : un clic sur le titre ouvre l'écran du voyage, par-dessus la page où l'on est (on ne la perd pas)
        await page.click('[data-ruban-voyage-titre]');
        await page.waitForSelector('[data-voyage-fenetre] [data-voyage]', { state: 'visible', timeout: 5000 });
        const ou = await page.evaluate((ST) => [eval(ST).appMode, eval(ST).activeTab, document.querySelector('[data-voyage-titre]').textContent.trim()], ST);
        await page.click('[data-voyage-ok]');
        const ferme = !(await page.$('[data-voyage-fenetre]'));
        v('  → un clic sur « ✈️ En voyage » ouvre l’écran du voyage sans quitter la page ; « Terminé » le referme', ou[0] === 'previsionnel' && ou[1] === 'dashboard' && /^Voyage à /.test(ou[2]) && ferme, JSON.stringify([ou, ferme]));
        await page.evaluate(async (ST) => { eval(ST).appMode = 'reel'; await Vue.nextTick(); }, ST);
        await page.evaluate(async (ST) => { const st = eval(ST); st.activeTab = 'saisie'; await Vue.nextTick(); }, ST);
        await page.waitForSelector(CHAMP, { state: 'visible', timeout: 10000 });
    });
    await section('F', async () => {
        await page.evaluate(async (ST) => { const st = eval(ST); st.saisieForm.datetime = '2026-10-20T10:00'; st.saisieForm.dateFixee = true; await Vue.nextTick(); }, ST);
        const bandeau = !!(await page.$('[data-saisie-voyage-bandeau]'));
        await page.fill(CHAMP, '30 diesel'); await page.waitForFunction((ST) => eval(ST).saisieForm.montant === 30, ST, { timeout: 5000 });
        await page.evaluate((ST) => { const st = eval(ST); st.saisieForm.datetime = '2026-10-20T10:00'; st.saisieForm.dateFixee = true; }, ST);
        await page.locator(CHAMP).press('Enter'); await page.waitForFunction((ST) => eval(ST).saisieRapide === '', ST, { timeout: 5000 });
        const t = await tx('diesel');
        v('F. une saisie datée après le voyage (20 oct.) : pas de rappel, traitement normal même si la case était cochée', !bandeau && t.montant === 30 && /diesel_skoda/.test(t.categorieId), JSON.stringify([bandeau, t]));
    });
    await section('G', async () => {
        await page.evaluate((ST) => eval(ST).setVoyage('voyageDestination', 'Agadir'), ST);
        const d = await deps(), r = await tx('restaurant');
        v('G. destination changée en Agadir : la ligne devient « Voyage Agadir », les dépenses du voyage la suivent', d.length === 1 && d[0].nom === 'Voyage Agadir' && d[0].categorieId === 'cat_irr_l_voyage_agadir' && r.categorieId === 'cat_irr_l_voyage_agadir', JSON.stringify([d, r]));
    });
    await section('I', async () => {
        //  v37.112 — « le CFO remplit la saisie (Voyage Marrakech) mais met le compte courant » : la ligne du voyage est payée
        //  par un autre compte ; une saisie que les règles ne connaissent pas part sur le compte par défaut, puis l'IA la range
        const AG = 'cat_irr_l_voyage_agadir';
        await page.evaluate(({ ST }) => { const st = eval(ST); st.comptes.push({ id: 2, label: 'Compte Voyage', type: 'epargne', solde: 5000, icone: '✈️' }); st.activeTab = 'pilotage'; }, { ST });
        //  le compte du voyage se choisit là où on le déclare (Pilotage) : « payé par »
        await page.click('[data-ouvrir-voyage]');
        await page.waitForSelector('[data-voyage-compte]', { state: 'visible', timeout: 5000 });
        const fondVoyage = await page.getAttribute('[data-voyage]', 'class');
        v('  → l’écran du voyage a un fond OPAQUE et clair (dates, destination, payé par lisibles)',
          /\bbg-slate-50\b/.test(fondVoyage) && !/bg-slate-50\//.test(fondVoyage), fondVoyage);
        const avantCompte = await page.$eval('[data-voyage-compte]', e => e.value);
        await page.selectOption('[data-voyage-compte]', 'cpt_2');
        const ligneCompte = await page.evaluate(({ ST, AG }) => { const st = eval(ST); return [st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.categorieId === AG).sourceCompte, st.soldesInitiaux.voyageCompte]; }, { ST, AG });
        const dejaSaisies = await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].transactionsReelles.filter(t => t.categorieSource === 'voyage').map(t => String(t.compteId)), ST);
        v('I. « payé par » à côté de la destination : courant d’office ; « Compte Voyage » choisi → la ligne du voyage le prend, retenu pour le prochain voyage ; les saisies déjà faites (case cochée) le rejoignent',
          avantCompte === 'courant' && ligneCompte[0] === 'cpt_2' && ligneCompte[1] === 'cpt_2' && dejaSaisies.length >= 2 && dejaSaisies.every(c => c === '2'), JSON.stringify([avantCompte, ligneCompte, dejaSaisies]));
        //  v37.118 — un lien visible vers la ligne du voyage dans le Flux
        await page.click('[data-voyage-voir-flux]');
        await page.waitForSelector('[data-dep-id][data-surligne]', { state: 'visible', timeout: 5000 }).catch(() => { });
        const flux = await page.evaluate(({ ST, AG }) => { const st = eval(ST), dep = st.donneesAnnuelles[2026].depensesIrregulieres.find(d => d.categorieId === AG), el = document.querySelector('[data-dep-id][data-surligne]');
            return { mode: st.appMode, tab: st.activeTab, surligne: el ? el.getAttribute('data-dep-id') : null, id: String(dep.id), nom: el ? /Voyage Agadir/.test(el.innerHTML) || !!el.querySelector('input') : false }; }, { ST, AG });
        const mobile = await page.evaluate(async ({ ST }) => { const st = eval(ST); st.isMobile = true; const ok = await st.allerLigneVoyageFlux(); const r = { ok, tab: st.activeMobileTab, el: !!document.querySelector('[data-dep-id][data-surligne]') }; st.isMobile = false; return r; }, { ST });
        v('  → « ⚡ Voir dans le Flux → » ouvre le Flux (Prévisionnel) sur la ligne du voyage, surlignée ; sur téléphone aussi (onglet Flux)',
          flux.mode === 'previsionnel' && flux.tab === 'irregulieres' && flux.surligne === flux.id && mobile.ok && mobile.tab === 'flux' && mobile.el, JSON.stringify([flux, mobile]));
        await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'reel'; st.activeTab = 'pilotage'; await Vue.nextTick(); st.ouvrirVoyage(); }, ST);
        await page.waitForSelector('[data-voyage-compte]', { state: 'visible', timeout: 5000 });
        //  la liaison RESTE : le voyage modifié ensuite (budget), puis l'appli rechargée depuis ce qu'elle enregistre
        await page.evaluate((ST) => eval(ST).setVoyage('voyageBudget', '3000'), ST);
        const apresModif = await page.evaluate(({ ST, AG }) => eval(ST).donneesAnnuelles[2026].depensesIrregulieres.find(d => d.categorieId === AG).sourceCompte, { ST, AG });
        await page.evaluate((ST) => { const st = eval(ST); st.executerImportFusion(JSON.parse(JSON.stringify(st.getExportData()))); }, ST);
        await page.waitForFunction((ST) => eval(ST).voyageCompteCle === 'cpt_2', ST, { timeout: 5000 }).catch(() => { });
        const apresRecharge = await page.evaluate((ST) => [eval(ST).voyageCompteCle, eval(ST).soldesInitiaux.voyageCompte, document.querySelector('[data-voyage-compte]') && document.querySelector('[data-voyage-compte]').value], ST);
        v('  → la liaison reste : budget du voyage modifié ensuite, puis appli rechargée depuis ce qu’elle enregistre — toujours « Compte Voyage »',
          apresModif === 'cpt_2' && apresRecharge[0] === 'cpt_2' && apresRecharge[1] === 'cpt_2' && apresRecharge[2] === 'cpt_2', JSON.stringify([apresModif, apresRecharge]));
        await page.evaluate(async (ST) => { const st = eval(ST); st.voyageOuvert = false; st.activeTab = 'saisie'; await Vue.nextTick(); st.saisieForm.datetime = ''; st.saisieForm.dateFixee = false; st.saisieVoyageCoche = false; }, ST);
        await page.waitForSelector(CHAMP, { state: 'visible', timeout: 10000 });
        await page.evaluate((ST) => { eval(ST).saisieVoyageCoche = true; }, ST);
        await page.waitForFunction((ST) => String(eval(ST).saisieForm.compteId) === '2', ST, { timeout: 5000 }).catch(() => {});
        const coche = await page.evaluate((ST) => String(eval(ST).saisieForm.compteId), ST);
        await page.evaluate((ST) => { eval(ST).saisieVoyageCoche = false; }, ST);
        await page.waitForFunction((ST) => String(eval(ST).saisieForm.compteId) !== '2', ST, { timeout: 5000 }).catch(() => {});
        const decoche = await page.evaluate((ST) => String(eval(ST).saisieForm.compteId), ST);
        v('  → la case « ✈️ Dépense du voyage » cochée : le compte affiché devient celui de la ligne (Compte Voyage) ; décochée : il revient',
          coche === '2' && decoche === '1', JSON.stringify([coche, decoche]));
        //  v37.113 — case cochée PUIS un libellé connu (« diesel », payé d'habitude par le courant) : le compte affiché reste celui du voyage
        await page.evaluate((ST) => { eval(ST).saisieVoyageCoche = true; }, ST);
        await page.fill(CHAMP, '70 diesel');
        await page.waitForFunction((ST) => eval(ST).saisieForm.montant === 70, ST, { timeout: 5000 });
        const affiche = await page.evaluate((ST) => [String(eval(ST).saisieForm.compteId), eval(ST).saisieCompteCat], ST);
        await page.locator(CHAMP).press('Enter'); await page.waitForFunction((ST) => eval(ST).saisieRapide === '', ST, { timeout: 5000 });
        const d70 = await tx('diesel');
        await page.evaluate((ST) => { eval(ST).saisieVoyageCoche = false; }, ST);
        await page.fill(CHAMP, '35 diesel');
        await page.waitForFunction((ST) => eval(ST).saisieForm.montant === 35, ST, { timeout: 5000 });
        const afficheSans = await page.evaluate((ST) => String(eval(ST).saisieForm.compteId), ST);
        await page.fill(CHAMP, '');
        v('  → case cochée puis « 70 diesel » (payé d’habitude par le courant) : le formulaire montre le Compte Voyage, enregistré dessus ; case décochée : « diesel » reprend le courant',
          affiche[0] === '2' && /Voyage Agadir/.test(affiche[1] || '') && d70.montant === 70 && String(d70.compteId) === '2' && d70.categorieSource === 'voyage' && afficheSans === '1', JSON.stringify([affiche, d70, afficheSans]));
        await page.evaluate(({ ST, id }) => { const st = eval(ST); st.donneesAnnuelles[2026].transactionsReelles = st.donneesAnnuelles[2026].transactionsReelles.filter(t => t.id !== id); st.calculationTick++; }, { ST, id: d70.id });
        //  l'IA (le CFO) range « zqrv tbkl » dans le voyage : le compte suit
        await page.unroute('**/webhook/**');
        await page.route('**/webhook/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ output: JSON.stringify({ id: AG, confiance: 'haute', raison: 'hébergement pendant le voyage' }) }) }));
        await page.evaluate((ST) => { eval(ST).saisieVoyageCoche = false; }, ST);
        await saisir('250 zqrv tbkl');
        await page.waitForFunction((ST) => { const t = eval(ST).donneesAnnuelles[2026].transactionsReelles.filter(x => x.libelle === 'zqrv tbkl').pop(); return t && t.categorieSource === 'ia'; }, ST, { timeout: 10000 });
        const riad = await tx('zqrv tbkl');
        v('  → saisie inconnue, rangée ensuite par l’IA du CFO dans « Voyage Agadir » : le compte passe du courant au Compte Voyage',
          riad.categorieId === AG && riad.categorieSource === 'ia' && String(riad.compteId) === '2' && riad.compteAuto === '2', JSON.stringify(riad));
        //  un compte choisi à la main n'est jamais déplacé
        //  v37.176 : la case est recochée après chaque saisie — décochée ici pour CETTE saisie (l'IA la range)
        await page.evaluate((ST) => { const st = eval(ST); st.saisieVoyageCoche = false; st.saisieForm.compteId = 1; st.compteSaisieModifie(); }, ST);
        await saisir('90 wxmj pqzd');
        await page.waitForFunction((ST) => { const t = eval(ST).donneesAnnuelles[2026].transactionsReelles.filter(x => x.libelle === 'wxmj pqzd').pop(); return t && t.categorieSource === 'ia'; }, ST, { timeout: 10000 });
        const souk = await tx('wxmj pqzd');
        v('  → compte choisi à la main (courant), puis rangé par l’IA dans le voyage : il reste sur le courant', souk.categorieId === AG && String(souk.compteId) === '1' && souk.compteAuto === false, JSON.stringify(souk));
        //  les saisies d'avant la correction : réalignées au chargement (sauf la main et la banque)
        const r = await page.evaluate(({ ST, AG }) => { const st = eval(ST), T = st.donneesAnnuelles[2026].transactionsReelles;
            const base = { datetime: '2026-10-12T20:00', date: '2026-10-12', mois: 10, montant: 100, categorieId: AG };
            T.push({ ...base, id: 901, libelle: 'ancien ia', compteId: 1, source: 'manuel', categorieSource: 'ia' },
                   { ...base, id: 902, libelle: 'ancien voyage', compteId: 1, source: 'manuel', categorieSource: 'voyage' },
                   { ...base, id: 903, libelle: 'ancien vous', compteId: 1, source: 'manuel', categorieSource: 'vous' },
                   { ...base, id: 904, libelle: 'ancien banque', compteId: 1, source: 'banque', categorieSource: 'ia' },
                   { ...base, id: 905, libelle: 'ancien journal', compteId: 1, source: 'manuel', categorieSource: 'ia', compteAuto: false },
                   //  v37.115 : posée sur le courant par l'appli, puis passée par le CFO sur le compte 7 (Dépenses annuelles) : on n'y touche plus
                   { ...base, id: 906, libelle: 'changé par le CFO', compteId: 7, source: 'manuel', categorieSource: 'voyage', compteAuto: '1' },
                   //  la 37.112 avait écrit « true » : déplacée ensuite par le CFO (pas sur le compte par défaut) → intouchable aussi
                   { ...base, id: 907, libelle: 'ancien true CFO', compteId: 7, source: 'manuel', categorieSource: 'ia', compteAuto: true },
                   { ...base, id: 908, libelle: 'auto resté', compteId: 1, source: 'manuel', categorieSource: 'ia', compteAuto: '1' });
            const n = st.realignerComptesSaisies(), n2 = st.realignerComptesSaisies();
            return { n, n2, c: Object.fromEntries(T.filter(t => t.id >= 901).map(t => [t.libelle, t.compteId])) }; }, { ST, AG });
        v('  → réparation au chargement : les anciennes saisies rangées par l’IA ou par la case voyage passent au Compte Voyage (« diesel » et « restaurant » de D y sont déjà)  ; ni la main, ni la banque, ni un compte corrigé au journal, ni un compte changé ensuite par le CFO (v37.115) ; une 2ᵉ fois : rien',
          r.n === 3 && r.n2 === 0 && r.c['auto resté'] === 2 && r.c['changé par le CFO'] === 7 && r.c['ancien true CFO'] === 7 && r.c['restaurant'] === 2 && r.c['wxmj pqzd'] === 1 && r.c['diesel'] === 1 && r.c['ancien ia'] === 2 && r.c['ancien voyage'] === 2 && r.c['ancien vous'] === 1 && r.c['ancien banque'] === 1 && r.c['ancien journal'] === 1, JSON.stringify(r));
        await page.evaluate((ST) => { const st = eval(ST); st.donneesAnnuelles[2026].transactionsReelles = st.donneesAnnuelles[2026].transactionsReelles.filter(t => !(t.id >= 901 && t.id <= 908) && !['zqrv tbkl', 'wxmj pqzd'].includes(t.libelle)); }, ST);
        await page.unroute('**/webhook/**');
        await page.route('**/webhook/**', r2 => r2.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ output: '{"id": null, "confiance": "basse", "raison": "test"}' }) }));
    });
    await section('H', async () => {
        await page.evaluate((ST) => eval(ST).effacerVoyage(), ST);
        let d = await deps();
        const bandeau = !!(await page.$('[data-saisie-voyage-bandeau]'));
        v('H. voyage effacé : la ligne reste (on y a dépensé), le rappel disparaît — et le ruban aussi', d.length === 1 && d[0].nom === 'Voyage Agadir' && !bandeau && !(await page.$('[data-ruban-voyage]')), JSON.stringify([d, bandeau]));
        await page.evaluate((ST) => { const st = eval(ST); st.setVoyage('voyageDebut', '2026-10-20'); st.setVoyage('voyageFin', '2026-10-24'); st.setVoyage('voyageDestination', 'Rome'); st.calculationTick++; st.friseOuverte = true; }, ST);
        const f = await page.evaluate(async (ST) => { await Vue.nextTick(); const fc = eval(ST).friseCycle; const b = fc.categories.find(c => c.key === '__exceptionnel'); return b ? b.lignes.map(l => [l.nom, l.engage, l.enveloppe]) : null; }, ST);
        v('  → un voyage à Rome sans budget : sa ligne est dans la frise (0 / 0), à côté de celle d’Agadir', !!f && f.some(([n]) => n === 'Voyage Rome') && f.some(([n, e]) => n === 'Voyage Agadir' && e === 180), JSON.stringify(f));
        await page.evaluate((ST) => { const st = eval(ST); st.friseOuverte = false; st.effacerVoyage(); }, ST);
        d = await deps();
        v('  → effacé sans y avoir rien dépensé : « Voyage Rome » disparaît du Flux', !d.some(x => x.nom === 'Voyage Rome') && d.some(x => x.nom === 'Voyage Agadir'), JSON.stringify(d.map(x => x.nom)));
        //  v37.116 — un premier voyage (aucun compte retenu) : le compte de vos dépenses exceptionnelles est proposé d'office
        const fes = await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026];
            st.soldesInitiaux.voyageCompte = '';
            d.depensesIrregulieres.push({ id: 7701, nom: 'Assurance auto', mois: 12, annee: 2026, montant: 4000, sourceCompte: 'cpt_2' }, { id: 7702, nom: 'Vignette', mois: 1, annee: 2026, montant: 700, sourceCompte: 'cpt_2' },
                                        { id: 7703, nom: 'Cadeau', mois: 5, annee: 2026, montant: 300, sourceCompte: 'courant' });
            st.setVoyage('voyageDebut', '2026-12-20'); st.setVoyage('voyageFin', '2026-12-22'); st.setVoyage('voyageDestination', 'Fès');
            const dep = d.depensesIrregulieres.find(x => x.nom === 'Voyage Fès'); return [dep && dep.sourceCompte, st.voyageCompteCle]; }, ST);
        await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026]; st.effacerVoyage(); d.depensesIrregulieres = d.depensesIrregulieres.filter(x => ![7701, 7702, 7703].includes(x.id)); }, ST);
        v('  → premier voyage sans compte retenu : « payé par » propose d’office le compte de vos dépenses exceptionnelles (Compte Voyage), pas le courant',
          fes[0] === 'cpt_2' && fes[1] === 'cpt_2', JSON.stringify(fes));
        //  v37.176 — « IL FAUT TRIER PAR DATE LE FLUX » : par mois puis par jour (sans jour : en fin de mois), au téléphone comme sur ordinateur
        const tri = await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026];
            d.depensesIrregulieres.push({ id: 8801, nom: 'Z déc', mois: 12, jourPrevu: 5, montant: 10 }, { id: 8802, nom: 'Z nov 20', mois: 11, jourPrevu: 20, montant: 10 },
                                        { id: 8803, nom: 'Z nov sans jour', mois: 11, montant: 10 }, { id: 8804, nom: 'Z nov 3', mois: 11, jourPrevu: 3, montant: 10 });
            const r = { tout: st.fluxTrie(2026).map(x => x.nom).filter(n => /^Z /.test(n)), nov: st.getDepensesMois(11, 2026).map(x => x.nom).filter(n => /^Z /.test(n)) };
            d.depensesIrregulieres = d.depensesIrregulieres.filter(x => ![8801, 8802, 8803, 8804].includes(x.id)); return r; }, ST);
        v('V1. v37.176 le Flux trié par date : novembre (le 3, le 20, sans jour) puis décembre ; dans le mois, par jour',
          JSON.stringify(tri.tout) === JSON.stringify(['Z nov 3', 'Z nov 20', 'Z nov sans jour', 'Z déc']) && JSON.stringify(tri.nov) === JSON.stringify(['Z nov 3', 'Z nov 20', 'Z nov sans jour']), JSON.stringify(tri));
        //  v37.176 — le bandeau ne compte que CE voyage (une dépense d'un voyage précédent sur la même ligne n'y est plus) ; la frise montre le voyage
        const vy = await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026];
            st.setVoyage('voyageDebut', '2026-10-12'); st.setVoyage('voyageFin', '2026-10-14'); st.setVoyage('voyageDestination', 'Tanger'); st.setVoyage('voyageBudget', '500');
            const dep = d.depensesIrregulieres.find(x => x.nom === 'Voyage Tanger'), cat = dep.categorieId;
            d.transactionsReelles.push({ id: 8811, datetime: '2026-08-01T10:00', date: '2026-08-01', mois: 8, libelle: 'voyage d’août', montant: 999, categorieId: cat, compteId: 1, source: 'manuel' },
                                       { id: 8812, datetime: '2026-10-05T10:00', date: '2026-10-05', mois: 10, libelle: 'billet', montant: 100, categorieId: cat, compteId: 1, source: 'manuel' },
                                       { id: 8813, datetime: '2026-10-13T10:00', date: '2026-10-13', mois: 10, libelle: 'taxi', montant: 50, categorieId: cat, compteId: 1, source: 'manuel' });
            st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            const r = st.rubanVoyage, fc = st.friseCycle;
            const out = { depense: r && r.depense, avant: r && r.avant, fv: fc.voyage && fc.voyage.jours, morceauxV: fc.morceaux.filter(m => m.voyage > 0).length,
                          catsV: fc.categories.filter(c => c.voyage === 3).map(c => c.label), casesV: fc.categories.flatMap(c => c.lignes.flatMap(l => (l.cellules || []).filter(x => x.voyage > 0))).length,
                          etat: st.etatVoyage && st.etatVoyage.statut, coche: st.saisieVoyageCoche };
            await Vue.nextTick(); out.dom = !!document.querySelector('[data-frise-voyage]') && !!document.querySelector('[data-frise-bande-voyage]');
            st.friseOuverte = false; return out; }, ST);
        v('V2. le bandeau compte CE voyage : 150 DH (taxi + billet 7 j avant), « dont 100 avant le départ » ; le voyage d’août sur la même ligne (999) n’y est plus',
          vy.depense === 150 && vy.avant === 100, JSON.stringify(vy));
        v('  → la frise : « ✈️ Voyage à Tanger » en tête (3 j), sa bande sur l’axe, ✈️ sur les cases des catégories suspendues (« ✈️ suspendu 3 j »)',
          vy.fv === 3 && vy.morceauxV >= 1 && vy.catsV.length >= 1 && vy.casesV >= 1 && vy.dom, JSON.stringify(vy));
        v('  → en cours, et la case « Dépense du voyage » cochée d’office', vy.etat === 'encours' && vy.coche === true, JSON.stringify(vy));
        //  v37.176 — la ligne déplacée dans le Flux déplace le voyage (même durée) ; un voyage proche s'annonce en haut ; l'état en toutes lettres
        const mv = await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026], dep = d.depensesIrregulieres.find(x => x.nom === 'Voyage Tanger');
            dep.jourPrevu = 20; await Vue.nextTick(); await Vue.nextTick();
            return { du: st.soldesInitiaux.voyageDebut, au: st.soldesInitiaux.voyageFin, etat: st.etatVoyage, r: st.rubanVoyage, coche: st.saisieVoyageCoche }; }, ST);
        v('V3. la ligne « Voyage Tanger » déplacée au 20 dans le Flux : le voyage devient 20 → 22 oct. (même durée)', mv.du === '2026-10-20' && mv.au === '2026-10-22', JSON.stringify(mv));
        v('  → la carte le dit en clair : « Du mardi 20 octobre au jeudi 22 octobre 2026 (3 j) — départ dans 7 j »',
          mv.etat && mv.etat.statut === 'avenir' && /Du mardi 20 octobre au jeudi 22 octobre 2026 \(3 j\) — départ dans 7 j/.test(mv.etat.texte), JSON.stringify(mv.etat));
        await page.waitForSelector('[data-ruban-voyage-avenir]', { state: 'attached', timeout: 5000 }).catch(() => {});
        const rav = await page.evaluate(() => { const e = document.querySelector('[data-ruban-voyage-avenir]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; });
        v('  → le bandeau en haut l’annonce : « 🧳 Voyage à Tanger dans 7 j · du 20 oct. au 22 oct. · budget 500 DH » ; hors du voyage, la case n’est plus cochée',
          mv.r && mv.r.avenir && mv.r.dans === 7 && /🧳 Voyage à Tanger dans 7 j/.test(rav) && /du 20 oct\. au 22 oct\./.test(rav) && /budget 500 DH/.test(rav) && mv.coche === false, JSON.stringify([mv.r, rav]));
        await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026]; d.transactionsReelles = d.transactionsReelles.filter(t => ![8811, 8812, 8813].includes(t.id)); st.effacerVoyage();
            d.depensesIrregulieres = d.depensesIrregulieres.filter(x => x.nom !== 'Voyage Tanger'); st.calculationTick++; }, ST);
        v('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
    });
    await section('V', async () => {
        //  v37.117 — « toujours aucun budget prévu, et on ne voit pas le budget lié » : votre ligne « Voyage … » (créée à la main,
        //  1 500 DH) et celle créée à la déclaration coexistaient ; le ruban lisait la 2ᵉ, à 0
        const lignes = (nom) => page.evaluate(({ ST, nom }) => Object.values(eval(ST).donneesAnnuelles).flatMap(d => (d.depensesIrregulieres || []).filter(x => x.nom === nom)).map(x => JSON.parse(JSON.stringify(x))), { ST, nom });
        await page.evaluate((ST) => { const st = eval(ST); st.effacerVoyage(); st.soldesInitiaux.voyageCompte = '';
            st.donneesAnnuelles[2026].depensesIrregulieres.push({ id: 8801, nom: 'Voyage Tanger', mois: 12, annee: 2026, jourPrevu: 3, montant: 1500, paye: false, montantPaye: 0, sourceCompte: 'cpt_2' });
            st.setVoyage('voyageDebut', '2026-12-05'); st.setVoyage('voyageFin', '2026-12-08'); st.setVoyage('voyageDestination', 'Tanger'); }, ST);
        const t1 = await lignes('Voyage Tanger'), b1 = await page.evaluate((ST) => [eval(ST).voyageBudgetLigne, eval(ST).soldesInitiaux.voyageDepId], ST);
        v('V. une ligne « Voyage Tanger » (1 500 DH) existe déjà : la déclaration la REPREND — pas de doublon, son budget et son compte gardés, au départ du voyage',
          t1.length === 1 && t1[0].id === 8801 && t1[0].montant === 1500 && t1[0].sourceCompte === 'cpt_2' && t1[0].jourPrevu === 5 && t1[0].voyage === true && b1[0] === '1500' && b1[1] === 8801, JSON.stringify([t1, b1]));
        await page.evaluate((ST) => eval(ST).setVoyage('voyageFin', '2026-12-09'), ST);
        const t2 = await lignes('Voyage Tanger');
        await page.evaluate((ST) => eval(ST).setVoyage('voyageBudget', '1800'), ST);
        const t3 = await lignes('Voyage Tanger');
        v('  → changer les dates ne remet plus le budget à 0 ; la case « budget » règle le montant de la ligne (1 800)', t2[0].montant === 1500 && t3[0].montant === 1800, JSON.stringify([t2[0].montant, t3[0].montant]));
        //  votre cas : les DEUX lignes déjà là (version d'avant) — fusionnées au chargement
        const r = await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026];
            st.effacerVoyage();
            d.depensesIrregulieres = d.depensesIrregulieres.filter(x => x.nom !== 'Voyage Tanger');
            d.depensesIrregulieres.push({ id: 8811, nom: 'Voyage Fès', mois: 11, annee: 2026, jourPrevu: 4, montant: 1500, paye: false, montantPaye: 0, sourceCompte: 'courant' },
                                        { id: 8812, nom: 'Voyage Fès', mois: 11, annee: 2026, jourPrevu: 6, montant: 0, paye: false, montantPaye: 0, sourceCompte: 'cpt_2', voyage: true });
            Object.assign(st.soldesInitiaux, { voyageDebut: '2026-11-06', voyageFin: '2026-11-08', voyageDestination: 'Fès', voyageBudget: '', voyageDepId: 8812, voyageCompte: 'cpt_2' });
            st.executerImportFusion(JSON.parse(JSON.stringify(st.getExportData())));
            await new Promise(res => setTimeout(res, 400));
            const f = Object.values(st.donneesAnnuelles).flatMap(x => (x.depensesIrregulieres || []).filter(y => y.nom === 'Voyage Fès'));
            return { f: JSON.parse(JSON.stringify(f)), dep: st.soldesInitiaux.voyageDepId, budget: st.voyageBudgetLigne, statut: st.serverSyncStatus }; }, ST);
        v('  → les deux lignes déjà là (la vôtre à 1 500 DH, celle de la déclaration à 0) : fusionnées au chargement — la vôtre reste, sur le compte « payé par », budget 1 500 visible, enregistré',
          r.f.length === 1 && r.f[0].id === 8811 && r.f[0].montant === 1500 && r.f[0].sourceCompte === 'cpt_2' && r.dep === 8811 && r.budget === '1500' && r.statut === 'modified', JSON.stringify(r));
        await page.evaluate((ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026]; st.effacerVoyage(); d.depensesIrregulieres = d.depensesIrregulieres.filter(x => x.nom !== 'Voyage Fès'); }, ST);
        v('  → aucune erreur JavaScript (V)', erreurs.length === 0, erreurs[0] || '');
    });
    await section('Z', async () => {
        //  v37.183 — « ✈️ 0 / 333 pendant le voyage » ; v37.184 — « il y a des charges improratables » : une ligne à jour habituel (samedi)
        //  reste DUE dès qu'on est là un jour de la semaine, ne SAUTE que pour une semaine entière en voyage ; une ligne au prorata perd ses jours ; puis le ZOOM sur une semaine (◀ ▶, jours, ✈️), d'office au téléphone
        const r = await page.evaluate(async (ST) => { const st = eval(ST), cv = st.donneesAnnuelles[2026].chargesVariables.alimentation;
            cv.suspendreAbsence = true; const kh = cv.details.find(x => x.nom === 'kfta'); kh.jour = 5; kh.id = kh.id || 777; cv.details.find(x => x.nom === 'sqata').jour = 'p';
            st.setVoyage('voyageDebut', '2026-10-14'); st.setVoyage('voyageFin', '2026-10-17'); st.setVoyage('voyageDestination', 'Fès');
            st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
            const fc = st.friseCycle, l = fc.categories.find(c => c.key === 'alimentation').lignes.find(x => x.nom === 'kfta');
            const sq = fc.categories.find(c => c.key === 'alimentation').lignes.find(x => x.nom === 'sqata');
            return { cle: l.cle, labels: fc.morceaux.map(m => m.label), cases: l.cellules.map(x => [x.prevu, x.voyage]), sqata: sq.cellules.map(x => x.prevu),
                     eco: Math.round(st.economieCategorieAbsence(cv)) }; }, ST);
        const iV = r.cases.findIndex(([, vj]) => vj > 0), hors = r.cases.filter(([p, vj], i) => i !== iV && p > 0).map(([p]) => p);
        v('Z. kfta 150 / sem le samedi, voyage mer. 14 → sam. 17 oct. : là lun., mar. et dim. — DÛ, 150 toutes les semaines (même celle du voyage)',
          iV >= 0 && hors.length === 3 && hors.every(p => p === 150) && r.cases[iV][0] === 150, JSON.stringify(r));
        v('  → sqata au prorata (150 / sem) : la semaine du voyage perd ses 4 jours (≈ 64), les semaines pleines gardent 150 ; le budget perd les jours des lignes au prorata',
          Math.abs(r.sqata[iV] - 64) <= 1 && r.sqata.filter(p => p === 150).length >= 2 && r.eco > 0, JSON.stringify(r));
        await page.click('[data-frise-morceau] >> nth=' + iV);
        await page.waitForSelector('[data-frise-zoom]', { state: 'visible', timeout: 5000 });
        const z = await page.evaluate((cle) => { const q = (s) => document.querySelector(s), t = (s) => (q(s)?.textContent || '').replace(/\s+/g, ' ').trim();
            return { rang: q('[data-frise-zoom]').dataset.rang, titre: t('[data-frise-zoom-titre]'), jours: document.querySelectorAll('[data-frise-zoom-jour]').length,
                     voyage: document.querySelectorAll('[data-frise-zoom-jour][data-voyage]').length, auj: !!q('[data-frise-zoom-jour][data-auj]'),
                     kfta: t('[data-frise-zoom-ligne][data-poste="' + cle + '"] [data-frise-zoom-chiffres]'), somme: t('[data-frise-zoom-somme]'), cycle: !!q('[data-frise-categorie]') }; }, r.cle);
        v('  → une semaine de l’axe touchée : le ZOOM — « Du 12 oct. au 18 oct. », 7 jours (4 ✈️, aujourd’hui marqué), kfta en grand, le total de la semaine ; la grille du cycle s’efface',
          z.rang === String(iV) && /Du 12 oct\. au 18 oct\./.test(z.titre) && z.jours === 7 && z.voyage === 4 && z.auj && new RegExp('/ ' + r.cases[iV][0] + '$').test(z.kfta) && /DH/.test(z.somme) && !z.cycle, JSON.stringify(z));
        await page.click('[data-frise-zoom-prec]');
        const z2 = await page.evaluate(() => ({ rang: document.querySelector('[data-frise-zoom]').dataset.rang, titre: document.querySelector('[data-frise-zoom-titre]').textContent.trim() }));
        await page.click('[data-frise-vue-cycle]');
        const z3 = await page.evaluate((ST) => ({ zoom: eval(ST).friseZoom, cycle: !!document.querySelector('[data-frise-categorie]'), pref: localStorage.getItem('fm_frise_vue') }), ST);
        v('  → ‹ : la semaine d’avant (5 → 11 oct.) ; « 📅 Tout le cycle » : retour à la frise entière (retenu)',
          z2.rang === String(iV - 1) && /Du 5 oct\. au 11 oct\./.test(z2.titre) && z3.zoom === null && z3.cycle && z3.pref === 'cycle', JSON.stringify([z2, z3]));
        const tel = await page.evaluate(async (ST) => { const st = eval(ST), att = () => new Promise(res => setTimeout(res, 80));
            st.friseOuverte = false; await Vue.nextTick(); st.isMobile = true; localStorage.removeItem('fm_frise_vue');
            st.friseOuverte = true; await Vue.nextTick(); await att(); const a = st.friseZoom;
            st.friseOuverte = false; await Vue.nextTick(); localStorage.setItem('fm_frise_vue', 'cycle'); st.friseOuverte = true; await Vue.nextTick(); await att(); const b = st.friseZoom;
            st.friseOuverte = false; st.isMobile = false; localStorage.removeItem('fm_frise_vue'); await Vue.nextTick(); return { a, b }; }, ST);
        v('  → au téléphone, la frise s’ouvre d’office sur la semaine en cours (12 → 18 oct.) ; « Tout le cycle » choisi la dernière fois : le cycle', tel.a === iV && tel.b === null, JSON.stringify(tel));
        //  v37.185 — « prévu le dimanche, voyage le jeudi : c'est dû, pas économisé » — et la fenêtre ✏️ le dit
        const jeu = await page.evaluate(async (ST) => { const st = eval(ST), att = () => new Promise(res => setTimeout(res, 50));
            const lire = async () => { st.calculationTick++; st.friseOuverte = true; await Vue.nextTick();
                const c = st.friseCycle.categories.find(x => x.key === 'alimentation'), l = c.lignes.find(x => x.nom === 'kfta');
                st.ouvrirPrevuFrise(c, l); await Vue.nextTick(); await att(); const t = st.apercuPrevuFrise; st.prevuFrise = null;
                const r = { cases: l.cellules.map(x => x.prevu), texte: t, eco: Math.round(st.economieCategorieAbsence(st.donneesAnnuelles[2026].chargesVariables.alimentation)) }; st.friseOuverte = false; await Vue.nextTick(); return r; };
            const a = await lire();
            st.setVoyage('voyageDebut', '2026-10-12'); st.setVoyage('voyageFin', '2026-10-18');
            const c = await lire();
            st.setVoyage('voyageDebut', '2026-10-15'); st.setVoyage('voyageFin', '2026-10-15');
            const b = await lire(); return { a, b, c }; }, ST);
        v('  → ✏️ kfta (voyage 14 → 17) : « vous êtes là au moins un jour chaque semaine — chaque fois reste due »',
          /chaque fois reste due/.test(jeu.a.texte), JSON.stringify(jeu.a));
        v('  → voyage lun. 12 → dim. 18 (la semaine ENTIÈRE) : kfta saute cette semaine (0), « 1 de ces samedis … saute — 450 DH attendus ce cycle »',
          jeu.c.cases.filter(p => p === 150).length === 3 && jeu.c.cases[3] === 0 && /1 de ces samedis tombe dans une semaine entièrement en voyage et saute/.test(jeu.c.texte) && /450\s?DH attendus/.test(jeu.c.texte), JSON.stringify(jeu.c));
        v('  → voyage le JEUDI 15 seulement : kfta (samedi) reste DÛ — 150 chaque semaine, rien n’est économisé',
          jeu.b.cases.filter(p => p === 150).length === 4 && /chaque fois reste due/.test(jeu.b.texte), JSON.stringify(jeu.b));
        await page.evaluate((ST) => { const st = eval(ST), cv = st.donneesAnnuelles[2026].chargesVariables.alimentation; delete cv.suspendreAbsence; delete cv.details.find(x => x.nom === 'kfta').jour; delete cv.details.find(x => x.nom === 'sqata').jour; st.effacerVoyage(); st.calculationTick++; }, ST);
        v('  → aucune erreur JavaScript (Z)', erreurs.length === 0, erreurs[0] || '');
    });
    await section('W', async () => {
        //  v37.186 — « change le premier jour de la semaine en dimanche au lieu de lundi » : semaines du dimanche au samedi ;
        //  un montant tapé suit sa semaine (même cycle), l'aller-retour remet tout en place
        const w = await page.evaluate(async (ST) => { const st = eval(ST), att = () => new Promise(res => setTimeout(res, 50));
            const lire = () => { const out = {}; Object.values(st.donneesAnnuelles).forEach(a => Object.entries(a.consoRealiseeT0 || {}).forEach(([k, v]) => { if (v && v['test::dim'] !== undefined) out[k] = v['test::dim']; })); return out; };
            st.saisirSemaineConso('2026-10-12', 'test::dim', '120'); st.saisirSemaineConso('2026-09-28', 'test::dim', '30');
            const avant = lire();
            const n = st.changerDebutSemaine('dimanche'); st.calculationTick++; st.friseOuverte = true; await Vue.nextTick(); await att();
            const fc = st.friseCycle, apres = lire();
            const ms = fc.morceaux.map(m => m.debut + '>' + m.fin);
            st.zoomerFrise(2); await Vue.nextTick();
            const jours = [...document.querySelectorAll('[data-frise-zoom-jour]')].map(e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 3).toLowerCase());
            const titre = document.querySelector('[data-frise-zoom-titre]')?.textContent.trim();
            st.zoomerFrise(null); st.friseOuverte = false; await Vue.nextTick();
            st.changerDebutSemaine('lundi'); st.calculationTick++; await Vue.nextTick();
            const retour = lire(), msL = (st.friseOuverte = true, await Vue.nextTick(), st.friseCycle.morceaux.map(m => m.debut));
            st.friseOuverte = false; try { localStorage.removeItem('fm_frise_vue'); } catch {}
            Object.values(st.donneesAnnuelles).forEach(a => Object.values(a.consoRealiseeT0 || {}).forEach(v => { if (v) delete v['test::dim']; }));
            return { avant, n, apres, ms, jours, titre, retour, msL, pref: st.soldesInitiaux.debutSemaine || null }; }, ST);
        v('W. « la semaine commence le dimanche » : les semaines du cycle vont du dimanche au samedi (27 sept. → 3 oct., 4 → 10, 11 → 17, 18 → 24, 25 → 26)',
          JSON.stringify(w.ms) === JSON.stringify(['2026-09-27>2026-10-03', '2026-10-04>2026-10-10', '2026-10-11>2026-10-17', '2026-10-18>2026-10-24', '2026-10-25>2026-10-26']), JSON.stringify(w));
        v('  → les montants tapés suivent leur semaine : 120 (sem. du lun. 12) → sem. du dim. 11, 30 (sem. du lun. 28 sept.) → sem. du dim. 27 sept.',
          w.avant['S2026-10-12'] === 120 && w.apres['S2026-10-11'] === 120 && w.apres['S2026-09-27'] === 30 && !w.apres['S2026-10-12'] && w.n >= 2, JSON.stringify(w));
        v('  → le zoom : « Du 11 oct. au 17 oct. », les jours dim → sam',
          /Du 11 oct\. au 17 oct\./.test(w.titre || '') && w.jours[0] === 'dim' && w.jours[6] === 'sam', JSON.stringify([w.titre, w.jours]));
        v('  → retour au lundi : chaque montant revient à sa place (S2026-10-12 : 120, S2026-09-28 : 30), semaines lundi → dimanche',
          w.retour['S2026-10-12'] === 120 && w.retour['S2026-09-28'] === 30 && Object.keys(w.retour).length === 2 && w.msL[1] === '2026-09-28' && w.pref === null, JSON.stringify(w));
        v('  → aucune erreur JavaScript (W)', erreurs.length === 0, erreurs[0] || '');
    });
    await section('S', async () => {
        //  v37.209 — « MÊME SUSPENDU POUR VOYAGE, JE GAGNE RIEN ? ET RIEN NE MONTRE COMBIEN JE DEVRAIS ÉPARGNER » :
        //  l'économie du voyage remonte dans le Surplus et le potentiel d'épargne du cycle ; la carte Voyage montre le bilan
        const r = await page.evaluate(async (ST) => { const st = eval(ST), mb = st.moisBudgetaire;
            Object.assign(st.soldesInitiaux, { voyageDebut: '', voyageFin: '' }); st.calculationTick++; await Vue.nextTick();
            const pot0 = st.potentielEpargneDuMois(mb.an, mb.mois), sur0 = (st.surplusParMois.find(x => x.isCurrent) || {}).brut;
            st.setVoyage('voyageDebut', '2026-10-11'); st.setVoyage('voyageFin', '2026-10-16'); st.setVoyage('voyageDestination', 'Marrakech'); st.setVoyage('voyageBudget', '1000');
            st.calculationTick++; await Vue.nextTick();
            const eco = Math.round(st.economieVoyageBudget), pot1 = st.potentielEpargneDuMois(mb.an, mb.mois), b = st.voyageBilan;
            st.appMode = 'reel'; st.activeTab = 'pilotage'; st.ouvrirVoyage(); await Vue.nextTick(); await new Promise(res => setTimeout(res, 100));
            const el = document.querySelector('[data-voyage-bilan]');
            const txt = el ? el.textContent.replace(/\s+/g, ' ') : '';
            st.voyageOuvert = false;
            const potAn = st.potentielEpargneDuMois(mb.an, mb.mois + 1 > 12 ? 1 : mb.mois + 1);
            Object.assign(st.soldesInitiaux, { voyageDebut: '', voyageFin: '' }); st.calculationTick++; await Vue.nextTick();
            return { pot0, pot1, eco, sur0, b, txt, potRetour: st.potentielEpargneDuMois(mb.an, mb.mois) }; }, ST);
        v('S. voyage 11 → 16 oct. (catégories suspendues) : le potentiel d\'épargne du cycle monte EXACTEMENT de l\'économie du voyage ; il redescend sans voyage',
          r.eco > 0 && r.pot1 - r.pot0 === r.eco && r.potRetour === r.pot0, JSON.stringify(r));
        v('  → la carte Voyage : bilan (économie, voyage 1 000, net, potentiel, épargne programmée) et combien mettre de côté',
          !!r.b && r.b.eco === r.eco && r.b.voyage === 1000 && r.b.net === r.eco - 1000 && r.b.potentiel === r.pot1 && r.b.aMettre === Math.max(0, r.pot1 - r.b.programme)
          && /Bilan sur ce cycle/.test(r.txt) && /(Tu peux mettre|prend déjà tout le potentiel)/.test(r.txt), JSON.stringify(r));
        v('  → aucune erreur JavaScript (S)', erreurs.length === 0, erreurs[0] || '');
    });
} catch (e) {
    v('exécution sans exception', false, String(e && e.stack || e).slice(0, 400));
} finally {
    await browser.close(); srv.close();
}
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
