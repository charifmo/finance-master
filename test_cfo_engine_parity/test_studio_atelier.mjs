/**
 * Studio · ATELIER APPT 5 — la page (studio/atelier.html) et son stockage (studio/atelier_api.php), servis par PHP (php -S).
 *   A. le stockage : vide au départ, mesures normalisées, 409 si un autre appareil a écrit entre-temps
 *   B. la page : une mesure tapée part sur le SERVEUR (un autre navigateur la retrouve) ; lien depuis le Budget du studio et retour ;
 *      plus aucun appel au stockage claude.ai ; téléphone sans défilement horizontal ; aucune erreur JS
 *   C. v1.3 : virgule, « = plan », filtre, effacement, deux appareils en même temps
 *   D. v1.4 : « Exporter le relevé » — JSON valide, 55 entrées dans l'ordre, format exact, lu depuis le serveur, téléchargement
 *   E. v1.5 : onglet « Meubles » — 39 dimensions réglables (serveur, ↺, Tout remettre), placement recalculé, export v2 (meubles)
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
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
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
    {   const vk = (await (await fetch(API)).json()).version;
        const [ck] = await poster({ base: vk, etat: { ...e1, k: { mtv_L: '110.3', coif_d: 40.5, '../x': 1, Majus: 2, coif_L: -5, tv_L: 'abc', barre: 2000 } } });
        const ek = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        v('  → meubles modifiés (k) : arrondis au demi-centimètre, identifiants douteux, négatifs, non numériques et > 999,5 écartés', ck === 200 && ek.k.mtv_L === 110.5 && ek.k.coif_d === 40.5
          && Object.keys(ek.k).join() === 'mtv_L,coif_d', ek.k);
        j.version = (await (await fetch(API)).json()).version; }
    [c, k] = await poster({ base: 'perimee', etat: { v: { porte_entree: { val: '1' } } } });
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
        v('  → « = plan » : la valeur du plan est notée ; v2.0 : la fiche RESTE sur la mesure (plus de passage automatique)', eq.val === String(eq.exp) && /Mesure 3 sur/.test(eq.pas), eq);
        //  v2.0 — les zones au-dessus de la liste : une zone ne montre que ses mesures ; « Toutes » les remet
        const z0 = await p2.evaluate(() => ({ zones: [...document.querySelectorAll('#zones [data-zone]')].map(b => b.dataset.zone), grp: [...document.querySelectorAll('.grp')].map(g => g.firstElementChild.textContent), n: document.querySelectorAll('.it').length }));
        await p2.click('#zones [data-zone="Chambre"]'); await p2.waitForTimeout(100);
        const zc = await p2.evaluate(() => ({ grp: [...document.querySelectorAll('.grp')].map(g => g.firstElementChild.textContent), n: document.querySelectorAll('.it').length, ouverte: document.querySelector('.it.ouvert') && window.APP.M[+document.querySelector('.it.ouvert').dataset.i].zone }));
        v('C. v2.0 : les mesures rangées par zone — à l’ouverture, UNE zone (pas 55 lignes) ; « Chambre » : ses 17 mesures, la fiche ouverte sous la première à prendre',
          z0.zones[0] === '' && z0.zones.includes('Chambre') && z0.grp.length === 1 && z0.n < 20 && zc.grp.join() === 'Chambre' && zc.n === 17 && zc.ouverte === 'Chambre', JSON.stringify([z0, zc]));
        const saut = await p2.evaluate(async () => { const att = () => new Promise(r => setTimeout(r, 60)), top = s => Math.round(document.querySelector(s).getBoundingClientRect().top);
            const rows = [...document.querySelectorAll('.it')], cible = rows[rows.length - 2]; cible.scrollIntoView({ block: 'center' }); await att();
            const i = cible.dataset.i, t0 = top(`.it[data-i="${i}"]`); cible.click(); await att(); const t1 = top(`.it[data-i="${i}"]`);
            const c0 = top('#carte'); document.getElementById('next').click(); await att(); const c1 = top('#carte'), cur = window.APP.get().cur;
            return { t0, t1, c0, c1, ok: cur === +i + 1, sous: document.querySelector('.it.ouvert').nextElementSibling === null && document.getElementById('listA').lastElementChild === document.querySelector('.it.ouvert') }; });
        v('  → v2.0 : toucher une mesure ouvre sa fiche dessous sans bouger la page ; « Suivant » : la fiche glisse à la suivante, au même endroit de l’écran',
          Math.abs(saut.t0 - saut.t1) <= 1 && Math.abs(saut.c0 - saut.c1) <= 1 && saut.ok && saut.sous, JSON.stringify(saut));
        await p2.click('#zones [data-zone=""]'); await p2.waitForTimeout(100);
        await p2.click('#filt [data-f="manque"]');
        const nManque = (await p2.$$('.it')).length; await p2.click('#filt [data-f="tout"]');
        v('  → filtre « À prendre » : seules les mesures manquantes ; « Toutes » les remet', nManque === 59 - 3 && (await p2.$$('.it')).length === 59, nManque);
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
        v('D. v1.4 « Exporter le relevé » : un JSON valide, 55 entrées, lu depuis le serveur', cSrv === 200 && !!ex && Array.isArray(ex.mesures) && ex.mesures.length === 59
          && /depuis le serveur/.test(await p2.textContent('#exportInfo')), (brut || '').slice(0, 200));
        const ids = await p2.evaluate(() => window.APP.M.map(m => m.id));
        const CLES = 'id,piece,libelle,valeur,plan,ecart,remarque,maj';
        v('  → format exact : projet « Appt 5 - Gueliz », version 2, unité cm, exporte_le ISO avec heure, resume {total, mesurees, a_verifier} ; rien d’autre',
          !!ex && Object.keys(ex).join() === 'projet,version,unite,exporte_le,resume,mesures,meubles' && ex.projet === 'Appt 5 - Gueliz' && ex.version === 2 && ex.unite === 'cm'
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
          !!ex && ex.resume.total === 59 && ex.resume.mesurees === nMes && nMes >= 4 && ex.resume.a_verifier === att && !!tapee && tapee.valeur === 61 && !isNaN(Date.parse(tapee.maj)), { resume: ex && ex.resume, nMes, att, tapee });
        const [dl] = await Promise.all([p2.waitForEvent('download'), p2.click('#exportTelecharger')]);
        const fichier = fs.readFileSync(await dl.path(), 'utf8'); let exF = null; try { exF = JSON.parse(fichier); } catch { }
        v('  → « Télécharger » : releve-appt5-AAAAMMJJ-HHMM.json, le même JSON (55 entrées) ; « Copier » répond', /^releve-appt5-\d{8}-\d{4}\.json$/.test(dl.suggestedFilename())
          && !!exF && exF.mesures.length === 59 && fichier === brut && await p2.isVisible('#exportCopier'), dl.suggestedFilename());
        await ctx2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: U.replace(/\/$/, '') });
        await p2.click('#exportCopier'); await p2.waitForTimeout(200);
        const presse = await p2.evaluate(() => navigator.clipboard.readText().catch(() => ''));
        v('  → « Copier » : le même JSON dans le presse-papiers, « ✓ copié »', presse === brut && /copié/.test(await p2.textContent('#exportInfo')), (await p2.textContent('#exportInfo')) + ' / ' + presse.length);
        v('  → l’écran du téléphone a suivi le serveur (Mur TV de la chambre : 361,5)', await p2.evaluate(() => (window.APP.get().v.ch_mur_tv || {}).val) === '361.5');
        //  ── v1.5 : l'onglet « Meubles » (dimensions réglables, sur le serveur, export v2) ───────────────────────────────────────
        p2.on('dialog', d => d.accept());
        const IDS_MEUBLES = 'coif_L,coif_P,coif_H,coif_top,coif_d,mtv_L,mtv_P,mtv_H,mtv_bas,tv_dep,tv_L,tv_H,tv_bas,lit_L,lit_lg,lit_H,socle,mat_L,mat_lg,mat_H,tete_H,tete_ep,'
            + 'chev_D,chev_H,chev_gap,m_marge,m_cote,m_gap,m_bas,barre,susp_bas,susp_mur,can_L,can_P,mer_P,mer_L,can_gap,table_D,table_encombrement';
        const DEFAUTS = { coif_L: 70, coif_P: 35, coif_H: 18, coif_top: 75, coif_d: 10, mtv_L: 130, mtv_P: 30, mtv_H: 18, mtv_bas: 73, tv_dep: 11, tv_L: 97, tv_H: 56, tv_bas: 113,
            lit_L: 172, lit_lg: 210, lit_H: 28, socle: 5, mat_L: 160, mat_lg: 200, mat_H: 22, tete_H: 125, tete_ep: 8, chev_D: 45, chev_H: 52, chev_gap: 3, m_marge: 10, m_cote: 33,
            m_gap: 12, m_bas: 20, barre: 244, susp_bas: 200, susp_mur: 105, can_L: 256, can_P: 100, mer_P: 165, mer_L: 98, can_gap: 14, table_D: 90, table_encombrement: 140 };
        const CLES_M = 'id,groupe,libelle,valeur,defaut,modifie';
        v('E. v1.5 export v2 : version 2, « meubles » après « mesures » : les 39 entrées (ids exacts, dans l’ordre), valeurs = défauts, non modifiées',
          !!ex && ex.version === 2 && Array.isArray(ex.meubles) && ex.meubles.map(m => m.id).join() === IDS_MEUBLES
          && ex.meubles.every(m => Object.keys(m).join() === CLES_M && typeof m.valeur === 'number' && m.valeur === DEFAUTS[m.id] && m.defaut === DEFAUTS[m.id] && m.modifie === false)
          && ex.meubles.find(m => m.id === 'coif_L').groupe === 'Coiffeuse' && ex.meubles.find(m => m.id === 'coif_L').libelle === 'Longueur', ex && ex.meubles && ex.meubles.slice(0, 2));
        await p2.click('.tabs [data-t="meubles"]'); await p2.waitForTimeout(250);
        const champs = await p2.$$eval('#meublesForm [data-mi]', l => l.map(i => i.dataset.mi + '=' + i.value));
        v('  → onglet « 2. Meubles » (après « 1. Relevé ») : un champ par valeur, rangé par groupe, valeur par défaut', champs.length === 39 && champs.join().includes('mtv_L=130')
          && champs.join().includes('barre=244') && (await p2.textContent('.tabs [role="tab"]:nth-child(2)')).trim() === '2. Meubles'
          && (await p2.$$eval('#meublesForm .mg h3', l => l.map(h => h.textContent))).join('|') === 'Coiffeuse|Meuble TV|TV|Lit (sommier coffre)|Matelas|Tête de lit|Chevets|Moulures|Suspension|Canapé|Table', champs.slice(0, 6));
        //  modifier mtv_L : la coiffeuse, collée à gauche du meuble TV, bouge d'autant
        const avant = await p2.evaluate(() => { const c = window.APP.calc(); return { coif: c.coif, mtv: c.mtv, tv: c.tv, axe: c.axe }; });
        await p2.fill('#mi_mtv_L', '110'); await p2.locator('#mi_mtv_L').dispatchEvent('input'); await p2.waitForTimeout(250);
        const apres = await p2.evaluate(() => { const c = window.APP.calc(); return { coif: c.coif, mtv: c.mtv, tv: c.tv, pos: document.querySelector('[data-pos-coif]')?.textContent,
            mod: document.querySelector('.mf[data-m="mtv_L"]').classList.contains('mod'), def: document.getElementById('md_mtv_L').textContent }; });
        v('  → mtv_L 130 → 110 : la coiffeuse se déplace de 20 cm (collée au meuble TV), la TV reste centrée sur le lit, le meuble finit 11 cm après la TV',
          Math.abs(apres.coif[0] - avant.coif[0] - 20) < 1e-9 && Math.abs(apres.coif[1] - avant.coif[1] - 20) < 1e-9 && apres.tv.join() === avant.tv.join()
          && Math.abs((avant.tv[0] + avant.tv[1]) / 2 - avant.axe) < 1e-9 && Math.abs(apres.mtv[1] - apres.tv[1] - 11) < 1e-9 && apres.coif[1] === apres.mtv[0], { avant, apres });
        v('  → valeur modifiée signalée : pastille, « par défaut 130 cm » en petit ; l’onglet affiche la nouvelle position', apres.mod && /par défaut 130 cm/.test(apres.def)
          && apres.pos === String(Math.round(apres.coif[0] * 10) / 10).replace('.', ',') + ' → ' + String(Math.round(apres.coif[1] * 10) / 10).replace('.', ','), apres);
        await p2.click('.tabs [data-t="fiche"]'); await p2.waitForTimeout(250);
        const fiche = (await p2.textContent('#v-fiche')).replace(/\s+/g, ' ');
        v('  → Fiche fabrication recalculée : meuble TV « L 110 », coiffeuse à sa nouvelle place', /L 110 × P 30 × H 18/.test(fiche) && fiche.includes('de ' + String(apres.coif[0]).replace('.', ',') + ' à '), fiche.slice(0, 300));
        let kSrv = {};
        for (let i = 0; i < 40; i++) { await p2.waitForTimeout(150); kSrv = (JSON.parse(fs.readFileSync(DATA, 'utf8') || '{}').k) || {}; if (kSrv.mtv_L === 110) break; }
        await p1.reload(); await p1.waitForFunction(() => /serveur/.test(document.getElementById('sync').textContent), null, { timeout: 8000 }); await p1.waitForTimeout(300);
        v('  → enregistré sur le serveur (k.mtv_L = 110, rien d’autre) ; l’autre navigateur la retrouve', kSrv.mtv_L === 110 && Object.keys(kSrv).join() === 'mtv_L'
          && await p1.evaluate(() => window.APP.meuble('mtv_L')) === 110, kSrv);
        //  trop près de la baie : l'ensemble est décalé, et une alerte le dit
        await p2.click('.tabs [data-t="meubles"]'); await p2.waitForTimeout(150);
        await p2.fill('#mi_coif_d', '40,5'); await p2.locator('#mi_coif_d').dispatchEvent('input'); await p2.waitForTimeout(300);
        const dec = await p2.evaluate(() => { const c = window.APP.calc(); return { coif0: c.coif[0], decal: c.decal, tvMilieu: (c.tv[0] + c.tv[1]) / 2, axe: c.axe, alerte: /décalés de/.test(document.getElementById('mbPlacement').textContent) }; });
        v('  → coif_d 40,5 : la coiffeuse arrivait trop près de la baie → tout l’ensemble glisse (coiffeuse à 40,5), alerte « décalés de … »',
          dec.coif0 === 40.5 && dec.decal > 0 && Math.abs(dec.tvMilieu - dec.axe - dec.decal) < 1e-9 && dec.alerte, dec);
        //  export : les valeurs modifiées
        await p2.click('.tabs [data-t="releve"]'); await p2.click('#exportBtn');
        await p2.waitForFunction(() => /depuis le serveur|injoignable/.test(document.getElementById('exportInfo').textContent) && /"version": 2/.test(document.getElementById('exportPre').textContent), null, { timeout: 8000 });
        await p2.waitForTimeout(100);
        const ex2 = JSON.parse(await p2.textContent('#exportPre'));
        const mt = ex2.meubles.find(m => m.id === 'mtv_L'), cd = ex2.meubles.find(m => m.id === 'coif_d');
        v('  → l’export (lu sur le serveur) : 55 mesures + 39 meubles ; mtv_L 110 (défaut 130, modifié), coif_d 40.5 (point décimal)', ex2.mesures.length === 59 && ex2.meubles.length === 39
          && mt.valeur === 110 && mt.defaut === 130 && mt.modifie === true && cd.valeur === 40.5 && cd.modifie === true && ex2.meubles.filter(m => m.modifie).length === 2, { mt, cd });
        //  ↺ par champ, puis « Tout remettre »
        await p2.click('.tabs [data-t="meubles"]'); await p2.click('[data-mr="coif_d"]'); await p2.waitForTimeout(150);
        const unRemis = await p2.evaluate(() => ({ cd: window.APP.meuble('coif_d'), mt: window.APP.meuble('mtv_L'), val: document.getElementById('mi_coif_d').value }));
        await p2.click('#mbTout'); await p2.waitForTimeout(150);
        const tous = await p2.evaluate(() => ({ k: Object.keys(window.APP.get().k).length, mt: document.getElementById('mi_mtv_L').value, mods: document.querySelectorAll('.mf.mod').length, btn: document.getElementById('mbTout').disabled }));
        let kFin = { x: 1 };
        for (let i = 0; i < 40; i++) { await p2.waitForTimeout(150); kFin = (JSON.parse(fs.readFileSync(DATA, 'utf8') || '{}').k) || {}; if (!Object.keys(kFin).length) break; }
        v('  → ↺ remet coif_d à 10 (mtv_L reste 110) ; « Tout remettre » remet tout aux défauts, sur le serveur aussi', unRemis.cd === 10 && unRemis.mt === 110 && unRemis.val === '10'
          && tous.k === 0 && tous.mt === '130' && tous.mods === 0 && tous.btn && Object.keys(kFin).length === 0, { unRemis, tous, kFin });
        v('  → couleurs sans light-dark() (téléphones anciens) ; barre Studio 💰 Budget ⇄ 📐 Atelier ; onglets role="tab"',
          !/light-dark\(/.test(html) && /class="seg"/.test(html) && (await p2.$$('.tabs [role="tab"]')).length === 6);
        v('  → aucune erreur JavaScript', erreurs.length === 0, erreurs[0] || '');
    } catch (e) { v('B. page : sans exception', false, String(e && e.stack || e)); }
    finally { await browser.close(); }
} else console.log('  ⏭️  partie navigateur ignorée (playwright-core ou Chromium absent)');
php.kill();
console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko === 0 ? 0 : 1);
