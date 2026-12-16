/**
 * v37.216 — « c'est quoi ce problème de 0 » : le serveur avait renvoyé un état vide ; l'appli affichait ses valeurs
 * d'exemple (aucun compte → patrimoine 0 DH) et les ENREGISTRAIT 2 s plus tard par-dessus les vraies données.
 * Vérifie, avec un serveur simulé :
 *   A. état vide « {} »        → bandeau rouge (vide), AUCUN POST, même après une modification ;
 *   B. état sans aucun compte  → bandeau (sans-comptes), aucun POST ;
 *   C. serveur en panne (500)  → bandeau (echec), aucun POST ;
 *   D. de vraies données       → pas de bandeau, une modification est bien enregistrée ;
 *   E. « Ce sont bien mes données » (deux confirmations) → l'écriture repart.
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
console.log('\n  DONNÉES NON CHARGÉES : RIEN N\'EST ÉCRASÉ\n  ' + '─'.repeat(80));

v('statique : plus de handleDataChange() sur un état vide au chargement', !/Fichier vide\. Chargement de vos données récupérées/.test(html) && /chargementBloque\.value = 'vide'/.test(html));
v('statique : saveToServer refuse tant que chargementBloque', /const saveToServer = async \(forcer = false\) => \{\s*if \(chargementBloque\.value\)/.test(html));

const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')) && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));
if (!pw || !vueJs || !chartJs || !chromium) {
    console.log('  ⏭️  partie navigateur ignorée (playwright-core, vue, chart.js ou Chromium absent)');
    console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
    process.exit(ko === 0 ? 0 : 1);
}

const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8'));
if (!Array.isArray(fx.comptes) || !fx.comptes.length) fx.comptes = [{ id: 1, label: 'Compte Courant', type: 'courant', solde: 90000, icone: '💳' }];
const sansComptes = JSON.parse(JSON.stringify(fx)); sansComptes.comptes = []; sansComptes._schemaVersion = 99;

const page0 = html
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"')
    .replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, '');
let MODE = 'vide', POSTS = 0;
const srv = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    const s = (c, b, t = 'application/json') => { res.writeHead(c, { 'Content-Type': t }); res.end(b); };
    if (p === '/finance/') return s(200, page0, 'text/html; charset=utf-8');
    if (p === '/vue.js') return s(200, fs.readFileSync(vueJs), 'text/javascript');
    if (p === '/chart.js') return s(200, fs.readFileSync(chartJs), 'text/javascript');
    if (p === '/finance/save_data.php') {
        if (req.method === 'POST') { POSTS++; let b = ''; req.on('data', c => b += c); req.on('end', () => s(200, JSON.stringify({ status: 'ok', version: 'v' + POSTS }))); return; }
        if (MODE === 'panne') return s(500, 'erreur');
        const corps = MODE === 'vide' ? '{}' : MODE === 'sans' ? JSON.stringify(sansComptes) : JSON.stringify(fx);
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Finance-Version': 'v0', 'X-Finance-Mode': 'postgres' }); return res.end(corps);
    }
    if (p === '/finance/finance_data.json') return MODE === 'panne' ? s(404, '') : s(200, '{}');
    return s(200, '{"status":"ok"}');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
const ST = 'document.querySelector("#app").__vue_app__._instance.setupState';

const essaiMode = async (mode) => {
    MODE = mode; POSTS = 0;
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const erreurs = []; page.on('pageerror', e => erreurs.push(String(e)));
    let dialogues = 0; page.on('dialog', d => { dialogues++; d.accept(); });
    await page.goto(`http://127.0.0.1:${port}/finance/`, { waitUntil: 'load' });
    await page.waitForFunction((ST) => { try { return eval(ST).donneesChargees; } catch { return false; } }, ST, { timeout: 30000 });
    await page.waitForTimeout(2600);
    const avant = POSTS;
    //  une modification : comme un appui sur une case
    await page.evaluate((ST) => { const st = eval(ST); st.handleDataChange(); }, ST);
    await page.waitForTimeout(2600);
    const r = await page.evaluate((ST) => { const st = eval(ST), b = document.querySelector('[data-chargement-bloque]');
        return { raison: b ? b.dataset.raison : null, visible: !!(b && b.offsetParent), statut: st.serverSyncStatus, comptes: (st.comptes || []).length }; }, ST);
    return { page, r, avant, apres: POSTS, erreurs, dialogues: () => dialogues };
};

{ const t = await essaiMode('vide');
  v('A. serveur « {} » : bandeau rouge (vide), aucun POST au chargement ni après une modification', t.r.visible && t.r.raison === 'vide' && t.avant === 0 && t.apres === 0, JSON.stringify([t.r, t.avant, t.apres]));
  await t.page.close(); }
{ const t = await essaiMode('sans');
  v('B. données sans aucun compte : bandeau (sans-comptes), aucun POST', t.r.visible && t.r.raison === 'sans-comptes' && t.apres === 0, JSON.stringify([t.r, t.apres]));
  await t.page.close(); }
{ const t = await essaiMode('panne');
  v('C. serveur en panne : bandeau (echec), aucun POST', t.r.visible && t.r.raison === 'echec' && t.apres === 0, JSON.stringify([t.r, t.apres]));
  //  E. déverrouillage explicite (deux confirmations) : l'écriture repart
  await t.page.click('[data-chargement-forcer]'); await t.page.waitForTimeout(800);
  const e = await t.page.evaluate(() => !!document.querySelector('[data-chargement-bloque]'));
  v('E. « Ce sont bien mes données » : deux confirmations, le bandeau part, l\'écran est enregistré', t.dialogues() === 2 && !e && POSTS === 1, JSON.stringify([t.dialogues(), e, POSTS]));
  await t.page.close(); }
{ const t = await essaiMode('ok');
  v('D. vraies données : pas de bandeau, la modification est enregistrée', !t.r.raison && t.r.comptes > 0 && t.apres >= 1 && !t.erreurs.length, JSON.stringify([t.r, t.apres, t.erreurs]));
  await t.page.close(); }

await browser.close(); srv.close();
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
