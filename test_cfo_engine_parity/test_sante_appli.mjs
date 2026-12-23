/**
 * Santé Master — L'APPLI DANS UN VRAI NAVIGATEUR, SUR LE VRAI PHP (php -S) : accueil, démo, 5 onglets, Gilbert,
 * indicateurs, import d'un bilan, repas et checklist, pesée et projection, CSV Samsung, import du dossier,
 * enregistrement réel (fichier), conflit entre deux onglets (409), API du Médecin-Chef IA, webhook Samsung (jeton).
 * Décor FICTIF.
 */
import fs from 'node:fs';
import { twCompiler } from './tw_cache.mjs';   // v37.109 : Tailwind compilé une fois pour toutes les suites
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
const require = createRequire(import.meta.url);
let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(78)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
const section = async (nom, f) => { try { await f(); } catch (e) { v(`${nom} : exécution sans exception`, false, String(e && e.stack || e).slice(0, 300)); } };
console.log('\n  SANTÉ MASTER — L\'APPLI, LE STOCKAGE, L\'API, LE WEBHOOK\n  ' + '─'.repeat(80));
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js');
const chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  ignoré (playwright-core, vue, chart.js ou Chromium absent)'); process.exit(0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-')), DATA = path.join(tmp, 'sante_data.json'), JETON = 'jeton-de-test-' + Math.random().toString(16).slice(2);
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: DATA, SANTE_SAMSUNG_TOKEN: JETON }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/sante/`;
for (let i = 0; i < 50; i++) { try { await fetch(U + 'biomarqueurs.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
const erreurs = [];
const ouvrir = async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
    page.on('pageerror', e => erreurs.push(String(e)));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await page.route('**/webhook/**', r => r.abort());
    await page.goto(U, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
    return page;
};
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
const lireFichier = () => JSON.parse(fs.readFileSync(DATA, 'utf8'));
//  Correctif — « enregistré » est aussi l'état d'AVANT la modification : attendre seulement ce mot rend la main trop tôt si l'action est
//  asynchrone (chargement de la démo, lecture d'un fichier par FileReader…) et le test lisait alors le fichier avant l'écriture.
//  On attend donc d'abord l'EFFET dans l'appli (`condition`, évaluée dans la page), PUIS l'enregistrement qui en découle.
const attendreEnregistre = (page) => page.waitForFunction(() => /enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent), null, { timeout: 10000 });
const attendreEffetPuisEnregistre = async (page, condition, arg) => { await page.waitForFunction(condition, arg, { timeout: 10000 }); await attendreEnregistre(page); };   // l'effet visible ⇒ le watcher a déjà passé le bandeau à « modifié »

try {
    const page = await ouvrir();
    await section('A', async () => {
        v('A. premier lancement : accueil « Importer mon dossier » / « Charger la démo », avertissement médical', await page.isVisible('[data-accueil]') && await page.isVisible('[data-avertissement]'));
        await page.click('[data-charger-demo]'); await attendreEffetPuisEnregistre(page, (ST) => eval(ST).etat.bilans.length === 2, ST);
        const f = lireFichier();
        v('  → démo chargée et ENREGISTRÉE par save_sante.php (fichier), profil fictif', f.bilans.length === 2 && /TESTEUR/.test(f.profil.nom) && !(await page.isVisible('[data-accueil]')), f.profil);
        const onglets = await page.$$eval('[data-onglet]', l => l.map(x => x.textContent.trim()));
        v('  → les 8 onglets (v1.39 : « Samsung & Poids » séparé en Activité, Corps, Synchro & imports)', onglets.length === 8 && /Tableau de bord/.test(onglets[0]) && /Activité/.test(onglets[1]) && /Nutrition/.test(onglets[2]) && /Corps/.test(onglets[3]) && /Analyses/.test(onglets[4]) && /Plans/.test(onglets[5]) && /Médecin-Chef/.test(onglets[6]) && /Synchro/.test(onglets[7]), onglets);
    });
    await section('B', async () => {
        await page.click('[data-onglet="analyses"]'); await page.waitForTimeout(300);
        v('B. Analyses : badge « 🧬 Profil Gilbert » (bilirubine haute, ASAT/ALAT/GGT normales), pas d\'alerte rouge', /Profil Gilbert/.test(await page.textContent('[data-badge-gilbert]')) && !(await page.$('[data-alerte-bilirubine]')));
        v('  → indicateurs calculés : TG/HDL 4,76 ; HOMA-IR 3,14 ; TyG affiché', (await page.textContent('[data-ind-tg-hdl]')).trim() === '4,76' && (await page.textContent('[data-ind-homa]')).trim() === '3,14' && /^\d/.test((await page.textContent('[data-ind-tyg]')).trim()));
        v('  → SCORE2 : 3,2 % « élevé » (46 ans : seuils 2,5 / 7,5)', /3,2 %/.test(await page.textContent('[data-score2]')) && /élevé/.test(await page.textContent('[data-score2]')));
        v('  → triglycérides en rouge (au-dessus de la norme), cible « < 1,5 » affichée (virgule française)', /rose/.test(await page.getAttribute('[data-cellule="tg|2026-04-20"]', 'class')) && /< 1,5/.test(await page.textContent('[data-marqueur="tg"]')));
        await page.click('[data-merlin]'); await page.click('[data-marqueur="tg"]'); await page.waitForTimeout(300);
        const ex = await page.textContent('[data-explication]');
        v('  → 🪄 Merlin sur les triglycérides : rôle, explication du « haut », leviers, impact du protocole', /Graisses circulantes/.test(ex) && /résistance à l'insuline/.test(ex) && /Séquençage/.test(ex) && /protocole actuel/.test(ex), ex.slice(0, 200));
        v('  → le graphique du biomarqueur est dessiné (Chart.js)', await page.evaluate(() => !!Chart.getChart(document.getElementById('graphMarqueur'))));
    });
    await section('C', async () => {
        await page.click('[data-ouvrir-import]');
        await page.fill('[data-import-texte]', 'Bilan du 01/10/2026\nTriglycérides 1.62 g/L < 1.50\nHDL 0.44 g/L > 0.40\nVitamine D 33 ng/mL > 30\nGlycémie 0.95 g/L 0.70 - 1.10');
        await page.click('[data-analyser-bilan]'); await page.waitForTimeout(200);
        v('C. import d\'un bilan collé : date lue (01/10/2026), 4 biomarqueurs reconnus', (await page.inputValue('[data-apercu-date]')) === '2026-10-01' && /4 biomarqueur/.test(await page.textContent('[data-apercu-compte]')));
        await page.click('[data-ajouter-bilan]'); await attendreEffetPuisEnregistre(page, (ST) => eval(ST).etat.bilans.length === 3, ST);
        const f = lireFichier();
        v('  → ajouté et enregistré ; il devient le dernier bilan (TG/HDL recalculé : 3,68)', f.bilans.length === 3 && f.bilans[2].date === '2026-10-01' && (await page.textContent('[data-ind-tg-hdl]')).trim() === '3,68');
    });
    await section('D', async () => {
        await page.evaluate((ST) => { eval(ST).dateJour = '2026-11-03'; }, ST);
        await page.click('[data-onglet="nutrition"]');
        await page.selectOption('[data-repas-moment]', 'dejeuner'); await page.check('[data-repas-marche]');
        await page.fill('[data-repas-texte]', "salade 150, poulet 120, pain d'orge 60"); await page.waitForTimeout(200);
        v('D. repas « salade → poulet → pain d\'orge » + marche : score 100, 359 kcal (table des aliments)', /100\/100/.test(await page.textContent('[data-repas-score]')) && /359 kcal/.test(await page.textContent('[data-repas-score]')));
        await page.click('[data-repas-ajouter]'); await page.waitForTimeout(200);
        await page.fill('[data-repas-texte]', 'mie de pain 60, biscuits 30, poulet 100'); await page.waitForTimeout(200);
        v('  → « mie de pain → biscuits → poulet », sans marche : 10/100 (malus raffiné, glucides en premier)', /10\/100/.test(await page.textContent('[data-repas-score]')));
        await page.click('[data-onglet="pilotage"]'); await page.waitForTimeout(200);
        v('  → la checklist coche « déjeuner séquencé » et « marche après le déjeuner »', await page.isChecked('[data-check="dej_seq"] input') && await page.isChecked('[data-check="dej_marche"] input'));
        await page.fill('[data-saisie-zone2]', '42'); await page.press('[data-saisie-zone2]', 'Tab'); await page.check('[data-saisie-machines]');
        //  attente sur l'ÉTAT de l'appli (pas sur une durée) : la saisie est validée au « change », puis Vue redessine la case et le compteur.
        //  Pas de .catch : si l'état n'arrive jamais, c'est le contrôle qui le dit (avec les valeurs), pas une attente muette.
        const zoneEtat = () => page.evaluate((ST) => { const j = eval(ST).jour; return { min: j.activite.zone2_min, case: j.checklist.zone2, machines: j.activite.machines, domCase: document.querySelector('[data-check="zone2"] input').checked, domSemaine: document.querySelector('[data-machines-semaine]').textContent }; }, ST);
        await page.waitForFunction((ST) => { const j = eval(ST).jour; return j.activite.zone2_min === 42 && j.checklist.zone2 === true && j.activite.machines === true
            && document.querySelector('[data-check="zone2"] input').checked && /1\/2 séances/.test(document.querySelector('[data-machines-semaine]').textContent); }, ST, { timeout: 5000 })
            .catch(async () => { v('  → (diagnostic) la saisie Zone 2 n\u2019est jamais arrivée dans l\u2019état', false, await zoneEtat()); });
        const z = [await page.isChecked('[data-check="zone2"] input'), await page.textContent('[data-machines-semaine]')];
        v('  → Zone 2 à 42 min coche la case ; 1 séance machines cette semaine', z[0] && /1\/2 séances/.test(z[1]), z);
        // v1.4 — la course qui rendait le contrôle ci-dessus intermittent, rendue certaine : une sauvegarde (re-rendu)
        //   atterrit PENDANT la frappe, avant la sortie du champ. Avant : le champ revenait à vide, la saisie était perdue.
        await attendreEnregistre(page);
        await page.evaluate((ST) => { eval(ST).etat.objectifs.note_essai = 1; }, ST);
        await page.fill('[data-saisie-pas]', '4321');
        await page.waitForFunction(() => /modifié/.test(document.querySelector('[data-statut-sauvegarde]').textContent), null, { timeout: 3000 });
        await attendreEnregistre(page);
        const tape = await page.inputValue('[data-saisie-pas]');
        await page.press('[data-saisie-pas]', 'Tab');
        v('  → une sauvegarde qui tombe pendant la frappe n\'efface pas la saisie (pas : 4 321)', tape === '4321' && (await page.textContent('[data-pas]')).replace(/\D/g, '') === '4321', [tape, await page.textContent('[data-pas]')]);
        v('  → bilan énergétique : 359 kcal ingérées, métabolisme de base calculé (taille + pesée)', /359 kcal/.test(await page.textContent('[data-kcal-ingerees]')) && !/—/.test(await page.textContent('[data-bilan-net]')));
    });
    await section('E', async () => {
        await page.click('[data-onglet="poids"]'); await page.fill('[data-pesee]', '97.2'); await page.click('[data-ajouter-pesee]'); await page.waitForTimeout(300);
        v('E. pesée 97,2 kg ajoutée ; projection vers 85 kg avec une date', (await page.textContent('[data-poids-actuel]')).includes('97,2') && /\d{4}/.test(await page.textContent('[data-projection]')));
        v('  → la courbe de poids est dessinée', await page.evaluate(() => !!Chart.getChart(document.getElementById('graphPoids'))));
        const csv = path.join(tmp, 'samsung.csv'); fs.writeFileSync(csv, 'date,step_count,active_calorie,weight\n2026-11-01,10450,612,97.4\n2026-11-02,8200,480,\n');
        await page.setInputFiles('[data-import-csv]', csv); await attendreEffetPuisEnregistre(page, () => /2 jour/.test((document.querySelector('[data-message-csv]') || {}).textContent || ''));
        const f = lireFichier();
        v('  → CSV Samsung Health : 2 jours importés (pas, kcal actives), la pesée du 01/11 rejoint la courbe', /2 jour/.test(await page.textContent('[data-message-csv]')) && f.journal['2026-11-01'].samsung.pas === 10450 && f.poids.some(p => p.date === '2026-11-01' && p.source === 'samsung'));
    });
    await section('F', async () => {
        const autre = await ouvrir();
        await autre.evaluate((ST) => { eval(ST).etat.objectifs.poids_kg = 88; }, ST); await attendreEnregistre(autre);
        await page.evaluate((ST) => { eval(ST).etat.objectifs.poids_kg = 80; }, ST);
        await page.waitForFunction(() => /modifié ailleurs/.test(document.querySelector('[data-statut-sauvegarde]').textContent), null, { timeout: 8000 });
        v('F. deux onglets : le second enregistre, le premier (périmé) est REFUSÉ (409) au lieu d\'écraser', lireFichier().objectifs.poids_kg === 88);
        await autre.close();
    });
    await section('G', async () => {
        const L = await (await fetch(U + 'sante_api.php?lecture=1&date=2026-11-03')).json();
        v('G. API du CMO, lecture : dernier bilan avec statuts et indicateurs, règle « tu lis, tu ne calcules pas »', L.dernier_bilan.date === '2026-10-01' && L.dernier_bilan.valeurs['Triglycérides'].statut === 'haut' && /ne calcules pas/.test(L.regle), L.dernier_bilan);
        const appel = (calls, mode) => fetch(U + 'sante_api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ calls, mode }) }).then(r => r.json());
        const avant = lireFichier().supplements.length;
        const sim = await appel([{ function: 'update_supplement_protocol', args: { action: 'add', nom: 'Inositol', dose: '2 g' } }], 'simulate');
        v('  → simulate : compte rendu, RIEN d\'écrit', sim.status === 'ok' && sim.enregistre === false && lireFichier().supplements.length === avant);
        const com = await appel([{ function: 'update_supplement_protocol', args: { action: 'add', nom: 'Inositol', dose: '2 g' } }], 'commit');
        v('  → commit : écrit', com.status === 'ok' && com.enregistre === true && lireFichier().supplements.some(s => s.nom === 'Inositol'));
        const hors = await appel([{ function: 'prescrire', args: {} }], 'commit');
        v('  → hors catalogue : refusé', hors.status === 'error' && hors.journal[0].erreur === 'ERROR_OUT_OF_CATALOG');
    });
    await section('H', async () => {
        const post = (corps, jeton) => fetch(U + 'sync_samsung.php', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(jeton ? { 'X-Sante-Token': jeton } : {}) }, body: JSON.stringify(corps) });
        const r1 = await post({ date: '2026-11-03', steps: 11000 }, null), r2 = await post({ date: '2026-11-03', steps: 11000 }, 'mauvais');
        v('H. webhook Samsung sans jeton ou avec un mauvais jeton : 403, rien d\'écrit', r1.status === 403 && r2.status === 403 && !(lireFichier().journal['2026-11-03'] || {}).samsung?.pas);
        const r3 = await post([{ date: '2026-11-03', steps: 11000, active_calories: 640, resting_heart_rate: 60, sleep_minutes: 412, weight: 97.0 }, { date: '2026-11-02', steps: 8300 }], JETON);
        const j3 = await r3.json(), f = lireFichier();
        v('  → bon jeton, 2 jours au format Health Connect : pas, kcal, FC repos, sommeil, poids écrits', r3.status === 200 && j3.jours === 2 && f.journal['2026-11-03'].samsung.pas === 11000 && f.journal['2026-11-03'].samsung.sommeil_min === 412 && f.poids.some(p => p.date === '2026-11-03' && p.kg === 97), j3);
        const r4 = await post({ date: '2026-11-03', resting_heart_rate: 400 }, JETON);
        v('  → valeur hors bornes (FC 400) : 422, rien d\'écrit', r4.status === 422 && lireFichier().journal['2026-11-03'].samsung.fc_repos === 60);
    });
    await section('I', async () => {
        fs.rmSync(DATA, { force: true });
        const p2 = await ouvrir();
        const dossier = path.join(tmp, 'dossier_fictif.json');
        fs.writeFileSync(dossier, JSON.stringify({ profil: { nom: 'PERSONNE FICTIVE', sexe: 'H', naissance: '1975-02-02' }, objectifs: { poids_kg: 80 }, bilans: [{ date: '2026-01-10', valeurs: { tg: { v: 1.2 } } }], poids: [], journal: {}, supplements: [], protocole: [] }));
        await p2.setInputFiles('[data-import-dossier]', dossier); await attendreEffetPuisEnregistre(p2, () => /1 bilan/.test((document.querySelector('[data-message-import]') || {}).textContent || ''));
        v('I. « Importer mon dossier » (.json) : profil et bilans chargés et enregistrés', /1 bilan/.test(await p2.textContent('[data-message-import]')) && lireFichier().profil.nom === 'PERSONNE FICTIVE');
        await p2.close();
    });
    await section('J', async () => {
        //  « non enregistré » : le serveur refuse (dossier non inscriptible) — la page dit pourquoi et propose de réessayer
        const p3 = await ouvrir();
        let casse = true;
        await p3.route('**/save_sante.php', r => casse && r.request().method() === 'POST'
            ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, erreur: 'écriture impossible — base : indisponible ; fichier : PHP ne peut pas écrire dans /var/www/finance/sante' }) })
            : r.continue());
        await p3.evaluate((ST) => { eval(ST).etat.profil.nom = 'PERSONNE ESSAI ERREUR'; }, ST);
        await p3.waitForSelector('[data-erreur-sauvegarde]', { timeout: 8000 });
        const msg = await p3.textContent('[data-erreur-sauvegarde]'), statut = await p3.textContent('[data-statut-sauvegarde]');
        v('J. le serveur refuse l\u2019écriture : « non enregistré », la RAISON est écrite dans la page (le dossier concerné)', /non enregistré/.test(statut) && /PHP ne peut pas écrire dans \/var\/www\/finance\/sante/.test(msg) && /ne la fermez pas/.test(msg), [statut, msg]);
        casse = false;
        await p3.click('[data-reessayer]');
        await p3.waitForFunction(() => /enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent) && !/non enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent) && !document.querySelector('[data-erreur-sauvegarde]'), null, { timeout: 8000 });
        v('  → « ↻ Réessayer » une fois le serveur réparé : enregistré, le bandeau disparaît, rien n\u2019a été perdu', lireFichier().profil.nom === 'PERSONNE ESSAI ERREUR', lireFichier().profil);
        await p3.close();
    });
    await section('K', async () => {
        //  v1.4 — plusieurs fichiers d'un coup (texte, photo → OCR), date trouvée seule, chaque valeur liée à son document,
        //  modification et suppression ligne par ligne, document supprimé avec ses valeurs, grand ménage confirmé, plans.
        fs.rmSync(DATA, { force: true });
        const p4 = await ouvrir();
        await p4.click('[data-charger-demo]'); await p4.waitForTimeout(300); await attendreEnregistre(p4);
        await p4.evaluate(() => { window.Tesseract = { recognize: async () => ({ data: { text: 'LABO FICTIF\nPrélevé le 15/05/2026\nVitamine D 27.5 ng/mL > 30\nTSHus 1.400 µUI/mL 0.27 - 4.20' } }) }; });
        const fa = path.join(tmp, 'bilan_a.txt'), fb = path.join(tmp, 'bilan_b.txt'), fp = path.join(tmp, 'photo.jpg');
        fs.writeFileSync(fa, 'Dossier ouvert le : 15−05−2026\nMr TESTEUR Fictif\nNé le 02/02/1980\n Prélevé le : 15−05−2026 à 09:29   Réf dossier: 1234\nEdité le : 21−05−2026\nAntériorités du 20/02/2025\nHématies 5.06 T/L (4.28−6.00) 5.17\nTriglycérides 2.17 g/L < 1.50\nHémoglobine glyquée HbA1c 5.8 % 4.0 – 5.6\n');
        fs.writeFileSync(fb, 'Résultats du 12/09/2026\nHDL 0.44 g/L > 0.40\nTriglycérides 1.62 g/L < 1.50\n');
        fs.writeFileSync(fp, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
        await p4.click('[data-onglet="analyses"]'); await p4.click('[data-ouvrir-import]');
        await p4.setInputFiles('[data-import-fichier]', [fa, fb, fp]);
        await p4.waitForFunction(() => document.querySelectorAll('[data-apercu-bilan] [data-apercu-date]').length === 3, null, { timeout: 8000 });
        const ap = await p4.$$eval('[data-apercu-bilan]', l => l.map(x => [x.getAttribute('data-apercu-nom'), x.querySelector('[data-apercu-date]').value, x.querySelector('[data-apercu-compte]').textContent]));
        v('K. 3 fichiers d\'un coup (2 textes + 1 photo lue par OCR) : 3 aperçus', ap.length === 3 && ap.map(x => x[0]).join() === 'bilan_a.txt,bilan_b.txt,photo.jpg', ap);
        v('  → date trouvée seule : PRÉLÈVEMENT 15/05/2026 (tirets « − » du PDF ; ni naissance, ni antériorité 20/02/2025, ni édition)', ap[0][1] === '2026-05-15' && /Prélevé/.test(await p4.textContent('[data-apercu-bilan] [data-apercu-date-source]')), ap);
        v('  → « Résultats du 12/09/2026 » ; la photo : 15/05/2026', ap[1][1] === '2026-09-12' && ap[2][1] === '2026-05-15', ap);
        v('  → HbA1c lue 5,8 (pas le « 1 » de « A1c ») ; 3 + 2 + 2 biomarqueurs', /^3 /.test(ap[0][2]) && /^2 /.test(ap[1][2]) && /^2 /.test(ap[2][2]) && await p4.inputValue('[data-apercu-bilan] [data-apercu-valeur="hba1c"] input') === '5.8', ap);
        await p4.click('[data-ajouter-tous]'); await p4.waitForTimeout(200); await attendreEnregistre(p4);
        let f = lireFichier(), b15 = f.bilans.find(b => b.date === '2026-05-15');
        const docA = b15 && b15.documents.find(d => d.nom === 'bilan_a.txt'), docP = b15 && b15.documents.find(d => d.nom === 'photo.jpg');
        v('  → « Ajouter les 3 » : 2 bilans créés ; le 15/05 réunit 2 documents, chaque valeur garde le sien (enregistré)', f.bilans.length === 4 && docA && docP && b15.valeurs.tg.doc === docA.id && b15.valeurs.vitd.doc === docP.id && f.bilans.some(b => b.date === '2026-09-12' && b.documents.length === 1), b15);
        await p4.click('[data-systeme="cardio"]');
        v('  → le tableau dit d\'où vient chaque valeur (survol : « Source : bilan_a.txt »)', /bilan_a\.txt/.test(await p4.getAttribute('[data-cellule="tg|2026-05-15"]', 'title')));
        const doc = (nom) => `[data-bilan="2026-05-15"] [data-document="${nom}"]`;
        //  v1.21 — la liste « Bilans et documents » se réduit : repliée par défaut (le résumé dit combien), on l'ouvre d'un toucher
        v('  → v1.21 : la liste des documents est REPLIÉE par défaut (un résumé : bilans · documents · valeurs), elle se déplie d\'un toucher',
          !(await p4.isVisible(doc('photo.jpg'))) && /4 bilan\(s\) · 3 document\(s\)/.test(await p4.textContent('[data-docs-resume]')) && await p4.isVisible('[data-docs-basculer]'), await p4.textContent('[data-docs-resume]'));
        await p4.click('[data-docs-basculer]'); await p4.waitForTimeout(150);
        v('  → dépliée : les documents sont là, et l\'état est retenu pour la prochaine visite', await p4.isVisible(doc('photo.jpg')) && await p4.evaluate(() => localStorage.getItem('sante_docs_ouverts')) === '1');
        await p4.click(doc('photo.jpg') + ' [data-supprimer-document]');
        v('  → supprimer un document demande une confirmation (second clic)', /Confirmer/.test(await p4.textContent(doc('photo.jpg') + ' [data-supprimer-document]')) && lireFichier().bilans.find(b => b.date === '2026-05-15').valeurs.vitd);
        await p4.click(doc('photo.jpg') + ' [data-supprimer-document]'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        b15 = lireFichier().bilans.find(b => b.date === '2026-05-15');
        v('  → document supprimé : ses 2 valeurs partent, celles de bilan_a.txt restent', b15 && !b15.valeurs.vitd && !b15.valeurs.tsh && b15.valeurs.tg && b15.documents.length === 1, b15);
        await p4.click(doc('bilan_a.txt') + ' [data-voir-lignes]');
        await p4.fill(doc('bilan_a.txt') + ' [data-ligne="tg"] [data-saisie-valeur]', '2.05'); await p4.press(doc('bilan_a.txt') + ' [data-ligne="tg"] [data-saisie-valeur]', 'Tab');
        await p4.click(doc('bilan_a.txt') + ' [data-ligne="hba1c"] [data-supprimer-ligne]'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        b15 = lireFichier().bilans.find(b => b.date === '2026-05-15');
        v('  → une ligne modifiée (TG 2,17 → 2,05, marquée « corrigée », toujours liée au document) ; une ligne supprimée', b15.valeurs.tg.v === 2.05 && b15.valeurs.tg.edite === true && b15.valeurs.tg.doc === docA.id && !b15.valeurs.hba1c, b15.valeurs);
        await p4.click('[data-mode-edition]');
        await p4.fill('[data-cellule="hdl|2026-05-15"] [data-saisie-valeur]', '0.5'); await p4.press('[data-cellule="hdl|2026-05-15"] [data-saisie-valeur]', 'Tab'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        v('  → mode « Modifier les valeurs » : une case vide du tableau remplie devient une valeur', lireFichier().bilans.find(b => b.date === '2026-05-15').valeurs.hdl.v === 0.5);
        await p4.click('[data-mode-edition]');
        await p4.click('[data-ouvrir-nettoyage]');
        const bloque = await p4.isDisabled('[data-confirmer-nettoyage]');
        await p4.fill('[data-confirmation-nettoyage]', 'effacer');
        const libre = !(await p4.isDisabled('[data-confirmer-nettoyage]'));
        await p4.click('[data-confirmer-nettoyage]'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        f = lireFichier();
        v('  → « Tout effacer » : bloqué tant que EFFACER n\'est pas tapé ; puis toutes les analyses partent, le reste (profil) demeure', bloque && libre && f.bilans.length === 0 && /TESTEUR/.test(f.profil.nom), [bloque, libre, f.bilans.length]);

        //  v1.18 — UN SEUL PLAN SANTÉ : plus de bouton pour créer un plan nutrition / exercice séparé ; un plan séparé d'avant
        //  reste lisible (prévu / réalisé), puis se fond dans le plan santé en gardant l'historique
        await p4.evaluate((ST) => { eval(ST).dateJour = '2026-11-02'; }, ST);      // un lundi
        await p4.click('[data-onglet="plans"]');
        v('  → onglet Plans : un seul « Mon plan santé », plus de plans nutrition / exercice séparés à créer', /Mon plan santé/.test(await p4.textContent('[data-protocole-jour]')) && !(await p4.$('[data-ouvrir-plan]')) && !(await p4.$('[data-plan]')));
        await p4.evaluate((ST) => { const st = eval(ST); const r = SanteImport.lirePlan('Plan nutritionnel — novembre\nTous les jours\nPetit-déjeuner : café noir + MCT\nLundi\nDéjeuner\n- salade, poulet 150 g, pain d\'orge\nDîner : soupe de légumes\nMardi\nDéjeuner : poisson 150 g', 'nutrition');
            st.etat.plans.nutrition = { titre: r.titre, source: 'ancien plan', importe_le: '2026-11-01', items: r.items.map((x, k) => Object.assign({ id: 'n' + k }, x)) }; }, ST);
        await p4.waitForTimeout(100)
        const prevus = await p4.$$eval('[data-plan="nutrition"] [data-element-plan]', l => l.map(x => x.textContent.trim()));
        v('  → un plan nutritionnel séparé d’avant : toujours affiché ; lundi, 3 éléments prévus (pas celui du mardi)', prevus.length === 3 && !prevus.some(t => /poisson/.test(t)) && await p4.isVisible('[data-plans-separes]'), prevus);
        await p4.check('[data-plan="nutrition"] [data-element-plan] input'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        f = lireFichier();
        const idPdj = f.plans.nutrition.items.find(i => /café/.test(i.texte)).id;
        v('  → cocher = RÉALISÉ, enregistré dans la journée ; semaine 1/3 · 33 %', f.journal['2026-11-02'].plan_fait[idPdj] === true && /1\/3/.test(await p4.textContent('[data-taux-plan="nutrition"]')) && /33 %/.test(await p4.textContent('[data-taux-plan="nutrition"]')), f.journal['2026-11-02']);
        const lecture = await (await fetch(U + 'sante_api.php?lecture=1&date=2026-11-02')).json();
        v('  → le Médecin-Chef IA lit le plan du jour et le réalisé de la semaine', lecture.plans && lecture.plans.nutrition.suivi.semaine.faits === 1 && lecture.plans.nutrition.suivi.du_jour.length === 3, lecture.plans);
        await p4.click('[data-fusionner-plans]'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        f = lireFichier();
        const fus = (f.plans.protocole || {}).items || [];
        v('  → « Les réunir dans mon plan santé » : un seul plan, mêmes identifiants (le réalisé du lundi est gardé)', !f.plans.nutrition && fus.length === 4 && fus.some(i => i.id === idPdj && i.repas) && !(await p4.$('[data-plans-separes]'))
          && /1\//.test(await p4.textContent('[data-protocole-jour]')) && await p4.isChecked(`[data-item-protocole="${idPdj}"] input`), fus);
        const mammoth = essai(() => require.resolve('mammoth/mammoth.browser.min.js'));
        if (!mammoth) console.log('  ⏭️  plan Word (.docx) ignoré : mammoth absent (npm install --no-save mammoth@1.8.0)');
        else {
            await p4.route('https://cdn.jsdelivr.net/npm/mammoth@*/**', r => r.fulfill({ body: fs.readFileSync(mammoth), contentType: 'text/javascript' }));
            const docx = path.join(tmp, 'programme.docx');
            const para = ['Programme exercice', 'Lundi : Marche Zone 2 à jeun 45 min', 'Mercredi', 'Machines bas du corps 1 h', 'Soleus pushups 10 min'].map(t => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`).join('');
            execFileSync('python3', ['-c', `import zipfile,sys
z=zipfile.ZipFile(sys.argv[1],'w')
z.writestr('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
z.writestr('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
z.writestr('word/document.xml','<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+sys.argv[2]+'</w:body></w:document>')
z.close()`, docx, para]);
            await p4.click('[data-importer-protocole]');
            await p4.setInputFiles('[data-import-protocole]', docx);
            await p4.waitForFunction(() => document.querySelectorAll('[data-tri-bucket="action"] [data-tri-element]').length >= 3, null, { timeout: 8000 }).catch(() => {});
            await p4.click('[data-enregistrer-protocole]'); await p4.waitForTimeout(150); await attendreEnregistre(p4);
            const ex = lireFichier().plans.protocole;
            const zone2 = ex.items.find(i => /Zone 2/.test(i.texte)), machines = ex.items.find(i => /Machines/.test(i.texte));
            v('  → un programme d’exercice Word (.docx) importé dans le plan santé : jours lus (lundi ; mercredi), durées 45 / 60 min', ex.source === 'programme.docx' && zone2 && zone2.jours.join() === 'lundi' && zone2.duree_min === 45 && machines && machines.jours.join() === 'mercredi' && machines.duree_min === 60, ex.items);
        }
        //  CSV au format réel de Samsung Health : une ligne de description avant l'en-tête, day_time en millisecondes,
        //  téléphone + montre le même jour (on garde le maximum) ; et un second fichier, les pesées (start_time)
        const c1 = path.join(tmp, 'com.samsung.shealth.tracker.pedometer_day_summary.20261104.csv'), c2 = path.join(tmp, 'com.samsung.health.weight.20261104.csv');
        const ms = (d) => String(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
        fs.writeFileSync(c1, `com.samsung.shealth.tracker.pedometer_day_summary,6313005,3\nstep_count,calorie,day_time,deviceuuid\n6200,250.5,${ms('2026-10-20')},tel\n9100,380.2,${ms('2026-10-20')},montre\n7000,300,${ms('2026-10-21')},tel\n`);
        fs.writeFileSync(c2, 'com.samsung.health.weight,6312004,5\ncom.samsung.health.weight.start_time,com.samsung.health.weight.weight,com.samsung.health.weight.height\n2026-10-21 07:12:00.000,96.8,178\n');
        await p4.click('[data-onglet="synchro"]');
        await p4.setInputFiles('[data-import-csv]', [c1, c2]);
        //  v1.27 : l'import est progressif (il laisse la main entre deux fichiers) — on attend son message final, pas 300 ms fixes
        await p4.waitForFunction(() => /importé|❌/.test((document.querySelector('[data-message-csv]') || {}).textContent || ''), null, { timeout: 20000 }); await attendreEnregistre(p4);
        f = lireFichier();
        v('  → CSV réels de Samsung Health (2 fichiers d\'un coup) : en-tête en 2ᵉ ligne lu, téléphone + montre → le maximum, pesée reprise', /2 jour\(s\) importé\(s\) depuis 2 fichiers/.test(await p4.textContent('[data-message-csv]'))
          && f.journal['2026-10-20'].samsung.pas === 9100 && f.journal['2026-10-21'].samsung.pas === 7000 && f.poids.some(p => p.date === '2026-10-21' && p.kg === 96.8 && p.source === 'samsung'), [await p4.textContent('[data-message-csv]'), f.journal['2026-10-20']]);
        await p4.click('[data-onglet="analyses"]'); await p4.click('[data-ouvrir-nettoyage]'); await p4.check('[data-portee="tout"]');
        await p4.fill('[data-confirmation-nettoyage]', 'EFFACER'); await p4.click('[data-confirmer-nettoyage]'); await p4.waitForTimeout(100); await attendreEnregistre(p4);
        f = lireFichier();
        v('  → « Toute l\'appli » : profil, plans, journal effacés, retour à l\'accueil', !f.profil.nom && !Object.keys(f.plans).length && f.bilans.length === 0 && f.poids.length === 0
          && Object.values(f.journal).every(j => !Object.values(j.checklist).some(Boolean) && !j.repas.length && !Object.keys(j.activite).length && !Object.keys(j.samsung).length && !j.plan_fait)   // (le jour affiché renaît vide, comme toujours)
          && await p4.isVisible('[data-accueil]'), { nom: f.profil.nom, plans: f.plans, journal: f.journal, accueil: await p4.isVisible('[data-accueil]') });
        await p4.close();
    });
    await section('L', async () => {
        //  v1.4 — la page blanche après une mise à jour : la nouvelle page tournait avec les anciens fichiers JS gardés en cache
        const html = fs.readFileSync(path.join(RACINE, 'sante/index.html'), 'utf8'), version = /const VERSION = '([^']+)'/.exec(html)[1];
        const srcs = [...html.matchAll(/<script src="(sante_[^"]+)"/g)].map(m => m[1]);
        v('L. chaque script local porte la version de la page (?v=' + version + ') : une mise à jour recharge toujours les bons fichiers', srcs.length === 4 && srcs.every(x => x.endsWith('?v=' + version)), srcs);
        const vieux = (f) => execFileSync('git', ['show', 'origin/main:sante/' + f], { cwd: RACINE, encoding: 'utf8' });
        const anciens = essai(() => ({ calculs: vieux('sante_calculs.js'), import: vieux('sante_import.js') }));
        if (!anciens || /suiviPlan/.test(anciens.calculs)) { console.log('  ⏭️  fichiers d\'avant la v1.4 introuvables (origin/main) : contrôle du cache périmé ignoré'); return; }
        const p5 = await browser.newPage();
        await p5.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
        await p5.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
        await p5.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
        //  le « cache » sert les vieux fichiers tant qu'on ne demande pas explicitement au serveur (cache: 'reload')
        let rafraichi = false;
        await p5.route('**/sante/sante_*.js*', r => { if (r.request().resourceType() === 'fetch') rafraichi = true;   // la demande explicite au serveur
            return rafraichi ? r.continue() : r.fulfill({ body: /calculs/.test(r.request().url()) ? anciens.calculs : anciens.import, contentType: 'text/javascript' }); });
        await p5.goto(U, { waitUntil: 'load' });
        await p5.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__; }, null, { timeout: 15000 }).catch(() => {});
        v('  → fichiers périmés détectés : rechargés depuis le serveur, la page redémarre seule (pas de page blanche)', rafraichi && await p5.isVisible('[data-onglet="plans"]'), { rafraichi });
        await p5.close();
    });
    await section('M', async () => {
        //  v1.5 — l'export Samsung Health TEL QUEL : le dossier samsunghealth_… compressé (.zip), choisi d'un seul geste
        const p6 = await ouvrir();
        const TC = '20261104123456', R = `samsunghealth_testeur_${TC}/`, d = (j) => { const x = new Date(Date.now() - j * 864e5); return x.toISOString().slice(0, 10); };
        const csv = (type, tete, lignes) => `﻿${type},6313005,${lignes.length}\n${tete.join(',')},\n` + lignes.map(l => l.join(',') + ',').join('\n') + '\n';
        const contenu = {
            [`${R}com.samsung.health.device_profile.${TC}.csv`]: csv('com.samsung.health.device_profile', ['deviceuuid', 'device_group'], [['TEL1', '360001'], ['COMB', '0']]),
            [`${R}com.samsung.shealth.tracker.pedometer_day_summary.${TC}.csv`]: csv('com.samsung.shealth.tracker.pedometer_day_summary', ['step_count', 'calorie', 'day_time', 'deviceuuid'],
                [['5000', '200', `${d(2)} 00:00:00.000`, 'TEL1'], ['8123', '320', `${d(2)} 00:00:00.000`, 'COMB'], ['4000', '150', `${d(500)} 00:00:00.000`, 'COMB']]),
            [`${R}com.samsung.health.weight.${TC}.csv`]: csv('com.samsung.health.weight', ['start_time', 'time_offset', 'weight'], [[`${d(2)} 07:00:00.000`, 'UTC+0000', '95.55'], [`${d(500)} 07:00:00.000`, 'UTC+0000', '101.2']]),
            [`${R}com.samsung.shealth.sleep.${TC}.csv`]: csv('com.samsung.shealth.sleep', ['com.samsung.health.sleep.start_time', 'com.samsung.health.sleep.end_time', 'com.samsung.health.sleep.time_offset', 'sleep_duration'], [[`${d(3)} 22:00:00.000`, `${d(2)} 05:00:00.000`, 'UTC+0000', '420']]),
            [`${R}com.samsung.shealth.exercise.${TC}.csv`]: csv('com.samsung.shealth.exercise', ['count'], [['99999']]),
            [`${R}files/com.samsung.shealth.food_image/repas.jpg`]: 'JPEG',
            [`${R}jsons/com.samsung.shealth.tracker.heart_rate/a/x.binning_data.json`]: '[]',
        };
        const src = path.join(tmp, 'export.json'), zip = path.join(tmp, `samsunghealth_testeur_${TC}.zip`);
        fs.writeFileSync(src, JSON.stringify(contenu));
        execFileSync('python3', ['-c', `import zipfile,json,sys
d=json.load(open(sys.argv[1],encoding='utf-8'))
z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
for k,t in d.items(): z.writestr(k,t)
z.close()`, src, zip]);
        await p6.click('[data-onglet="synchro"]');
        await p6.setInputFiles('[data-import-csv]', zip);
        await p6.waitForFunction(() => /importé/.test(document.querySelector('[data-message-csv]')?.textContent || ''), null, { timeout: 8000 });
        await attendreEnregistre(p6);
        const f = lireFichier(), msg = await p6.textContent('[data-message-csv]');
        v('M. export Samsung Health en .zip, d\'un seul geste : pas de la ligne COMBINÉE (8 123), sommeil 420 min, pesée — enregistrés', f.journal[d(2)] && f.journal[d(2)].samsung.pas === 8123 && f.journal[d(2)].samsung.sommeil_min === 420 && f.poids.some(p => p.date === d(2) && p.kg === 95.6 && p.source === 'samsung'), [msg, f.journal[d(2)]]);
        v('  → v1.26 : TOUT l\'historique — 500 jours : dans le journal ET la pesée sur la courbe ; une séance sans durée et les photos ignorées', !!f.journal[d(500)] && f.poids.some(p => p.date === d(500) && p.kg === 101.2) && !Object.values(f.journal).some(j => (j.samsung || {}).pas === 99999), msg);
        v('  → le message dit ce qui a été lu (jours de pas, nuits, pesées)', /jour\(s\) importé\(s\)/.test(msg) && /de pas/.test(msg) && /nuits/.test(msg) && /pesée/.test(msg), msg);
        await p6.close();
    });
    await section('N', async () => {
        //  v1.5 — la synchro automatique : HC Webhook (Health Connect) → sync_samsung.php, réglée depuis la page
        const sansAuth = await fetch(U + 'sante_jeton.php', { method: 'POST', body: '{"action":"creer"}' });
        v('N. le jeton de la synchro n\'est donné qu\'à une requête authentifiée (mot de passe du site) : sinon 403', sansAuth.status === 403);
        const p7 = await ouvrir();
        const basic = 'Basic ' + Buffer.from('testeur:secret-du-site').toString('base64');
        await p7.route('**/sante_jeton.php', r => r.continue({ headers: { ...r.request().headers(), authorization: basic } }));   // ce que fait Caddy
        await p7.click('[data-onglet="synchro"]');
        await p7.click('[data-preparer-synchro]');
        await p7.waitForSelector('[data-config-synchro]', { timeout: 5000 });
        const url = await p7.inputValue('[data-url-webhook]');
        v('  → « Préparer ma synchro automatique » : l\'adresse du webhook ; l\'identifiant du site repris', /\/sante\/sync_samsung\.php$/.test(url) && await p7.inputValue('[data-config-synchro] input[autocomplete="username"]') === 'testeur', url);
        await p7.fill('[data-mdp-synchro]', 'secret-du-site');
        const entetes = JSON.parse(await p7.inputValue('[data-entetes-synchro]'));
        v('  → en-têtes JSON prêts à coller : Authorization (fabriqué dans la page) + X-Sante-Token', entetes.Authorization === basic && entetes['X-Sante-Token'] === JETON, entetes);
        //  ce qu'envoie HC Webhook (docs/webhook.md) avec ces en-têtes
        const auj = new Date(), dj = auj.toISOString().slice(0, 10);
        const envoi = { timestamp: auj.toISOString(), app_version: '1.9.40', timezone: 'UTC',
            steps: [{ count: 6543, start_time: `${dj}T00:00:00Z`, end_time: `${dj}T23:59:59Z` }],
            sleep: [{ session_end_time: `${dj}T05:30:00Z`, duration_seconds: 25200, stages: [], metadata: { id: 'n1', end_zone_offset_seconds: 0 } }],
            heart_rate: [{ avg: 72, min: 60, max: 90, bpm: 72, time: `${dj}T08:00:00Z`, metadata: { zone_offset_seconds: 0 } }] };
        const rep = await fetch(url.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', ...entetes }, body: JSON.stringify(envoi) });
        const corps = await rep.json(), f = lireFichier();
        v('  → un envoi HC Webhook accepté (200) et écrit : pas 6 543, sommeil 420 min, FC 72 ; « dernière synchro » notée', rep.status === 200 && corps.source === 'hc_webhook' && f.journal[dj].samsung.pas === 6543 && f.journal[dj].samsung.sommeil_min === 420 && f.journal[dj].samsung.fc_moy === 72 && /HC Webhook/.test(f.sync_auto.source), [rep.status, corps, f.journal[dj] && f.journal[dj].samsung]);
        //  v1.12 — l'appli n'a qu'un champ d'en-tête : jeton dans l'adresse, mot de passe du site dans l'en-tête unique
        const urlJ = (await p7.inputValue('[data-url-webhook]')), valAuth = await p7.inputValue('[data-valeur-auth]');
        const repJ = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify({ timestamp: auj.toISOString(), app_version: '1.9.32', timezone: 'UTC' }) });
        v('  → formulaire à un seul en-tête : URL SANS jeton + Header Value « Basic … » (le jeton peut disparaître de l’adresse) : accepté (200)', !/\?token=/.test(urlJ) && valAuth === basic && repJ.status === 200, [urlJ.slice(-30), repJ.status]);
        const sansRien = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timestamp: auj.toISOString(), app_version: '1.9.32' }) });
        v('  → sans jeton ni mot de passe du site : refusé (403)', sansRien.status === 403, sansRien.status);
        const avantTest = fs.readFileSync(DATA, 'utf8');
        const repTest = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify({ timestamp: auj.toISOString(), app_version: '1.9.32', timezone: 'UTC', test: true, steps: [{ count: 8432, start_time: `${dj}T00:00:00Z`, end_time: `${dj}T10:30:00Z` }], weight: [{ kilograms: 75.5, time: `${dj}T07:30:00Z` }] }) });
        v('  → « Test » de l’appli (fausses données, test: true) : 200 « connexion OK », RIEN d’écrit dans le journal', repTest.status === 200 && /Connexion OK/.test((await repTest.json()).message) && fs.readFileSync(DATA, 'utf8') === avantTest, repTest.status);
        //  v1.14 — le test de l'appli reconnu à sa « montre Pixel » imaginaire même sans drapeau ; un vrai envoi (heure locale, ~530
        //  mesures de fréquence cardiaque à la minute, identifiants Health Connect) est enregistré, et le serveur dit ce qu'il fait
        const metaDemo = { data_origin: 'com.google.android.apps.fitness', recording_method: 'automatically_recorded', device: { manufacturer: 'Google', model: 'Pixel Watch', type: 1 } };
        const avantDemo = fs.readFileSync(DATA, 'utf8');
        const repDemo = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify({ timestamp: auj.toISOString(), app_version: '1.9.32', timezone: 'Africa/Casablanca', steps: [{ count: 8432, start_time: `${dj}T00:00:00+01:00`, end_time: `${dj}T10:30:00+01:00`, metadata: metaDemo }], weight: [{ kilograms: 75.5, time: `${dj}T07:30:00+01:00`, metadata: metaDemo }] }) });
        v('  → données de démonstration de l’appli reconnues SANS drapeau « test » (Pixel Watch imaginaire) : 200 et rien d’écrit', repDemo.status === 200 && (await repDemo.json()).test === true && fs.readFileSync(DATA, 'utf8') === avantDemo, repDemo.status);
        const hier = new Date(Date.now() - 864e5).toISOString().slice(0, 10), minute = (m) => `${dj}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+01:00`;
        const vraiEnvoi = { timestamp: auj.toISOString(), app_version: '1.9.32', timezone: 'Africa/Casablanca',
            steps: [{ count: 4210, start_time: `${hier}T00:00:00+01:00`, end_time: `${hier}T23:59:59+01:00`, metadata: { id: 'hc-step-1', data_origin: 'com.sec.android.app.shealth', recording_method: 'automatically_recorded' } }, { count: 8, start_time: `${dj}T00:00:00+01:00`, end_time: `${dj}T10:40:00+01:00`, metadata: { id: 'hc-step-2', data_origin: 'com.sec.android.app.shealth' } }],
            active_calories: [{ calories: 187.4, start_time: `${hier}T00:00:00+01:00`, end_time: `${hier}T23:59:59+01:00`, metadata: { id: 'hc-cal-1' } }],
            heart_rate: Array.from({ length: 530 }, (_, i) => ({ avg: 60 + (i % 40), min: 58, max: 99, bpm: 60 + (i % 40), time: minute(i + 1), metadata: { id: 'hc-hr-' + i } })) };
        const repVrai = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify(vraiEnvoi) });
        const corpsVrai = await repVrai.json(), fVrai = lireFichier();
        v('  → vrai envoi (heure locale, 530 mesures de FC, identifiants Health Connect) : 200 ; pas hier 4 210, kcal 187, FC du jour écrits', repVrai.status === 200 && corpsVrai.jours >= 2 && fVrai.journal[hier].samsung.pas === 4210 && fVrai.journal[hier].samsung.kcal_actives === 187 && fVrai.journal[dj].samsung.fc_moy > 0 && !fVrai.sync_auto.erreur, [repVrai.status, corpsVrai]);
        //  v1.15 — le format de l'appli réellement installée sur le téléphone (metadata + data), 542 mesures : le 422 d'origine
        const dB = (j) => new Date(Date.now() - j * 864e5).toISOString().slice(0, 10), src = 'com.android.healthconnect.phone.j1ed985a04c873383a77768f335b9fe26';
        const pas24 = Array.from({ length: 400 }, (_, i) => { const s = Date.parse(`${dB(1)}T10:00:00Z`) + i * 24000; return { start_time: new Date(s).toISOString(), end_time: new Date(s + 24000).toISOString(), unit: 'steps', source: src, recording_method: 'automatically_recorded', value: 12.0 }; });
        const formatB = { metadata: { app_version: '1.0', schema_version: 1, sync_timestamp: new Date().toISOString(), device_model: 'SM-S926B', os_version: 'Android 17', timezone: 'Africa/Casablanca' },
            data: { steps: pas24, heart_rate: Array.from({ length: 140 }, (_, i) => ({ start_time: `${dB(1)}T0${i % 9}:${String(i % 60).padStart(2, '0')}:00.000Z`, end_time: `${dB(1)}T0${i % 9}:${String(i % 60).padStart(2, '0')}:00.000Z`, unit: 'bpm', source: src, value: 60 + (i % 30) })) } };
        const repB = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify(formatB) });
        const corpsB = await repB.json(), fB = lireFichier();
        const joursB = Object.values(fB.journal).filter(j => j.samsung && j.samsung.pas);
        v('  → format réel de l\'appli installée (metadata + data, 540 mesures) : 200, 4 800 pas écrits (400 × 12), FC moyenne', repB.status === 200 && corpsB.jours >= 1 && joursB.reduce((s, j) => s + j.samsung.pas, 0) >= 4800 && Object.values(fB.journal).some(j => j.samsung && j.samsung.fc_moy > 59), [repB.status, corpsB]);
        //  v1.16 — synchro sans nouveauté (« data »: {}) : 200, pas « aucune donnée reconnue » (422)
        const repVide = await fetch(urlJ.replace(/^https?:\/\/[^/]+/, `http://127.0.0.1:${port}`), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: valAuth }, body: JSON.stringify({ metadata: formatB.metadata, data: {} }) });
        v('  → synchro sans nouveauté (« data »: {}) : 200, rien de refusé', repVide.status === 200 && (await repVide.json()).ok === true, repVide.status);
        const mauvais = await fetch(U + 'sync_samsung.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sante-Token': 'faux-jeton-faux-jeton' }, body: JSON.stringify(envoi) });
        v('  → avec un mauvais jeton : 403', mauvais.status === 403);
        //  v1.25 — chaque tentative est notée par le serveur, même refusée (backups/hc_tentatives.json, lu par hc_diagnostic.php)
        const tent = JSON.parse(fs.readFileSync(path.join(tmp, 'backups', 'hc_tentatives.json'), 'utf8'));
        const [tB, tVide, tMauvais] = tent.slice(-3);
        v('  → v1.25 : les tentatives notées — format réel accepté (200, pas et FC reçus), synchro vide (200), mauvais jeton refusé (403, dit)',
          tB.code === 200 && tB.auth === 'mot de passe du site' && tB.recu && tB.recu.steps === 400 && tB.recu.heart_rate === 140 && tB.jours >= 1
          && tVide.code === 200 && !tVide.recu?.steps && tMauvais.code === 403 && tMauvais.auth === 'jeton invalide' && /jeton invalide/.test(tMauvais.message || ''), JSON.stringify(tent.slice(-3)));
        await p7.evaluate((ST) => eval(ST).rechargerEtat(), ST);          // revenir sur la page (visibilitychange)
        await p7.waitForSelector('[data-derniere-synchro]', { timeout: 5000 });
        //  v1.31 : la tranche de 8 pas (00:00 → 10:40) n'efface plus le total du jour reçu avant (6 543) — avant, l'écran montrait « 8 »
        v('  → de retour sur la page : « ✓ dernière synchro à l\'instant », les pas du jour affichés (6 543 : la tranche de 8 pas reçue ensuite ne l\'efface plus)', /dernière synchro à l’instant/.test(await p7.textContent('[data-derniere-synchro]')) && (await p7.textContent('[data-samsung-jour]')).replace(/\D/g, '').startsWith('6543'), await p7.textContent('[data-samsung-jour]'));
        await p7.close();
    });
    await section('O', async () => {
        //  v1.8 — importer un protocole : rangé par règles, écran de tri, corrections → leçons, Pilotage, cibles des analyses
        const SP = require(path.join(RACINE, 'sante', 'sante_protocole.js'));
        const PROTO = ['PROTOCOLE ESSAI — V1', '1. La journée heure par heure', '🌅  RÉVEIL', ' •   1 grand verre d’eau', ' •   30 minutes de marche à jeun, en Zone 2.   Le levier principal.',
            '🍳  PETIT-DÉJEUNER — ~400 kcal | 25 g protéines', ' •   2 œufs entiers', ' •   40 g de pain d’orge', ' Suppléments à la première bouchée :   Oméga-3 ×2',
            '🛏️  22h00 — COUCHER', ' •   1 comprimé de magnésium.   Le soir uniquement.', '2. Fiches compléments', ' OMÉGA-3 (EPA + DHA)', ' COMBIEN   2 capsules = 1000 mg.', ' QUAND   Au petit-déjeuner.',
            '3. Activité physique', ' Règles de sécurité', ' •   Échauffement 5 min obligatoire avant chaque séance.', '4. KPI — bilan à 3 mois', ' Marqueur   Départ   Cible réaliste', ' Triglycérides   2,10   <1,5', ' HDL   0,38   >0,42'].join('\n');
        const analyse = SP.analyser(PROTO).elements;
        const cleEchauf = analyse.find(e => /Échauffement/.test(e.texte)).cle, cleVerre = analyse.find(e => /grand verre/.test(e.texte)).cle;
        fs.writeFileSync(DATA, '{}');
        const p8 = await ouvrir();
        await p8.click('[data-charger-demo]'); await p8.waitForTimeout(300); await attendreEnregistre(p8);
        await p8.evaluate((ST) => { eval(ST).dateJour = '2026-11-05'; }, ST);
        await p8.click('[data-onglet="plans"]'); await p8.click('[data-importer-protocole]');
        await p8.click('[data-tri-protocole] details summary'); await p8.fill('[data-texte-protocole]', PROTO); await p8.click('[data-lire-protocole]');
        const msg = await p8.textContent('[data-message-tri]');
        v('O. protocole collé : rangé en cases du jour / suppléments / règles / objectifs, à vérifier', /5 cases du jour · 1 suppléments · 1 règles · 2 objectifs/.test(msg), msg);
        //  deux corrections : la règle d'échauffement devient une case du matin ; le verre d'eau est supprimé
        await p8.click('[data-tri-bucket="regle"] summary');
        await p8.selectOption(`[data-tri-element="${cleEchauf}"] [data-tri-vers]`, 'action');
        await p8.selectOption(`[data-tri-element="${cleEchauf}"] [data-tri-moment]`, 'matin');
        await p8.click(`[data-tri-element="${cleVerre}"] [data-tri-supprimer]`);
        v('  → les corrections sont comptées en direct (2) et seront retenues', /^2 correction/.test(await p8.textContent('[data-tri-corrections]')));
        await p8.click('[data-enregistrer-protocole]'); await p8.waitForTimeout(150); await attendreEnregistre(p8);
        let f = lireFichier();
        const it = f.plans.protocole.items;
        v('  → enregistré : la case d’échauffement au matin, plus de verre d’eau ; le petit-déjeuner = une case, menu en détail', it.length === 5 && it.some(i => /Échauffement/.test(i.texte) && i.moment === 'matin') && !it.some(i => /grand verre/.test(i.texte))
          && it.some(i => i.texte === 'Petit-déjeuner' && /2 œufs entiers/.test(i.detail)) && it.some(i => /magnésium/.test(i.texte) && i.heure === '22:00'), it);
        v('  → suppléments, cibles (TG < 1,5 ; HDL > 0,42) et objectifs mis à jour ; 2 leçons retenues', f.supplements.length === 1 && /OMÉGA/.test(f.supplements[0].nom) && f.supplements[0].dose === '2 capsules = 1000 mg'
          && JSON.stringify(f.cibles) === '{"tg":{"op":"<","v":1.5},"hdl":{"op":">","v":0.42}}' && f.objectifs.tg_gl === 1.5 && f.objectifs_suivi.length === 2 && f.lecons_plan.length === 2 && f.plans.protocole.corrections === 2, [f.cibles, f.lecons_plan, f.supplements]);
        //  Pilotage : les cases du protocole remplacent la checklist fixe
        await p8.click('[data-onglet="pilotage"]');
        const casesPilotage = await p8.$$('[data-pilotage-item]');
        await p8.check('[data-pilotage-item] input'); await p8.waitForTimeout(100); await attendreEnregistre(p8);
        f = lireFichier();
        v('  → Pilotage : les 5 cases du protocole (plus la checklist fixe) ; cocher = réalisé enregistré', casesPilotage.length === 5 && !(await p8.$('[data-check="zone2"]')) && Object.keys(f.journal['2026-11-05'].plan_fait || {}).length === 1, casesPilotage.length);
        //  le même document réimporté : la leçon s'applique d'office, plus aucune correction à faire
        await p8.click('[data-onglet="plans"]'); await p8.click('[data-importer-protocole]');
        if (!(await p8.isVisible('[data-texte-protocole]'))) await p8.click('[data-tri-protocole] details summary');
        await p8.fill('[data-texte-protocole]', PROTO); await p8.click('[data-lire-protocole]');
        const msg2 = await p8.textContent('[data-message-tri]');
        v('  → réimport : rangé d’après les corrections passées (🧠, le verre d’eau en « Ignoré »), 0 correction à refaire', /rangé\(s\) d’après vos corrections passées/.test(msg2) && /5 cases du jour/.test(msg2) && /^0 correction/.test(await p8.textContent('[data-tri-corrections]'))
          && await p8.isVisible(`[data-tri-bucket="action"] [data-tri-element="${cleEchauf}"]`) && !!(await p8.$(`[data-tri-bucket="ignorer"] [data-tri-element="${cleVerre}"]`)) && !(await p8.$(`[data-tri-bucket="action"] [data-tri-element="${cleVerre}"]`)), msg2);
        await p8.click('[data-enregistrer-protocole]'); await p8.waitForTimeout(150); await attendreEnregistre(p8);
        v('  → et le compteur montre le progrès : 0 correction (import précédent : 2)', /0 correction\(s\) \(import précédent : 2\)/.test(await p8.textContent('[data-resultat-protocole]')), await p8.textContent('[data-resultat-protocole]'));
        await p8.click('[data-onglet="analyses"]');
        v('  → onglet Analyses : la cible des triglycérides vient du protocole (« < 1,5 »)', /< 1,5/.test(await p8.textContent('[data-marqueur="tg"]')));
        await p8.close();
    });
    await section('P', async () => {
        //  v1.9 — « ✨ Vérifier avec l'IA » : le Médecin-Chef IA (n8n, simulé ici) propose des corrections, acceptées une à une
        const SP = require(path.join(RACINE, 'sante', 'sante_protocole.js'));
        const PROTO = ['PROTOCOLE ESSAI — V1', '1. La journée heure par heure', '🌅  RÉVEIL', ' •   1 grand verre d’eau', ' •   30 minutes de marche à jeun, en Zone 2.   Le levier principal.',
            '🍳  PETIT-DÉJEUNER — ~400 kcal | 25 g protéines', ' •   2 œufs entiers', ' •   40 g de pain d’orge',
            '🛏️  22h00 — COUCHER', ' •   1 comprimé de magnésium glycinate le soir.   Le soir uniquement.',
            '2. Activité physique', ' Règles de sécurité', ' •   Échauffement 5 min obligatoire avant chaque séance.', ' •   Coût : 300 DH par mois.'].join('\n');
        const els = SP.analyser(PROTO).elements, idx = (re) => els.findIndex(e => re.test(e.texte));
        const iCout = idx(/Coût/);
        const iEchauf = idx(/Échauffement/), iMagn = idx(/magnésium/), iVerre = idx(/grand verre/), iMarche = idx(/marche à jeun/), iPdj = idx(/^Petit-déjeuner$/);
        fs.writeFileSync(DATA, '{}');
        const p9 = await ouvrir();
        let demande = null;
        await p9.route('**/sante_cmo.php', async (r) => {
            demande = JSON.parse(r.request().postData() || '{}');
            await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ corrections: [
                { i: iEchauf, categorie: 'action', moment: 'matin', raison: 'geste quotidien concret' },
                { i: iMagn, texte: 'Magnésium : 1 comprimé', raison: 'libellé plus court' },
                { i: 999, categorie: 'regle', raison: 'numéro inventé' },
                { i: iPdj, raison: 'ne change rien' },
                { i: iVerre, fusionner_avec: iMarche, raison: 'même moment, même geste' },
                { ajout: { texte: 'Kegel : 3 séries', moment: 'journee' }, raison: 'geste oublié' },
                { i: iCout, categorie: 'action', moment: 'journee', raison: 'à faire chaque mois' },                      // v1.18 : refusé d'office
                { ajout: { texte: 'Cycle : 8 semaines puis pause de 2 semaines', moment: 'journee' }, raison: 'à suivre' }] }) });
        });
        await p9.click('[data-charger-demo]'); await p9.waitForTimeout(300); await attendreEnregistre(p9);
        await p9.click('[data-onglet="plans"]'); await p9.click('[data-importer-protocole]');
        await p9.click('[data-tri-protocole] details summary'); await p9.fill('[data-texte-protocole]', PROTO); await p9.click('[data-lire-protocole]');
        await p9.click('[data-verifier-ia]');
        await p9.waitForSelector('[data-proposition-ia]', { timeout: 5000 });
        const msgV = await p9.textContent('[data-message-verif]');
        v('P. « Vérifier avec l’IA » : les lignes rangées partent à l’agent (mode verifier_protocole), rien d’autre du dossier', demande && demande.mode === 'verifier_protocole' && demande.elements.length === els.length && demande.elements[iEchauf].cat === 'regle' && !('bilans' in demande) && !('journal' in demande), demande && Object.keys(demande));
        v('  → 4 corrections proposées ; numéro inventé et proposition sans effet écartés (2)', /4 correction\(s\) proposée\(s\)/.test(msgV) && /2 proposition\(s\) inapplicable\(s\)/.test(msgV) && (await p9.$$('[data-proposition-ia]')).length === 4, msgV);
        v('  → 🛡️ garde-fou : « le coût en case » et « un cycle de cure en case » refusés d’office (2), même proposés par l’IA', /🛡️ 2 proposition\(s\) refusée\(s\) d’office/.test(msgV) && iCout >= 0 && els[iCout].bucket === 'regle', msgV);
        await p9.click('[data-proposition-ia] [data-accepter-ia]');            // l'échauffement devient une case du matin
        await p9.click('[data-proposition-ia] [data-refuser-ia]');             // le libellé du magnésium : refusé
        await p9.click('[data-tout-accepter]');                                // fusion + ajout
        v('  → acceptées : marquées ✨ IA ; elles comptent comme des corrections', (await p9.$$('[data-tri-protocole] [title="Correction proposée par l’IA et acceptée"]')).length >= 3 && /^[3-9] correction/.test(await p9.textContent('[data-tri-corrections]')), await p9.textContent('[data-tri-corrections]'));
        await p9.click('[data-enregistrer-protocole]'); await p9.waitForTimeout(150); await attendreEnregistre(p9);
        const f = lireFichier(), it = f.plans.protocole.items;
        v('  → enregistré : échauffement au matin, Kegel ajouté, verre d’eau fusionné dans la marche, magnésium inchangé', it.some(i => /Échauffement/.test(i.texte) && i.moment === 'matin') && it.some(i => i.texte === 'Kegel : 3 séries')
          && !it.some(i => /grand verre/.test(i.texte)) && /grand verre/.test(it.find(i => /marche à jeun/.test(i.texte)).detail) && it.some(i => /magnésium glycinate/.test(i.texte)), it.map(i => i.texte));
        const lecons = f.lecons_plan.map(l => l.cle);
        v('  → et l’appli en tire les leçons : échauffement → case du matin, verre d’eau → ignoré, pour les prochains imports', lecons.includes(els[iEchauf].cle) && f.lecons_plan.find(l => l.cle === els[iEchauf].cle).moment === 'matin' && f.lecons_plan.find(l => l.cle === els[iVerre].cle).bucket === 'ignorer', f.lecons_plan);
        await p9.unroute('**/sante_cmo.php');
        await p9.route('**/sante_cmo.php', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ output: 'x', erreur: 'agent pas encore publié dans n8n (sudo bash install.sh sante)' }) }));
        await p9.click('[data-importer-protocole]');
        if (!(await p9.isVisible('[data-texte-protocole]'))) await p9.click('[data-tri-protocole] details summary');
        await p9.fill('[data-texte-protocole]', PROTO); await p9.click('[data-lire-protocole]'); await p9.click('[data-verifier-ia]');
        await p9.waitForFunction(() => /❌/.test(document.querySelector('[data-message-verif]').textContent), null, { timeout: 5000 });
        v('  → agent non publié : message clair (quoi faire), l’écran de tri reste utilisable', /install\.sh sante/.test(await p9.textContent('[data-message-verif]')) && await p9.isEnabled('[data-enregistrer-protocole]'));
        await p9.close();
    });
    await section('Q', async () => {
        //  v1.10 — le chat du Médecin-Chef IA, au niveau de celui du CFO (relais n8n simulé). Les mesures de mise en page
        //  utilisent la vraie feuille Tailwind, reconstruite à partir de sante/index.html (comme test_chat_ui.mjs pour le CFO).
        const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
        const twCss = essai(() => {
            if (!fs.existsSync(twBin)) return null;
            fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
            fs.writeFileSync(path.join(tmp, 'tw.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'sante', 'index.html')) + ']};');
            twCompiler(twBin, ['-c', path.join(tmp, 'tw.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'tw.css'), '--minify'], { stdio: 'ignore' });
            const css = fs.readFileSync(path.join(tmp, 'tw.css'), 'utf8'); return css.length > 5000 ? css : null;
        });
        const MISE_EN_PAGE = !!twCss;
        if (!MISE_EN_PAGE) console.log('  ⏭️  feuille Tailwind non reconstruite (npm install --no-save tailwindcss@3) : mesures de mise en page du chat ignorées');
        const ouvrirStyle = async (viewport) => {
            const pg = await browser.newPage({ viewport });
            pg.on('pageerror', e => erreurs.push(String(e)));
            await pg.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
            await pg.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
            await pg.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ contentType: 'text/javascript', body: twCss ? 'document.head.insertAdjacentHTML("beforeend", ' + JSON.stringify('<style>' + twCss + '</style>') + ')' : '' }));
            await pg.goto(U, { waitUntil: 'load' });
            await pg.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
            return pg;
        };
        const pq = await ouvrirStyle({ width: 1300, height: 1000 });
        let appels = 0, mode = 'ok';
        await pq.route('**/sante_cmo.php', async (r) => {
            appels++;
            const q = JSON.parse(r.request().postData() || '{}').question || '';
            if (mode === 'panne') return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ output: 'agent pas encore publié', erreur: 'agent pas encore publié' }) });
            await new Promise(ok => setTimeout(ok, mode === 'lent' ? 1500 : 50));
            await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ output: '<b>Bilan</b>\nTriglycérides : 2,17 (haut) pour « ' + q.slice(0, 30) + ' ».\n<script>window.pirate = 1</script><a href="javascript:alert(1)">piège</a> <a href="https://example.org/etude">source</a> **important**' }) });
        });
        await pq.click('[data-onglet="cmo"]');
        v('Q. chat : accueil, 3 suggestions, envoi désactivé tant que le champ est vide', await pq.isVisible('[data-cmo-suggestions]') && (await pq.$$('[data-cmo-suggestions] button')).length === 3 && await pq.isDisabled('[data-cmo-envoyer]'));
        const champ = '[data-cmo-question]';
        const h1 = await pq.$eval(champ, e => e.getBoundingClientRect().height);
        await pq.fill(champ, 'ligne 1\nligne 2\nligne 3\nligne 4'); await pq.dispatchEvent(champ, 'input');
        const h4 = await pq.$eval(champ, e => e.getBoundingClientRect().height);
        await pq.fill(champ, Array.from({ length: 30 }, (_, i) => 'ligne ' + i).join('\n')); await pq.dispatchEvent(champ, 'input');
        const h30 = await pq.$eval(champ, e => [e.getBoundingClientRect().height, getComputedStyle(e).overflowY]);
        v('  → le champ grandit avec le texte, puis plafonne et défile', h4 > h1 + 20 && h30[0] <= 200 && h30[1] === 'auto', [h1, h4, h30]);
        await pq.fill(champ, 'première ligne'); await pq.press(champ, 'Shift+Enter');
        v('  → Maj+Entrée va à la ligne sans envoyer', appels === 0 && (await pq.inputValue(champ)).includes('\n'));
        mode = 'lent';
        await pq.fill(champ, 'Que disent mes triglycérides ?'); await pq.press(champ, 'Enter');
        await pq.waitForSelector('[data-cmo-attente]', { timeout: 3000 });
        const attente = [await pq.isVisible('[data-cmo-chrono]'), await pq.textContent('[data-cmo-attente-phrase]')];
        await pq.waitForSelector('[data-cmo-msg-agent]', { timeout: 5000 });
        v('  → Entrée envoie, le champ se vide ; attente chronométrée pendant la réponse', appels === 1 && (await pq.inputValue(champ)) === '' && attente[0] && /dossier/.test(attente[1]) && (await pq.$$('[data-cmo-msg-user]')).length === 1, attente);
        const rendu = await pq.$eval('[data-cmo-msg-agent] .cmo-html', e => ({ html: e.innerHTML, taille: parseFloat(getComputedStyle(e).fontSize), ligne: parseFloat(getComputedStyle(e).lineHeight) }));
        v('  → réponse mise en forme (gras, retours à la ligne, **…** compris), corps ≥ 16 px, interligne ≥ 1,6', /<b>Bilan<\/b>/.test(rendu.html) && /<b>important<\/b>/.test(rendu.html) && rendu.taille >= 16 && rendu.ligne / rendu.taille >= 1.6, rendu);
        v('  → et NETTOYÉE : aucun script exécuté, lien « javascript: » neutralisé, lien https ouvert à part', !/<script/i.test(rendu.html) && await pq.evaluate(() => window.pirate === undefined) && !/javascript:/i.test(rendu.html) && /href="https:\/\/example\.org\/etude" target="_blank" rel="noopener noreferrer"/.test(rendu.html), rendu.html);
        v('  → bouton « Copier » sous la réponse ; bulle de l’utilisateur à droite, réponse en colonne de lecture bornée', await pq.isVisible('[data-cmo-copier]')
          && (!MISE_EN_PAGE || ((await pq.$eval('[data-cmo-msg-user]', e => { const b = e.lastElementChild.getBoundingClientRect(), r = e.getBoundingClientRect(); return Math.abs(r.right - b.right) < 2 && b.left - r.left > 40; })) && (await pq.$eval('[data-cmo-msg-agent]', e => e.getBoundingClientRect().width)) <= 800)));
        mode = 'panne';
        await pq.fill(champ, 'Question qui échoue'); await pq.click('[data-cmo-envoyer]');
        await pq.waitForSelector('[data-cmo-renvoyer]', { timeout: 5000 });
        mode = 'ok';
        await pq.click('[data-cmo-renvoyer]');
        await pq.waitForFunction(() => document.querySelectorAll('[data-cmo-msg-agent]').length === 2 && !document.querySelector('[data-cmo-renvoyer]'), null, { timeout: 5000 });
        v('  → panne : message d’erreur clair et « ↻ Renvoyer la question », qui renvoie et remplace l’erreur', appels === 3 && (await pq.$$('[data-cmo-msg-user]')).length === 2);
        await pq.reload(); await pq.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__; });
        await pq.click('[data-onglet="cmo"]');
        v('  → l’historique survit au rechargement ; « Nouvelle conversation » repart de zéro', (await pq.$$('[data-cmo-msg-agent]')).length === 2 && await pq.isVisible('[data-cmo-nouvelle]'));
        await pq.click('[data-cmo-nouvelle]');
        await pq.click('[data-cmo-suggestions] button');
        await pq.waitForSelector('[data-cmo-msg-agent]', { timeout: 5000 });
        v('  → une suggestion envoie sa question', /Analyse mon dernier bilan/.test(await pq.textContent('[data-cmo-msg-user]')) && appels === 4);
        await pq.close();
        //  téléphone : Entrée va à la ligne (le bouton envoie), bouton d'envoi ≥ 40 px, pas de débordement
        const tel = await ouvrirStyle({ width: 390, height: 800 });
        let appelsTel = 0;
        await tel.route('**/sante_cmo.php', r => { appelsTel++; return r.fulfill({ contentType: 'application/json', body: '{"output":"ok"}' }); });
        await tel.evaluate((ST) => { eval(ST).onglet = 'cmo'; }, ST);
        await tel.fill('[data-cmo-question]', 'Bonjour'); await tel.press('[data-cmo-question]', 'Enter');
        const envoi = await tel.$eval('[data-cmo-envoyer]', e => e.getBoundingClientRect().width);
        const deborde = await tel.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        v('  → téléphone : Entrée va à la ligne au lieu d’envoyer ; bouton d’envoi ≥ 40 px ; pas de débordement', appelsTel === 0 && (await tel.inputValue('[data-cmo-question]')).includes('\n') && (!MISE_EN_PAGE || (envoi >= 40 && !deborde)), [appelsTel, envoi, deborde]);
        //  v1.16 — Pilotage sur téléphone : les indicateurs sur 2 colonnes, rien ne déborde
        await tel.evaluate((ST) => { eval(ST).onglet = 'pilotage'; }, ST); await tel.waitForTimeout(300);
        const pil = await tel.evaluate(() => { const t = [...document.querySelectorAll('[data-kpi]')].map(e => e.getBoundingClientRect()); return { n: t.length, cols: new Set(t.map(r => Math.round(r.left))).size, deborde: document.documentElement.scrollWidth > innerWidth }; });
        v('  → téléphone : Pilotage, les 6 panneaux par thème l’un sous l’autre, pas de débordement horizontal', pil.n === 6 && (!MISE_EN_PAGE || (pil.cols === 1 && !pil.deborde)), pil);
        await tel.close();
    });
    await section('R', async () => {
        //  v1.16 — Pilotage refait comme le cockpit de Finance : indicateurs clés et courbes en haut, le plan (même long) ensuite
        const ici = (k) => { const d = new Date(Date.now() + k * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
        const journal = {};
        for (let k = 13; k >= 0; k--) journal[ici(-k)] = { checklist: {}, repas: [], activite: {}, samsung: { pas: 6000 + 100 * (13 - k), sommeil_min: 400 + k, fc_repos: 60 + (k % 3), kcal_actives: 300 + k } };
        //  v1.20 — les morceaux du jour (heure par heure) : pas à 8 h et 14 h (deux sources à 8 h : la plus haute), FC ; pas de FC au repos mesurée
        const cleT = (h, mn, src) => 'id:' + (src || 's111111') + '|' + ici(0).replace(/-/g, '') + 'T' + String(h).padStart(2, '0') + String(mn).padStart(2, '0') + '00000Z';
        journal[ici(0)].hc = { pas: { [cleT(8, 0)]: 900, [cleT(8, 30)]: 700, [cleT(8, 0, 's222222')]: 1200, [cleT(14, 10)]: 2000 }, fc: { [cleT(8, 5)]: 105, [cleT(8, 20)]: 118, [cleT(14, 15)]: 92, [cleT(23, 40)]: 61 } };
        delete journal[ici(0)].samsung.fc_repos; journal[ici(0)].samsung.fc_repos_est = 57;
        Object.assign(journal[ici(0)].samsung, { distance_km: 5.2, kcal_totales: 2650, tension_sys: 128, tension_dia: 82, spo2: 97, fc_moy: 74, fc_min: 55, fc_max: 131, vo2max: 38.5, glycemie: 99 });
        const items = Array.from({ length: 40 }, (_, i) => ({ id: 'p' + i, jour: 'tous', texte: 'Étape ' + i + ' du protocole', moment: ['reveil', 'matin', 'dejeuner', 'apres_midi', 'diner', 'coucher'][i % 6], heure: String(6 + Math.floor(i / 3)).padStart(2, '0') + ':00' }));
        items[0].detail = '2 œufs\n50 g de pain d’orge'; items[0].repas = true;
        fs.writeFileSync(DATA, JSON.stringify({ profil: { nom: 'TESTEUR', sexe: 'H', naissance: '1980-01-01', pas_objectif: 10000 }, objectifs: { poids_kg: 95 },
            poids: [{ date: ici(-45), kg: 113.2, source: 'saisie' }, { date: ici(-12), kg: 110.7, source: 'samsung' }], journal, plans: { protocole: { titre: 'Protocole long', items } },
            sync_auto: { derniere: '2020-01-01T00:00:00Z', source: 'HC Webhook', jours: 1, detail_pas: { date: ici(0), retenu: 7300, sources: { montre: 6100, 'téléphone': 4200 } },
                //  v1.24 — relevé du serveur : seuls les pas d'Android arrivent (Samsung Health n'écrit pas), ni FC ni sommeil
                vus: { steps: { d: new Date().toISOString(), s: { 'téléphone': new Date().toISOString(), 'Samsung Health': '2020-01-01T00:00:00Z' } }, active_calories: { d: new Date().toISOString(), s: { 'téléphone': new Date().toISOString() } } } } }));
        const pr = await ouvrir();
        await pr.click('[data-onglet="pilotage"]'); await pr.waitForTimeout(400);
        const pos = await pr.evaluate(() => ({ kpi: document.querySelector('[data-kpis]').getBoundingClientRect().top, courbes: document.querySelector('[data-courbes]').getBoundingClientRect().top, plan: document.querySelector('[data-ma-journee]').getBoundingClientRect().top,
            liste: document.querySelector('[data-liste-journee]').getBoundingClientRect().height, items: document.querySelectorAll('[data-pilotage-item]').length }));
        v('R. Pilotage (v1.47) : indicateurs clés, puis le plan du jour (40 étapes, liste bornée en hauteur et défilante), puis les courbes', pos.kpi < pos.plan && pos.plan < pos.courbes && pos.items === 40 && pos.liste <= 460, pos);
        const det = await pr.$$eval('[data-pilotage-detail]', l => l.map(e => e.textContent));
        await pr.click('[data-basculer-details]'); await pr.waitForTimeout(100);
        const detMasque = (await pr.$$('[data-pilotage-detail]')).length;
        await pr.click('[data-basculer-details]'); await pr.waitForTimeout(100);
        v('  → Pilotage : le détail sous la case (menu du repas) affiché d’office ; « Masquer les détails » le replie', det.length === 1 && /2 œufs/.test(det[0]) && /pain d’orge/.test(det[0]) && detMasque === 0 && (await pr.$$('[data-pilotage-detail]')).length === 1, [det, detMasque]);
        const ids = await pr.$$eval('[data-kpi]', l => l.map(e => e.dataset.kpi));
        const gj = await pr.evaluate(() => { const c = Chart.getChart(document.getElementById('graphJournee')); return c ? { pas: c.data.datasets[0].data, fc: c.data.datasets[1].data } : null; });
        v('  → « heure par heure » : pas par heure (8 h : 1 900 = minute par minute, la plus haute à 8:00 (1 200) + 8:30 (700), comme le total du serveur ; 14 h : 2 000), FC min–max par heure, dernière mesure 23:40', gj && gj.pas[8] === 1900 && gj.pas[14] === 2000 && JSON.stringify(gj.fc[8]) === '[105,118]' && gj.pas[3] === null
          && /23:40/.test(await pr.textContent('[data-derniere-mesure]')), gj);
        const tCoeur = (await pr.textContent('[data-kpi="coeur"]')).replace(/\s+/g, ' '), tPasH = (await pr.textContent('[data-kpi="activite"]')).replace(/\s+/g, ' ');
        v('  → FC au repos estimée affichée (57, « estimée ») ; la tuile des pas rappelle hier et l’heure de la dernière mesure', /57/.test(tCoeur) && /estimée/.test(tCoeur) && /hier 7\s200/.test(tPasH) && /dernière mesure 23:40/.test(tPasH), [tCoeur, tPasH]);
        v('  → v1.39 : 6 panneaux par thème (activité, sommeil, cœur, nutrition, corps, protocole)', JSON.stringify(ids) === JSON.stringify(['activite', 'sommeil', 'coeur', 'nutrition', 'corps', 'protocole']), ids);
        const t = async (id) => (await pr.textContent(`[data-kpi="${id}"]`)).replace(/\s+/g, ' ');
        const [tPas, tPoids, tC] = [await t('activite'), await t('corps'), await t('coeur')];
        v('  → activité : 7 300 pas, moyenne 7 j, tendance, 5,2 km, calories totales ; corps : 110,7 kg, Δ 30 j −2,5 ; cœur : tension 128/82, SpO2 97, FC 55 – 131', /7\s300/.test(tPas) && /moy\. 7 j/.test(tPas) && /%/.test(tPas) && /5,2 km/.test(tPas) && /Calories totales/.test(tPas)
          && /110,7/.test(tPoids) && /2,5 kg/.test(tPoids) && /128\/82/.test(tC) && /SpO2\s*97/.test(tC) && /55 – 131/.test(tC), [tPas, tPoids, tC]);
        const dessins = [(await pr.$$('[data-kpi] svg polyline')).length, await pr.evaluate(() => ['graphActivite', 'graphPoidsPilotage', 'graphSommeil', 'graphEnergie'].filter(id => !Chart.getChart(document.getElementById(id))))];
        v('  → petites courbes dans les panneaux ; les 4 graphiques sont dessinés (Chart.js)', dessins[0] >= 4 && dessins[1].length === 0, dessins);
        const nbLabels = () => pr.evaluate(() => Chart.getChart(document.getElementById('graphActivite')).data.labels.length);
        const n30 = await nbLabels(); await pr.click('[data-periode-choix="7"]'); await pr.waitForTimeout(200); const n7 = await nbLabels(); await pr.click('[data-periode-choix="90"]'); await pr.waitForTimeout(200); const n90 = await nbLabels();
        v('  → période 7 / 30 / 90 jours (30 par défaut)', n30 === 30 && n7 === 7 && n90 === 90, [n30, n7, n90]);
        const mes = await pr.$$eval('[data-mesure]', l => l.map(e => e.dataset.mesure));
        v('  → « Mesures du jour » : tout le détail reçu (distance, calories totales, FC 55–131, SpO2, tension…)', ['pas', 'distance', 'kcal_totales', 'fc_moy', 'fc_repos', 'spo2', 'tension', 'sommeil'].every(i => mes.includes(i)) && /55–131/.test(await pr.textContent('[data-mesure="fc_moy"]')), mes);
        v('  → VO2 max (cœur) et glycémie (corps) reçues : dans les panneaux et les lignes ; pas par source (montre, téléphone → retenus)', /VO₂ max\s*38,5/.test(tC) && /Glycémie\s*99/.test(tPoids) && mes.includes('vo2max') && /montre 6\s100.*téléphone 4\s200.*7\s300 retenus/.test(await pr.textContent('[data-pas-sources]')));
        v('  → ce qui manque est signalé : la taille (métabolisme de base), la pesée de plus de 7 jours', await pr.isVisible('[data-manque="taille"]') && /12 jours/.test(await pr.textContent('[data-manque="pesee"]')));
        await pr.click('[data-manque="taille"] button'); await pr.waitForTimeout(500);
        v('  → « Renseigner ma taille » amène au champ Taille du profil', await pr.evaluate(() => !!document.activeElement && document.activeElement.hasAttribute('data-profil-taille')));
        await pr.fill('[data-profil-taille]', '177'); await pr.press('[data-profil-taille]', 'Tab'); await pr.waitForTimeout(200);
        v('  → taille saisie : l’alerte disparaît, le métabolisme de base apparaît dans le panneau Nutrition', !(await pr.$('[data-manque="taille"]')) && /Métabolisme de base/.test(await t('nutrition')));
        //  v1.18 — un plan enregistré avant le garde-fou, avec des lignes qui ne sont pas des actions : rangées d'un clic
        await pr.evaluate((ST) => { const st = eval(ST); st.etat.plans.protocole.items.push({ id: 'zc', jour: 'tous', moment: 'journee', texte: 'Coût : 350 DH les 60 gélules' }, { id: 'zs', jour: 'tous', moment: 'journee', texte: 'Semaines 1-2 : viser 35 % en Zone 2' });
            st.etat.lecons_plan = [{ cle: SanteProtocole.cle('Coût : 350 DH les 60 gélules'), bucket: 'action' }]; st.onglet = 'plans'; }, ST);
        await pr.waitForTimeout(150);
        const avantRangement = (await pr.textContent('[data-hors-actions]')).replace(/\s+/g, ' ');
        await pr.click('[data-ranger-hors-actions]'); await pr.waitForTimeout(150); await attendreEnregistre(pr);
        const fr = lireFichier();
        v('  → Plans : « 2 lignes ne sont pas des actions » → rangées dans les règles, la leçon fautive corrigée', /2 ligne\(s\)/.test(avantRangement) && !fr.plans.protocole.items.some(i => /Coût|Semaines/.test(i.texte)) && fr.plans.protocole.items.length === 40
          && fr.regles.some(r => /Coût/.test(r.texte) && r.section === 'Rangé hors des cases') && fr.lecons_plan[0].bucket === 'regle' && !(await pr.$('[data-hors-actions]')), [avantRangement, fr.lecons_plan]);
        await pr.evaluate((ST) => { eval(ST).onglet = 'pilotage'; }, ST); await pr.waitForTimeout(100);
        v('  → la synchro du téléphone : état visible en tête (ancienne → signalée)', /Synchro/.test(await pr.textContent('[data-statut-synchro]')) && /rose/.test(await pr.getAttribute('[data-statut-synchro]', 'class')));
        const diag = {}; for (const id of ['hc_samsung', 'hc_types', 'hc_veille']) diag[id] = (await pr.$(`[data-manque="${id}"]`)) ? (await pr.textContent(`[data-manque="${id}"]`)).replace(/\s+/g, ' ') : null;
        v('  → v1.24 diagnostic de la synchro : pas venus du seul téléphone (Samsung Health vu il y a plus de 48 h ne compte pas), FC et sommeil jamais reçus, appli endormie',
          /seulement de téléphone/.test(diag.hc_samsung || '') && /Samsung Health n’écrit pas/.test(diag.hc_samsung || '') && /fréquence cardiaque, sommeil/.test(diag.hc_types || '') && /en veille/.test(diag.hc_veille || ''), diag);
        await pr.click('[data-manque="hc_samsung"] button');
        await pr.waitForSelector('[data-diagnostic-synchro]', { state: 'visible' });
        const diagSamsung = await pr.$$eval('[data-diagnostic-synchro] [data-diag]', l => l.map(e => e.dataset.diag));
        v('  → « Comment régler » ouvre la synchro (onglet Synchro & imports) : le même diagnostic et les réglages (batterie non restreinte)',
          JSON.stringify(diagSamsung) === JSON.stringify(['hc_samsung', 'hc_types', 'hc_veille']) && /Non restreinte/.test(await pr.textContent('[data-diagnostic-synchro]')) && await pr.evaluate((ST) => eval(ST).onglet === 'synchro', ST), diagSamsung);
        await pr.close();
    });
    await section('S', async () => {
        //  v1.22 — une modification faite PENDANT un enregistrement : jamais « ✓ enregistré » tant qu'elle n'est pas partie,
        //  jamais de 2ᵉ requête en même temps (elle partait avec l'ancienne version de base : 409 « modifié ailleurs »).
        const ps = await ouvrir();
        let posts = 0, enVolMax = 0, enVol = 0, lache = null;
        const premier = new Promise(r => { lache = r; });
        await ps.route('**/save_sante.php', async (route) => {
            if (route.request().method() !== 'POST') return route.continue();
            posts++; enVol++; enVolMax = Math.max(enVolMax, enVol);
            if (posts === 1) await premier;                                   // le 1er envoi reste en vol tant que le test ne l'a pas lâché
            await route.continue(); enVol--;
        });
        await ps.evaluate(() => { window.__statuts = []; const el = document.querySelector('[data-statut-sauvegarde]');
            new MutationObserver(() => { const t = el.textContent.trim(); if (window.__statuts[window.__statuts.length - 1] !== t) window.__statuts.push(t); }).observe(el, { childList: true, subtree: true, characterData: true }); });
        await ps.evaluate((ST) => { eval(ST).etat.profil.nom = 'PERSONNE PREMIER ENVOI'; }, ST);
        for (let i = 0; i < 100 && posts < 1; i++) await ps.waitForTimeout(50);
        await ps.evaluate((ST) => { eval(ST).etat.profil.nom = 'PERSONNE PENDANT ENVOI'; }, ST);
        await ps.waitForTimeout(1200);                                         // le minuteur de 700 ms passe pendant que le 1er envoi vole
        lache();
        await ps.waitForFunction(() => /enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent) && !/non enregistré/.test(document.querySelector('[data-statut-sauvegarde]').textContent), null, { timeout: 10000 }).catch(() => {});
        const statuts = await ps.evaluate(() => window.__statuts);
        v('S. modifié pendant un enregistrement : pas de faux « ✓ enregistré », pas de conflit, la dernière valeur est écrite',
          lireFichier().profil.nom === 'PERSONNE PENDANT ENVOI' && posts === 2 && enVolMax === 1 && statuts.filter(t => /enregistré/.test(t)).length === 1 && /enregistré/.test(statuts[statuts.length - 1]) && !statuts.some(t => /ailleurs/.test(t)),
          [lireFichier().profil.nom, posts, enVolMax, statuts]);
        await ps.close();
    });
    await section('T', async () => {
        //  v1.21 — « ❓ à vérifier » (une valeur très éloignée de la norme n'est pas une alerte) et « 🧠 Faire valider par l'IA » (faux relais)
        fs.rmSync(DATA, { force: true });
        const pm = await ouvrir();
        await pm.click('[data-charger-demo]'); await pm.waitForTimeout(300); await attendreEnregistre(pm);
        await pm.evaluate((ST) => { eval(ST).etat.bilans.push({ id: 'zz1', date: '2026-09-01', labo: '', source: 'import', valeurs: { plaquettes: { v: 196 }, neutro: { v: 53.7 }, hb: { v: 14.2, min: 13, max: 18 } } }); }, ST);
        await pm.click('[data-onglet="analyses"]'); await pm.click('[data-systeme="hemato"]'); await pm.waitForTimeout(250);
        const enc = await pm.textContent('[data-suspects]'), cp = (await pm.textContent('[data-cellule="plaquettes|2026-09-01"]')).replace(/\s+/g, '');
        v('T. une plaquette « 196 » et un neutrophile « 53,7 » (lus en pourcentage / autre unité) : un encadré « 2 valeur(s) à vérifier », jamais une alerte rouge',
          /2 valeur\(s\) à vérifier/.test(enc) && /Plaquettes/.test(enc) && /Polynucléaires neutrophiles/.test(enc) && /pas une alerte médicale/.test(enc), enc);
        v('  → dans le tableau : « 196 ❓ » (violet), ni ▲ ni ▼ ; une hémoglobine normale n’est pas touchée', /196❓/.test(cp) && !/[▲▼]/.test(cp) && await pm.isVisible('[data-valeur-suspecte]') && !/[❓▲▼]/.test((await pm.textContent('[data-cellule="hb|2026-09-01"]'))), cp);

        let reponse = { corrections: [] }, corps = null, statutHttp = 200;
        await pm.route('**/sante_cmo.php', async (r) => { corps = JSON.parse(r.request().postData() || '{}'); await r.fulfill({ status: statutHttp, contentType: 'application/json', body: JSON.stringify(reponse) }); });
        const texte = "Prélevé le : 12/10/2026\nHémoglobine glyquée (HBA1C) 4,4 %\nTaux d'apolipoprotéine B sanguin : 1,42 g/l (<1,33)\nTriglycérides 2,10 g/L (<1,50)";
        await pm.click('[data-ouvrir-import]'); await pm.fill('[data-import-texte]', texte); await pm.click('[data-analyser-bilan]'); await pm.waitForSelector('[data-apercu-bilan] [data-apercu-date]');
        v('  → l’aperçu : HbA1c 4,4 et triglycérides 2,10 lus ; la ligne « Taux d’apolipoprotéine B… » reste non reconnue ; la ligne source se lit au survol',
          await pm.isVisible('[data-apercu-valeur="hba1c"]') && await pm.isVisible('[data-apercu-valeur="tg"]') && !(await pm.$('[data-apercu-valeur="apob"]')) && /Triglycérides 2,10/.test(await pm.getAttribute('[data-apercu-valeur="tg"]', 'title')));
        reponse = { corrections: [
            { ajout: { cle: 'apob', valeur: 1.42, max: 1.33, ligne: "Taux d'apolipoprotéine B sanguin : 1,42 g/l (<1,33)" }, raison: 'résultat présent, non lu' },
            { cle: 'tg', valeur: 9.99, ligne: 'Triglycérides 9,99 g/L', raison: 'ligne inventée' },
            { cle: 'tg', valeur: 3.5, ligne: 'Triglycérides 2,10 g/L (<1,50)', raison: 'nombre absent de la ligne citée' },
            { cle: 'zzz', valeur: 1, ligne: 'Triglycérides 2,10 g/L (<1,50)', raison: 'clé hors catalogue' },
            { cle: 'hba1c', retirer: true, raison: 'ce n’est pas un résultat' }, null,
        ] };
        await pm.click('[data-valider-ia]'); await pm.waitForSelector('[data-ia-proposition]');
        const props = await pm.$$eval('[data-ia-proposition]', l => l.map(x => x.getAttribute('data-ia-cle') + ' : ' + x.textContent.replace(/\s+/g, ' ').trim())), msg = await pm.textContent('[data-ia-message]');
        v('  → l’IA relit : le texte, les valeurs lues (avec leur ligne) et le catalogue partent — jamais de « question » ; mode verifier_bilan',
          corps && corps.mode === 'verifier_bilan' && /Taux d'apolipoprotéine/.test(corps.texte) && corps.valeurs.some(x => x.cle === 'tg' && /Triglycérides 2,10/.test(x.ligne)) && corps.catalogue.length === 53 && corps.question === undefined, corps && Object.keys(corps));
        v('  → 2 propositions retenues (ajouter ApoB 1,42 ; retirer l’HbA1c) ; 🛡️ 4 écartées d’office : ligne inventée, nombre absent de la ligne, clé inconnue, forme invalide',
          props.length === 2 && props.some(x => /^apob/.test(x) && /1\.42/.test(x) && /< 1\.33/.test(x)) && props.some(x => /^hba1c/.test(x) && /retirer/.test(x)) && /4 proposition\(s\) écartée\(s\) d’office/.test(msg), [props, msg]);
        await pm.click('[data-ia-proposition][data-ia-cle="apob"] [data-ia-accepter]'); await pm.waitForTimeout(150);
        await pm.click('[data-ia-proposition][data-ia-cle="hba1c"] [data-ia-refuser]'); await pm.waitForTimeout(150);
        v('  → accepter ajoute ApoB 1,42 à l’aperçu ; refuser garde l’HbA1c ; plus aucune proposition en attente', await pm.inputValue('[data-apercu-valeur="apob"] input') === '1.42' && await pm.isVisible('[data-apercu-valeur="hba1c"]') && !(await pm.$('[data-ia-proposition]')));
        await pm.click('[data-ajouter-bilan]'); await pm.waitForTimeout(250); await attendreEnregistre(pm);
        const b = lireFichier().bilans.find(x => x.date === '2026-10-12');
        v('  → ajouté et enregistré : ApoB 1,42 (norme < 1,33), chaque valeur garde sa ligne du document (preuve), celle de l’IA le dit',
          b && b.valeurs.apob.v === 1.42 && b.valeurs.apob.max === 1.33 && /corrigé avec l’IA/.test(b.valeurs.apob.ligne) && /Triglycérides 2,10/.test(b.valeurs.tg.ligne) && b.valeurs.hba1c.v === 4.4, b && b.valeurs);
        //  l'agent pas à jour / injoignable : un message clair, jamais un faux résultat
        await pm.fill('[data-import-texte]', texte.replace('12/10/2026', '13/10/2026')); await pm.click('[data-analyser-bilan]'); await pm.waitForTimeout(250);
        reponse = { output: 'Bonjour ! Comment puis-je vous aider ?' };
        await pm.click('[data-valider-ia]'); await pm.waitForFunction(() => /Validation impossible/.test((document.querySelector('[data-ia-message]') || {}).textContent || ''), null, { timeout: 5000 });
        v('  → agent pas encore à jour (il répond comme un chat) : « Validation impossible… sudo bash install.sh sante », aucune proposition', /install\.sh sante/.test(await pm.textContent('[data-ia-message]')) && !(await pm.$('[data-ia-proposition]')));
        statutHttp = 502; reponse = { erreur: 'agent pas encore publié dans n8n (sudo bash install.sh sante)' };
        await pm.click('[data-valider-ia]'); await pm.waitForFunction(() => /pas encore publié/.test((document.querySelector('[data-ia-message]') || {}).textContent || ''), null, { timeout: 5000 });
        v('  → agent injoignable (502) : la raison du serveur est affichée', /Validation impossible/.test(await pm.textContent('[data-ia-message]')));
        await pm.close();
    });
    await section('U', async () => {
        //  v1.26 — « JE VEUX DANS L'APPLI TOUT CE QUE SAMSUNG A, AVEC L'HISTORIQUE » : un export (FICTIF) importé depuis l'écran
        fs.rmSync(DATA, { force: true });
        const pu = await ouvrir();
        const erreursU = []; pu.on('pageerror', e => erreursU.push(String(e)));
        await pu.click('[data-charger-demo]'); await pu.waitForTimeout(300); await attendreEnregistre(pu);
        const iso = (j) => new Date(Date.now() - j * 864e5).toISOString().slice(0, 10);
        const dS = iso(2), dC1 = iso(400), dC2 = iso(20), dC3 = iso(3);
        const csv = (type, tete, lignes) => `${type},6313005,${lignes.length}\n${tete.join(',')},\n` + lignes.map(l => l.join(',') + ',').join('\n') + '\n';
        const t0 = Date.parse(dS + 'T06:22:00Z'), live = [];
        for (let s = 0; s <= 2640; s += 10) live.push({ start_time: t0 + s * 1000, heart_rate: Math.round(95 + 30 * Math.min(1, s / 600)), distance: Math.round(s * 1.33) });
        const R = 'samsunghealth_testeur_20261113091500/';
        const fichiers = [
            [R + 'com.samsung.health.weight.20261113091500.csv', csv('com.samsung.health.weight', ['start_time', 'time_offset', 'weight', 'body_fat', 'body_fat_mass', 'skeletal_muscle_mass', 'total_body_water', 'basal_metabolic_rate'],
                [[dC1 + ' 06:00:00.000', 'UTC+0100', '103.1', '33.0', '34.0', '37.9', '50.6', '2010'], [dC2 + ' 06:00:00.000', 'UTC+0100', '111.4', '35.2', '39.2', '39.4', '52.9', '2088'], [dC3 + ' 06:00:00.000', 'UTC+0100', '110.5', '34.8', '38.5', '39.6', '52.7', '2083']])],
            [R + 'com.samsung.shealth.exercise.20261113091500.csv', csv('com.samsung.shealth.exercise',
                ['start_time', 'end_time', 'time_offset', 'exercise_type', 'duration', 'distance', 'calorie', 'mean_heart_rate', 'max_heart_rate', 'mean_speed', 'altitude_gain', 'count', 'count_type', 'vo2_max', 'datauuid', 'live_data'],
                [[dS + ' 06:22:00.000', dS + ' 07:06:09.000', 'UTC+0100', '1001', '2649000', '3510', '351', '110', '125', '1.33', '8', '4636', '30001', '35.4', 'abc-123', 'abc-123.com.samsung.health.exercise.live_data.json'],
                 [dC1 + ' 17:00:00.000', dC1 + ' 17:30:00.000', 'UTC+0100', '1002', '1800000', '4000', '300', '140', '165', '2.2', '', '', '', '', 'old-1', '']])],
            [R + 'jsons/com.samsung.shealth.exercise/a/abc-123.com.samsung.health.exercise.live_data.json', JSON.stringify(live)],
        ];
        //  v1.41 — la même marche déjà reçue par le Pont (calories ESTIMÉES, courbes de FC et de vitesse) : le .zip doit la remplacer
        await pu.evaluate(({ ST, dS }) => { eval(ST).etat.seances.push({ id: 'hc_dup', date: dS, heure: '07:22', nom: 'Marche', duree_s: 2660, distance_m: 3500, kcal: 300, kcal_estime: true, kcal_recu: 33, kcal_methode: 'fc', pas: 4800, pas_estime: true,
            fc_courbe: [90, 95, 100], vitesse_courbe: [4.1, 4.9, 4.4], fc_pas_s: 900, source: 'pont', appli: 'com.sec.android.app.shealth' }); }, { ST, dS });
        await pu.evaluate(async ({ ST, fichiers }) => {
            const l = fichiers.map(([chemin, texte]) => { const f = new File([texte], chemin.split('/').pop(), { type: chemin.endsWith('.csv') ? 'text/csv' : 'application/json' }); f._chemin = chemin; return f; });
            await eval(ST).importerSamsung(l);
        }, { ST, fichiers });
        await attendreEnregistre(pu);
        const msg = await pu.evaluate((ST) => eval(ST).messageCsv, ST);
        v('U. v1.26 : l\'export importé depuis l\'écran — composition, séances (avec leur détail) et VO₂ max comptés dans le message',
          /3 mesure\(s\) de composition/.test(msg) && /2 séance\(s\)/.test(msg) && /1 VO₂ max/.test(msg), msg);
        const f = lireFichier(), m = (f.seances || []).find(s => s.id === 'abc-123') || {};
        v('  → enregistré par le serveur (contrôlé) : 3 mesures de composition, dont celle d\'il y a 400 jours (historique complet), 2 séances',
          (f.compo || []).length === 3 && f.compo[0].date === dC1 && f.compo[2].muscle_kg === 39.6 && (f.seances || []).length === 2, { compo: f.compo, n: (f.seances || []).length });
        v('  → la marche : 3,51 km, 351 kcal, FC 110 / 125, zones de FC (FC max = 220 − âge du profil) et 4 temps par km', m.distance_m === 3510 && m.kcal === 351 && m.fc_max === 125
          && Array.isArray(m.zones_s) && m.zones_s.length === 5 && m.fc_max_ref >= 150 && (m.par_km || []).length === 4, m);
        v('  → v1.41 : la même marche reçue par le Pont est REMPLACÉE (pas de doublon) : vraies calories Samsung (351, plus « estimé »), courbes du Pont gardées',
          !(f.seances || []).some(s => s.id === 'hc_dup') && m.kcal === 351 && !m.kcal_estime && !m.pas_estime && JSON.stringify(m.vitesse_courbe) === '[4.1,4.9,4.4]' && m.appli === 'com.sec.android.app.shealth', m);
        await pu.click('[data-onglet="poids"]'); await pu.waitForTimeout(300);
        await pu.click('[data-compo-periode="jours"]'); await pu.click('[data-compo-mesure="muscle_kg"]'); await pu.waitForTimeout(250);
        const st = (await pu.textContent('[data-compo-stats]')).replace(/\s+/g, ' ');
        v('  → Composition › Jours › Muscle squelettique : moyenne des 30 derniers jours (39,5 kg), min 39,4, max 39,6, la courbe dessinée',
          /Moyenne\s*39,5 kg/.test(st) && /Min 39,4 · Max 39,6/.test(st) && /30 derniers jours/.test(st) && await pu.evaluate(() => !!Chart.getChart(document.getElementById('graphCompo'))), st);
        await pu.click('[data-compo-periode="mois"]'); await pu.click('[data-compo-mesure="graisse_pct"]'); await pu.waitForTimeout(250);
        v('  → Mois › Graisse : « 12 derniers mois (moyenne de chaque mois) », en %', /12 derniers mois/.test(await pu.textContent('[data-compo-stats]')) && /%/.test(await pu.textContent('[data-compo-stats]')));
        v('  → la dernière mesure complète : muscle, masse grasse, eau, métabolisme de base', /Muscle squelettique\s*39,6 kg/.test((await pu.textContent('[data-compo-derniere]')).replace(/\s+/g, ' ')) && /Métabolisme de base/.test(await pu.textContent('[data-compo-derniere]')));
        await pu.click('[data-onglet="activite"]'); await pu.waitForTimeout(200);
        const li = (await pu.textContent('[data-seance][data-id="abc-123"]')).replace(/\s+/g, ' ');
        v('  → Séances : la plus récente en tête, son résumé (44 min, 3,51 km, 4,8 km/h, 110 bpm, 351 kcal) ; badge VO₂ max 35,4 « passable »',
          (await pu.$$eval('[data-seance]', l => l.map(x => x.dataset.id)))[0] === 'abc-123' && /44 min 09 s\s*3,51 km\s*4,8 km\/h\s*❤️ 110 bpm\s*🔥 351 kcal/.test(li) && /VO₂ max 35,4 · passable/.test(await pu.textContent('[data-vo2]')), li);
        await pu.click('[data-seance][data-id="abc-123"] button'); await pu.waitForTimeout(200);
        const z = (await pu.textContent('[data-seance][data-id="abc-123"] [data-seance-zones]')).replace(/\s+/g, ' ');
        v('  → détail : zones de FC (Maximum → Récupération, durée et %, bornes en bpm) et le tableau des temps par km (4 lignes)',
          /Maximum/.test(z) && /Aérobie/.test(z) && /Récupération/.test(z) && /bpm/.test(z) && (await pu.$$('[data-seance][data-id="abc-123"] [data-seance-km] tbody tr')).length === 4, z.slice(0, 300));
        await pu.click('[data-seance][data-id="old-1"] button'); await pu.waitForTimeout(150);
        v('  → la course ancienne sans détail : « rien n’est inventé », ni zones ni temps par km', /rien n’est inventé/.test(await pu.textContent('[data-seance][data-id="old-1"]')));
        //  v1.27 — « ÇA SE BLOQUE APRÈS AVOIR IMPORTÉ LE DOSSIER EN ENTIER » : un dossier réaliste (2 000 fichiers inutiles + une FC de 300 000 lignes)
        const progres = [];
        await pu.exposeFunction('noterProgres', (t) => progres.push(t));
        const fin = await pu.evaluate(async ({ ST, R }) => {
            const S = eval(ST), l = [];
            for (let i = 0; i < 600; i++) { const f = new File(['x'], i + '.jpg'); f._chemin = R + 'files/com.samsung.shealth.food_image/' + i + '.jpg'; l.push(f); }
            const lignes = ['com.samsung.shealth.tracker.heart_rate,6313005,80000', 'com.samsung.health.heart_rate.start_time,com.samsung.health.heart_rate.time_offset,com.samsung.health.heart_rate.heart_rate,'];
            for (let i = 0; i < 80000; i++) lignes.push(new Date(Date.UTC(2025, 0, 1) + i * 600000).toISOString().replace('T', ' ').replace('Z', '') + ',UTC+0100,' + (60 + i % 30) + ',');
            const fc = new File([lignes.join('\n') + '\n'], 'com.samsung.shealth.tracker.heart_rate.20261113091500.csv'); fc._chemin = R + 'com.samsung.shealth.tracker.heart_rate.20261113091500.csv'; l.push(fc);
            let dernier = ''; const obs = setInterval(() => { if (S.messageCsv !== dernier) { dernier = S.messageCsv; window.noterProgres(dernier); } }, 5);
            const t = Date.now(); await S.importerSamsung(l); clearInterval(obs);
            return { ms: Date.now() - t, msg: S.messageCsv, jours: Object.keys(S.etat.journal).filter(d => S.etat.journal[d].samsung && S.etat.journal[d].samsung.fc_moy).length };
        }, { ST, R });
        v('  → v1.27 dossier ENTIER (600 photos + FC de 80 000 lignes) : la page dit où elle en est (« ⏳ … fichier(s) … »), va au bout, les jours de FC rangés',
          progres.some(t => /⏳ \d+ fichier\(s\) Samsung lu\(s\) sur 601 parcourus/.test(t)) && /jour\(s\) importé\(s\)/.test(fin.msg) && /600 fichier\(s\) sans utilité/.test(fin.msg) && fin.jours >= 300, [fin, progres.slice(0, 4)]);
        //  v1.27 — la page blanche du téléphone : Chrome ferme l'onglet en préparant les 62 721 fichiers du dossier ; au rechargement, c'est expliqué
        v('  → v1.27 : un import réussi efface sa marque (aucun faux avertissement)', await pu.evaluate(() => localStorage.getItem('sante_import_samsung')) === null && !(await pu.$('[data-import-interrompu]')));
        await pu.evaluate(() => localStorage.setItem('sante_import_samsung', JSON.stringify({ etape: 'choix', t: Date.now() })));
        await pu.reload({ waitUntil: 'load' }); await pu.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__; });
        await pu.click('[data-onglet="synchro"]'); await pu.evaluate(() => { const d = document.querySelector('[data-sans-appli]'); if (d) d.open = true; });
        const intr = await pu.textContent('[data-import-interrompu]').catch(() => '');
        v('  → la page rechargée après une fermeture pendant le choix du dossier : « le navigateur a fermé la page… importez plutôt le .zip », marque effacée',
          /fermé la page/.test(intr) && /\.zip/.test(intr) && await pu.evaluate(() => localStorage.getItem('sante_import_samsung')) === null, intr);
        const tel = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        await tel.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
        await tel.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
        await tel.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
        const pt = await tel.newPage(); await pt.goto(pu.url(), { waitUntil: 'load' }); await pt.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__; });
        await pt.evaluate(() => { const d = document.querySelector('[data-sans-appli]'); if (d) d.open = true; });
        v('  → sur le téléphone : le conseil « importez le .zip (un seul fichier) » et le bouton dossier marqué « (ordinateur) »',
          /importez le \.zip/.test(await pt.textContent('[data-conseil-zip]').catch(() => '')) && /\(ordinateur\)/.test(await pt.textContent('[data-bouton-dossier]')));
        await tel.close();
        v('  → aucune erreur JavaScript (composition et séances)', erreursU.length === 0, erreursU.join(' | '));
        await pu.close();
    });
    v('aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
} finally {
    await browser.close(); php.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(ko === 0 ? `\n  ✅ TOUT PASSE — ${n} contrôles` : `\n  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
