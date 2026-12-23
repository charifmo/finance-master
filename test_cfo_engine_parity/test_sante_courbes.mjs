/**
 * Santé v1.38 — LES COURBES INTERACTIVES DU PILOTAGE, dans un vrai navigateur sur le vrai PHP : périodes jusqu'à tout
 * l'historique, dates choisies, regroupement jour / semaine / mois, zoom en glissant (les graphes suivent ensemble),
 * déplacement, retour à toute la période, l'explorateur. Décor FICTIF (400 jours).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { twCompiler } from './tw_cache.mjs';
const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
const require = createRequire(import.meta.url);
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(92)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
console.log('\n  SANTÉ — LES COURBES INTERACTIVES (période, regroupement, zoom, explorateur)\n  ' + '─'.repeat(92));
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'), chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !vueJs || !fs.existsSync(chartJs) || !fs.existsSync(chromium)) { console.log('  ⏭️  ignoré (playwright-core, vue, chart.js ou Chromium absent)'); process.exit(0); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sante-courbes-')), DATA = path.join(tmp, 'sante_data.json');
const journal = {}, fin = Date.UTC(2026, 10, 29);
for (let i = 0; i < 400; i++) { const d = new Date(fin - i * 864e5).toISOString().slice(0, 10); journal[d] = { samsung: { pas: 6000 + (i % 7) * 1000, sommeil_min: 400 + (i % 5) * 10, fc_repos: 60 + (i % 4), kcal_mangees: 2000 } }; }
fs.writeFileSync(DATA, JSON.stringify({ profil: { nom: 'TESTEUR', naissance: '1982-01-01', sexe: 'H', taille_cm: 180 }, journal, poids: [{ date: '2026-01-10', kg: 110, source: 'manuel' }, { date: '2026-11-20', kg: 108, source: 'manuel' }] }));
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, SANTE_DATA_FILE: DATA }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/sante/`;
for (let i = 0; i < 50; i++) { try { await fetch(U + 'biomarqueurs.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const erreurs = [];
//  le vrai CSS (Tailwind compilé), pour la capture et la barre collante
let css = '';
const twBin = path.join(RACINE, 'node_modules/.bin/tailwindcss');
if (fs.existsSync(twBin)) {
    fs.writeFileSync(path.join(tmp, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
    fs.writeFileSync(path.join(tmp, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'sante/index.html')) + '],theme:{extend:{}}};');
    try { twCompiler(twBin, ['-c', path.join(tmp, 'cfg.js'), '-i', path.join(tmp, 'in.css'), '-o', path.join(tmp, 'out.css'), '--minify'], { stdio: 'ignore' }); css = fs.readFileSync(path.join(tmp, 'out.css'), 'utf8'); } catch { css = ''; }
}
try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.on('pageerror', e => erreurs.push(String(e)));
    await page.clock.setFixedTime(new Date('2026-11-29T12:00:00Z'));
    await page.route('https://unpkg.com/**', r => r.fulfill({ body: fs.readFileSync(vueJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.jsdelivr.net/npm/chart.js', r => r.fulfill({ body: fs.readFileSync(chartJs), contentType: 'text/javascript' }));
    await page.route('https://cdn.tailwindcss.com/**', r => r.fulfill({ body: '', contentType: 'text/javascript' }));
    await page.route('**/sante_pont_commande.php', r => r.fulfill({ body: '{"ok":true,"intervalle_min":60}', contentType: 'application/json' }));
    await page.goto(U, { waitUntil: 'load' });
    if (css) await page.addStyleTag({ content: css });
    await page.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'); }, null, { timeout: 20000 });
    await page.evaluate(() => { localStorage.clear(); const s = document.querySelector('#app').__vue_app__._instance.setupState; s.onglet = 'pilotage'; s.dateJour = '2026-11-29'; });
    const labels = (id = 'graphActivite') => page.evaluate((id) => Chart.getChart(document.getElementById(id)).data.labels, id);
    await page.click('[data-periode-choix="30"]'); await page.waitForTimeout(200);
    v('A. 30 jours : 30 points par jour', (await labels()).length === 30, (await labels()).length);
    await page.click('[data-periode-choix="tout"]'); await page.waitForTimeout(300);
    const t = await labels();
    v(`B. « Tout » (400 jours) : regroupé automatiquement par semaine (${t.length} semaines, libellé « sem. jj/mm »)`, t.length >= 57 && t.length <= 59 && /^sem\. /.test(t[0]), t.slice(0, 2));
    await page.click('[data-groupe-choix="mois"]'); await page.waitForTimeout(200);
    const m = await labels();
    v('  → « Mois » : 14 mois (« nov. 25 » … « nov. 26 »)', m.length === 14 && m[m.length - 1] === 'nov. 26', m);
    await page.click('[data-groupe-choix="jour"]'); await page.waitForTimeout(300);
    v('  → « Jour » : les 400 jours', (await labels()).length === 400);
    await page.click('[data-groupe-choix="auto"]'); await page.click('[data-periode-choix="90"]'); await page.waitForTimeout(200);

    //  C. glisser pour zoomer
    await page.evaluate(() => document.getElementById('graphActivite').scrollIntoView({ block: 'center' })); await page.waitForTimeout(100);
    const box = await page.locator('#graphActivite').boundingBox();
    await page.mouse.move(box.x + box.width * 0.30, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300);
    const z = await labels(), z2 = await labels('graphSommeil'), zE = await labels('graphExplo');
    v(`C. glisser sur le graphe des pas : zoom sur ${z.length} jours (< 90), bouton « Toute la période » affiché`, z.length > 5 && z.length < 60 && await page.isVisible('[data-zoom-reset]'), z.length);
    v('  → les autres graphes (sommeil, explorateur) suivent : mêmes jours', JSON.stringify(z) === JSON.stringify(z2) && JSON.stringify(z) === JSON.stringify(zE));
    v('  → la fenêtre est dite : « du … au … · N jours »', /^du \d\d\/\d\d\/\d\d au \d\d\/\d\d\/\d\d · \d+ jours$/.test((await page.textContent('[data-fenetre]')).trim()), await page.textContent('[data-fenetre]'));
    const avant = z[0];
    await page.click('[data-zoom-gauche]'); await page.waitForTimeout(200);
    const g = await labels();
    v('  → ◀ : plus ancien (même largeur, commence plus tôt)', g.length === z.length && g[0] !== avant, [avant, g[0]]);
    await page.click('[data-zoom-plus]'); await page.waitForTimeout(200);
    v('  → + : zoom plus serré', (await labels()).length < g.length);
    await page.evaluate(() => document.getElementById('graphActivite').scrollIntoView({ block: 'center' })); await page.dblclick('#graphActivite'); await page.waitForTimeout(200);
    v('  → double-clic : toute la période (90 jours)', (await labels()).length === 90 && !(await page.isVisible('[data-zoom-reset]')));

    //  D. dates choisies
    await page.click('[data-periode-choix="perso"]'); await page.waitForTimeout(100);
    await page.fill('[data-periode-perso] input >> nth=0', '2026-03-01'); await page.fill('[data-periode-perso] input >> nth=1', '2026-03-31'); await page.waitForTimeout(300);
    const p = await labels();
    v('D. « Dates… » du 01/03 au 31/03 : 31 jours, de 01/03 à 31/03', p.length === 31 && p[0] === '01/03' && p[30] === '31/03', [p.length, p[0], p[p.length - 1]]);

    //  E. l'explorateur
    await page.click('[data-periode-choix="30"]'); await page.waitForTimeout(100);
    await page.click('[data-explo="fc_repos"]'); await page.click('[data-explo="mange"]'); await page.waitForTimeout(300);
    const ds = await page.evaluate(() => Chart.getChart(document.getElementById('graphExplo')).data.datasets.map(d => d.label));
    v('E. explorateur : 3 courbes au plus (la plus ancienne choisie part), chacune son axe', ds.length === 3 && ds.includes('FC au repos') && ds.includes('Calories mangées') && !ds.includes('Pas'), ds);
    v('  → résumé du graphe des pas : « moyenne … pas/j »', /moyenne [\d\s  ]+ pas\/j/.test(await page.textContent('[data-resume-graphe="graphActivite"]')), await page.textContent('[data-resume-graphe="graphActivite"]'));
    await page.screenshot({ path: path.join(process.env.CAPTURES || tmp, 'pilotage_courbes.png'), fullPage: false });
    //  G. v1.39 — personnaliser le tableau de bord : masquer un panneau, changer l'ordre (retenu après rechargement)
    await page.evaluate(() => document.querySelector('main').scrollTo(0, 0));
    await page.click('[data-personnaliser]'); await page.click('[data-masquer="corps"]'); await page.click('[data-edition="coeur"] button >> nth=0'); await page.click('[data-personnaliser]'); await page.waitForTimeout(150);
    const ord = await page.$$eval('[data-domaine]', l => l.map(x => x.dataset.domaine));
    await page.reload(); await page.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').__vue_app__ && !document.querySelector('[data-statut-sauvegarde]').textContent.includes('chargement'), null, { timeout: 20000 });
    await page.evaluate(() => { document.querySelector('#app').__vue_app__._instance.setupState.onglet = 'pilotage'; }); await page.waitForTimeout(200);
    const ord2 = await page.$$eval('[data-domaine]', l => l.map(x => x.dataset.domaine));
    v('G. personnaliser : « Corps » masqué, « Cœur » avant « Sommeil », retenu après rechargement', !ord.includes('corps') && ord.indexOf('coeur') < ord.indexOf('sommeil') && JSON.stringify(ord) === JSON.stringify(ord2), [ord, ord2]);
    v('F. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
} catch (e) { v('exécution sans exception', false, String(e && e.stack || e)); }
finally {
    await browser.close(); php.kill();
    for (const x of fs.readdirSync(tmp)) { const f = path.join(tmp, x); if (fs.statSync(f).isFile() && !x.endsWith('.png')) fs.unlinkSync(f); }
}
console.log('  ' + '─'.repeat(92));
console.log(`  ${ko ? '❌ ÉCHEC' : '✅ TOUT PASSE'} — ${ko} contrôle(s) en échec\n`);
process.exit(ko ? 1 : 0);
