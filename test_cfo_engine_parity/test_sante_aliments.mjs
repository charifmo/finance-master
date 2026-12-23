/**
 * Santé v1.34 — LA BASE D'ALIMENTS MAROCAINE, LES UNITÉS, MES PLATS COMPOSÉS : la base elle-même (cohérence des valeurs),
 * puis dans un vrai navigateur sur le vrai PHP : recherche (darija en lettres latines), filtres type / cuisine, portions,
 * ml, plat composé enregistré (et relu par le serveur) puis noté en un clic. Décor FICTIF.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
const require = createRequire(import.meta.url);
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(92)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
console.log('\n  SANTÉ — LA BASE D\'ALIMENTS MAROCAINE, LES UNITÉS, MES PLATS COMPOSÉS\n  ' + '─'.repeat(92));

//  A. la base
const B = JSON.parse(fs.readFileSync(path.join(RACINE, 'sante/aliments.json'), 'utf8')), A = B.aliments, noms = Object.keys(A);
const maroc = noms.filter(k => A[k].cuisine === 'marocaine');
v(`A. la base : ${noms.length} aliments dont ${maroc.length} marocains (≥ 250 / ≥ 100)`, noms.length >= 250 && maroc.length >= 100);
const malRanges = noms.filter(k => !B.types[A[k].type] || !B.cuisines[A[k].cuisine]);
v('  → chaque aliment a un type et une cuisine connus (filtres)', malRanges.length === 0, malRanges);
const incoherents = noms.filter(k => { const a = A[k], c = 4 * a.prot + 4 * a.glu + 9 * a.lip + 2 * a.fib; return Math.abs(c - a.kcal) > Math.max(30, 0.2 * a.kcal); });
v('  → calories cohérentes avec protéines, glucides, lipides (4 / 4 / 9 kcal par g) pour tous', incoherents.length === 0, incoherents);
const vus = new Map(), doublons = [];
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9%]+/g, ' ').trim();
for (const k of noms) for (const x of [k, ...(A[k].alias || [])]) { const n = norm(x); if (vus.has(n) && vus.get(n) !== k) doublons.push(x); vus.set(n, k); }
v('  → aucun nom ou alias en double (un mot = un seul aliment)', doublons.length === 0, doublons);
v('  → les classiques : harira (bol), msemen, baghrir, atay (verre, ml), couscous 7 légumes, pastilla, chebakia, amlou',
  ['harira', 'msemen', 'baghrir', 'thé à la menthe sucré', 'couscous 7 légumes', 'pastilla poulet', 'chebakia', 'amlou'].every(k => A[k]) && A.harira.portions.bol === 300 && A['thé à la menthe sucré'].densite === 1);

const pw = (() => { try { return require('playwright-core'); } catch { return null; } })(), vueJs = (() => { try { return require.resolve('vue/dist/vue.global.js'); } catch { return null; } })();
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'), chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  navigateur ignoré (playwright-core, vue, chart.js ou Chromium absent)'); process.exit(ko ? 1 : 0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-alim-')), DATA = path.join(tmp, 'sante_data.json');
fs.writeFileSync(DATA, JSON.stringify({ profil: { nom: 'TESTEUR', naissance: '1982-01-01', sexe: 'H' } }));
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const portOff = port + 1600;
const offFaux = spawn('php', ['-S', `127.0.0.1:${portOff}`, path.join(ICI, 'fixtures/off_faux.php')], { stdio: 'ignore' });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: DATA, SANTE_OFF_URL: `http://127.0.0.1:${portOff}`, SANTE_OFF_SEARCH_URL: `http://127.0.0.1:${portOff}` }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/sante/`;
for (let i = 0; i < 50; i++) { try { await fetch(U + 'biomarqueurs.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const erreurs = [];
const ST = () => document.querySelector('#app').__vue_app__._instance.setupState;
try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
    page.on('pageerror', e => erreurs.push(String(e)));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    //  le mot de passe du site (Caddy) : envoyé tout seul par le navigateur en production
    await page.route('**/sante_off.php*', r => r.continue({ headers: { ...r.request().headers(), authorization: 'Basic ' + Buffer.from('testeur:x').toString('base64') } }));
    await page.route('**/sante_pont_commande.php', r => r.fulfill({ body: '{"ok":true,"intervalle_min":60}', contentType: 'application/json' }));
    await page.goto(U, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
    await page.click('[data-onglet="nutrition"]');

    await page.fill('[data-recherche-aliment]', 'bghrir');
    v('B. recherche en darija (« bghrir ») → baghrir', (await page.$$eval('[data-aliment]', l => l.map(x => x.getAttribute('data-aliment')))).includes('baghrir'));
    //  v1.40 — recherche tolérante : voyelles de la darija, fautes de frappe
    const premier = async (q) => { await page.fill('[data-recherche-aliment]', q); return page.evaluate(() => (document.querySelector('#app').__vue_app__._instance.setupState.resultatsAliments[0] || {}).nom); };
    const t1 = [await premier('msmen'), await premier('hrira'), await premier('bgrir'), await premier('atai'), await premier('pastila'), await premier('zzzzq')];
    v('B2. recherche tolérante : msmen → msemen, hrira → harira, bgrir → baghrir, atai → thé à la menthe, pastila → pastilla ; « zzzzq » → rien', JSON.stringify(t1) === JSON.stringify(['msemen', 'harira', 'baghrir', 'thé à la menthe sucré', 'pastilla poulet', null]), t1);
    await page.fill('[data-recherche-aliment]', '');
    await page.fill('[data-repas-texte]', 'msmen 2 pièce');
    const corr = await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.repasItems.map(i => [i.nom, i.g, i.connu, i.corrigeDe]));
    v('  → dans la saisie du repas : « msmen 2 pièce » compris comme msemen (160 g), et c’est dit', JSON.stringify(corr) === JSON.stringify([['msemen', 160, true, 'msmen']]) && /compris ainsi/.test(await page.textContent('[data-repas-apercu]')), corr);
    await page.fill('[data-repas-texte]', '');
    await page.selectOption('[data-filtre-type]', 'patisseries'); await page.selectOption('[data-filtre-cuisine]', 'marocaine');
    const pat = await page.evaluate(() => { const s = document.querySelector('#app').__vue_app__._instance.setupState; return s.resultatsAliments.map(a => [a.type, a.cuisine]); });
    v(`  → filtres « Pâtisseries » + « Marocaine » : ${pat.length} résultats, tous de ce type et de cette cuisine`, pat.length >= 8 && pat.every(([t, c]) => t === 'patisseries' && c === 'marocaine'), pat.slice(0, 3));
    await page.selectOption('[data-filtre-type]', ''); await page.selectOption('[data-filtre-cuisine]', '');

    await page.fill('[data-repas-texte]', 'harira 1 bol, thé à la menthe sucré 240 ml, msemen 2 pièce, dattes 3 pièce');
    const it = await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.repasItems.map(i => [i.nom, i.g, i.kcal, i.connu]));
    v('C. unités : harira 1 bol = 300 g (180 kcal), atay 240 ml = 240 g (96 kcal), msemen 2 pièces = 160 g, dattes 3 = 24 g',
      JSON.stringify(it) === JSON.stringify([['harira', 300, 180, true], ['thé à la menthe sucré', 240, 96, true], ['msemen', 160, 576, true], ['dattes', 24, 68, true]]), it);
    await page.fill('[data-repas-texte]', 'harira 2 assiette');
    v('  → une unité inconnue pour l’aliment est dite (et le repas ne peut pas être noté)', /unité inconnue/.test(await page.textContent('[data-repas-apercu]')) && await page.isDisabled('[data-repas-ajouter]'));
    await page.fill('[data-repas-texte]', '');
    await page.fill('[data-recherche-aliment]', 'harira');
    await page.click('[data-aliment="harira"] [data-ajouter-portion="bol"]');
    v('  → « + 1 bol » depuis la base : ajouté à la saisie du repas', await page.inputValue('[data-repas-texte]') === 'harira 1 bol');
    await page.fill('[data-repas-texte]', 'salade 150, poulet 120, pain d\'orge 60');
    v('  → l’ancienne saisie en grammes reste identique (salade, poulet, pain d’orge : 359 kcal)', /359 kcal/.test(await page.textContent('[data-repas-score]')));
    await page.fill('[data-repas-texte]', '');

    await page.fill('[data-plat-nom]', 'Couscous de maman');
    await page.fill('[data-plat-texte]', 'couscous graine cuite 600, agneau cuit 400, carotte 300, navet cuit 200, pois chiches cuits 1 bol, huile d\'olive 3 cuillère');
    await page.fill('[data-plat-portions]', '4');
    v('D. composer un plat : aperçu « plat entier 1 730 g · … kcal → par portion »', /Plat entier : 1\s?730 g/.test(await page.textContent('[data-plat-apercu]')), await page.textContent('[data-plat-apercu]'));
    await page.click('[data-plat-enregistrer]');
    await page.waitForFunction(() => /enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent) && JSON.stringify(document.querySelector('#app').__vue_app__._instance.setupState.etat.mes_plats).includes('maman'), null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    const f = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    v('  → enregistré dans « mes plats » ET gardé par le serveur (6 ingrédients, 4 portions)', f.mes_plats && f.mes_plats[0] && f.mes_plats[0].nom === 'Couscous de maman' && f.mes_plats[0].items.length === 6 && f.mes_plats[0].portions_nb === 4, f.mes_plats);
    await page.click('[data-plat="Couscous de maman"] [data-plat-noter]');
    const r = await page.evaluate(() => { const s = document.querySelector('#app').__vue_app__._instance.setupState; return s.jour.repas.map(x => [x.items[0].nom, x.items[0].g, x.items[0].kcal]); });
    const P = f.mes_plats[0].items.reduce((t, i) => t + i.g, 0);
    v('  → « ➕ Noter » en un clic : un repas d’1 portion (¼ du plat) ajouté au jour', r.length === 1 && r[0][0] === 'Couscous de maman' && Math.abs(r[0][1] - P / 4) < 1, r);
    await page.fill('[data-recherche-aliment]', ''); await page.check('[data-filtre-perso]');
    v('  → le plat apparaît dans la base, filtre « ⭐ Mes plats », avec « Noter 1 portion »', (await page.$$('[data-aliment="Couscous de maman"] [data-noter-un-clic]')).length === 1);
    await page.fill('[data-plat-nom]', 'harira'); await page.fill('[data-plat-texte]', 'lentilles cuites 100'); await page.click('[data-plat-enregistrer]');
    v('  → un nom déjà pris par la base est refusé', /existe déjà/.test(await page.textContent('[data-plat-message]')));
    //  F. v1.35 — Open Food Facts (faux serveur, produits fictifs)
    await page.uncheck('[data-filtre-perso]'); await page.fill('[data-recherche-aliment]', 'jben');
    await page.waitForFunction(() => document.querySelectorAll('[data-off-produit]').length > 0, null, { timeout: 10000 });   // sans clic : la recherche part seule
    const prods = await page.$$eval('[data-off-produit]', l => l.map(x => x.getAttribute('data-off-produit')));
    v('F. Open Food Facts, AUTOMATIQUE dès 3 lettres (moteur rapide en panne → recherche classique) : 3 produits avec calories (celui sans valeurs écarté), le marocain en tête, marque dans le nom', prods.length === 3 && prods[0] === 'Jben frais — Fromagerie Test', prods);
    const kj = await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.off.produits.find(p => /kJ/.test(p.nom)).kcal);
    v('  → énergie donnée seulement en kJ : convertie (1 255 kJ = 300 kcal)', kj === 300, kj);
    await page.fill('[data-repas-texte]', '');
    await page.click('[data-off-produit="Jben frais — Fromagerie Test"] [data-off-ajouter]');
    const itOff = await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.repasItems.map(i => [i.nom, i.g, i.kcal, i.connu]));
    v('  → « + 100 g » : le produit gardé dans « mes aliments » et ajouté au repas (190 kcal)', JSON.stringify(itOff) === JSON.stringify([['Jben frais — Fromagerie Test', 100, 190, true]]), itOff);
    await page.fill('[data-recherche-aliment]', 'oreo');
    await page.waitForFunction(() => document.querySelector('[data-off-produit="Oreo Original"]'), null, { timeout: 10000 });
    const oreo = await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.off.produits[0]);
    v('  → « oreo » (moteur rapide) : Oreo Original, 474 kcal, portion 11 g, marqué raffiné (38 g de sucres)', oreo.kcal === 474 && oreo.portions.portion === 11 && oreo.raffine === true, oreo);
    await page.fill('[data-repas-texte]', '');
    await page.fill('[data-off-code]', '6111111111111'); await page.click('[data-off-chercher]');
    await page.waitForFunction(() => document.querySelector('[data-off-produit="Lben entier — Laiterie Test"]'), null, { timeout: 10000 });
    v('  → par code-barres : le produit trouvé (lben, portion 250 g)', await page.isVisible('[data-off-produit="Lben entier — Laiterie Test"]'));
    await page.waitForFunction(() => /enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent), null, { timeout: 10000 }); await page.waitForTimeout(1500);
    const f2 = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    v('  → « mes aliments » gardé par le serveur (nom, marque, code, valeurs)', (f2.mes_aliments || []).some(a => a.nom === 'Jben frais — Fromagerie Test' && a.code === '6111111111112' && a.kcal === 190), f2.mes_aliments);
    v('E. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
} catch (e) { v('exécution sans exception', false, String(e && e.stack || e)); }
finally {
    await browser.close(); php.kill(); offFaux.kill();
    for (const x of fs.readdirSync(tmp)) { const p = path.join(tmp, x); if (fs.statSync(p).isFile()) fs.unlinkSync(p); }
}
console.log('  ' + '─'.repeat(92));
console.log(`  ${ko ? '❌ ÉCHEC' : '✅ TOUT PASSE'} — ${ko} contrôle(s) en échec\n`);
process.exit(ko ? 1 : 0);
