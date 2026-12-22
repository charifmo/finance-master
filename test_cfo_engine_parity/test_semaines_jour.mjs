/**
 * v37.162 — LES BOUTS DE SEMAINE AU « JOUR HABITUEL ».
 *
 *   « Le prévu pour une fin de cycle qui n'est pas une semaine entière est totalement catastrophique : ça ne veut pas dire
 *   que dans un cycle de 3 jours je vais acheter 170 DH de légumes au lieu de 200, ou que je paie 350 à un psy. »
 *   Réglage « Bouts de semaine coupés par la paie : au jour habituel » (dimanche par défaut) : une ligne / sem tombe UN jour,
 *   entière — le bout de semaine qui contient ce jour prend tout, l'autre rien ; un cycle coûte le nombre réel de ces jours.
 *   Sans le réglage : prorata (comme avant) ; un jour posé sur une ligne s'applique toujours.
 *   Paie le 27 ; cycle de novembre 2026 : mar. 27 oct. → jeu. 26 nov. (31 j), morceaux 6 + 7 + 7 + 7 + 4.
 *   Dimanches : 1, 8, 15, 22 nov. (4) ; mardis : 27 oct., 3, 10, 17, 24 nov. (5) ; samedis : 31 oct., 7, 14, 21 nov. (4) ;
 *   lundis : 2, 9, 16, 23 nov. (4). Calculs faits à la main :
 *     A. prorata (sans réglage) : Marjane 400 / sem → cycle 400 × 31 / 7 ≈ 1 771, 1ᵉʳ morceau 400 × 6 / 7 ≈ 343 ;
 *        Khdra 200 / sem, jour posé = mardi → 5 mardis = 1 000, chaque morceau en a un → 200 partout.
 *     B. « au jour habituel » (dimanche) : Marjane 4 dimanches = 1 600 → 400, 400, 400, 400, 0 ; Sorties (catégorie sans
 *        ligne) 300 / sem → 1 200 → 300 ×4, 0 ; la frise et le coût du cycle disent la même chose.
 *     C. jour par défaut samedi : 4 samedis, le dernier morceau (lun.→jeu.) toujours 0.
 *     D. Marjane réglée au lundi (éditeur de la frise) : 0, 400, 400, 400, 400 (le 1ᵉʳ morceau commence un mardi).
 *     E. le serveur (PHP) calcule les mêmes coûts de cycle.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(92)} ${ok ? '' : d}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 300)); } };
console.log('\n  BOUTS DE SEMAINE AU JOUR HABITUEL\n  ' + '─'.repeat(92));

//  E. le serveur, d'abord (sans navigateur)
const php = (code) => execFileSync('php', ['-r', `require '${path.join(RACINE, 'cfo_intent_engine.php')}'; ${code}`], { encoding: 'utf8' });
const cvPhp = `$cv = json_decode('{"periode":"semaine","details":[{"id":1,"nom":"Marjane","montant":400,"periode":"semaine"},{"id":2,"nom":"Khdra","montant":200,"periode":"semaine","jour":1}]}');`;
const ePro = php(`${cvPhp} cfo_jour_de_paie(json_decode('{"soldesInitiaux":{"jourDePaie":27}}')); echo json_encode(round(cfo_cout_variable_cycle($cv, 11, 2026, 27), 2));`);
const eJour = php(`${cvPhp} cfo_jour_de_paie(json_decode('{"soldesInitiaux":{"jourDePaie":27,"semaineMode":"jour"}}')); echo json_encode([cfo_cout_variable_cycle($cv, 11, 2026, 27), cfo_occurrences_cycle(6, 11, 2026, 27), cfo_occurrences_cycle(1, 11, 2026, 27)]);`);
v('E. serveur, prorata : Marjane 400 × 31/7 + Khdra (mardi) 200 × 5 = 2 771,43', Number(ePro) === 2771.43, ePro);
v('  → serveur, « jour habituel » : 400 × 4 dimanches + 200 × 5 mardis = 2 600 ; 4 dimanches, 5 mardis', ePro && JSON.stringify(JSON.parse(eJour)) === '[2600,4,5]', eJour);

//  H (serveur). v37.165 — 'p' = au prorata explicite ; « / 15 j » entière ('e', ou réglage « jour habituel ») = 2 quinzaines × montant
const eQ = php(`$cv = json_decode('{"periode":"mois","details":[{"id":9,"nom":"Psy","montant":350,"periode":"quinzaine"}]}'); $cvE = json_decode('{"periode":"mois","details":[{"id":9,"nom":"Psy","montant":350,"periode":"quinzaine","jour":"e"}]}'); $cvP = json_decode('{"periode":"mois","details":[{"id":9,"nom":"Psy","montant":350,"periode":"quinzaine","jour":"p"}]}'); $cvS = json_decode('{"periode":"semaine","details":[{"id":1,"nom":"Marjane","montant":400,"periode":"semaine","jour":"p"}]}');
  cfo_jour_de_paie(json_decode('{"soldesInitiaux":{"jourDePaie":27}}')); $a = [round(cfo_cout_variable_cycle($cv, 11, 2026, 27), 2), cfo_cout_variable_cycle($cvE, 11, 2026, 27)];
  cfo_jour_de_paie(json_decode('{"soldesInitiaux":{"jourDePaie":27,"semaineMode":"jour"}}')); $a[] = cfo_cout_variable_cycle($cv, 11, 2026, 27); $a[] = round(cfo_cout_variable_cycle($cvP, 11, 2026, 27), 2); $a[] = round(cfo_cout_variable_cycle($cvS, 11, 2026, 27), 2); echo json_encode($a);`);
v('H. serveur : Psy 350 / 15 j — prorata 775 (31 j ÷ 14), entière 700 ; au jour habituel 700 ; « p » 775 ; Marjane « p » 1 771,43', JSON.stringify(JSON.parse(eQ)) === '[775,700,700,775,1771.43]', eQ);

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'), chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  partie navigateur ignorée'); process.exit(ko ? 1 : 0); }

const fixture = () => {
    const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
    fx._schemaVersion = 21;
    const base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
    fx.donneesAnnuelles = {};
    for (const an of [2026, 2027]) fx.donneesAnnuelles[an] = JSON.parse(JSON.stringify(base));
    Object.assign(fx.soldesInitiaux, { moisActuel: 11, anneeActuelle: 2026, jourDePaie: 27, compteChargesFixes: 'courant', compteChargesVariables: 'courant', assurances_tracker: [], voyageDebut: '', voyageFin: '' });
    fx.soldesInitiaux.categories = [];
    fx.comptes = [{ id: 'acc_cc', label: 'Compte Courant', type: 'liquide', solde: 30000, icone: '💳' }];
    const neutre = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
    for (const an of Object.keys(fx.donneesAnnuelles)) {
        const d = fx.donneesAnnuelles[an];
        const Rv = (label, b, j) => ({ ...neutre, label, base: b, jourPrevu: j, destinationCompte: 'courant' });
        d.revenus = { salaire: Rv('SALAIRE', 20000, 27), bonif: Rv('—', 0), magasin: Rv('—', 0), cnss: Rv('—', 0), appart: Rv('—', 0), studio: Rv('—', 0) };
        const Fx = (label, valeur) => ({ ...neutre, label, valeur, jourPrevu: null });
        d.chargesFixes = { creditImmo: Fx('—', 0), creditStudio: Fx('—', 0), syndic: Fx('—', 0), nounou: Fx('—', 0), ecole: Fx('—', 0), femmeMenage: Fx('—', 0), habitsCharif: Fx('—', 0), habitsBebe: Fx('—', 0), jouets: Fx('—', 0) };
        d.chargesVariables = {
            alimentation: { ...neutre, label: 'Courses', valeur: 0, periode: 'semaine', categorieId: 'cat_cv_alimentation',
                            details: [{ id: 1, nom: 'Marjane', montant: 400, periode: 'semaine' }, { id: 2, nom: 'Khdra', montant: 200, periode: 'semaine', jour: 1 }] },
            sorties: { ...neutre, label: 'Sorties', valeur: 300, periode: 'semaine', categorieId: 'cat_cv_sorties', details: [] },
            sante: { ...neutre, label: 'Santé', valeur: 0, periode: 'mois', categorieId: 'cat_cv_sante', details: [{ id: 9, nom: 'Psy', montant: 350, periode: 'quinzaine' }] },
            factures: { ...neutre, label: 'Factures', valeur: 0, periode: 'mois', details: [], categorieId: 'cat_cv_factures' },
        };
        d.epargne = []; d.depensesIrregulieres = []; d.virementsInternes = []; d.banqueOperations = {}; d.transactionsReelles = []; d.consoRealiseeT0 = {}; d.consoClotureT0 = {};
    }
    return fx;
};
const page0 = html.replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"').replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '').replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0], s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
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
const erreurs = [];
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.clock.setFixedTime(new Date(2026, 10, 12, 10, 0, 0));
page.on('pageerror', e => erreurs.push(String(e)));
await page.route('**/webhook/**', route => route.abort());
await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState.moisBudgetaire; }, null, { timeout: 30000 });
await page.waitForTimeout(600);
await page.evaluate(async (ST) => { const st = eval(ST); st.appMode = 'previsionnel'; await new Promise(r => setTimeout(r, 250)); st.activeTab = 'pilotageTheo'; }, ST);
await page.waitForTimeout(500);
//  les prévus de la frise, ligne par ligne, et le coût du cycle par le moteur
const etat = () => page.evaluate((ST) => {
    const st = eval(ST), F = st.friseCycle, d = st.donneesAnnuelles[2026].chargesVariables, ligne = (nom) => { for (const c of F.categories) for (const l of c.lignes) if (l.nom === nom) return l.cellules.map(x => x.prevu); return null; };
    return { morceaux: F.morceaux.map(m => m.jours).join('+'), marjane: ligne('Marjane'), khdra: ligne('Khdra'), sorties: ligne('Sorties'),
             coutAlim: Math.round(st.coutVariableDuCycle ? st.coutVariableDuCycle(d.alimentation, 11, 2026) : -1), coutSorties: Math.round(st.coutVariableDuCycle ? st.coutVariableDuCycle(d.sorties, 11, 2026) : -1) };
}, ST);
const etatF = async () => { await page.evaluate((ST) => { eval(ST).friseOuverte = true; }, ST); await page.waitForTimeout(300); const E = await etat(); await page.evaluate((ST) => { eval(ST).friseOuverte = false; }, ST); await page.waitForTimeout(200); return E; };
try {
    await section('A', async () => {
        await page.click('[data-ouvrir-frise]'); await page.waitForSelector('[data-frise]', { timeout: 5000 }); await page.waitForTimeout(300);
        const E = await etat();
        v('A. prorata (sans réglage) : morceaux 6+7+7+7+4 ; Marjane 1ᵉʳ morceau ≈ 343 (6/7), semaines entières 400', E.morceaux === '6+7+7+7+4' && E.marjane && E.marjane[0] === 343 && E.marjane[1] === 400, JSON.stringify(E));
        v('  → Khdra, jour posé (mardi), s\'applique même au prorata : 200 dans chaque morceau (5 mardis)', JSON.stringify(E.khdra) === '[200,200,200,200,200]', JSON.stringify(E.khdra));
        v('  → le réglage est proposé dans la frise (« au prorata » actif)', await page.isVisible('[data-reglage-semaine]') && /bg-slate-800/.test(await page.getAttribute('[data-mode-semaine="prorata"]', 'class')));
    });
    await section('B', async () => {
        await page.click('[data-mode-semaine="jour"]'); await page.waitForTimeout(400);
        const E = await etat();
        v('B. « au jour habituel » (dimanche) : Marjane 400, 400, 400, 400, 0 — plus de 343 sur un bout de semaine', JSON.stringify(E.marjane) === '[400,400,400,400,0]', JSON.stringify(E.marjane));
        v('  → Sorties (catégorie sans ligne, 300 / sem) : 300 ×4 puis 0 ; Khdra (mardi) inchangé', JSON.stringify(E.sorties) === '[300,300,300,300,0]' && JSON.stringify(E.khdra) === '[200,200,200,200,200]', JSON.stringify(E));
        v('  → le coût du cycle dit pareil : Courses 400 × 4 + 200 × 5 = 2 600 ; Sorties 300 × 4 = 1 200', E.coutAlim === 2600 && E.coutSorties === 1200, JSON.stringify(E));
        v('  → le réglage est enregistré dans les données (soldesInitiaux.semaineMode)', await page.evaluate((ST) => eval(ST).soldesInitiaux.semaineMode, ST) === 'jour');
    });
    await section('C', async () => {
        await page.selectOption('[data-jour-hebdo-defaut]', '5'); await page.waitForTimeout(300);
        const E = await etat();
        v('C. jour par défaut samedi : 4 samedis, le dernier morceau (lun. → jeu.) toujours 0', JSON.stringify(E.marjane) === '[400,400,400,400,0]' && E.coutAlim === 2600, JSON.stringify(E));
    });
    await section('D', async () => {
        await page.evaluate((ST) => { const st = eval(ST), F = st.friseCycle; for (const c of F.categories) for (const l of c.lignes) if (l.nom === 'Marjane') st.ouvrirPrevuFrise(c, l); }, ST);
        await page.waitForSelector('[data-prevu-frise-jours]', { timeout: 5000 });
        await page.click('[data-prevu-frise-jour="0"]');
        const apercu = (await page.textContent('[data-prevu-frise-apercu]')).replace(/\s+/g, ' ');
        await page.evaluate((ST) => eval(ST).enregistrerPrevuFrise(), ST); await page.waitForTimeout(400);
        const E = await etat();
        v('D. Marjane réglée au lundi : « 4 lundis », puis 0, 400, 400, 400, 400 (le 1ᵉʳ morceau commence un mardi)', /4 lundis/.test(apercu) && JSON.stringify(E.marjane) === '[0,400,400,400,400]', apercu + ' ' + JSON.stringify(E.marjane));
        v('  → enregistré sur la ligne (jour = 0)', await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].chargesVariables.alimentation.details.find(x => x.id === 1).jour, ST) === 0);
    });
    //  G. v37.164 — le même réglage dans la configuration des charges (Paramètres) : mode, jour d'une catégorie, jour d'une ligne
    await section('G', async () => {
        await page.evaluate(async (ST) => { const st = eval(ST), d = st.donneesAnnuelles[2026].chargesVariables; st.friseOuverte = false; st.anneeAffichage = 2026;
            d.alimentation.showDetails = true; await new Promise(r => setTimeout(r, 200)); st.activeTab = 'parametres'; }, ST);
        await page.waitForTimeout(600);
        const vis = async (sel) => page.locator(sel).first().isVisible().catch(() => false);
        v('G. configuration des charges : le réglage « bouts de semaine » (au jour habituel actif)', await vis('[data-cv-reglage-semaine]') && /bg-emerald-600/.test(await page.getAttribute('[data-cv-reglage-semaine] [data-cv-mode-semaine="jour"]', 'class')));
        const det = '[data-cv-detail-jour][data-cv-detail-cle="alimentation::1"]';
        v('  → un 📅 sur chaque ligne « / sem » : Marjane au lundi (réglé dans la frise), Khdra au mardi ; pas sur Sorties (sans ligne → 📅 de la catégorie)',
          await page.inputValue(det) === '0' && await page.inputValue('[data-cv-detail-jour][data-cv-detail-cle="alimentation::2"]') === '1' && await vis('[data-cv-jour][data-cv="sorties"]'), await page.inputValue(det));
        await page.selectOption(det, ''); await page.waitForTimeout(300);
        let E = await etatF();
        v('  → Marjane remise « par défaut » (samedi) depuis la configuration : 400, 400, 400, 400, 0 dans la frise', JSON.stringify(E.marjane) === '[400,400,400,400,0]' && await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].chargesVariables.alimentation.details.find(x => x.id === 1).jour, ST) === undefined, JSON.stringify(E.marjane));
        await page.selectOption('[data-cv-jour][data-cv="sorties"]', '1'); await page.waitForTimeout(300);
        E = await etatF();
        v('  → Sorties (sans ligne) au mardi : 5 mardis → 300 dans chaque morceau, 1 500 au cycle', JSON.stringify(E.sorties) === '[300,300,300,300,300]' && E.coutSorties === 1500, JSON.stringify(E));
        await page.click('[data-cv-reglage-semaine] [data-cv-mode-semaine="prorata"]'); await page.waitForTimeout(300);
        v('  → « au prorata » depuis la configuration : le réglage est retiré des données', await page.evaluate((ST) => eval(ST).soldesInitiaux.semaineMode, ST) === undefined);
    });
    //  H. v37.165 — chaque ligne au prorata OU à un jour ; et les « / 15 j » : au prorata ou entières
    await section('H', async () => {
        const det = '[data-cv-detail-jour][data-cv-detail-cle="alimentation::1"]';
        await page.click('[data-cv-reglage-semaine] [data-cv-mode-semaine="jour"]'); await page.waitForTimeout(300);
        await page.selectOption(det, 'p'); await page.waitForTimeout(300);
        let E = await etatF();
        v('H. au jour habituel, Marjane choisie « 📅 prorata » : 343, 400, 400, 400, 228 (ses jours, 1 771 au cycle), Khdra reste au mardi', JSON.stringify(E.marjane) === '[343,400,400,400,228]' && JSON.stringify(E.khdra) === '[200,200,200,200,200]' && await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].chargesVariables.alimentation.details.find(x => x.id === 1).jour, ST) === 'p', JSON.stringify(E));
        await page.evaluate((ST) => { eval(ST).donneesAnnuelles[2026].chargesVariables.sante.showDetails = true; }, ST); await page.waitForTimeout(300);
        const q = '[data-cv-detail-jour][data-cv-detail-cle="sante::9"]';
        const cout = () => page.evaluate((ST) => { const st = eval(ST); return Math.round(st.coutVariableDuCycle(st.donneesAnnuelles[2026].chargesVariables.sante, 11, 2026)); }, ST);
        const opts = await page.$$eval(q + ' option', o => o.map(x => x.value).join(','));
        const c0 = await cout();
        await page.selectOption(q, 'p'); await page.waitForTimeout(300);
        const c1 = await cout();
        await page.selectOption(q, 'e'); await page.waitForTimeout(300);
        const c2 = await cout();
        await page.evaluate((ST) => { eval(ST).friseOuverte = true; }, ST); await page.waitForTimeout(400);
        const qz = await page.evaluate((ST) => { for (const c of eval(ST).friseCycle.categories) for (const l of c.lignes) if (l.nom === 'Psy') return (l.quinzaines || []).map(x => x.prevu); return null; }, ST);
        await page.evaluate((ST) => { eval(ST).friseOuverte = false; }, ST); await page.waitForTimeout(200);
        v('  → Psy « / 15 j » a aussi son 📅 : par défaut / prorata / entière ; défaut (jour habituel) 700, prorata 775, entière 700', opts === ',p,e' && c0 === 700 && c1 === 775 && c2 === 700, [opts, c0, c1, c2].join(' '));
        if (process.env.CAPTURE) { await page.evaluate((ST) => { const st = eval(ST); st.donneesAnnuelles[2026].chargesVariables.alimentation.showDetails = true; }, ST); await page.waitForTimeout(300);
            if (process.env.CAPTURE_CSS) await page.addStyleTag({ path: process.env.CAPTURE_CSS }); await page.waitForTimeout(300);
            await page.locator('[data-cv-cle="alimentation"]').first().screenshot({ path: process.env.CAPTURE }); }
        v('  → entière : chaque case de quinzaine de la frise = 350 (plus de 387)', JSON.stringify(qz) === '[350,350]', JSON.stringify(qz));
    });
    //  I. v37.165 — au téléphone, une colonne de frise garde une largeur minimale (le bout de 4 jours n'est plus un trait)
    await section('I', async () => {
        const parts = (mob) => page.evaluate(async ([ST, mob]) => { const st = eval(ST); st.isMobile = mob; st.friseOuverte = true; st.forceUpdateCalculations && st.forceUpdateCalculations(); await new Promise(r => setTimeout(r, 300));
            const F = st.friseCycle, l = F.categories.flatMap(c => c.lignes).find(x => x.cellules); const r = { m: F.morceaux.map(m => Math.round(m.part * 10) / 10), c: l.cellules.map(x => Math.round(x.part * 10) / 10), auj: Math.round(F.aujPct) };
            st.friseOuverte = false; return r; }, [ST, mob]);
        const pc = await parts(false), mo = await parts(true);
        const somme = mo.m.reduce((a, b) => a + b, 0);
        v('I. PC : largeurs = jours (6+7+7+7+4 → dernier 12,9 %) ; téléphone : dernier ≥ 15 %, total 100 %, cases alignées sur les colonnes',
          pc.m[4] === 12.9 && mo.m[4] >= 15 && Math.abs(somme - 100) < 0.5 && JSON.stringify(mo.c) === JSON.stringify(mo.m), JSON.stringify([pc, mo]));
        await page.evaluate((ST) => { eval(ST).isMobile = false; }, ST);
    });
    v('F. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | ').slice(0, 300));
} finally { await browser.close(); srv.close(); }
console.log('  ' + '─'.repeat(92));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
