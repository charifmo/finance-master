/**
 * Santé v1.33 — LA PAGE ET LE PONT ANDROID, dans un vrai navigateur sur le vrai PHP : les demandes au téléphone depuis le PC
 * (synchroniser, tout l'historique, intervalle), l'historique reçu (tableau), les phases du sommeil et les aliments notés
 * dans Samsung Health. Décor FICTIF.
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
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(90)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
console.log('\n  SANTÉ — LA PAGE ET LE PONT ANDROID (historique, sommeil détaillé, aliments, demandes du PC)\n  ' + '─'.repeat(90));
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js');
const chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  ignoré (playwright-core, vue, chart.js ou Chromium absent)'); process.exit(0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-pont-')), DATA = path.join(tmp, 'sante_data.json'), CMD = path.join(tmp, 'sante_pont_commande.json');
const jours = {};
for (let i = 0; i < 75; i++) { const d = new Date(Date.UTC(2026, 10, 28) - i * 86400000).toISOString().slice(0, 10); jours[d] = { samsung: { pas: 5000 + i } }; }
jours['2026-11-28'] = { samsung: { pas: 9876, sommeil_min: 401, sommeil_profond_min: 72, sommeil_leger_min: 228, sommeil_rem_min: 101, sommeil_eveil_min: 24, coucher_min: 1395, reveil_min: 420, kcal_mangees: 950, prot_g: 63, glu_g: 40, lip_g: 55 },
    nutrition_hc: [{ h: '08:10', moment: 'petit-dejeuner', nom: 'Omelette', kcal: 310 }, { h: '13:05', moment: 'dejeuner', nom: 'Tajine poulet', kcal: 640 }] };
fs.writeFileSync(DATA, JSON.stringify({ profil: { nom: 'TESTEUR', naissance: '1982-01-01', sexe: 'H', taille_cm: 177 }, objectifs: { poids_kg: 85 },
    poids: [{ date: '2026-10-25', kg: 90, source: 'saisie' }, { date: '2026-11-27', kg: 88.5, source: 'saisie' }], journal: jours, seances: [{ id: 'hc_1', date: '2026-11-28', heure: '08:39', nom: 'Marche', duree_s: 1974, distance_m: 2580, fc_moy: 91, fc_max: 103, fc_courbe: [85, 88, 92, 95, 103, 99, 90], vitesse_courbe: [4.2, 4.6, 4.8, 5.1, 4.9, 4.7, 4.4], vitesse_max_kmh: 5.1, pas: 3367, kcal: 265, fc_pas_s: 300, source: 'pont', appli: 'com.sec.android.app.shealth', parcours_n: 5, alt_min: 20, alt_max: 32, denivele_m: 12, denivele_neg: 12, appareil: 'montre' }, { id: 'hc_2', date: '2026-11-27', heure: '18:00', nom: 'Marche', duree_s: 1200, distance_m: 1400, source: 'pont' }], sync_pont: { derniere: '2026-11-28T10:00:00Z', version: '1.1', appareil: 'SM-TEST', jours: 30 } }));
fs.mkdirSync(path.join(tmp, 'sante_parcours')); fs.writeFileSync(path.join(tmp, 'sante_parcours', 'hc_1.json'), JSON.stringify([[33.57, -7.59, 20, 0], [33.571, -7.589, 25, 400], [33.572, -7.587, 32, 900], [33.571, -7.586, 26, 1400], [33.57, -7.588, 21, 1974]]));
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: DATA, SANTE_SAMSUNG_TOKEN: 'jeton-test' }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/sante/`;
for (let i = 0; i < 50; i++) { try { await fetch(U + 'biomarqueurs.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
//  v1.45 — AUDIT : une marche au TÉLÉPHONE SEUL envoyée comme le ferait le Pont 2.1 (séance, calories, pas, parcours GPS ; ni distance,
//  ni vitesse, ni tours, ni pauses) : le vrai serveur en tire temps d'entraînement, vitesse, rythme, tours, altitude, cadence
const gps = []; let mParc = 0;
for (let t = 0; t <= 3127; t += 8) {
    const arret = t > 1440 && t < 1730; if (!arret) mParc += 1.5833 * 8;
    const alt = t < 1500 ? t / 1500 * 14 : 14 - (t - 1500) / 1627 * 21, jit = arret ? ((t / 8) % 3 - 1) * 2 : 0;
    gps.push([33.5731 + (mParc + jit) / 111320 * 0.8, -7.62 + (mParc * 0.6) / (111320 * Math.cos(33.57 * Math.PI / 180)), Math.round(alt * 10) / 10, t]);
}
const envoi = await fetch(U + 'sync_samsung.php', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Basic ' + Buffer.from('testeur:x').toString('base64') }, body: JSON.stringify({ format: 'fm_pont_1', version: '1.1', appareil: 'SM-TEST', jours: [],
    seances: [{ id: 'hc_tel', date: '2026-11-26', heure: '07:31', nom: 'Marche', duree_s: 3127, appareil: 'telephone', kcal: 406, kcal_type: 'seance', pas: 4734, pas_seance: true, fc_pas_s: 60, vitesse_max_kmh: 24.8,
                appli: 'com.sec.android.app.shealth', pas_courbe: [...Array(24).fill(100), ...Array(5).fill(0), ...Array(23).fill(98), 119], parcours: gps },
              { id: 'hc_vide', date: '2026-11-24', heure: '07:31', nom: 'Marche', duree_s: 2468, appareil: 'autre', appareil_modele: 'samsung SM-S926B', pas: 4290, pas_seance: true, fc_pas_s: 60,
                appli: 'com.sec.android.app.shealth', lecture_partielle: true, inventaire_hc: [['Appareil', 'type non précisé (samsung SM-S926B) · Samsung Health'], ['Distance', 'aucun enregistrement'],
                ['Parcours GPS', 'aucun parcours écrit dans Health Connect par Samsung Health'], ['⚠️ Lecture refusée', 'Calories actives : limite de lectures de Health Connect atteinte (relu à la prochaine synchro)']] }] }) }).then(r => r.json()).catch(e => ({ erreur: String(e) }));
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const erreurs = [];
const message = (re) => (page) => page.waitForFunction((src) => new RegExp(src).test((document.querySelector('[data-pont-message]') || {}).textContent || ''), re, { timeout: 8000 });
try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
    page.on('pageerror', e => erreurs.push(String(e)));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    //  le mot de passe du site (Caddy) n'existe pas ici : le navigateur l'envoie tout seul en production, on l'ajoute ici
    await page.route('**/sante_parcours.php*', r => r.continue({ headers: { ...r.request().headers(), authorization: 'Basic ' + Buffer.from('testeur:x').toString('base64') } }));
    await page.route('**/sante_pont_commande.php', r => r.continue({ headers: { ...r.request().headers(), authorization: 'Basic ' + Buffer.from('testeur:x').toString('base64') } }));
    await page.goto(U, { waitUntil: 'load' });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
    await page.evaluate(() => { document.querySelector('#app').__vue_app__._instance.setupState.dateJour = '2026-11-28'; });
    await page.waitForTimeout(200);
    const mes = await page.textContent('[data-mesures-jour]');
    v('A. mesures du jour : sommeil 6 h 41 (23:15 → 7:00), phases profond 1 h 12 / paradoxal 1 h 41 / éveil 24 min', /6 h 41 \(23:15 → 7:00\)/.test(mes) && /profond 1 h 12/.test(mes) && /paradoxal 1 h 41/.test(mes) && /éveil 24 min/.test(mes), mes);
    v('  → mangé 950 kcal (P 63 · G 40 · L 55) et la liste des aliments : omelette 8:10, tajine 13:05', /950 kcal · P 63 g · G 40 g · L 55 g/.test(mes) && /08:10\s*Omelette/.test(await page.textContent('[data-aliments-hc]')) && /Tajine poulet/.test(mes), mes);

    const obj = ((await page.textContent('[data-objectifs-domaine="activite"]').catch(() => '')) || '').replace(/[\s\u202f\u00a0]+/g, ' ');
    v('  → v1.45 : objectifs du jour façon Samsung Health dans le panneau Activité (pas 9 876 / 10 000)', /Pas\s*9 876 \/ 10 000/.test(obj), obj);
    await page.click('[data-onglet="synchro"]');
    const pontTxt = await page.textContent('[data-pont]');
    v('B. onglet Samsung : le bloc « Pont Santé » (v1.1, SM-TEST), HC Webhook replié dessous', /Pont Santé/.test(pontTxt) && /v1\.1 · SM-TEST/.test(pontTxt) && !(await page.$eval('[data-hc-webhook]', d => d.open)), pontTxt.slice(0, 200));
    await page.click('[data-pont-synchro]');
    await message('Demandé')(page);
    const cmd = JSON.parse(fs.readFileSync(CMD, 'utf8'));
    v('  → « Synchroniser maintenant » (depuis le PC) : la demande est rangée pour le téléphone, « sous 15 min »', !!cmd.demande && /sous 15 min/.test(await page.textContent('[data-pont-message]')), cmd);
    await page.click('[data-pont-historique]');
    await message('historique')(page);
    await page.selectOption('[data-pont-intervalle]', '30');
    await message('30 min')(page);
    const cmd2 = JSON.parse(fs.readFileSync(CMD, 'utf8'));
    v('  → « Récupérer tout l’historique » et « toutes les 30 min » : rangés aussi', !!cmd2.historique && cmd2.intervalle_min === 30, cmd2);

    const lignes = await page.$$eval('[data-histo-jour]', l => l.map(x => x.getAttribute('data-histo-jour')));
    v('C. l’historique reçu : 75 jours, le plus récent en tête, 14 affichés puis « voir plus »', lignes.length === 14 && lignes[0] === '2026-11-28' && /75 jours/.test(await page.textContent('[data-historique-hc] summary')) && await page.isVisible('[data-histo-plus]'), lignes.slice(0, 3));
    await page.click('[data-histo-plus]');
    const apres1 = (await page.$$('[data-histo-jour]')).length;
    await page.click('[data-histo-plus]');
    v('  → « voir 60 jours de plus » : 74, puis les 75', apres1 === 74 && (await page.$$('[data-histo-jour]')).length === 75, String(apres1));
    await page.click('[data-histo-jour="2026-11-20"]');
    v('  → un clic sur un jour l’ouvre', await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.dateJour) === '2026-11-20');
    await page.click('[data-onglet="activite"]');
    await page.click('[data-seance][data-id="hc_1"] button');
    v('E. une séance du pont : détail et courbe de FC (85 à 103 bpm)', await page.isVisible('[data-seance-courbe] polyline') && /85 à 103 bpm/.test(await page.textContent('[data-seance-courbe]')));
    const det = await page.textContent('[data-seance][data-id="hc_1"] [data-seance-detail]');
    v('  → vitesse max, kcal/h, cadence (pas/min), longueur de pas, courbes FC + vitesse, source « Samsung Health »', /Vitesse max/.test(det) && /pas\/min/.test(det) && /Longueur de pas/.test(det) && /kcal\/h/.test(det) && !!(await page.$('[data-seance][data-id="hc_1"] [data-seance-courbe] polyline[data-serie="fc"]')) && !!(await page.$('[data-seance][data-id="hc_1"] [data-seance-courbe] polyline[data-serie="vitesse"]')) && /Samsung Health/.test(det), det.slice(0, 300));
    await page.waitForSelector('[data-seance][data-id="hc_1"] [data-trace] polyline', { timeout: 8000 });
    const tr = await page.textContent('[data-seance][data-id="hc_1"] [data-seance-detail]');
    v('  → v1.43 : parcours GPS tracé (départ, arrivée), profil d’altitude 20 à 32 m (+12 / −12), « ⌚ la montre »', (await page.$$('[data-seance][data-id="hc_1"] [data-trace] circle')).length === 2 && await page.isVisible('[data-seance][data-id="hc_1"] [data-profil-altitude] polyline') && /20 à 32 m/.test(tr) && /la montre/.test(tr), tr.slice(0, 200));
    await page.click('[data-seance][data-id="hc_2"] button');
    v('  → une séance sans montre : « FC non mesurée » dit clairement', await page.isVisible('[data-seance][data-id="hc_2"] [data-seance-sans-fc]'));
    //  v1.45 — la marche au téléphone seul : des KPI comme Samsung Health, tirés du GPS et dits « d'après le GPS »
    v('F. v1.45 : la marche au téléphone seul est reçue par le vrai serveur', !!(envoi && envoi.ok) && !!(await page.$('[data-seance][data-id="hc_tel"]')), envoi);
    await page.click('[data-seance][data-id="hc_tel"] button'); await page.waitForTimeout(250);
    const tel = '[data-seance][data-id="hc_tel"] ', txt = async (sel) => ((await page.innerText(tel + sel)) || '').replace(/[\s  ]+/g, ' ');
    const tu = await txt('[data-seance-tuiles]');
    v('  → six tuiles : durée d’entraînement ≈ 47 min « sur 52:07 au total » (d’après le GPS), vitesse 5,7 km/h et rythme 10’…” /km, FC non mesurée, 406 kcal, 4 734 pas · 100 pas/min, dénivelé',
      (await page.$$(tel + '[data-tuile]')).length === 6 && /Durée d’entraînement 4[6-8]:\d\d sur 52:07 au total\s*d’après le GPS/.test(tu) && /Vitesse moyenne 5,[5-8] km\/h 10’\d\d” \/km/.test(tu)
      && /FC non mesurée/.test(tu) && /406 kcal/.test(tu) && /4 734/.test(tu) && /(99|100) pas\/min/.test(tu) && /Dénivelé \+\d+ m/.test(tu), tu);
    const sec = await txt('[data-seance-sections]');
    v('  → rubriques : durée totale et pauses, rythme moyen / max, vitesse max CORRIGÉE (pic du GPS), pente en montée / descente, cadence max 100 pas/min (minute isolée lissée), « le téléphone »',
      /Durée totale 52 min 07 s/.test(sec) && /Pauses \/ arrêts [45]:\d\d/.test(sec) && /Rythme moyen 10’\d\d” \/km/.test(sec) && /Vitesse max [5-7],\d km\/h\s*corrigé/.test(sec)
      && /En montée 0,\d\d km\s*d’après le GPS/.test(sec) && /En descente/.test(sec) && /Cadence max 100 pas\/min/.test(sec) && /le téléphone/.test(sec), sec);
    const ctl = await page.$$eval(tel + '[data-controle]', l => l.map(x => x.getAttribute('data-controle')));
    v('  → « Ce que l’appli a vérifié » : temps d’entraînement d’après le GPS, distance du GPS, pic de vitesse remplacé', ['temps_gps', 'distance_gps', 'vitesse_pic'].every(c => ctl.includes(c)), ctl);
    const km = await page.$$eval(tel + '[data-seance-km] tbody tr', l => l.map(x => x.innerText.replace(/\s+/g, ' ')));
    v('  → tours par km d’après le GPS (5 lignes), avec le rythme « 10’…” /km »', km.length === 5 && km.every(x => /1[01]’\d\d” \/km/.test(x)) && /d’après le parcours GPS/.test(await txt('')), km);
    const boutons = await page.$$eval(tel + '[data-serie-bouton]', l => l.map(x => x.getAttribute('data-serie-bouton')));
    v('  → graphique : séries vitesse (du GPS), altitude, cadence au choix ; pas de FC ; cadence masquée au départ', JSON.stringify(boutons) === '["vitesse","alt","cadence"]' && !!(await page.$(tel + 'polyline[data-serie="alt"]')) && !(await page.$(tel + 'polyline[data-serie="cadence"]')) && /d’après le parcours GPS/.test(await txt('[data-seance-courbe]')), boutons);
    await page.click(tel + '[data-serie-bouton="cadence"]'); await page.click(tel + '[data-serie-bouton="vitesse"]'); await page.waitForTimeout(100);
    v('  → un clic affiche la cadence, un autre masque la vitesse', !!(await page.$(tel + 'polyline[data-serie="cadence"]')) && !(await page.$(tel + 'polyline[data-serie="vitesse"]')));
    await page.click(tel + '[data-serie-bouton="vitesse"]');
    await page.waitForSelector(tel + '[data-trace] polyline', { timeout: 8000 });
    await page.route('https://api.open-meteo.com/**', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ hourly: { temperature_2m: Array(24).fill(11.4), relative_humidity_2m: Array(24).fill(80), weather_code: Array(24).fill(2), wind_speed_10m: Array(24).fill(9) } }) }));
    let urlMeteo = ''; page.on('request', r => { if (r.url().includes('open-meteo')) urlMeteo = r.url(); });
    await page.click(tel + '[data-seance-meteo] button'); await page.waitForTimeout(300);
    v('  → météo à la demande (Open-Meteo, position ARRONDIE à 0,01°) : « partiellement nuageux · 11,4 °C »', /partiellement nuageux · 11,4 °C/.test(await txt('[data-seance-meteo]')) && /latitude=33\.57&longitude=-7\.62&/.test(urlMeteo), urlMeteo + ' ' + await txt('[data-seance-meteo]'));
    await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.etat.seances.push({ id: 'hc_sans_gps', date: '2026-11-25', heure: '07:00', nom: 'Marche', duree_s: 1800, kcal: 150, source: 'pont', appareil: 'telephone', parcours_consentement: true }); });
    await page.click('[data-seance][data-id="hc_sans_gps"] button'); await page.waitForTimeout(150);
    v('  → séance sans parcours faute d’autorisation : l’explication « Itinéraires d’exercice » EN TÊTE du détail', await page.isVisible('[data-seance][data-id="hc_sans_gps"] [data-seance-consentement]'));
    //  v1.46 — la marche au téléphone que Samsung n'a transmise qu'à moitié : on voit CE QUE Health Connect contient, et pourquoi
    await page.click('[data-seance][data-id="hc_vide"] button'); await page.waitForTimeout(200);
    const vide = '[data-seance][data-id="hc_vide"] ', tv = async (sel) => ((await page.innerText(vide + sel)) || '').replace(/[\s  ]+/g, ' ');
    const inv = await tv('[data-seance-inventaire]');
    v('H. v1.46 : « 🔬 Ce que Health Connect contient pour cette séance », OUVERT, lecture incomplète et la lecture refusée dite (quota)',
      await page.$eval(vide + '[data-seance-inventaire]', d => d.open) && /lecture incomplète/.test(inv) && /Distance\s*aucun enregistrement/.test(inv) && /limite de lectures de Health Connect/.test(inv) && /aucun parcours écrit/.test(inv), inv);
    const tuv = await tv('[data-seance-tuiles]'), env = await tv('[data-seance-entete]');
    v('  → distance ≈ estimée d’après les pas (badge), « Durée » (pauses non transmises), « 📱 téléphone seul (SM-S926B) »',
      /Distance ≈ 3,1\d km ≈ estimé/.test(tuv) && /^Durée 41:08/.test(tuv) && /téléphone seul \(SM-S926B\)/.test(env) && /Durée \(pauses non transmises\) 41 min 08 s/.test(await tv('[data-seance-sections]')), tuv + ' | ' + env);
    v('  → le conseil : l’export Samsung Health (.zip) pour le détail complet', /Télécharger les données personnelles/.test(await tv('[data-seance-conseil-zip]')));
    await page.fill('[data-seances-recherche]', '27 nov');
    v('  → recherche dans les séances (« 27 nov ») : seule la marche du 27/11', JSON.stringify(await page.$$eval('[data-seance]', l => l.map(x => x.dataset.id))) === '["hc_2"]');
    //  v1.47 — REVUE DE FOND : le mangé de Samsung Health compte partout, le tableau de bord sans doublon, la nutrition et le corps plus riches
    await page.fill('[data-seances-recherche]', '');
    await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.dateJour = '2026-11-28'; st.onglet = 'pilotage'; });
    await page.waitForTimeout(250);
    const it = async (sel) => ((await page.innerText(sel).catch(() => '')) || '').replace(/[\s  ]+/g, ' ');
    const ener = await it('[data-energie]');
    v('I. v1.47 : bilan énergétique — 950 kcal mangées (Samsung Health), plus « 0 kcal » ; bilan net calculé (taille + pesée)',
      /Calories ingérées \(Samsung Health\) 950 kcal/.test(ener) && /Bilan net −?-?\d{3} kcal/.test(ener), ener);
    const ordre = await page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return { kpi: y('[data-kpis]'), jour: y('[data-ma-journee]'), courbes: y('[data-courbes]'), mes: document.querySelector('[data-mesures-jour]').tagName, ouvert: document.querySelector('[data-mesures-jour]').open }; });
    v('  → tableau de bord : panneaux → « Ma journée » → courbes ; le détail reçu du téléphone REPLIÉ (plus de doublon)', ordre.kpi < ordre.jour && ordre.jour < ordre.courbes && ordre.mes === 'DETAILS' && !ordre.ouvert, ordre);
    const act = await it('[data-kpi="activite"]'), chk = await it('[data-kpi="protocole"]');
    v('  → panneau Activité sans « Zone 2 (saisie) 0 min » ni lignes répétées ; Checklist sans « moy. 7 j — »',
      !/Zone 2 \(saisie\)/.test(act) && (act.match(/Calories actives/g) || []).length <= 1 && !/moy\. 7 j —/.test(chk), act + ' | ' + chk);
    await page.click('[data-onglet="nutrition"]'); await page.waitForTimeout(250);
    const rep = await it('[data-repas-du-jour]');
    v('  → Nutrition : « Mangé le 28 nov. 2026 · 950 kcal (Samsung Health) », protéines 28 % / glucides 18 % / lipides 55 %, 0,7 g de protéines par kg, les aliments Samsung',
      /Mangé le 28 nov\. 2026 · 950 kcal \(Samsung Health\)/.test(rep) && /Protéines 63 g \(28 %\)/.test(rep) && /Glucides 40 g \(18 %\)/.test(rep) && /Lipides 55 g \(55 %\)/.test(rep)
      && /protéines : 0,7 g par kg/.test(rep) && /Omelette/.test(rep) && /Tajine poulet/.test(rep) && !/Aucun repas/.test(rep), rep);
    const h14 = await it('[data-nutrition-histo]'), l28 = await it('[data-nutri-jour="2026-11-28"]');
    v('  → « Les 14 derniers jours » : 14 lignes, le 28/11 à 950 kcal · 63 g · net négatif ; moyenne 950 kcal/j et le rythme en kg/semaine',
      (await page.$$('[data-nutri-jour]')).length === 14 && /950/.test(l28) && /63 g/.test(l28) && /−\d{3}/.test(l28) && /moyenne 950 kcal\/j/.test(h14) && /kg\/semaine/.test(h14), h14);
    await page.click('[data-nutri-jour="2026-11-27"]'); await page.waitForTimeout(100);
    v('  → toucher un jour l’ouvre', await page.evaluate(() => document.querySelector('#app').__vue_app__._instance.setupState.dateJour === '2026-11-27'));
    await page.click('[data-onglet="poids"]'); await page.waitForTimeout(300);
    const pa = await it('[data-poids-actuel]'), pr = await it('[data-poids-resume]');
    v('  → Corps : 88,5 kg (virgule), −1,5 kg en 30 j, IMC 28,2 (surpoids), reste 3,5 kg ; le profil (taille) est ici ; la courbe garde sa hauteur',
      pa === '88,5 kg' && /−1,5 kg en 30 j/.test(pr) && /IMC 28,2 \(surpoids\)/.test(pr) && /reste 3,5 kg/.test(await it('[data-section="poids"]')) && !!(await page.$('[data-section="poids"] [data-profil-taille]'))
      && (await page.evaluate(() => document.getElementById('graphPoids').getBoundingClientRect().height)) >= 200, pa + ' | ' + pr);
    await page.click('[data-onglet="synchro"]'); await page.waitForTimeout(200);
    v('  → Synchro : la pesée du 27/11 dans la colonne Poids de l’historique (avant : « — »)', /88,5$/.test(await it('[data-histo-jour="2026-11-27"]')), await it('[data-histo-jour="2026-11-27"]'));
    await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.etat.sync_auto = null; st.etat.sync_pont = { derniere: new Date(Date.now() - 2 * 36e5).toISOString(), version: '2.2', appareil: 'SM-TEST' }; });
    await page.waitForTimeout(100);
    v('  → le Pont seul a envoyé : « Synchro il y a 2 h » (avant : « pas encore réglée ») et « ✓ dernière synchro »',
      /Synchro il y a 2 h/.test(await it('[data-statut-synchro]')) && /dernière synchro il y a 2 h/.test(await it('[data-derniere-synchro]')), await it('[data-statut-synchro]'));
    //  v1.48 (Pont 2.3) — le quota de Health Connect et les non-lus du dernier envoi, affichés sur la ligne du Pont
    await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.etat.sync_pont = { ...st.etat.sync_pont, version: '2.3', quota: true, reportes: ['poids', 'SpO2'], manques: ['VO2 max (SecurityException)'] }; });
    await page.waitForTimeout(100);
    v('J. v1.48 : « ⏸ Health Connect a limité les lectures… poids, SpO2 … rien n’est perdu » et « Non lus : VO2 max »',
      /limité les lectures.*poids, SpO2.*rien n’est perdu/.test(await it('[data-pont-quota]')) && /Non lus au dernier envoi : VO2 max/.test(await it('[data-pont-manques]')), await it('[data-pont]'));
    await page.evaluate(() => { const st = document.querySelector('#app').__vue_app__._instance.setupState; st.etat.sync_pont = { ...st.etat.sync_pont, quota: false, reportes: [], manques: [] }; });
    await page.waitForTimeout(100);
    v('  → envoi complet : les deux lignes disparaissent', !(await page.$('[data-pont-quota]')) && !(await page.$('[data-pont-manques]')));
    v('D. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
} catch (e) { v('exécution sans exception', false, String(e && e.stack || e)); }
finally {
    await browser.close(); php.kill();
    for (const f of fs.readdirSync(tmp)) { const p = path.join(tmp, f); if (fs.statSync(p).isFile()) fs.unlinkSync(p); }
}
console.log('  ' + '─'.repeat(90));
console.log(`  ${ko ? '❌ ÉCHEC' : '✅ TOUT PASSE'} — ${ko} contrôle(s) en échec\n`);
process.exit(ko ? 1 : 0);
