/**
 * Studio · ATELIER APPT 5 — la page (studio/atelier.html) et son stockage (studio/atelier_api.php), servis par PHP (php -S).
 *   A. le stockage : vide au départ, mesures normalisées, 409 si un autre appareil a écrit entre-temps
 *   B. la page : une mesure tapée part sur le SERVEUR (un autre navigateur la retrouve) ; lien depuis le Budget du studio et retour ;
 *      plus aucun appel au stockage claude.ai ; téléphone sans défilement horizontal ; aucune erreur JS
 *   C. v1.3 : virgule, « = plan », filtre, effacement, deux appareils en même temps
 *   D. v1.4 : « Exporter le relevé » — JSON valide, 55 entrées dans l'ordre, format exact, lu depuis le serveur, téléchargement
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(64)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
console.log('\n  📐 STUDIO — ATELIER APPT 5\n  ' + '─'.repeat(80));

const html = fs.readFileSync(path.join(RACINE, 'studio/atelier.html'), 'utf8'), gi = fs.readFileSync(path.join(RACINE, '.gitignore'), 'utf8');
v('0. la page sans le stockage claude.ai (window.claude), servie avec le lanceur ; les mesures jamais commitées (.gitignore)',
  !/window\.claude/.test(html) && /atelier_api\.php/.test(html) && /lanceur\.js/.test(html) && /studio\/atelier_data\.json/.test(gi) && /pending\/atelier_data\.json/.test(gi));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-'));
const DATA = path.join(tmp, 'atelier_data.json');
const port = 31000 + Math.floor(Math.random() * 3000);
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, ATELIER_DATA_FILE: DATA }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/`, API = U + 'studio/atelier_api.php';
for (let i = 0; i < 50; i++) { try { await fetch(U + 'apps.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const poster = async (corps) => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); return [r.status, await r.json().catch(() => null)]; };

try {
    let r = await fetch(API), j = await r.json();
    v('A. au départ : 200, état vide, une version', r.status === 200 && j.ok && Object.keys(j.etat).length === 0 && typeof j.version === 'string', j);
    let [c, k] = await poster({ base: j.version, etat: { cur: 4, v: { porte_entree: { val: '98', note: 'x'.repeat(300), maj: '2026-12-06T10:00:00.000Z' }, '../x': { val: '1' }, Majuscule: { val: '2' }, vide: { val: '', note: '' }, cuis_haut: { val: '9'.repeat(40), maj: 'n’importe quoi' } }, intrus: 1 } });
    const e1 = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    v('  → écriture : identifiants douteux et mesures vides écartés ; remarque bornée à 200, valeur à 24 caractères ; rien d’autre gardé',
      c === 200 && e1.v.porte_entree.val === '98' && e1.v.porte_entree.note.length === 200 && !e1.v['../x'] && !e1.v.Majuscule && !e1.v.vide && e1.v.cuis_haut.val.length === 24 && e1.cur === 4 && !('intrus' in e1), e1);
    v('  → la date de saisie (maj) gardée si c’est une date ISO, écartée sinon', e1.v.porte_entree.maj === '2026-12-06T10:00:00.000Z' && !('maj' in e1.v.cuis_haut), e1.v);
    [c, k] = await poster({ base: j.version, etat: { v: { porte_entree: { val: '1' } } } });
    v('  → un autre appareil avait écrit (version périmée) : 409, l’état du serveur renvoyé, rien d’écrasé', c === 409 && k.conflit && k.etat.v.porte_entree.val === '98' && JSON.parse(fs.readFileSync(DATA, 'utf8')).v.porte_entree.val === '98', k);
    fs.writeFileSync(DATA, '');
} catch (e) { v('A. stockage : sans exception', false, String(e && e.stack || e)); }

const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright-core'); } catch { return null; } })();
const chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (pw && fs.existsSync(chromium)) {
    const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
    try {
        const erreurs = [];
        const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        await ctx1.route('**/fonts.googleapis.com/**', r => r.abort()); await ctx1.route('**/fonts.gstatic.com/**', r => r.abort());
        const p1 = await ctx1.newPage(); p1.on('pageerror', e => erreurs.push(String(e)));
        await p1.goto(U + 'studio/', { waitUntil: 'load' });
        const lien = await p1.getAttribute('[data-vers-atelier]', 'href');
        await p1.click('[data-vers-atelier]'); await p1.waitForURL(/atelier\.html/);
        await p1.waitForFunction(() => /serveur/.test(document.getElementById('sync').textContent), null, { timeout: 8000 });
        v('B. Budget du studio → « 📐 Atelier appt 5 » : la page s’ouvre, « Enregistré sur le serveur »', lien === 'atelier.html' && /atelier\.html$/.test(p1.url()));
        await p1.fill('#val', '97'); await p1.locator('#val').dispatchEvent('input');
        await p1.fill('#note', 'mesuré au laser');
        for (let i = 0; i < 40; i++) { await p1.waitForTimeout(150); const t = fs.existsSync(DATA) ? fs.readFileSync(DATA, 'utf8') : ''; if (/mesuré au laser/.test(t)) break; }
        const e2 = JSON.parse(fs.readFileSync(DATA, 'utf8') || '{}');
        const premier = await p1.evaluate(() => window.APP.M[0].id);
        v('  → une mesure tapée (97 cm, « mesuré au laser ») part sur le serveur, à son identifiant', e2.v && e2.v[premier] && e2.v[premier].val === '97' && e2.v[premier].note === 'mesuré au laser', e2);
        const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await ctx2.route('**/fonts.googleapis.com/**', r => r.abort()); await ctx2.route('**/fonts.gstatic.com/**', r => r.abort());
        const p2 = await ctx2.newPage(); p2.on('pageerror', e => erreurs.push(String(e)));
        await p2.goto(U + 'studio/atelier.html', { waitUntil: 'load' });
        await p2.waitForFunction(() => /serveur/.test(document.getElementById('sync').textContent), null, { timeout: 8000 });
        await p2.waitForTimeout(300);
        const tel = await p2.evaluate((id) => ({ val: (window.APP.get().v[id] || {}).val, cnt: document.getElementById('cnt').textContent, deborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                                                   retour: document.querySelector('[data-vers-budget]')?.getAttribute('href') }), premier);
        v('  → un autre navigateur (téléphone) la retrouve : 97, compteur « 1 / … » ; rien ne déborde ; « ‹ Budget du studio » ramène au Studio',
          tel.val === '97' && /^1 \//.test(tel.cnt) && tel.deborde <= 0 && tel.retour === './', tel);
        for (const t of ['plan', 'chambre', 'salon', 'fiche']) { await p2.click(`.tabs [data-t="${t}"]`); await p2.waitForTimeout(150); }
        const vues = await p2.evaluate(() => ['plan', 'chambre', 'salon', 'fiche'].map(t => (document.getElementById('v-' + t)?.innerHTML || '').length));
        v('  → les onglets Plan, Chambre, Salon, Fiche se dessinent', vues.every(x => x > 200), vues);
        //  ── v1.3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────
        await p2.click('.tabs [data-t="releve"]'); await p2.waitForTimeout(150);
        await p2.click('.it[data-i="1"]'); await p2.fill('#val', '201,5'); await p2.locator('#val').dispatchEvent('input');
        const virg = await p2.evaluate(() => ({ val: window.APP.get().v[window.APP.M[1].id]?.val, delta: document.getElementById('delta').textContent }));
        v('C. v1.3 : « 201,5 » (virgule du clavier français) lu 201.5 ; écart « +1,5 cm ✓ »', virg.val === '201.5' && /\+1,5 cm ✓/.test(virg.delta), virg);
        await p2.click('#next'); await p2.click('#eqPlan'); await p2.waitForTimeout(450);
        const eq = await p2.evaluate(() => ({ val: window.APP.get().v[window.APP.M[2].id]?.val, exp: window.APP.M[2].exp, pas: document.getElementById('stepTxt').textContent }));
        v('  → « = plan » : la valeur du plan est notée et la mesure suivante s’ouvre', eq.val === String(eq.exp) && /Mesure 4 sur/.test(eq.pas), eq);
        await p2.click('#filt [data-f="manque"]');
        const nManque = (await p2.$$('.it')).length; await p2.click('#filt [data-f="tout"]');
        v('  → filtre « À prendre » : seules les mesures manquantes ; « Toutes » les remet', nManque === 55 - 3 && (await p2.$$('.it')).length === 55, nManque);
        //  une mesure EFFACÉE sur le téléphone ne revient plus depuis le PC (avant : le PC la renvoyait au serveur)
        await p2.click('.it[data-i="0"]'); await p2.fill('#val', ''); await p2.locator('#val').dispatchEvent('input'); await p2.fill('#note', '');
        for (let i = 0; i < 40; i++) { await p2.waitForTimeout(150); const e = JSON.parse(fs.readFileSync(DATA, 'utf8') || '{}'); if (e.v && !e.v[premier]) break; }
        await p1.reload(); await p1.waitForFunction(() => /serveur/.test(document.getElementById('sync').textContent), null, { timeout: 8000 }); await p1.waitForTimeout(1200);
        const efface = { pc: await p1.evaluate((id) => window.APP.get().v[id] || null, premier), serveur: (JSON.parse(fs.readFileSync(DATA, 'utf8')).v || {})[premier] || null };
        v('  → une mesure effacée sur le téléphone : effacée aussi sur le PC et sur le serveur (plus de résurrection)', !efface.pc && !efface.serveur, efface);
        //  deux appareils tapent en même temps deux mesures différentes : les deux sont gardées (409 → fusion → renvoi)
        await p1.click('.it[data-i="5"]'); await p1.fill('#val', '91'); await p1.locator('#val').dispatchEvent('input');
        await p2.click('.it[data-i="6"]'); await p2.fill('#val', '61'); await p2.locator('#val').dispatchEvent('input');
        const [i5, i6] = await p1.evaluate(() => [window.APP.M[5].id, window.APP.M[6].id]);
        let fin = {};
        for (let i = 0; i < 60; i++) { await p1.waitForTimeout(150); fin = (JSON.parse(fs.readFileSync(DATA, 'utf8') || '{}').v) || {}; if (fin[i5] && fin[i6]) break; }
        v('  → deux appareils en même temps, deux mesures : les deux arrivent sur le serveur (fusion, rien d’écrasé)', fin[i5]?.val === '91' && fin[i6]?.val === '61', fin);
        //  ── v1.4 : « Exporter le relevé » (JSON, depuis le serveur) ──────────────────────────────────────────────────────────
        //  un autre appareil écrit sur le serveur une mesure que ce téléphone n'a jamais vue : l'export doit la contenir
        const srvAv = await (await fetch(API)).json();
        const etatSrv = JSON.parse(JSON.stringify(srvAv.etat)); etatSrv.v = etatSrv.v || {};
        etatSrv.v.ch_mur_tv = { val: '361.5', note: 'laser', maj: '2026-12-06T09:30:00.000Z' };
        const [cSrv] = await poster({ base: srvAv.version, etat: etatSrv });
        await p2.click('#exportBtn');
        await p2.waitForFunction(() => /depuis le serveur|injoignable/.test(document.getElementById('exportInfo').textContent), null, { timeout: 8000 });
        const brut = await p2.textContent('#exportPre');
        let ex = null; try { ex = JSON.parse(brut); } catch { }
        v('D. v1.4 « Exporter le relevé » : un JSON valide, 55 entrées, lu depuis le serveur', cSrv === 200 && !!ex && Array.isArray(ex.mesures) && ex.mesures.length === 55
          && /depuis le serveur/.test(await p2.textContent('#exportInfo')), (brut || '').slice(0, 200));
        const ids = await p2.evaluate(() => window.APP.M.map(m => m.id));
        const CLES = 'id,piece,libelle,valeur,plan,ecart,remarque,maj';
        v('  → format exact : projet « Appt 5 - Gueliz », version 1, unité cm, exporte_le ISO avec heure, resume {total, mesurees, a_verifier} ; rien d’autre',
          !!ex && Object.keys(ex).join() === 'projet,version,unite,exporte_le,resume,mesures' && ex.projet === 'Appt 5 - Gueliz' && ex.version === 1 && ex.unite === 'cm'
          && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(ex.exporte_le) && !isNaN(Date.parse(ex.exporte_le)) && Object.keys(ex.resume).join() === 'total,mesurees,a_verifier'
          && ex.mesures.every(x => Object.keys(x).join() === CLES), ex && { racine: Object.keys(ex), resume: ex.resume, m0: ex.mesures[0] });
        v('  → les 55 dans l’ordre de la liste, identifiants internes tels quels (ch_mur_tv, ch_tete, sal_canape_libre, fen_haut…)',
          !!ex && ex.mesures.map(x => x.id).join() === ids.join() && ['ch_mur_tv', 'ch_tete', 'sal_canape_libre', 'fen_haut'].every(i => ids.includes(i)));
        const murTv = ex && ex.mesures.find(x => x.id === 'ch_mur_tv'), gaine = ex && ex.mesures.find(x => x.id === 'deg_gaine'), fenH = ex && ex.mesures.find(x => x.id === 'fen_haut');
        v('  → la mesure écrite par l’autre appareil : valeur 361.5 (nombre), plan 360, écart 1.5, remarque, date de saisie',
          !!murTv && murTv.valeur === 361.5 && murTv.plan === 360 && murTv.ecart === 1.5 && murTv.remarque === 'laser' && murTv.maj === '2026-12-06T09:30:00.000Z' && murTv.piece === 'Chambre' && murTv.libelle === 'Mur TV de la chambre', murTv);
        const typesOk = !!ex && ex.mesures.every(x => (x.valeur === null || typeof x.valeur === 'number' || x.valeur === 'oui' || x.valeur === 'non')
          && (x.plan === null || typeof x.plan === 'number') && (x.ecart === null || typeof x.ecart === 'number') && typeof x.remarque === 'string' && (x.maj === null || !isNaN(Date.parse(x.maj))));
        v('  → nombres au point décimal, sans unité ni virgule ; vide = null ; oui/non = null tant que pas répondu ; plan null si pas de plan',
          typesOk && !/"(valeur|plan|ecart)": "/.test(brut.replace(/"valeur": "(oui|non)"/g, '')) && gaine && gaine.valeur === null && gaine.plan === null && gaine.ecart === null && fenH && fenH.plan === null);
        const att = await p2.evaluate((v) => { const a = window.APP.alertesPour(v); return a.filter(x => x.lvl === 'b' || x.lvl === 'w').length; }, (JSON.parse(fs.readFileSync(DATA, 'utf8')).v));
        const nMes = ex ? ex.mesures.filter(x => x.valeur !== null).length : -1;
        const tapee = ex && ex.mesures.find(x => x.id === i6);
        v('  → résumé : total 55, mesurées = celles avec une valeur, à vérifier = les alertes affichées ; une mesure tapée ici porte sa date de saisie',
          !!ex && ex.resume.total === 55 && ex.resume.mesurees === nMes && nMes >= 4 && ex.resume.a_verifier === att && !!tapee && tapee.valeur === 61 && !isNaN(Date.parse(tapee.maj)), { resume: ex && ex.resume, nMes, att, tapee });
        const [dl] = await Promise.all([p2.waitForEvent('download'), p2.click('#exportTelecharger')]);
        const fichier = fs.readFileSync(await dl.path(), 'utf8'); let exF = null; try { exF = JSON.parse(fichier); } catch { }
        v('  → « Télécharger » : releve-appt5-AAAAMMJJ-HHMM.json, le même JSON (55 entrées) ; « Copier » répond', /^releve-appt5-\d{8}-\d{4}\.json$/.test(dl.suggestedFilename())
          && !!exF && exF.mesures.length === 55 && fichier === brut && await p2.isVisible('#exportCopier'), dl.suggestedFilename());
        await ctx2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: U.replace(/\/$/, '') });
        await p2.click('#exportCopier'); await p2.waitForTimeout(200);
        const presse = await p2.evaluate(() => navigator.clipboard.readText().catch(() => ''));
        v('  → « Copier » : le même JSON dans le presse-papiers, « ✓ copié »', presse === brut && /copié/.test(await p2.textContent('#exportInfo')), (await p2.textContent('#exportInfo')) + ' / ' + presse.length);
        v('  → l’écran du téléphone a suivi le serveur (Mur TV de la chambre : 361,5)', await p2.evaluate(() => (window.APP.get().v.ch_mur_tv || {}).val) === '361.5');
        v('  → couleurs sans light-dark() (téléphones anciens) ; barre Studio 💰 Budget ⇄ 📐 Atelier ; onglets role="tab"',
          !/light-dark\(/.test(html) && /class="seg"/.test(html) && (await p2.$$('.tabs [role="tab"]')).length === 5);
        v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
    } catch (e) { v('B. page : sans exception', false, String(e && e.stack || e)); }
    finally { await browser.close(); }
} else console.log('  ⏭️  partie navigateur ignorée (playwright-core ou Chromium absent)');
php.kill();
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
