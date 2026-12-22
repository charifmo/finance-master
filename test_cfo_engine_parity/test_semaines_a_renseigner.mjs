/**
 * v37.166 — LES SOUS-CYCLES DE DÉPENSE ÉCOULÉS LAISSÉS VIDES : À RENSEIGNER.
 *
 *   « Non : on avait dit que tu le surlignes et que tu me dis en haut, comme alerte : voici les résidus, sont-ils payés
 *   ou reportés ? Il faut distinguer le cycle de paiement et les sous-cycles de dépense. » — et : une case vide vaut 0 en
 *   attendant ; le report, « c'est moi qui choisis » (une semaine du même cycle ou un cycle de paiement).
 *   Remplace la suite v37.31 « semaine écoulée sans saisie = son prévu ». Calculs faits à la main, cycle du 8 oct. au
 *   7 nov. 2026 (paie le jeudi 8, 31 jours : morceaux 8-11 · 12-18 · 19-25 · 26-1 · 2-7) :
 *     • morceau du 8 au 11 (4 j) : Marjane 343, L7m 229, SORTIES 228, ESSENCE 111 — soit 911 DH ;
 *     • semaine entière : Marjane 600, L7m 400, SORTIES 400, ESSENCE 194 — soit 1 594 DH ;
 *     • Hri (/ cycle) n'est jamais un trou de semaine.
 *   Vérifie : le moteur (un trou vaut 0, il est « déclaré », jamais estimé au rythme), le bandeau (ses lignes, ses cibles),
 *   la Météo (cases surlignées), les trois gestes et leurs effets au dirham, l'annulation d'un report.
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
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(64)} ${ok ? '' : d}`); };
console.log('\n  SEMAINES ÉCOULÉES SANS SAISIE : À RENSEIGNER (DÉPENSÉ · REPORTÉ · RIEN DÉPENSÉ)\n  ' + '─'.repeat(80));

/* ── A. Statique ─────────────────────────────────────────────────────── */
v('le bandeau « À renseigner » et la marque des cases vides existent', /data-trous /.test(html) && /data-pulse-poste-trou/.test(html) && /data-semaine-trou/.test(html));
v('plus rien ne compte « au prévu » : defautsSemaine ne retient rien', /const defautsSemaine = \(\) => \(\{\}\);/.test(html));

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

let fxCourant = null;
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
    if (p === '/finance/finance_data.json') return s(200, JSON.stringify(fxCourant));
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const ouvrir = async (sc) => {
    fxCourant = fixture(sc);
    const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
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
    /* ── B. Le moteur, mercredi 21 oct. : deux morceaux écoulés, rien saisi ─ */
    const { page, erreurs } = await ouvrir(SCENARIOS[0]);
    let e = await etat(page);
    v('B. deux morceaux écoulés, rien saisi : deux semaines de trous (911 + 1 594 = 2 505)',
      JSON.stringify(Object.keys(e.T)) === JSON.stringify([S8, S12]) && somme(e.T[S8]) === 911 && somme(e.T[S12]) === 1594, JSON.stringify(e.T));
    v('  → ligne par ligne, du 8 au 11 : Marjane 343, L7m 229, SORTIES 228, ESSENCE 111 — Hri (/ cycle) : jamais',
      e.T[S8][M] === 343 && e.T[S8][L] === 229 && e.T[S8].sorties === 228 && e.T[S8].voiture === 111 && !Object.keys(e.T[S8]).includes('alimentation::3'), JSON.stringify(e.T[S8]));
    v('  → un trou vaut 0 : engagé 0, l\'enveloppe reste entière (budget − 0), le cycle est « renseigné » (pas d\'estimation au rythme)',
      e.engage === 0 && e.eco === 0 && e.env === e.budget && e.renseigne === true, JSON.stringify([e.engage, e.eco, e.env, e.budget, e.renseigne]));
    const budget0 = e.budget;

    /* ── C. Le bandeau en haut du Pilotage ───────────────────────────── */
    v('C. « À renseigner » : 8 cases, du plus ancien au plus récent, prévu 2 505 DH',
      e.lignes.length === 8 && e.total === 2505 && e.dom.length === 8 && e.dom[0].startsWith(S8) && e.dom[7].startsWith(S12) && /8cases·prévu2505DH/.test(sansEsp(e.totalDom)),
      JSON.stringify([e.lignes, e.total, e.dom, e.totalDom]));
    v('  → où reporter, au choix : les 3 sous-cycles non écoulés (19, 26 oct., 2 nov.), puis ce cycle et les suivants',
      JSON.stringify(e.cibles.slice(0, 5)) === JSON.stringify(['S:2026-10-19', 'S:2026-10-26', 'S:2026-11-02', 'C:2026-11', 'C:2026-12']), JSON.stringify(e.cibles));

    /* ── D. La Météo surligne les cases vides (semaine du 12) ─────────── */
    await page.evaluate((ST) => { const st = eval(ST); st.changerSemaine(-1); }, ST);
    await attendre(page, 400);
    const meteo = await page.evaluate((ST) => {
        const alim = eval(ST).liberteCycle.categories.find(c => c.key === 'alimentation');
        return { note: !!document.querySelector('[data-semaine-trou]'), cat: document.querySelectorAll('[data-pulse-trou]').length,
                 postes: alim.sem.postes.filter(p => p.trou > 0).map(p => [p.nom, p.trou]), semTrou: eval(ST).liberteCycle.semaine.trou,
                 auPrevu: document.querySelectorAll('[data-pulse-poste-defaut],[data-pulse-defaut],[data-semaine-defaut]').length };
    }, ST);
    v('D. semaine du 12 : la note « ⚠️ semaine écoulée… comptent 0 », SORTIES et ESSENCE marquées « à renseigner », Marjane 600 et L7m 400 aussi, plus aucun « ✓ au prévu »',
      meteo.note && meteo.cat === 2 && JSON.stringify(meteo.postes) === '[["Marjane",600],["L7m",400]]' && meteo.semTrou === 1594 && meteo.auPrevu === 0, JSON.stringify(meteo));
    await page.evaluate((ST) => { const st = eval(ST); st.changerSemaine(1); }, ST);
    await attendre(page, 300);

    /* ── E. ✓ Dépensé ────────────────────────────────────────────────── */
    await page.fill(`[data-trou-ligne][data-lundi="${S12}"][data-cle="${M}"] [data-trou-montant]`, '450');
    await page.click(`[data-trou-ligne][data-lundi="${S12}"][data-cle="${M}"] [data-trou-depense]`);
    await attendre(page);
    e = await etat(page);
    const sai = await page.evaluate((ST) => JSON.parse(JSON.stringify(eval(ST).donneesAnnuelles[2026].consoRealiseeT0 || {})), ST);
    v('E. ✓ Dépensé 450 sur Marjane (semaine du 12) : saisi sous son lundi, le trou disparaît, engagé 450',
      sai['S' + S12] && sai['S' + S12][M] === 450 && e.lignes.length === 7 && e.engage === 450, JSON.stringify([sai, e.lignes.length, e.engage]));
    await page.click(`[data-trou-ligne][data-lundi="${S12}"][data-cle="${L}"] [data-trou-depense]`);
    await attendre(page);
    e = await etat(page);
    v('  → ✓ Dépensé sans montant : le prévu (L7m 400) — engagé 850', e.engage === 850 && e.lignes.length === 6, JSON.stringify([e.engage, e.lignes]));

    /* ── F. 🔒 Rien dépensé ─────────────────────────────────────────── */
    await page.click(`[data-trou-ligne][data-lundi="${S8}"][data-cle="sorties"] [data-trou-clore]`);
    await attendre(page);
    e = await etat(page);
    v('F. 🔒 Rien dépensé sur SORTIES du 8 au 11 : case close, ses 228 libérés — engagé 850, enveloppe budget − 850 − 228',
      e.lignes.length === 5 && e.engage === 850 && e.eco === 228 && e.env === budget0 - 850 - 228, JSON.stringify([e.lignes.length, e.engage, e.eco, e.env, budget0]));

    /* ── G. ↪ Reporter sur une semaine du même cycle ────────────────── */
    await page.selectOption(`[data-trou-ligne][data-lundi="${S8}"][data-cle="voiture"] [data-trou-cible]`, 'S:' + S19);
    await page.click(`[data-trou-ligne][data-lundi="${S8}"][data-cle="voiture"] [data-trou-reporter]`);
    await attendre(page, 300);
    e = await etat(page);
    const g = await page.evaluate((ST) => {
        const st = eval(ST), c = st.liberteCycle.categories.find(x => x.key === 'voiture');
        return { rep: JSON.parse(JSON.stringify(st.donneesAnnuelles[2026].consoReportsT0 || {})), prevuSem: c && c.sem.prevuSemaine, lundi: st.liberteCycle.semaine.debut,
                 dep: st.donneesAnnuelles[2026].depensesIrregulieres.length };
    }, ST);
    v('G. ↪ ESSENCE du 8 au 11 (111) sur la semaine du 19 : le trou disparaît, rien de libéré ni de dépensé, aucune dépense exceptionnelle',
      e.lignes.length === 4 && e.engage === 850 && e.eco === 228 && e.env === budget0 - 850 - 228 && g.dep === 0
      && g.rep['S' + S8] && g.rep['S' + S8].voiture && g.rep['S' + S8].voiture.montant === 111 && g.rep['S' + S8].voiture.versSemaine === S19, JSON.stringify([e.lignes.length, e.engage, e.eco, e.env, g]));
    v('  → la semaine du 19 porte le reste : ESSENCE prévue 194 + 111 = 305 ; le budget du cycle ne bouge pas',
      g.prevuSem === 305 && e.budget === budget0, JSON.stringify([g.prevuSem, g.lundi, e.budget, budget0]));
    const frise = await page.evaluate(async (ST) => {
        const st = eval(ST); st.friseOuverte = true; await new Promise(r => setTimeout(r, 300));
        const F = st.friseCycle, cat = F && F.categories.find(c => c.key === 'voiture'), l = cat && cat.lignes.find(x => x.cle === 'voiture');
        const ali = F && F.categories.find(c => c.key === 'alimentation'), mar = ali && ali.lignes.find(x => x.cle === 'alimentation::1');
        const dom = [...document.querySelectorAll('[data-frise-ligne][data-poste="voiture"] [data-frise-case]')].map(e => [e.dataset.etat, e.dataset.reporte || '', e.dataset.recu || '', e.textContent.replace(/\s/g, '')]);
        return { cases: l ? l.cellules.map(x => [x.du, x.prevu, !!x.trou, x.reporte ? x.reporte.montant : 0, x.recu]) : null, marjane8: mar ? !!mar.cellules[0].trou : null, dom };
    }, ST);
    v('  → la frise le montre : ESSENCE du 8 au 11 « ↪ » (111 reportés, plus à renseigner), semaine du 19 prévue 305 « +111 »',
      !!frise.cases && JSON.stringify(frise.cases[0]) === JSON.stringify([S8, 0, false, 111, 0]) && JSON.stringify(frise.cases[2]) === JSON.stringify([S19, 305, false, 0, 111])
      && frise.dom.length === 5 && frise.dom[0][1] === 'oui' && frise.dom[2][2] === '111' && frise.dom[2][3].includes('+111'), JSON.stringify(frise));
    v('  → … et les cases vides écoulées : Marjane du 8 au 11 « ⚠️ à renseigner » (orange)', frise.marjane8 === true, JSON.stringify(frise.marjane8));
    await page.evaluate(async (ST) => { eval(ST).friseOuverte = false; await new Promise(r => setTimeout(r, 100)); }, ST);
    await page.evaluate((ST) => eval(ST).basculerReportConso('2026-10-08', 'voiture', 'semaine', 'ESSENCE'), ST);
    await attendre(page);
    e = await etat(page);
    const g2 = await page.evaluate((ST) => eval(ST).liberteCycle.categories.find(x => x.key === 'voiture').sem.prevuSemaine, ST);
    v('  → annuler le report : le trou revient (111), la semaine du 19 retrouve 194', e.lignes.length === 5 && e.lignes.some(l => l[0] === S8 && l[1] === 'voiture' && l[2] === 111) && g2 === 194,
      JSON.stringify([e.lignes, g2]));

    /* ── H. ↪ Reporter sur un cycle de paiement ─────────────────────── */
    await page.selectOption(`[data-trou-ligne][data-lundi="${S8}"][data-cle="${M}"] [data-trou-cible]`, 'C:2026-12');
    await page.click(`[data-trou-ligne][data-lundi="${S8}"][data-cle="${M}"] [data-trou-reporter]`);
    await attendre(page);
    await page.selectOption(`[data-trou-ligne][data-lundi="${S8}"][data-cle="${L}"] [data-trou-cible]`, 'C:2026-11');
    await page.click(`[data-trou-ligne][data-lundi="${S8}"][data-cle="${L}"] [data-trou-reporter]`);
    await attendre(page);
    e = await etat(page);
    const h = await page.evaluate((ST) => eval(ST).donneesAnnuelles[2026].depensesIrregulieres.map(f => [f.mois, f.montant, f.nom]), ST);
    v('H. ↪ Marjane du 8 au 11 (343) au cycle de décembre, L7m (229) à ce cycle : deux dépenses exceptionnelles, cases closes (libérées)',
      h.length === 2 && h.some(f => f[0] === 12 && f[1] === 343 && /Marjane/.test(f[2])) && h.some(f => f[0] === 11 && f[1] === 229 && /L7m/.test(f[2]))
      && e.lignes.length === 3 && e.eco === 228 + 343 + 229 && e.engage === 850, JSON.stringify([h, e.lignes.length, e.eco, e.engage]));

    /* ── I. Dimanche 18 oct., 23 h : la semaine du 12 n'est pas écoulée ─ */
    const { page: p2, erreurs: err2 } = await ouvrir(SCENARIOS[1]);
    const e2 = await etat(p2);
    v('I. dimanche 23 h : seul le morceau du 8 au 11 est à renseigner (4 cases, 911)', JSON.stringify(Object.keys(e2.T)) === JSON.stringify([S8]) && e2.lignes.length === 4 && e2.total === 911,
      JSON.stringify([e2.T, e2.lignes.length]));

    /* ── J. v37.167 : le cycle TERMINÉ — ses semaines vides dans « Restés sans suite » ─ */
    const { page: p3, erreurs: err3 } = await ouvrir(SCENARIOS[2]);
    const tp = () => p3.evaluate((ST) => { const st = eval(ST), P = st.trousCyclePrecedent;
        return { nom: P.nom, total: P.total, lignes: P.lignes.map(l => [l.lundi, l.cle, l.prevu]), parS: JSON.parse(JSON.stringify(P.parSemaine)),
                 dom: document.querySelectorAll('[data-restes-precedent] [data-reste-trou]').length, resume: (document.querySelector('[data-restes-trous-total]') || {}).textContent || '',
                 env: st.enveloppeConsoRestante, eco: st.consoEcoT0, engage: st.consoEngageeT0, dep: (st.donneesAnnuelles[2026].depensesIrregulieres || []).map(f => [f.mois, f.montant, f.nom]) }; }, ST);
    let j = await tp();
    const sem = (iso) => Object.values(j.parS[iso] || {}).reduce((a, b) => a + b, 0);
    v('J. 11 nov. : le cycle de Novembre 2026 (8 oct. → 7 nov.) est clos — 5 morceaux × 4 cases vides, sur SON budget : 2 657 + 1 772 + 1 771 + 860 = 7 060',
      j.nom === 'Novembre 2026' && j.lignes.length === 20 && j.total === 7060 && Object.keys(j.parS).length === 5, JSON.stringify([j.nom, j.lignes.length, j.total, Object.keys(j.parS)]));
    v('  → morceau par morceau : du 8 au 11 911 (comme dans le cycle), les semaines entières 1 594',
      sem(S8) === 911 && sem(S12) === 1594 && sem(S19) === 1594 && sem('2026-10-26') === 1594 && j.parS[S8][M] === 343 && j.parS[S8].voiture === 111, JSON.stringify(j.parS));
    //  v37.221 : une longue liste montre ses 6 premières lignes ; « Voir les 14 autres » l'ouvre en entier (retenu)
    const court = { dom: j.dom, bouton: await p3.textContent('[data-liste-suite="avant"]') };
    await p3.click('[data-liste-suite="avant"]'); await attendre(p3); j = await tp();
    v('  → v37.221 : 6 cases d\'abord, puis « Voir les 14 autres » ouvre toute la liste', court.dom === 6 && /Voir les 14 autres/.test(court.bouton), JSON.stringify(court));
    v('  → dans « ⏮️ Restés sans suite », en haut : 20 cases, « 20 cases d\'enveloppe vides (7 060 DH prévus) »',
      j.dom === 20 && /20casesd'enveloppevides\(7060DHprévus\)/.test(sansEsp(j.resume)), JSON.stringify([j.dom, j.resume]));
    const env0 = j.env, eco0 = j.eco, eng0 = j.engage;
    await p3.fill(`[data-reste-trou][data-lundi="${S12}"][data-cle="${M}"] [data-trou-montant]`, '450');
    await p3.click(`[data-reste-trou][data-lundi="${S12}"][data-cle="${M}"] [data-trou-depense]`);
    await attendre(p3);
    await p3.click(`[data-reste-trou][data-lundi="${S8}"][data-cle="sorties"] [data-trou-clore]`);
    await attendre(p3);
    j = await tp();
    const sai3 = await p3.evaluate((ST) => JSON.parse(JSON.stringify(eval(ST).donneesAnnuelles[2026].consoRealiseeT0 || {}))['S2026-10-12'], ST);
    v('  → ✓ Dépensé 450 (Marjane, 12 oct.) et 🔒 SORTIES (8 oct.) : saisi / clos dans LEUR semaine, 18 cases restent ; le cycle en cours ne bouge pas',
      sai3 && sai3[M] === 450 && j.lignes.length === 18 && j.env === env0 && j.eco === eco0 && j.engage === eng0, JSON.stringify([sai3, j.lignes.length, j.env, env0, j.eco, j.engage]));
    await p3.selectOption(`[data-reste-trou][data-lundi="2026-11-02"][data-cle="voiture"] [data-trou-cible]`, '2026-12');
    await p3.click(`[data-reste-trou][data-lundi="2026-11-02"][data-cle="voiture"] [data-trou-reporter]`);
    await attendre(p3);
    j = await tp();
    const ess = (j.parS['2026-11-02'] || {}).voiture;
    v('  → ↪ ESSENCE du 2 au 7 nov. (167 : 860 − 111 − 3 × 194) au cycle en cours : une dépense exceptionnelle de 167 en décembre, la case quitte la liste',
      ess === undefined && j.lignes.length === 17 && j.dep.some(f => f[0] === 12 && f[1] === 167 && /ESSENCE/.test(f[2])), JSON.stringify([j.lignes.length, j.dep]));
    await p3.evaluate(async (ST) => { const st = eval(ST); st.changerSemaine(-2); await new Promise(r => setTimeout(r, 300)); }, ST);
    const m3 = await p3.evaluate((ST) => ({ debut: eval(ST).liberteCycle.semaine.debut, trou: eval(ST).liberteCycle.semaine.trou, note: !!document.querySelector('[data-semaine-trou]') }), ST);
    v('  → la Météo, sur la semaine du 2 nov. (cycle terminé), surligne ses cases vides', m3.debut === '2026-11-02' && m3.trou > 0 && m3.note, JSON.stringify(m3));
    v('aucune erreur JavaScript', erreurs.length === 0 && err2.length === 0 && err3.length === 0, JSON.stringify(erreurs.concat(err2, err3)).slice(0, 400));
} catch (err) {
    v('exécution sans exception', false, String(err && err.stack || err).slice(0, 500));
}
await browser.close();
srv.close();
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
