/**
 * Captures de l'appli Santé (PC 1440 px et téléphone) sur des données FICTIVES, pour juger la mise en page.
 *   node test_cfo_engine_parity/capture_sante.mjs <dossier de sortie>
 * Pas un test : un outil de relecture visuelle (vrai CSS Tailwind compilé, vrai PHP).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { twCompiler } from './tw_cache.mjs';
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..'), SORTIE = process.argv[2] || os.tmpdir();
const require = createRequire(import.meta.url);
const pw = require('playwright-core'), vueJs = require.resolve('vue/dist/vue.global.js'), chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-capture-')), DATA = path.join(tmp, 'sante_data.json');
const journal = {}, seances = [], fin = Date.UTC(2026, 10, 29);
for (let i = 0; i < 120; i++) {
    const d = new Date(fin - i * 864e5).toISOString().slice(0, 10), r = (k) => Math.abs(Math.sin(i * 12.9898 + k * 78.233)) % 1;
    journal[d] = { samsung: { pas: Math.round(5000 + r(1) * 11000), distance_km: Math.round((3 + r(2) * 8) * 10) / 10, kcal_actives: Math.round(250 + r(3) * 500), kcal_totales: Math.round(2300 + r(3) * 600),
        sommeil_min: Math.round(330 + r(4) * 120), sommeil_profond_min: Math.round(50 + r(5) * 40), sommeil_leger_min: Math.round(200 + r(6) * 60), sommeil_rem_min: Math.round(70 + r(7) * 40), sommeil_eveil_min: Math.round(10 + r(8) * 30),
        coucher_min: 1380 + Math.round(r(9) * 50) % 60, reveil_min: 400 + Math.round(r(10) * 60), fc_repos_est: Math.round(56 + r(11) * 8), fc_moy: Math.round(72 + r(12) * 10), fc_min: 52, fc_max: Math.round(115 + r(13) * 30), vfc_ms: Math.round(30 + r(14) * 20), spo2: 96,
        kcal_mangees: Math.round(1800 + r(15) * 700), prot_g: Math.round(90 + r(16) * 60), glu_g: Math.round(150 + r(17) * 100), lip_g: Math.round(60 + r(18) * 40) } };
    if (i % 1 === 0 && i < 60) seances.push({ id: 'hc_' + i, date: d, heure: '08:' + String(10 + i % 40).padStart(2, '0'), nom: i % 5 === 0 ? 'Course' : 'Marche', duree_s: 1800 + Math.round(r(19) * 1800), distance_m: Math.round(2000 + r(20) * 3000),
        vitesse_kmh: 4.5, kcal: Math.round(150 + r(21) * 150), pas: Math.round(3000 + r(22) * 2500), fc_moy: i % 3 ? Math.round(95 + r(23) * 20) : undefined, fc_max: i % 3 ? 120 : undefined, source: 'pont',
        fc_courbe: i % 3 ? Array.from({ length: 30 }, (_, k) => Math.round(90 + 10 * Math.sin(k / 4) + r(k) * 8)) : undefined, vitesse_courbe: Array.from({ length: 30 }, (_, k) => Math.round((4.2 + Math.sin(k / 3) * 0.5) * 10) / 10), fc_pas_s: 60 });
}
journal['2026-11-29'].nutrition_hc = [{ h: '08:10', moment: 'petit-dejeuner', nom: 'Omelette', kcal: 310 }, { h: '13:05', moment: 'dejeuner', nom: 'Tajine poulet', kcal: 640 }];
fs.writeFileSync(DATA, JSON.stringify({ profil: { nom: 'TESTEUR', naissance: '1982-01-01', sexe: 'H', taille_cm: 177, pas_objectif: 10000 }, objectifs: { poids_kg: 90 }, journal, seances: seances.filter(s => s.fc_moy !== undefined || true).map(s => JSON.parse(JSON.stringify(s))),
    poids: [{ date: '2026-09-01', kg: 112, source: 'manuel' }, { date: '2026-10-15', kg: 110.2, source: 'manuel' }, { date: '2026-11-27', kg: 108.6, source: 'samsung' }],
    sync_pont: { derniere: '2026-11-29T11:00:00Z', version: '1.4', appareil: 'SM-S926B', jours: 30 }, sync_auto: { derniere: '2026-11-29T11:00:00Z', source: 'Pont Android 1.4', jours: 30 } }));
let css = '';
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'sante/index.html')) + '],theme:{extend:{}}};');
twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' }); css = fs.readFileSync(path.join(tmp, 'out.css'), 'utf8');
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: DATA }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/sante/biomarqueurs.json`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const browser = await pw.chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const erreurs = [];
async function ouvrir(viewport, mobile) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: !!mobile, hasTouch: !!mobile });
    page.on('pageerror', e => erreurs.push(String(e)));
    await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await page.route('**/sante_pont_commande.php', r => r.fulfill({ body: '{"ok":true,"intervalle_min":15}', contentType: 'application/json' }));
    await page.goto(`http://127.0.0.1:${port}/sante/`, { waitUntil: 'load' });
    await page.addStyleTag({ content: css });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
    return page;
}
const onglets = (process.argv[3] || 'pilotage,activite,poids,synchro').split(',');
const pc = await ouvrir({ width: 1440, height: 1000 });
for (const o of onglets) {
    await pc.evaluate((o) => { const s = document.querySelector('#app').__vue_app__._instance.setupState; s.onglet = o; s.dateJour = '2026-11-29'; }, o); await pc.waitForTimeout(500);
    await pc.evaluate(() => document.querySelector('main').scrollTo(0, 0));
    await pc.screenshot({ path: path.join(SORTIE, 'pc_' + o + '.png') });
    if (o === 'activite') await pc.evaluate(() => { const s = document.querySelector('#app').__vue_app__._instance.setupState; s.seancesVue.ouverte = 'hc_1'; });
    await pc.evaluate(() => document.querySelector('main').scrollTo(0, 900)); await pc.waitForTimeout(200);
    await pc.screenshot({ path: path.join(SORTIE, 'pc_' + o + '_2.png') });
}
const tel = await ouvrir({ width: 390, height: 844 }, true);
await tel.evaluate(() => { const s = document.querySelector('#app').__vue_app__._instance.setupState; s.onglet = 'pilotage'; }); await tel.waitForTimeout(500);
await tel.screenshot({ path: path.join(SORTIE, 'tel_pilotage.png') });
await tel.evaluate(() => { const s = document.querySelector('#app').__vue_app__._instance.setupState; s.onglet = 'activite'; }); await tel.waitForTimeout(500);
await tel.screenshot({ path: path.join(SORTIE, 'tel_activite.png') });
await browser.close(); php.kill();
console.log(erreurs.length ? 'ERREURS JS : ' + erreurs.join(' | ') : 'aucune erreur JS', '→', SORTIE);
