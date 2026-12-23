/**
 * Mes applis · BUDGET DU STUDIO — l'appli (studio/index.html) et son stockage (studio/studio_api.php), servis par PHP (php -S).
 *   A. le stockage : vide au départ, état normalisé (rien d'aberrant écrit), 409 si un autre appareil a écrit entre-temps, copies
 *   B. la page : choix → total ; gardé sur le SERVEUR (un autre navigateur le retrouve) ; acheté ; article ajouté rangé dans sa pièce ;
 *      plafond ; pistes d'économie ; reste à choisir ; conflit ; export ; téléphone sans défilement horizontal ; aucune erreur JS
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
let ko = 0;
const v = (t, ok, d = '') => { if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(64)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400)}`); };
console.log('\n  🛋️  MES APPLIS — BUDGET DU STUDIO\n  ' + '─'.repeat(80));

const apps = JSON.parse(fs.readFileSync(path.join(RACINE, 'apps.json'), 'utf8'));
const st = apps.applis.find(a => a.id === 'studio');
v('0. apps.json : la tuile « Studio » 🛋️ → studio/ ; les données jamais commitées (.gitignore)', !!st && st.url === 'studio/' && !st.bientot
  && /studio\/studio_data\.json/.test(fs.readFileSync(path.join(RACINE, '.gitignore'), 'utf8')) && /pending\/studio_data\.json/.test(fs.readFileSync(path.join(RACINE, '.gitignore'), 'utf8')));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
const DATA = path.join(tmp, 'studio_data.json');
const { createServer: srvPort } = await import('node:net');   // v37.228 : un port LIBRE donné par le système (tiré au hasard, il était parfois déjà pris)
const port = await new Promise(r => { const s = srvPort(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', RACINE], { env: { ...process.env, STUDIO_DATA_FILE: DATA }, stdio: 'ignore' });
const U = `http://127.0.0.1:${port}/`;
const API = U + 'studio/studio_api.php';
for (let i = 0; i < 50; i++) { try { await fetch(U + 'apps.json'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
const poster = async (corps) => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); return [r.status, await r.json().catch(() => null)]; };

try {
    //  ── A. le stockage ─────────────────────────────────────────────────────────────────────────────────────────────────────────
    let r = await fetch(API), j = await r.json();
    v('A. au départ : 200, état vide, une version', r.status === 200 && j.ok && Object.keys(j.etat).length === 0 && typeof j.version === 'string', j);
    const v0 = j.version;
    let [c, k] = await poster({ base: v0, etat: { plafond: 'abc', cur: 3, ch: { '0': { k: 'mid' }, '1': { k: 'own', v: '4 200' }, '2': { k: 'pirate' }, '../x': { k: 'lo' }, '3': { k: 'own', v: -5 } },
        of: { '4': { p: 2300, s: 'Souk <b>' + 'x'.repeat(200) } }, paye: { '0': { v: 9800, s: 'Kitea', d: '2026-12-04', a: 99999, l: '2027-01-15', ok: 'oui' }, '5': { v: 'cher' }, '6': { v: 7000, a: 2000, l: '15/01', ok: true }, '7': { l: '2027-02-01', ok: true, a: 50 }, '8': { l: 'demain' } },
        perso: [{ id: 'p1', room: 'Salon', name: 'Lampadaire', lo: 900, hi: 600 }, { id: 'zz', room: 'Salon', name: 'Pirate', lo: 1, hi: 2 }, { id: 'p2', name: '', lo: 1, hi: 2 }], intrus: 'non' } });
    const e1 = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    v('  → écriture : 200 ; plafond illisible → 80 000 ; choix inconnus, identifiants douteux et montants négatifs écartés ; « 4 200 » lu 4200',
      c === 200 && k.ok && e1.plafond === 80000 && e1.ch['0'].k === 'mid' && e1.ch['1'].v === 4200 && !e1.ch['2'] && !e1.ch['../x'] && !e1.ch['3'] && !('intrus' in e1), e1);
    v('  → offre : texte borné à 80 caractères ; engagé illisible écarté ; v1.6 acompte borné à l\'engagé, date de livraison vérifiée, livré = vrai seulement ; v2.2 date seule gardée (sans montant) ; article ajouté : bornes remises dans l\'ordre, sans nom ou mal nommé écarté',
      e1.of['4'].s.length === 80 && e1.paye['0'].v === 9800 && !e1.paye['5'] && e1.paye['0'].a === 9800 && e1.paye['0'].l === '2027-01-15' && !('ok' in e1.paye['0'])
      && e1.paye['6'].a === 2000 && !('l' in e1.paye['6']) && e1.paye['6'].ok === true && JSON.stringify(e1.paye['7']) === '{"l":"2027-02-01","ok":true}' && !e1.paye['8'] && e1.perso.length === 1 && e1.perso[0].lo === 600 && e1.perso[0].hi === 900, [e1.of, e1.paye, e1.perso]);
    [c, k] = await poster({ base: v0, etat: { ch: { '0': { k: 'hi' } } } });
    v('  → un autre appareil avait écrit (version périmée) : 409, l\'état du serveur renvoyé, RIEN d\'écrasé', c === 409 && k.conflit && k.etat.ch['0'].k === 'mid' && JSON.parse(fs.readFileSync(DATA, 'utf8')).ch['0'].k === 'mid', k);
    const vCour = k.version;
    [c, k] = await poster({ base: vCour, etat: { ...e1, plafond: 75000 } });
    v('  → avec la bonne version : écrit (plafond 75 000) ; l\'ancien gardé en copie (studio_backups/)', c === 200 && JSON.parse(fs.readFileSync(DATA, 'utf8')).plafond === 75000
      && fs.readdirSync(path.join(tmp, 'studio_backups')).length >= 1, k);
    [c, k] = await poster({ nimporte: 1 });
    v('  → un corps sans « etat » : 400', c === 400, k);
    fs.writeFileSync(DATA, '');
} catch (e) { v('A. stockage : sans exception', false, String(e && e.stack || e)); }

//  ── B. la page ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const require = createRequire(import.meta.url);
const pw = (() => { try { return require('playwright-core'); } catch { return null; } })();
const chromium = process.env.CHROMIUM || '/opt/pw-browsers/chromium';
if (!pw || !fs.existsSync(chromium)) console.log('  ⏭️  partie navigateur ignorée (playwright-core ou Chromium absent)');
else {
    const browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox'] });
    const erreurs = [];
    const ouvrir = async (opts = {}) => {
        const { toutes, url, ...o2 } = opts; const ctx = await browser.newContext({ acceptDownloads: true, ...o2 });
        //  v2.0 : la liste s'ouvre sur la pièce de l'article en cours ; ces contrôles partent de « Toutes » (sauf toutes: false)
        if (opts.toutes !== false) await ctx.addInitScript(() => { try { if (localStorage.getItem('studio-piece') === null) localStorage.setItem('studio-piece', ''); } catch (e) {} });
        const page = await ctx.newPage();
        page.on('pageerror', e => erreurs.push(String(e)));
        await page.route(/^https:\/\//, rt => rt.fulfill({ body: '', contentType: 'text/css' }));
        await page.goto(U + (url || 'studio/'));
        await page.waitForFunction(() => /à jour|enregistré/.test(document.getElementById('sync').textContent), null, { timeout: 8000 });
        return { ctx, page };
    };
    const txt = async (page, s) => ((await page.textContent(s)) || '').replace(/[\s  ]+/g, ' ').trim();
    //  v2.0 : toucher une ligne ouvre sa fiche dessous ; la toucher encore la replie — on n'ouvre que si elle n'est pas déjà ouverte
    const ouvrirIt = async (page, id) => { if (!(await page.$(`.it.ouvert[data-id="${id}"]`))) await page.click(`.it[data-id="${id}"]`); };
    const attendreEnregistre = (page) => page.waitForFunction(() => /✓ enregistré/.test(document.getElementById('sync').textContent), null, { timeout: 8000 });
    try {
        const { ctx, page } = await ouvrir();
        v('B. la page s\'ouvre : 38 articles, « 0 MAD », un bouton 🧩 Mes applis (lanceur)', /0 article/.test(await txt(page, '#sub')) && (await page.$$('.it')).length === 38
          && /^0 MAD/.test(await txt(page, '#tot')) && !!(await page.$('[data-lanceur]')) && await page.evaluate(() => !!window.Lanceur));
        await page.click('.opt[data-k="mid"]');
        await page.waitForTimeout(400);
        v('  → canapé « Moyen » : total 10 000 MAD ; v2.0 : la fiche RESTE sur le canapé (plus de passage automatique)', /^10 000 MAD/.test(await txt(page, '#tot')) && (await page.evaluate(() => window.__studio.st.cur)) === 0 && await page.isVisible('.it.ouvert[data-id="0"] + #carte, #listA .it.ouvert[data-id="0"]'), await txt(page, '#tot'));
        await attendreEnregistre(page);
        v('  → « ✓ enregistré » : écrit sur le serveur', JSON.parse(fs.readFileSync(DATA, 'utf8')).ch['0'].k === 'mid');
        const { ctx: ctx2, page: p2 } = await ouvrir();
        v('  → un AUTRE navigateur (PC / téléphone) retrouve le même choix : 10 000 MAD', /^10 000 MAD/.test(await txt(p2, '#tot')), await txt(p2, '#tot'));
        await ctx2.close();
        //  acheté
        await ouvrirIt(page, '0');
        await page.fill('#pyV', '9500'); await page.fill('#pyS', 'Kitea'); await page.click('#pyBtn');
        await page.waitForTimeout(200);
        const rien = await page.evaluate(() => window.__studio.totals());
        v('  → v2.2 : « Déjà payé » laissé vide = RIEN payé (avant : tout payé)', rien.eng === 9500 && rien.ver === 0 && /payé 0 MAD · reste à payer 9 500 MAD/.test(await txt(page, '#payeOk')), [rien, await txt(page, '#payeOk')]);
        await page.click('#pySolde'); await page.waitForTimeout(200);
        v('  → engagé 9 500 chez Kitea : il remplace l\'estimation (total 9 500), « ✓ Engagé » sur la carte et dans la liste, tout versé',
          /^9 500 MAD/.test(await txt(page, '#tot')) && /✓ Engagé 9 500 MAD chez Kitea/.test(await txt(page, '#payeOk')) && /tout est payé/.test(await txt(page, '#payeOk'))
          && /Engagé 9 500 MAD · Kitea/.test(await txt(page, '.it[data-id="0"]')) && /tout l'engagé est payé/.test(await txt(page, '#kpis')), await txt(page, '#kpis'));
        //  v1.6 — engagé / reste à engager, acompte, livraison
        await ouvrirIt(page, '5'); await page.click('.opt[data-k="lo"]'); await page.waitForTimeout(400);   // TV 55 : 5 000 prévu (pas engagé)
        await ouvrirIt(page, '1');
        await page.fill('#pyV', '4000'); await page.fill('#pyA', '1500'); await page.fill('#pyS', 'Marbrier'); await page.fill('#pyL', '2020-01-10'); await page.click('#pyBtn');
        await page.waitForTimeout(200);
        const t16 = await page.evaluate(() => window.__studio.totals());
        v('  → v1.6 : table engagée 4 000 (acompte 1 500) : engagé 13 500, reste à engager 5 000 (la TV), déjà payé 11 000, reste à payer 7 500 (2 500 sur l\'engagé + 5 000 à engager), en gros dans le bandeau',
          t16.eng === 13500 && t16.rest === 5000 && t16.ver === 11000 && t16.t === 18500
          && /Engagé\s*13 500 MAD\s*reste à engager 5 000 MAD/.test(await txt(page, '#kpis')) && /Déjà payé\s*11 000 MAD/.test(await txt(page, '#kpis'))
          && /Reste à payer\s*7 500 MAD\s*engagé 2 500 MAD \+ à engager 5 000 MAD/.test(await txt(page, '#kpis')), [t16, await txt(page, '#kpis')]);
        v('  → v1.6 : livraison du 10/01/2020 en retard : sur la carte, dans la liste, dans le bandeau (rouge) et dans « Livraisons à venir »',
          /payé 1 500 MAD · reste à payer 2 500 MAD/.test(await txt(page, '#payeOk')) && /payé 1 500 MAD · reste 2 500 MAD/.test(await txt(page, '.it[data-id="1"]')) && /en retard/.test(await txt(page, '#payeOk')) && /en retard · prévue le 10\/01\/2020/.test(await txt(page, '.it[data-id="1"]'))
          && await page.isVisible('#livInfo') && /1 livraison à venir · 1 en retard/.test(await txt(page, '#livInfo')) && await page.evaluate(() => document.getElementById('livInfo').classList.contains('retard'))
          && /Livraisons à venir/.test(await txt(page, '#suivi')) && /Table ronde/.test(await txt(page, '#suivi .liv')) && /Reste à payer \(dont 2 500 MAD sur l'engagé\)\s*7 500 MAD/.test(await txt(page, '#suivi')), await txt(page, '#suivi'));
        await page.click('#livInfo'); await page.waitForTimeout(100);
        const nLiv = (await page.$$('.it')).length;
        await page.click('#suivi [data-livre="1"]'); await page.waitForTimeout(200);
        const nLiv2 = (await page.$$('.it')).length; await page.click('#filt [data-f="tous"]');
        v('  → v1.6 : le bandeau ouvre « À livrer » (2 lignes : table + canapé) ; « ✓ Livré » coche la table (sortie de la liste), le rappel disparaît',
          nLiv === 2 && nLiv2 === 1 && await page.evaluate(() => window.__studio.st.paye['1'].ok === true) && !(await page.isVisible('#livInfo')) && /✓ livré/.test(await txt(page, '.it[data-id="1"]')), nLiv);
        await ouvrirIt(page, '1'); await page.click('#pySolde'); await page.waitForTimeout(200);
        v('  → v1.6 : « Tout est payé » solde la table : reste 0 sur l\'engagé, « ✓ Livré » affiché sur la fiche', (await page.evaluate(() => window.__studio.totals().ver)) === 13500
          && /tout est payé · ✓ livré/.test(await txt(page, '#payeOk')) && (await txt(page, '#pyLivre')) === '✓ Livré', await txt(page, '#payeOk'));
        page.once('dialog', d => d.accept()); await page.click('#pyBtn'); await page.waitForTimeout(200);   // « Annuler l'engagement »
        await ouvrirIt(page, '5'); await page.click('#skip'); await page.waitForTimeout(200);
        await ouvrirIt(page, '1'); await page.click('#skip'); await page.waitForTimeout(400);
        v('  → v1.6 : engagement annulé, retour à l\'état d\'avant (total 9 500)', (await page.evaluate(() => window.__studio.totals().t)) === 9500 && !(await page.evaluate(() => window.__studio.st.paye['1'])));
        await ouvrirIt(page, '5'); await page.click('#skip'); await ouvrirIt(page, '1'); await page.click('#skip'); await page.waitForTimeout(400);
        v('  → reste à choisir : 37 articles, total final entre … et …', /Reste à choisir : 37 articles → total final entre \d[\d ]* MAD et \d[\d ]* MAD/.test(await txt(page, '#reste')), await txt(page, '#reste'));
        //  article ajouté
        await page.selectOption('#adR', 'Salon'); await page.fill('#adN', 'Lampadaire arc'); await page.fill('#adLo', '900'); await page.fill('#adHi', '1500'); await page.click('#addForm button');
        await page.waitForTimeout(200);
        const ordre = await page.$$eval('.grp, .it', els => els.map(e => e.classList.contains('grp') ? '#' + e.firstElementChild.textContent : e.querySelector('.n').textContent));
        const iL = ordre.findIndex(x => x.startsWith('Lampadaire arc')), seulSalon = ordre.filter(x => x[0] === '#').join() === '#Salon';
        const ouvertLamp = await page.evaluate(() => { const r = document.querySelector('.it.ouvert'); return !!r && r.querySelector('.n').textContent.startsWith('Lampadaire arc') && r.nextElementSibling === null && document.getElementById('listA').lastElementChild === r; });
        await page.click('#rooms [data-piece=""]'); await page.waitForTimeout(100);
        const ordre2 = await page.$$eval('.grp, .it', els => els.map(e => e.classList.contains('grp') ? '#' + e.firstElementChild.textContent : e.querySelector('.n').textContent));
        v('  → « Lampadaire arc » ajouté : la liste passe au Salon, sa fiche ouverte juste sous sa ligne, avec « Supprimer » ; dans « Toutes », rangé avant la Cuisine',
          iL > 0 && seulSalon && ouvertLamp && /Lampadaire arc/.test(await txt(page, '#q')) && await page.isVisible('#del') && ordre2.findIndex(x => x.startsWith('Lampadaire arc')) < ordre2.indexOf('#Cuisine'), ordre.slice(0, 14));
        await page.click('.opt[data-k="hi"]'); await page.waitForTimeout(400);
        //  plafond et pistes d'économie
        await ouvrirIt(page, '5'); await page.click('.opt[data-k="hi"]'); await page.waitForTimeout(400);    // TV 55 : 7 000
        await ouvrirIt(page, '17'); await page.click('.opt[data-k="hi"]'); await page.waitForTimeout(400);   // matelas : à ne pas sacrifier
        await page.fill('#capIn', '15000'); await page.dispatchEvent('#capIn', 'change'); await page.waitForTimeout(200);
        const eco = await txt(page, '#eco');
        v('  → plafond 15 000 : dépassé, « Pour rentrer dans le budget » propose TV et lampadaire (jamais le matelas « à ne pas sacrifier » ni le canapé acheté)',
          /au-dessus/.test(await txt(page, '#verd')) && /Pour rentrer dans le budget/.test(eco) && /TV 55/.test(eco) && /Lampadaire arc/.test(eco) && !/Matelas/.test(eco) && !/Canapé/.test(eco), eco);
        const avant = await page.evaluate(() => window.__studio.totals().t);
        await page.click('#eco [data-bas="5"]'); await page.waitForTimeout(200);
        v('  → « −2 000 MAD » sur la TV : passée en bas, le total baisse de 2 000', (await page.evaluate(() => window.__studio.totals().t)) === avant - 2000);
        await attendreEnregistre(page);
        //  v2.4 — « le bouton supprimer a disparu » : tout article se supprime ; un article de départ se remet d'un appui
        {
            const n0 = await page.$$eval('.it', l => l.length);
            await ouvrirIt(page, '20'); const vuDel = await page.isVisible('#del');
            page.once('dialog', d => d.accept()); await page.click('#del'); await page.waitForTimeout(300); await attendreEnregistre(page);
            const s1 = { n: await page.$$eval('.it', l => l.length), ligne: !!(await page.$('.it[data-id="20"]')), bloc: await txt(page, '#supB'), mod: (JSON.parse(fs.readFileSync(DATA, 'utf8')).mod || {})['20'] };
            v('  → v2.4 : « Supprimer » sur un article de départ : il quitte la liste, le serveur garde mod.x, « 1 article supprimé · les remettre » sous la liste',
              vuDel && s1.n === n0 - 1 && !s1.ligne && /1 article supprimé/.test(s1.bloc) && s1.mod && s1.mod.x === true, JSON.stringify([vuDel, n0, s1]));
            await page.click('#supB summary'); await page.click('#supB [data-remettre="20"]'); await page.waitForTimeout(300); await attendreEnregistre(page);
            const s2 = { n: await page.$$eval('.it', l => l.length), bloc: await txt(page, '#supB'), mod: (JSON.parse(fs.readFileSync(DATA, 'utf8')).mod || {})['20'] };
            v('  → v2.4 : « ↺ Remettre » le rend à la liste ; plus rien dans mod', s2.n === n0 && !s2.bloc.trim() && !s2.mod, JSON.stringify(s2));
        }
        //  conflit : un autre appareil écrit entre-temps
        const srv = await (await fetch(API)).json();
        await poster({ base: srv.version, etat: { ...srv.etat, plafond: 99000 } });
        await ouvrirIt(page, '12'); await page.click('.opt[data-k="lo"]');
        await page.waitForFunction(() => /autre appareil/.test(document.getElementById('sync').textContent), null, { timeout: 8000 });
        v('  → un autre appareil a écrit entre-temps : la page le dit et recharge (plafond 99 000), rien n\'est écrasé', /autre appareil/.test(await txt(page, '#sync')) && (await page.inputValue('#capIn')) === '99000'
          && JSON.parse(fs.readFileSync(DATA, 'utf8')).plafond === 99000, await txt(page, '#sync'));
        //  v1.3 — fusion : le choix fait ici pendant le conflit n'est plus perdu, il est renvoyé avec le plafond de l'autre appareil
        await attendreEnregistre(page);
        const fus = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        v('  → v1.3 : fusionné — le serveur garde le plafond de l\'autre appareil (99 000) ET le choix fait ici (bouilloire « bas »)', fus.plafond === 99000 && fus.ch['12'] && fus.ch['12'].k === 'lo', { plafond: fus.plafond, ch12: fus.ch['12'] });
        const f3 = await page.evaluate(() => { const { fusion3, propre } = window.__studio;
            const b = propre({ ch: { 1: { k: 'lo' }, 2: { k: 'hi' } }, perso: [{ id: 'p1', room: 'Salon', name: 'A', lo: 1, hi: 2 }] });
            const l = propre({ ch: { 2: { k: 'mid' }, 3: { k: 'off' } }, perso: [], plafond: 70000 });
            const r = propre({ ch: { 1: { k: 'lo' }, 2: { k: 'hi' }, 4: { k: 'hi' } }, perso: [{ id: 'p1', room: 'Salon', name: 'A', lo: 1, hi: 2 }, { id: 'p2', room: 'Salon', name: 'B', lo: 1, hi: 2 }] });
            const o = fusion3(b, l, r); return { ch: o.ch, perso: o.perso.map(p => p.id), plafond: o.plafond }; });
        v('  → fusion à trois : effacé ici reste effacé, modifié ici gagne, ajouté ailleurs gardé (choix, articles à soi, plafond)',
          !f3.ch['1'] && f3.ch['2'].k === 'mid' && f3.ch['3'].k === 'off' && f3.ch['4'].k === 'hi' && f3.perso.join() === 'p2' && f3.plafond === 70000, f3);
        //  export
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
        const csv = fs.readFileSync(await dl.path(), 'utf8');
        v('  → « Exporter (Excel) » : un CSV (séparateur ;) avec les articles, l\'engagé, le versé, la livraison et le total', /^﻿"Pièce";"Article"/.test(csv) && /"Canapé d'angle";"Moyen";"10000";"9500";"9500";"0";"Kitea";"";"non"/.test(csv) && /"Total prévu"/.test(csv) && /"Reste à engager"/.test(csv), csv.slice(0, 300));
        //  v1.3 — corriger un achat sans l'annuler ; le filtre « Achetés » du récapitulatif
        await ouvrirIt(page, '0'); await page.fill('#pyV', '9300');
        const libelle = await txt(page, '#pyBtn'); await page.click('#pyBtn'); await page.waitForTimeout(200);
        v('  → montant changé → « Corriger l\'engagement » : 9 300 MAD noté, toujours engagé', /Corriger/.test(libelle) && /✓ Engagé 9 300 MAD chez Kitea/.test(await txt(page, '#payeOk')), libelle);
        await page.click('#filt [data-f="engages"]');
        const nAch = (await page.$$('.it')).length; await page.click('#filt [data-f="tous"]');
        v('  → filtre du récapitulatif « Engagés 1 » : une seule ligne ; « Tous » les remet', nAch === 1 && (await page.$$('.it')).length === 39, nAch);
        //  v2.3 — chaque filtre : son total en DH, et une phrase qui l'explique ; « À payer » existe
        await page.click('#filt [data-f="engages"]');
        const fi = { info: await txt(page, '#filtInfo'), puces: await page.$$eval('#filt [data-f]', l => l.map(b => b.dataset.f + ':' + b.textContent.replace(/\s+/g, ' ').trim())) };
        await page.click('#filt [data-f="tous"]');
        v('  → v2.3 : « Achetés (engagés) » dit ce qu\'il veut dire et son total (9 300 MAD) ; un filtre « À payer »',
          /prix est fixé/.test(fi.info) && /Total : 9 300 MAD/.test(fi.info) && fi.puces.some(p => /^apayer:À payer/.test(p)) && fi.puces.some(p => /^engages:Achetés \(engagés\) 1 ?9 300 MAD/.test(p)), JSON.stringify(fi));
        //  ── v1.7 — les totaux pour Finance (studio_api.php?resume=1)
        await page.waitForTimeout(900); await attendreEnregistre(page);
        const rs = (await (await fetch(API + '?resume=1')).json()).resume, rsPage = await page.evaluate(() => window.__studio.resume());
        v('  → v1.7 : ?resume=1 donne les totaux de la page (engagé 9 300, déjà payé, reste à payer, plafond) pour Finance',
          !!rs && rs.eng === 9300 && rs.eng === rsPage.eng && rs.paye === rsPage.paye && rs.reste === rsPage.reste && rs.plafond === 99000 && /^\d{4}-/.test(rs.maj), [rs, rsPage]);
        //  ── v1.7 — fichier pour Claude, puis mise à jour importée
        const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#claudeExp')]);
        const fc = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
        const a0 = fc.articles.find(a => a.id === '0');
        v('  → v1.7 : « Fichier pour Claude » : appli/type/aide, 39 articles avec id, pièce, nom, prix, choix et engagement',
          fc.appli === 'budget-studio' && fc.type === 'mise-a-jour' && /Garde les « id »/.test(fc.aide) && fc.articles.length === 39 && a0.nom === "Canapé d'angle"
          && a0.engage.montant === 9300 && a0.engage.paye === 9300 && a0.engage.ou === 'Kitea' && fc.articles.find(a => a.id === '3').choix === 'aucun', a0);
        const maj = { appli: 'budget-studio', type: 'mise-a-jour', version: 1, note: 'Devis reçus cette semaine', plafond: 90000, articles: [
            { id: '1', bas: 3200, note: 'Vraie pierre, 90 cm' },
            { id: '3', choix: 'moyen' },
            { id: '0', engage: { paye: 5000, livraison: '2027-01-10' } },
            { piece: 'Balcon', nom: 'Olivier en pot', bas: 400, haut: 700, choix: 'bas' },
            { nom: 'micro-ondes noir', engage: { montant: 1100, ou: 'Electroplanet' } },
            { id: '999', choix: 'bas' } ] };
        const avantMaj = await page.evaluate(() => JSON.stringify(window.__studio.st));
        await page.setInputFiles('#majImp', { name: 'maj.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(maj)) });
        await page.waitForSelector('#majOk');
        const apercu = await txt(page, '#majBox'); if (process.env.DBG) console.log(apercu);
        v('  → v1.7 : import → aperçu des changements (plafond, fiche, choix, engagé, nouvel article avec son choix, article trouvé par son nom, id inconnu signalé), RIEN de changé avant « Appliquer »',
          /6 changements/.test(apercu) && /Devis reçus/.test(apercu) && /Plafond : 99 000 MAD → 90 000 MAD/.test(apercu) && /bas 3 000 MAD → 3 200 MAD/.test(apercu)
          && /choix → moyen/.test(apercu) && /payé 5 000 MAD, reste 4 300 MAD/.test(apercu) && /livraison 10\/01\/2027/.test(apercu) && /Nouvel article : Olivier en pot \(Balcon, 400 MAD à 700 MAD\) ; choix → bas/.test(apercu)
          && /Micro-ondes noir : engagé 1 100 MAD \(tout payé\)/.test(apercu) && /aucun article « 999 »/.test(apercu)
          && avantMaj === await page.evaluate(() => JSON.stringify(window.__studio.st)), apercu);
        await page.click('#majOk'); await page.waitForTimeout(200);
        const ap = await page.evaluate(() => { const s = window.__studio.st; return { plafond: s.plafond, mod1: s.mod['1'], ch3: s.ch['3'], p0: s.paye['0'], p10: s.paye['10'], ch10: s.ch['10'],
            oli: s.perso.find(p => p.name === 'Olivier en pot'), chOli: s.ch[(s.perso.find(p => p.name === 'Olivier en pot') || {}).id] }; });
        v('  → v1.7 : « Appliquer » : plafond 90 000, table bas 3 200 + note (tag « mis à jour »), chaises moyen, canapé payé 5 000 + livraison, micro-ondes engagé, olivier ajouté au Balcon',
          ap.plafond === 90000 && ap.mod1.lo === 3200 && ap.mod1.note === 'Vraie pierre, 90 cm' && ap.ch3.k === 'mid' && ap.p0.v === 9300 && ap.p0.a === 5000 && ap.p0.l === '2027-01-10' && ap.p0.s === 'Kitea'
          && ap.p10.v === 1100 && ap.p10.s === 'Electroplanet' && ap.ch10.k === 'own' && ap.oli && ap.oli.room === 'Balcon' && ap.oli.lo === 400 && ap.chOli.k === 'lo', ap);
        await ouvrirIt(page, '1');
        v('  → v1.7 : la fiche corrigée affiche ses nouveaux prix (3 200 à 6 000) et l\'étiquette « mis à jour »', /Fourchette : 3 200 MAD à 6 000 MAD/.test(await txt(page, '#note')) && /mis à jour/.test(await txt(page, '#q')), await txt(page, '#note'));
        await page.waitForTimeout(900); await attendreEnregistre(page);
        const dmaj = JSON.parse(fs.readFileSync(DATA, 'utf8'));
        v('  → v1.7 : enregistré sur le serveur (fiche corrigée gardée, totaux à jour pour Finance) ; réimporter le même fichier : « Rien à changer » sauf le nouvel article',
          dmaj.mod['1'].lo === 3200 && dmaj.resume.eng === 9300 + 1100 && dmaj.resume.plafond === 90000, dmaj.resume);
        await page.setInputFiles('#majImp', { name: 'maj.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...maj, articles: maj.articles.filter(a => a.piece !== 'Balcon') })) });
        await page.waitForTimeout(200);
        v('  → v1.7 : le même fichier une 2e fois : « Rien à changer »', /Rien à changer/.test(await txt(page, '#majBox')), await txt(page, '#majBox'));
        await page.click('#majNon');
        await ctx.close();
        //  téléphone
        const { ctx: ctx3, page: p3 } = await ouvrir({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
        const large = await p3.evaluate(() => document.documentElement.scrollWidth);
        v('  → téléphone (390 px) : aucun défilement horizontal ; les choix du serveur sont là', large <= 391 && /MAD/.test(await txt(p3, '#tot')), large);
        //  v1.1 / v2.0 — bandeau compact ; les pièces au-dessus de la liste ; la fiche sous sa ligne ; la page ne saute jamais
        const hBar = await p3.evaluate(() => Math.round(document.querySelector('.bar').getBoundingClientRect().height));
        await p3.click('#plus');
        v('  → téléphone : bandeau collé ≤ 200 px, « ▾ détail » montre le reste à choisir', hBar <= 200 && await p3.isVisible('#reste'), hBar + ' px');
        await p3.click('#plus');
        await p3.click('#rooms [data-piece="Chambre"]'); await p3.waitForTimeout(100);
        const ch = await p3.evaluate(() => { const s = window.__studio.st, rows = [...document.querySelectorAll('.it')]; const grp = [...document.querySelectorAll('.grp')].map(g => g.firstElementChild.textContent);
            return { piece: window.__studio.piece, n: rows.length, grp, libre: rows.filter(r => r.classList.contains('ouvert')).map(r => { const id = r.dataset.id; return !s.ch[id] && !s.paye[id]; }) }; });
        v('  → v2.0 : la pièce « Chambre » : la liste ne montre QUE la Chambre (13 articles), sa fiche ouverte sur le premier à choisir', ch.piece === 'Chambre' && ch.grp.join() === 'Chambre' && ch.n === 13 && ch.libre.join() === 'true', JSON.stringify(ch));
        //  aucun saut : toucher une ligne garde la ligne au même endroit ; choisir garde la fiche au même endroit, sans passer au suivant
        const saut = await p3.evaluate(async () => { const att = () => new Promise(r => setTimeout(r, 60)), top = s => Math.round(document.querySelector(s).getBoundingClientRect().top);
            const rows = [...document.querySelectorAll('.it')], cible = rows[rows.length - 1]; cible.scrollIntoView({ block: 'center' }); await att();
            const id = cible.dataset.id, t0 = top(`.it[data-id="${id}"]`), y0 = scrollY; cible.click(); await att();
            const t1 = top(`.it[data-id="${id}"]`), ouverte = document.querySelector('.it.ouvert').dataset.id === id;
            const c0 = top('#carte'), cur0 = window.__studio.st.cur; document.querySelector('#opts .opt[data-k="lo"]').click(); await att();
            const c1 = top('#carte'), cur1 = window.__studio.st.cur; document.getElementById('prev').click(); await att();
            const c2 = top('#carte'), cur2 = window.__studio.st.cur;
            document.querySelector('.it.ouvert').click(); await att(); const replie = document.getElementById('carte').hidden;
            return { t0, t1, y0, ouverte, c0, c1, c2, cur0, cur1, cur2, replie }; });
        v('  → v2.0 : toucher une ligne : la fiche s\'ouvre dessous, la ligne ne bouge pas à l\'écran (pas de saut en haut)', saut.ouverte && Math.abs(saut.t0 - saut.t1) <= 1, JSON.stringify(saut));
        v('  → v2.0 : choisir « bas » : la fiche reste sur l\'article et au même endroit ; « Précédent » : la fiche glisse à la ligne d\'avant, toujours au même endroit ; retoucher la ligne la replie',
          saut.cur1 === saut.cur0 && Math.abs(saut.c0 - saut.c1) <= 1 && saut.cur2 === saut.cur0 - 1 && Math.abs(saut.c2 - saut.c0) <= 1 && saut.replie, JSON.stringify(saut));
        //  les vues : Articles | Suivi | Outils
        await p3.click('#vues [data-vue="suivi"]');
        const vSuivi = { art: await p3.isVisible('#vArticles'), suivi: await p3.isVisible('#suivi'), outils: await p3.isVisible('#csv') };
        await p3.click('#vues [data-vue="outils"]');
        const vOutils = { art: await p3.isVisible('#vArticles'), suivi: await p3.isVisible('#suivi'), outils: await p3.isVisible('#csv') };
        await p3.click('#vues [data-vue="articles"]');
        v('  → v2.0 téléphone : trois vues — Articles, Suivi (engagements, livraisons), Outils (ajout, exports, Claude)', !vSuivi.art && vSuivi.suivi && !vSuivi.outils && !vOutils.art && !vOutils.suivi && vOutils.outils && await p3.isVisible('#vArticles'), JSON.stringify([vSuivi, vOutils]));
        const curAvant = await p3.evaluate(() => window.__studio.st.cur);
        await p3.click('#todo').catch(async () => { await p3.click('.it[data-id="16"]'); await p3.click('#todo'); });
        const apres = await p3.evaluate(() => { const s = window.__studio.st, id = document.querySelector('.it.cur').dataset.id; return { cur: s.cur, libre: !s.ch[id] && !s.paye[id], ouvert: !document.getElementById('carte').hidden }; });
        v('  → « Prochain à choisir » saute à un article sans choix (fiche ouverte dessous)', apres.cur !== curAvant && apres.libre && apres.ouvert, JSON.stringify(apres));
        const opts = await p3.evaluate(() => { const b = [...document.querySelectorAll('.opt')].map(e => e.getBoundingClientRect()); return { memeLigne: b.length === 3 && b[0].top === b[2].top, h: Math.round(b[0].height) }; });
        v('  → v1.3 téléphone : bas / moyen / haut sur une seule ligne ; barre Studio (💰 Budget ⇄ 📐 Atelier)', opts.memeLigne && await p3.isVisible('.seg a[href="atelier.html"]'), opts);
        await ctx3.close();
        //  v2.0 — dans Finance (iframe / ?embed=1) : pas d'en-tête de page ; une page neuve s'ouvre sur la pièce de l'article en cours
        const { ctx: ctx4, page: p4 } = await ouvrir({ url: 'studio/?embed=1', toutes: false, viewport: { width: 390, height: 844 } });
        const emb = await p4.evaluate(() => ({ embed: document.documentElement.classList.contains('embed'), header: getComputedStyle(document.querySelector('header')).display, piece: window.__studio.piece,
            grp: [...new Set([...document.querySelectorAll('.grp')].map(g => g.firstElementChild.textContent))], salle: document.querySelectorAll('.it').length }));
        v('  → v2.0 : ?embed=1 (dans Finance) : en-tête masqué ; la liste s’ouvre sur UNE pièce (pas les 39 lignes)', emb.embed && emb.header === 'none' && !!emb.piece && emb.grp.length === 1 && emb.salle < 20, JSON.stringify(emb));
        await ctx4.close();
        v('C. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
    } catch (e) { v('B. page : sans exception', false, String(e && e.stack || e)); }
    await browser.close();
}
php.kill();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(ko === 0 ? '  ✅ TOUT PASSE — 0 contrôle(s) en échec' : `  ❌ ÉCHEC — ${ko} contrôle(s) en échec`);
process.exit(ko === 0 ? 0 : 1);
