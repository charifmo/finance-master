/* ============================================================================
 *  LE PASSAGE D'ANNÉE (v37.224)
 *  ----------------------------------------------------------------------------
 *  Du jour de paie de décembre au 31, on vit déjà le budget de JANVIER. L'appli s'ouvrait pourtant sur l'année
 *  civile : « À traiter » disparaissait (« actif que pour l'année en cours »), et les charges fixes à payer étaient
 *  lues dans le budget de l'année qui finit. Le décor donne à 2026 et 2027 des montants DIFFÉRENTS : lire la mauvaise
 *  année se voit tout de suite. Aussi : le message d'erreur d'affichage ne propose plus d'effacer les données.
 * ========================================================================== */
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.join(ICI, '..');
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').split('\r\n').join('\n');
let ko = 0; const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t} ${ok ? '' : String(d).slice(0, 700)}`); };
const fin = () => { console.log('  ' + '─'.repeat(80)); console.log(ko ? `  ❌ ${ko} contrôle(s) en échec` : '  ✅ TOUT PASSE — 0 contrôle(s) en échec'); process.exit(ko ? 1 : 0); };
console.log('\n  LE PASSAGE D\'ANNÉE : 27 DÉCEMBRE → 26 JANVIER\n  ' + '─'.repeat(80));

/* ── A. Sans navigateur ─────────────────────────────────────────────────── */
const code = html.replace(/^\s*"(?:[^"\\]|\\.)*",?\s*$/gm, '');   // hors journal des versions
v('A. aucun bouton de l\'appli n\'envoie « {} » à la place des données', !/save_data\.php'?,\s*\{[^}]*body:\s*'\{\}'/.test(code) && !/>\s*Réinitialiser le VPS\s*</.test(code));
v('  → uiOuvert, uiFixer et uiBasculer existent dans tous les gabarits, composants compris', /Object\.assign\(app\.config\.globalProperties, \{ uiOuvert, uiFixer, uiBasculer \}\)/.test(html));

const require = createRequire(import.meta.url); const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = [path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')].find(p => fs.existsSync(p));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
if (!pw || !vueJs || !chartJs || !chromium) { console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absents)'); fin(); }

/* ── B. Le décor : paie le 27, deux comptes, 2026 ≠ 2027 ─────────────────── */
const JDP = 27, J = (x) => JSON.parse(JSON.stringify(x));
const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8')), base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
const ne = { paye: false, montantPaye: 0, exceptions: [], showExceptions: false };
const budget = (an) => {
    const d = J(base), k = an === 2026 ? 1 : 2;   // 2027 = le double de 2026
    const R = (label, b, j) => ({ ...ne, label, base: b * k, jourPrevu: j, destinationCompte: 'courant' }), F = (label, m, j) => ({ ...ne, label, valeur: m * k, jourPrevu: j });
    d.revenus = { salaire: R('SALAIRE', 10000, 27), bonif: R('—', 0), magasin: R('—', 0), cnss: R('—', 0), appart: R('LOYER RECU', 1000, 5), studio: R('—', 0) };
    d.chargesFixes = { creditImmo: F('CREDIT', 3000, 28), creditStudio: F('—', 0), syndic: F('—', 0), nounou: F('—', 0), ecole: F('ECOLE', 700, 3), femmeMenage: F('—', 0), habitsCharif: F('—', 0), habitsBebe: F('—', 0), jouets: F('—', 0) };
    const V = (label) => ({ ...ne, label, valeur: 0, periode: 'semaine', details: [] });
    d.chargesVariables = { alimentation: V('—'), sante: V('—'), sorties: V('—'), voiture: V('—'), factures: { ...ne, label: 'FACTURES', valeur: 150 * k, periode: 'mois', categorieId: 'cat_cv_factures', jourPrevu: 8, details: [{ id: 902, nom: 'INTERNET', montant: 150 * k }] } };
    d.epargne = [{ id: 31, nom: 'EPARGNE', valeur: 500 * k, sourceCompte: 'courant', jourPrevu: 2, exceptions: [] }];
    d.depensesIrregulieres = an === 2027 ? [{ id: 41, mois: 1, annee: 2027, nom: 'VIGNETTE', montant: 1500, sourceCompte: 'courant' }] : [{ id: 42, mois: 12, annee: 2026, nom: 'CADEAUX', montant: 900, sourceCompte: 'courant' }];
    d.virementsInternes = []; d.transactionsReelles = []; return d;
};
const etat = (date, annees) => {
    const e = J(fx); e.donneesAnnuelles = {}; annees.forEach(a => { e.donneesAnnuelles[a] = budget(a); });
    Object.assign(e.soldesInitiaux, { moisActuel: date.getMonth() + 1, anneeActuelle: date.getFullYear(), jourDePaie: JDP, salaireRecu: false, compteChargesFixes: 'cpt_2', compteChargesVariables: 'courant', assurances_tracker: [] });
    e.comptes = [{ id: 1, label: 'Compte Courant', type: 'courant', solde: 30000, icone: '💳' }, { id: 2, label: 'Compte Annexe', type: 'epargne', solde: 5000, icone: '🏛️' }];
    return JSON.stringify(e);
};
const page0 = html.replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"').replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, '').replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
let ETAT = '{}';
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0], s = (b, t = 'application/json') => { res.writeHead(200, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(page0, 'text/html; charset=utf-8'); if (p === '/vue.js') return s(fs.readFileSync(vueJs), 'text/javascript'); if (p === '/chart.js') return s(fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/finance_data.json') return s(ETAT); return s('{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState', erreurs = [];
const ouvrir = async (jour, annees, opts = { viewport: { width: 1400, height: 1000 } }) => {
    const d = new Date(jour); ETAT = etat(d, annees);
    const ctx = await browser.newContext(opts), page = await ctx.newPage(); page.on('pageerror', e => erreurs.push(String(e))); page.on('dialog', x => x.accept());
    await page.route(/^https:\/\//, r => r.abort()); await page.clock.setFixedTime(d);
    await page.goto(`http://127.0.0.1:${srv.address().port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'), s = a && a.__vue_app__ && a.__vue_app__._instance && a.__vue_app__._instance.setupState; return s && s.moisBudgetaire && s.comptes.some(c => c.label === 'Compte Annexe'); }, null, { timeout: 30000 });
    await page.waitForTimeout(500); return page;
};
const lire = (page) => page.evaluate(async (ST) => {
    const s = eval(ST); s.appMode = 'reel'; s.activeTab = 'pilotage'; await Vue.nextTick(); await Vue.nextTick();
    return { an: s.anneeAffichage, cycle: s.moisBudgetaire.mois + '/' + s.moisBudgetaire.an, taches: s.tachesATraiter.map(t => t.libelle).sort(), file: [...document.querySelectorAll('#pilotage-inbox [data-tache]')].length,
        fixes: s.resteAPayerFixes, parCompte: s.resteAPayerFixesParCompte, annexe: s.mecaniqueCompte('cpt_2').finCycle, courant: s.mecaniqueCompte('cpt_1').finCycle, credits: s.totalCreditsMensuels,
        cree: !!document.querySelector('[data-creer-annee-cycle]'), manque: [...document.querySelectorAll('[data-annee-manquante]')].map(e => e.textContent.replace(/\s+/g, ' ')).join(' ') };
}, ST);

try {
    const [p26, p28, p05, pSans, pTel] = [await ouvrir('2026-12-26T10:00:00', [2026, 2027]), await ouvrir('2026-12-28T10:00:00', [2026, 2027]), await ouvrir('2027-01-05T10:00:00', [2026, 2027]), await ouvrir('2026-12-28T10:00:00', [2026]),
        await ouvrir('2026-12-28T10:00:00', [2026, 2027], { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })];
    const a = await lire(p26), b = await lire(p28), c = await lire(p05);
    v('B. le 26 décembre : budget de décembre, année 2026', a.an === 2026 && a.cycle === '12/2026' && a.fixes === 3700 && a.taches.includes('CADEAUX'), JSON.stringify(a));
    v('C. le 28 décembre : l\'appli s\'ouvre sur 2027, l\'année du cycle en cours, et « À traiter » est là', b.an === 2027 && b.cycle === '1/2027' && b.file > 0 && b.taches.includes('VIGNETTE') && !b.taches.includes('CADEAUX'), JSON.stringify(b));
    v('  → les charges fixes à payer sont celles de 2027 (7 400), pas celles de 2026 (3 700), au total et par compte', b.fixes === 7400 && b.parCompte.cpt_2 === 7400 && b.annexe === 5000 - 7400, JSON.stringify(b));
    v('  → mêmes chiffres le 5 janvier : le changement d\'année ne fait rien bouger', ['fixes', 'annexe', 'courant', 'credits'].every(k => b[k] === c[k]) && JSON.stringify(b.taches) === JSON.stringify(c.taches) && c.an === 2027, JSON.stringify([b, c]));

    //  D. L'appli reste ouverte : le jour change sous elle
    await p26.clock.setFixedTime(new Date('2026-12-27T08:00:00')); await p26.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p26.waitForTimeout(200);
    const d = await lire(p26);
    v('D. restée ouverte du 26 au 27 décembre : le cycle de janvier et l\'année 2027 arrivent sans recharger', d.an === 2027 && d.cycle === '1/2027' && d.fixes === 7400 && d.taches.includes('VIGNETTE'), JSON.stringify(d));

    //  E. 2027 n'existe pas encore : on le dit, et on la crée d'ici
    const e = await lire(pSans);
    v('E. 2027 pas encore créée : l\'écran le dit et propose « Créer 2027 à partir de 2026 »', e.an === 2026 && e.cree && /Le budget 2027 n'existe pas encore/.test(e.manque) && !b.manque, JSON.stringify(e));
    const ePil = await pSans.evaluate(async (ST) => { const s = eval(ST); s.appMode = 'reel'; s.activeTab = 'pilotage'; await Vue.nextTick(); await Vue.nextTick(); await new Promise(r => setTimeout(r, 300));
        const enc = [...document.querySelectorAll('[data-annee-manquante]')].find(e => e.offsetParent); const met = [...document.querySelectorAll('p, h3, span, div')].find(e => e.offsetParent && !e.children.length && e.textContent.trim() === s.meteoFinanciere.titre);
        return { haut: enc ? Math.round(enc.getBoundingClientRect().bottom) : null, meteo: met ? Math.round(met.getBoundingClientRect().top) : null, raison: s.meteoFinanciere.raison }; }, ST);
    v('  → Pilotage : l\'encadré est au-dessus de la Météo, qui ne parle plus d\'un budget « consommé »', ePil.haut !== null && ePil.meteo !== null && ePil.haut <= ePil.meteo && /2027 n’existe pas encore/.test(ePil.raison), JSON.stringify(ePil));
    const eAuj = await pSans.evaluate(async (ST) => { const s = eval(ST); s.choisirModeAffichage('simple'); await Vue.nextTick(); await Vue.nextTick(); const r = !!document.querySelector('[data-aujourdhui] [data-annee-manquante] [data-creer-annee]'); s.choisirModeAffichage('expert'); await Vue.nextTick(); return r; }, ST);
    v('  → l\'écran « Aujourd\'hui » le dit aussi, en haut', eAuj);
    await pSans.click('[data-creer-annee-cycle]'); await pSans.waitForTimeout(300); const e2 = await lire(pSans);
    v('  → un appui : l\'année est créée et la liste revient', e2.an === 2027 && !e2.manque && !e2.cree && e2.file > 0, JSON.stringify(e2));

    //  F. Téléphone : la checklist des Réglages coche dans l'année du cycle
    const f = await pTel.evaluate(async (ST) => {
        const s = eval(ST); s.appMode = 'previsionnel'; s.activeMobileTab = 'parametres'; await Vue.nextTick(); document.querySelectorAll('details').forEach(x => { x.open = true; }); await Vue.nextTick(); await Vue.nextTick();
        const c = document.querySelector('input[aria-label="Reçu : SALAIRE"]'); if (c) { c.click(); await Vue.nextTick(); }
        const t = (y) => Object.keys(s.donneesAnnuelles[y].revenus.salaire.trackerRealise || {}).filter(k => s.donneesAnnuelles[y].revenus.salaire.trackerRealise[k].paye);
        return { trouve: !!c, t26: t(2026), t27: t(2027), txt: (document.querySelector('[data-checklist-ligne]') || {}).textContent };
    }, ST);
    v('F. téléphone, 28 décembre : cocher « Salaire » dans les Réglages l\'écrit dans 2027, sous le cycle de janvier', f.trouve && !f.t26.length && f.t27.length === 1 && /2027-0?1$/.test(f.t27[0]), JSON.stringify(f));

    //  H. Depuis janvier, régulariser un revenu de décembre : écrit dans 2026
    const h = await p05.evaluate(async (ST) => {
        const s = eval(ST); s.pilotageViewedCycle = '12-2026'; await Vue.nextTick(); await Vue.nextTick();
        const det = [...document.querySelectorAll('details')].find(d => /Entrées d'Argent/.test(d.textContent)); if (det) det.open = true; await Vue.nextTick(); await Vue.nextTick();
        const box = det && [...det.querySelectorAll('input[type=checkbox]')].find(i => /LOYER RECU/.test((i.closest('div') || {}).textContent || '')); if (box) { box.click(); await Vue.nextTick(); }
        const t = (y) => s.donneesAnnuelles[y].revenus.appart.trackerRealise || {}; const o = { trouve: !!box, t26: JSON.parse(JSON.stringify(t(2026))), t27: JSON.parse(JSON.stringify(t(2027))) }; s.pilotageViewedCycle = null; return o;
    }, ST);
    const k26 = Object.keys(h.t26)[0];
    v('H. en janvier, un revenu de décembre coché dans le cycle passé s\'écrit dans 2026 (1 000), rien dans 2027', h.trouve && /^2026-12$/.test(k26 || '') && h.t26[k26].montantPaye === 1000 && !Object.keys(h.t27).length, JSON.stringify(h));

    //  G. Un bloc qui plante : un message calme, qui ne touche pas aux données
    const g = await p28.evaluate(() => {
        const app = document.querySelector('#app').__vue_app__; app.config.errorHandler(new Error('essai <b>x</b>'), null, 'render'); app.config.errorHandler(new Error('essai <b>x</b>'), null, 'render');
        const L = [...document.querySelectorAll('[data-erreur-affichage]')], r = L[0] && L[0].getBoundingClientRect(), t = L[0] ? L[0].textContent : ''; const o = { n: L.length, t, part: r && Math.round(r.height / innerHeight * 100), gras: !!(L[0] && L[0].querySelector('[data-detail] b')) };
        if (L[0]) L[0].querySelector('[data-fermer]').click(); return { ...o, reste: document.querySelectorAll('[data-erreur-affichage]').length };
    });
    v('G. erreur d\'affichage : un seul message, « vos données ne sont pas touchées », sans couvrir l\'écran, et « Fermer » le retire',
      g.n === 1 && /données ne sont pas touchées/.test(g.t) && /Recharger la page/.test(g.t) && !/Réinitialiser/.test(g.t) && /v\d+\.\d+/.test(g.t) && g.part < 40 && !g.gras && g.reste === 0, JSON.stringify(g));
    v('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
} catch (x) { v('exécution sans exception', false, x && x.stack || x); }
await browser.close(); srv.close(); fin();
