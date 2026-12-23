/**
 * v37.229 — L'ÉCRAN DU DOSSIER PERMANENT.
 *
 *   « Moi je veux un truc trop efficace, pas un truc que je patche à chaque fois. »
 *
 *   La vraie page, le vrai cfo_veille_dossier.php sous `php -S`, une vraie base (SQLite), la vraie liste d'articles rendue par le serveur le
 *   23/12/2026. Simulés : la revue à la demande (elle range ses articles dans la base, comme la vraie) et l'agent n8n.
 *     A. première ouverture : la recherche, la lecture par l'IA (lots de 20), l'analyse — puis tout est gardé
 *     B. réouverture : aussitôt, sans recherche ni IA ; filtres, recherche, articles d'un projet
 *     C. une nouvelle sur le pont : « Nouveau », et l'analyse se refait toute seule
 *     D. l'agent muet, puis la base absente : le dossier reste, puis l'ancien chemin reprend
 *     E. au téléphone : rien ne dépasse
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t.padEnd(76)} ${ok ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 900)}`); };
console.log('\n  L\'ÉCRAN DU DOSSIER — php -S, SQLite, navigateur\n  ' + '─'.repeat(92));
const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core')), vueJs = essai(() => require.resolve('vue/dist/vue.global.js'));
const chartJs = essai(() => fs.existsSync(path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js')) && path.join(RACINE, 'node_modules/chart.js/dist/chart.umd.js'));
const chromium = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));
const php = essai(() => execFileSync('which', ['php']).toString().trim());
const fin = () => { console.log('  ' + '─'.repeat(92)); console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`); process.exit(ko === 0 ? 0 : 1); };
if (!pw || !vueJs || !chartJs || !chromium || !php || !execFileSync(php, ['-m']).toString().includes('pdo_sqlite')) { console.log('  ⏭️  ignoré (playwright-core, vue, chart.js, Chromium, php ou pdo_sqlite absent)'); fin(); }
const portLibre = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const attendrePort = async (port) => { for (let i = 0; i < 80; i++) { if (await new Promise(r => { const c = net.connect(port, '127.0.0.1', () => { c.end(); r(true); }); c.on('error', () => r(false)); })) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('port muet'); };

/* ── Le docroot ── */
const fx = JSON.parse(fs.readFileSync(path.join(ICI, 'fixture.json'), 'utf8')), Y = new Date().getFullYear(), base = fx.donneesAnnuelles[Object.keys(fx.donneesAnnuelles)[0]];
fx.donneesAnnuelles = { [Y]: base, [Y + 1]: JSON.parse(JSON.stringify(base)) }; fx.soldesInitiaux.anneeActuelle = Y;
fx.masterAssets = [{ id: 'ma_5', name: 'Terrain Nord (Ouahat Sidi Brahim)', type: 'Terrain Nu', isProductive: false, value: 11200000, revenue: 0, taux_credit: 0, annees_total: 0, annees_restantes: 0, val_pessimiste: 0, val_optimiste: 0,
    quotePart: '35%', apport_personnel: 0, montant_credit: 0, valeur_actuelle: 0, surface_totale: 70000, zonage_actuel: 'SHL2', prix_m2: 160 }];
const FICHE = 'Patrimoine Foncier - Actif Nord (Ouahat Sidi Brahim, RN9 Marrakech) : situé à Douar Oulad Belaagid. Bande RN9 en zone SHL2 (showrooms/logistique). Catalyseurs : Grand Contournement, gare LGV Palmeraie, Grand Stade.';
const CAPTURES = process.env.CAPTURES || '', doc = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-')), F = path.join(doc, 'finance'); fs.mkdirSync(F);
const tw = path.join(RACINE, 'node_modules/.bin/tailwindcss'), style = fs.existsSync(tw);
if (style) {
    fs.writeFileSync(path.join(doc, 'in.css'), '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
    fs.writeFileSync(path.join(doc, 'cfg.js'), 'module.exports={content:[' + JSON.stringify(path.join(RACINE, 'index.html')) + '],theme:{extend:{}}};');
    execFileSync(tw, ['-c', path.join(doc, 'cfg.js'), '-i', path.join(doc, 'in.css'), '-o', path.join(doc, 'tailwind.css'), '--minify'], { stdio: 'ignore' });
}
fs.writeFileSync(path.join(F, 'index.html'), fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8')
    .replace('<script src="https://unpkg.com/vue@3/dist/vue.global.js"', '<script src="/vue.js"').replace('<script src="https://cdn.jsdelivr.net/npm/chart.js"', '<script src="/chart.js"')
    .replace(/<script src="https:\/\/cdn\.tailwindcss\.com"[^>]*><\/script>/, style ? '<link rel="stylesheet" href="/tailwind.css">' : '').replace(/<script[^>]*src="https:\/\/[^"]*"[^>]*><\/script>/g, ''));
for (const f of fs.readdirSync(RACINE).filter(f => /^cfo_veille_.*\.php$/.test(f)).concat(['save_data.php', 'veille_psl.dat', 'veille_sources.json'])) fs.copyFileSync(path.join(RACINE, f), path.join(F, f));
fs.writeFileSync(path.join(F, 'finance_data.json'), JSON.stringify(fx)); fs.copyFileSync(vueJs, path.join(doc, 'vue.js')); fs.copyFileSync(chartJs, path.join(doc, 'chart.js'));
const SQL = path.join(doc, 'veille.sqlite'), ENV = { ...process.env, FM_VEILLE_DSN: 'sqlite:' + SQL, http_proxy: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9' };
//  la revue simulée range ses articles comme la vraie ; les dates suivent le calendrier du jour où la suite tourne
fs.writeFileSync(path.join(doc, 'semer.php'), `<?php require ${JSON.stringify(path.join(F, 'cfo_veille_serveur.php'))}; require ${JSON.stringify(path.join(F, 'cfo_veille_dossier_lib.php'))};
$pdo = vc_pdo(); $cfg = json_decode(file_get_contents(${JSON.stringify(path.join(F, 'veille_sources.json'))}), true); $r = (int)$pdo->query("SELECT MIN(r.id) FROM veille_requetes r JOIN veille_requete_biens rb ON rb.requete_id = r.id JOIN veille_dossiers d ON d.bien = rb.bien WHERE d.nom LIKE 'Terrain Nord%' AND r.req LIKE '%\\"canal\\":\\"moteur\\"%'")->fetchColumn(); $now = time();
if ($argv[1] === 'visite') { $pdo->exec("UPDATE veille_dossiers SET vu_le = vu_le - 90000, vu_avant = vu_avant - 90000, note_le = note_le - 90000"); $pdo->exec("UPDATE veille_faits SET ajout = ajout - 90000"); exit; }
$dec = $now - gmmktime(12, 0, 0, 12, 23, 2026); $A = [];
if ($argv[1] === 'liste') foreach (require ${JSON.stringify(path.join(ICI, 'veille_liste_reelle.php'))} as $i => $x) { $d = preg_replace('/[^a-z0-9]/', '', strtolower($x[1])) . '.ma'; $A[] = ['titre' => $x[2], 'extrait' => $x[3], 'url' => "https://$d/$i", 'source' => $x[1], 'domaine' => $d, 'portee' => 'locale', 'ts' => strtotime($x[0] . ' 10:00 UTC') + $dec, 'specifique' => true, 'langue' => 'ar', 'cite' => $x[3] !== '']; }
if ($argv[1] === 'liste') $A[] = ['titre' => 'واحة سيدي ابراهيم <img src=x onerror=alert(1)> مشروع', 'extrait' => '', 'url' => 'javascript:alert(1)', 'source' => 'Piege', 'domaine' => 'piege.ma', 'portee' => 'locale', 'ts' => $now - 86400, 'specifique' => true, 'langue' => 'ar'];
if ($argv[1] === 'pont') $A[] = ['titre' => 'مراكش.. انطلاق دراسة قنطرة السكة الحديدية', 'extrait' => 'انطلقت دراسة قنطرة فوق السكة الحديدية بجماعة واحة سيدي إبراهيم.', 'url' => 'https://alyaoum24.com/9', 'source' => 'Alyaoum24', 'domaine' => 'alyaoum24.com', 'portee' => 'nationale', 'ts' => $now - 3600, 'specifique' => true, 'langue' => 'ar', 'cite' => true];
vc_stocker($pdo, $r, $A, $cfg);
if ($argv[1] === 'pont') $pdo->exec('UPDATE veille_dossiers SET nourri_le = 0');`);
const semer = (quoi) => execFileSync(php, [path.join(doc, 'semer.php'), quoi], { env: ENV }).toString();
const port = await portLibre(), srv = spawn(php, ['-S', '127.0.0.1:' + port, '-t', doc], { stdio: 'ignore', env: ENV }); await attendrePort(port);
const BASE = `http://127.0.0.1:${port}/finance/`;
const appel = async (corps, h = { 'X-Requested-With': 'XMLHttpRequest' }, m = 'POST') => { const r = await fetch(BASE + 'cfo_veille_dossier.php', { method: m, headers: { 'Content-Type': 'application/json', ...h }, body: m === 'POST' ? JSON.stringify(corps) : undefined }); return { code: r.status, d: essai(() => null) || JSON.parse(await r.text()) }; };

let browser = null;
try {
    console.log('  ── Verrous du serveur');
    const L = { lieux: ['Tamesloht'] };
    v('GET → 405, sans en-tête → 400, autre site → 403, sans lieu → 400, action inconnue → 400', (await appel(null, {}, 'GET')).code === 405 && (await appel({ action: 'lire', ...L }, {})).code === 400
        && (await appel({ action: 'lire', ...L }, { 'X-Requested-With': 'x', Origin: 'https://evil.example' })).code === 403 && (await appel({ action: 'lire', lieux: ['::'] })).code === 400 && (await appel({ action: 'autre', ...L })).code === 400);
    const vide = (await appel({ action: 'lire', ...L })).d; v('un bien jamais vu : dossier vide, base présente', vide.base === true && vide.affaires.length === 0 && vide.note === null && (await appel({ action: 'lot', ...L })).d.lot === null, vide);

    /* ── Le navigateur, l'agent et la revue simulés ── */
    browser = await pw.chromium.launch({ executablePath: chromium, args: ['--no-sandbox', '--force-prefers-reduced-motion'] });
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: CAPTURES ? 2 : 1 });
    await ctx.route('**/get_ai_memory.php*', r => r.fulfill({ status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ok', rag: { regles: [{ id: 'u', texte: FICHE }] } }) }));
    let revues = 0, taches = [], missions = [], muet = false, aSemer = 'liste', pause = 0;
    await ctx.route('**/cfo_veille_presse.php', r => { revues++; if (aSemer) { semer(aSemer); aSemer = ''; } return r.fulfill({ status: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ok', articles: [], candidats: [], annonces: [], signaux: [], requetes: [], couverture: [{ nom: 'Kech24', domaine: 'kech24.com', retenus: 0, canaux: [] }] }) }); });
    await ctx.route('https://n8n.beau.ink/**', async (r) => {
        const E = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, q = (essai(() => JSON.parse(r.request().postData())) || {}).question || '';
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: E });
        if (muet) return r.fulfill({ status: 500, headers: E, body: '{}' });
        if (pause) await new Promise(x => setTimeout(x, pause));
        if (q.startsWith('MISSION')) { missions.push(q); return r.fulfill({ status: 200, headers: E, body: JSON.stringify({ html: '<p><small>Source : Recherche Internet.</small></p><h4>🧭 Verdict — Terrain</h4><p>↑ hausse probable [1], note ' + missions.length + '.</p><h4>🆕 Ce qui a changé</h4><ul><li>Un pont [1].</li></ul><h4>🏗️ Catalyseurs</h4><table><tr><th>Projet</th><th>Stade</th></tr><tr><td>Pont</td><td>à l\'étude</td></tr></table><h4>⚠️ Risques</h4><ul><li>Emprise.</li></ul><h4>Sources</h4><ul><li>[1] Hespress</li></ul><script>window.__pirate=1</script>' }) }); }
        taches.push(q);
        const notes = [...q.matchAll(/^\[(\d+)\] (.*)$/gm)].map(m => { const t = m[2], x = { n: +m[1], p: 1, s: '', a: '', r: 'Vie de la commune.' };
            if (/دراسة قنطرة/.test(t)) return { ...x, p: 3, s: "à l'étude", a: 'Pont sur la voie ferrée vers la rocade', r: /انطلاق/.test(t) ? "L'étude du pont a démarré." : 'Étude d’un pont : marché de 2 175 000 DH attribué.' };
            if (/10 طرق/.test(t)) return { ...x, p: 3, s: 'voté', a: '10 routes et 2 ponts votés par le conseil', r: 'Le conseil vote 10 routes et 2 ponts, reliés au Grand Stade.' };
            return x; });
        return r.fulfill({ status: 200, headers: E, body: JSON.stringify({ html: '```json\n' + JSON.stringify({ notes }) + '\n```' }) });
    });
    const erreurs = [], ST = 'document.querySelector("#app").__vue_app__._instance.setupState';
    const ouvrirAppli = async (vp) => {
        const p = await ctx.newPage(); if (vp) await p.setViewportSize(vp); p.on('pageerror', e => erreurs.push(String(e))); p.on('dialog', d => { erreurs.push('dialogue ' + d.message()); d.accept(); });
        await p.goto(BASE, { waitUntil: 'load' }); await p.waitForFunction(() => { const a = document.querySelector('#app'); return a && a.__vue_app__ && a.__vue_app__._instance && (a.__vue_app__._instance.setupState.masterAssets || []).length; }, null, { timeout: 30000 }); await p.waitForTimeout(500);
        return p;
    };
    const ouvrir = (p) => p.evaluate(ST => { const S = eval(ST); S.activeTab = 'wealth'; S.toggleMarketIntel(S.masterAssets[0]); }, ST);
    const fini = (p) => p.waitForFunction(ST => { const m = eval(ST).marketIntel.ma_5; return m && !m.loading && (m.html || m.error); }, ST, { timeout: 40000, polling: 50 });
    const etat = (p, racine = 'tr') => p.evaluate(racine => { const B = [...document.querySelectorAll(racine + ' [data-md]')].find(e => e.offsetParent !== null || racine !== 'tr'); if (!B) return null; const t = (e, s) => (e.querySelector(s) || {}).textContent?.replace(/\s+/g, ' ').trim() || '';
        return { etat: t(B, '[data-md-etat]'), alertes: [...B.querySelectorAll('[data-md-alerte]')].map(e => e.textContent), filtres: Object.fromEntries([...B.querySelectorAll('[data-md-filtre]')].map(e => [e.dataset.mdFiltre, +e.querySelector('span').textContent])),
            projets: [...B.querySelectorAll('[data-md-projet]')].map(e => ({ titre: t(e, '[data-md-titre]'), resume: t(e, '[data-md-resume]'), note: +e.dataset.note, stade: t(e, '[data-md-stade]'), nouveau: !!e.querySelector('[data-md-nouveau]'), arts: e.querySelectorAll('[data-md-article]').length, lien: e.querySelector('[data-md-lien]')?.href || '' })),
            vie: [...B.querySelectorAll('[data-md-vie] li')].map(e => e.textContent.replace(/\s+/g, ' ').trim()), vide: t(B, '[data-md-vide]') }; }, racine);

    console.log('  ── A. Première ouverture : chercher, lire, regrouper, analyser — une fois');
    const p1 = await ouvrirAppli(); await ouvrir(p1); await fini(p1); await p1.waitForTimeout(400); const e1 = await etat(p1);
    v('rien au dossier : la revue est lancée une fois, ses articles entrent au dossier', revues === 1 && !!e1 && /articles nomment Ouahat Sidi Brahim/.test(e1.etat), e1 || {});
    v('  → l\'IA les lit par lots (pas les coupures ni les accidents), puis écrit l\'analyse', taches.length >= 1 && taches.length <= 3 && missions.length === 1 && !e1.alertes.some(a => a.includes('🤖')), [taches.length, missions.length, e1.alertes]);
    v('  → deux projets en tête : les 10 routes et le pont, en français, avec leur stade', e1.projets.length === 2 && e1.projets.every(x => x.note === 3) && e1.projets.some(x => x.titre.startsWith('Pont sur') && x.stade === "à l'étude" && x.resume.includes('2 175 000') && /^https:\/\/hespress\.ma/.test(x.lien)), e1.projets);
    v('  → l\'analyse reçoit les PROJETS (stade, résumé, journaux), pas les coupures de courant', /^\[\d\] .*Pont sur la voie ferrée/m.test(missions[0]) && /2 175 000/.test(missions[0]) && !/انقطاع الكهرباء/.test(missions[0]) && /stade : /.test(missions[0]), missions[0].match(/^\[\d\].*$/gm));
    v('  → l\'ancienne liste « Actualités retenues » et le bandeau technique ne doublent pas le dossier', await p1.evaluate(() => !document.querySelector('[data-mi-articles], [data-mi-autres], [data-mi-lecture], [data-mi-etapes]')));
    v('  → rien d\'exécutable venu du web', await p1.evaluate(() => !window.__pirate && !document.querySelector('[data-md] img') && ![...document.querySelectorAll('[data-md] a')].some(a => !/^https?:/.test(a.href))));
    await p1.close();

    console.log('  ── B. Réouverture : tout est là');
    const p2 = await ouvrirAppli(); revues = 0; taches = []; missions = [];
    const t0 = Date.now(); await ouvrir(p2); await p2.waitForSelector('tr [data-md-projet]', { timeout: 10000 }); const ms = Date.now() - t0; await fini(p2); await p2.waitForTimeout(300); const e2 = await etat(p2);
    v('le dossier s\'affiche aussitôt (< 2 s)', ms < 2000, String(ms)); console.log(`     (${ms} ms)`);
    v('  → aucune recherche, aucune question à l\'IA ; l\'analyse gardée est affichée avec sa date', revues === 0 && taches.length === 0 && missions.length === 0 && (await p2.textContent('tr [data-md-verdict]')).includes('hausse probable') && (await p2.textContent('tr [data-md-verdict]')).includes('note 1') && /analyse du/.test(await p2.evaluate(() => document.querySelector('tr [data-md]').closest('td').textContent)), [revues, taches.length, missions.length]);
    await p2.click('tr [data-md-filtre="vie"]'); const eV = await etat(p2);
    v('« Vie locale » : coupures et accidents, à part, marqués', eV.projets.length === 0 && eV.vie.length === e2.filtres.vie && eV.vie.some(x => x.startsWith('⚡')) && eV.vie.some(x => x.startsWith('🚨')), eV);
    await p2.fill('tr [data-md-chercher]', 'قنطره'); await p2.waitForTimeout(150); const eQ = await etat(p2);
    v('chercher « قنطره » (autre orthographe) trouve les deux projets, quel que soit le filtre', eQ.projets.length === 2, eQ);
    await p2.fill('tr [data-md-chercher]', 'introuvable'); await p2.waitForTimeout(150); v('  → rien trouvé : c\'est dit', (await etat(p2)).vide.includes('introuvable'));
    await p2.fill('tr [data-md-chercher]', ''); await p2.click('tr [data-md-filtre="projets"]');
    await p2.click('tr [data-md-articles] summary'); await p2.waitForTimeout(150);
    v('ouvrir un projet : chaque article avec sa date, son journal et son lien', await p2.evaluate(() => { const d = document.querySelector('tr [data-md-articles]'); return d.open && d.querySelectorAll('[data-md-article] a[href^="https://"]').length >= 2; }));
    if (CAPTURES) { fs.mkdirSync(CAPTURES, { recursive: true }); await (await p2.$('tr [data-md]')).screenshot({ path: path.join(CAPTURES, 'dossier_pc.png') }); }
    v('  → sur PC (1400, 1280, 1024 px), rien ne dépasse', await (async () => { for (const w of [1400, 1280, 1024]) { await p2.setViewportSize({ width: w, height: 900 }); await p2.waitForTimeout(120); if (style && await p2.evaluate(() => { const d = document.querySelector('tr [data-md]'); return d.scrollWidth > d.clientWidth + 1 || d.getBoundingClientRect().right > innerWidth + 1; })) return false; } return true; })());
    await p2.close();

    console.log('  ── C. Une nouvelle arrive par la collecte');
    semer('visite'); semer('pont'); revues = 0; taches = []; missions = []; pause = 300;
    const p3 = await ouvrirAppli(); await ouvrir(p3); await p3.waitForSelector('tr [data-md-projet]'); const e3a = await etat(p3); await fini(p3); await p3.waitForTimeout(300); pause = 0;
    const e3p = await etat(p3), pont = e3p.projets.find(x => x.titre.startsWith('Pont sur'));
    v('le dossier est montré avant la nouvelle analyse, sans relire les journaux', e3a.projets.length >= 2 && revues === 0, [e3a.projets, revues]);
    v('  → le nouvel article rejoint le pont : 2 articles, « Nouveau »', !!pont && pont.nouveau && pont.arts === 2 && e3p.filtres.nouveau >= 1 && !e3p.projets.find(x => x.titre.startsWith('10 routes')).nouveau, e3p.projets);
    v('  → l\'analyse se refait toute seule', missions.length === 1 && (await p3.textContent('tr [data-md-verdict]')).includes('hausse probable'), missions.length);
    await p3.click('tr [data-md-filtre="nouveau"]'); v('  → « Nouveau » ne montre que lui', (await etat(p3)).projets.length === e3p.filtres.nouveau);

    console.log('  ── D. « Actualiser », l\'agent muet, la base absente');
    revues = 0; missions = []; await p3.evaluate(ST => { const S = eval(ST); return S.rafraichirMarketIntel(S.masterAssets[0]); }, ST);
    v('« Actualiser » relit les journaux et refait l\'analyse', revues === 1 && missions.length === 1, [revues, missions.length]);
    muet = true; await p3.evaluate(ST => { const S = eval(ST); return S.rafraichirMarketIntel(S.masterAssets[0]); }, ST); await p3.waitForTimeout(200); await p3.click('tr [data-md-filtre="projets"]'); const e4 = await etat(p3);
    v('agent muet : l\'erreur est dite, le dossier et le dernier verdict restent à l\'écran', !!e4 && e4.projets.length >= 2 && (await p3.textContent('tr [data-md-erreur]')).length > 10 && (await p3.textContent('tr [data-md-verdict]')).includes('hausse probable'), e4 || {}); muet = false;
    const p4 = await ouvrirAppli(); revues = 0; missions = []; await ouvrir(p4); await fini(p4);
    v('  → à la réouverture, l\'analyse d\'avant est toujours là', (await p4.textContent('tr [data-md-verdict]')).includes('hausse probable') && revues === 0 && missions.length === 0); await p4.close();
    await ctx.route('**/cfo_veille_dossier.php', r => r.fulfill({ status: 200, headers: { 'Content-Type': 'application/json' }, body: '{"status":"ok","base":false,"raison":"PostgreSQL absent"}' }));
    const p5 = await ouvrirAppli(); revues = 0; missions = []; await ouvrir(p5); await fini(p5);
    v('sans base : la revue à la demande, comme avant', revues === 1 && missions.length === 1 && await etat(p5) === null && await p5.evaluate(() => !!document.querySelector('tr [data-mi-presse]')), [revues, missions.length]); await p5.close();
    await ctx.unroute('**/cfo_veille_dossier.php');

    console.log('  ── E. Au téléphone');
    const p6 = await ouvrirAppli({ width: 390, height: 844 }); revues = 0; missions = [];
    await p6.evaluate(ST => { const S = eval(ST); S.ouvrirIntelMobile(S.masterAssets[0]); }, ST); await fini(p6); await p6.waitForTimeout(400);
    const tel = await p6.evaluate(() => { const b = document.querySelector('[data-intel-mobile]'), L = b.clientWidth, d = b.querySelector('[data-md]'), vis = (e) => e.getClientRects().length > 0;
        return { projets: d.querySelectorAll('[data-md-projet]').length, deborde: [...d.querySelectorAll('*')].filter(e => vis(e) && e.getBoundingClientRect().right > L + 1).length, petit: [...d.querySelectorAll('*')].filter(e => vis(e) && [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 11).length,
            bas: [...d.querySelectorAll('button, input, summary')].filter(e => vis(e) && e.getBoundingClientRect().height < 32).map(e => e.outerHTML.slice(0, 80)) }; });
    v('le dossier au téléphone : les projets, rien qui dépasse, textes ≥ 11 px, boutons ≥ 32 px', tel.projets >= 2 && (!style || (tel.deborde === 0 && tel.petit === 0 && tel.bas.length === 0)), tel);
    v('  → aussitôt aussi, sans recherche ni IA', revues === 0 && missions.length === 0, [revues, missions.length]);
    const onglets = async (p, R, noms) => { const r = {}; for (const o of noms) { await p.click(`${R} [data-md-onglet="${o}"]`); await p.waitForTimeout(250);
        r[o] = await p.evaluate(([R, o]) => { const b = document.querySelector(R === 'tr' ? 'tr .cfo-bloc-visible' : R), vis = (e) => e.getClientRects().length > 0, L = b.getBoundingClientRect().right, n = (s) => [...b.querySelectorAll(s)].filter(vis).length, defile = (e) => { for (let x = e.parentElement; x && x !== b; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX)) return true; return false; };
            return { projets: n('[data-md-projet]'), note: n('[data-mi-note]'), rubriques: [...b.querySelectorAll('[data-md-rubrique] h4')].map(e => e.textContent), sources: n('[data-md-sources-note]'), calib: n('[data-calib]'), sp: n('[data-sp]'), verdict: n('[data-md-verdict]'), actif: b.querySelector('[aria-selected="true"]').dataset.mdOnglet,
                deborde: [...b.querySelectorAll('*')].filter(e => vis(e) && !defile(e) && e.getBoundingClientRect().right > L + 1).length }; }, [R, o]); } return r; };
    const seul = (r) => r.projets.projets > 0 && !r.projets.note && !r.projets.calib && !r.projets.sp && !r.analyse.projets && r.analyse.note === 1 && !r.analyse.calib && r.prix.calib === 1 && !r.prix.projets && !r.prix.sp && r.sources.sp === 1 && !r.sources.calib && Object.entries(r).every(([k, x]) => x.actif === k && x.verdict === 1);
    const oT = await onglets(p6, '[data-intel-mobile]', ['projets', 'analyse', 'prix', 'sources']);
    v('v37.230 — quatre onglets au téléphone : chacun montre sa partie et rien d\'autre, le verdict reste en haut, rien ne dépasse', seul(oT) && (!style || Object.values(oT).every(x => x.deborde === 0)), oT);
    await p6.click('[data-intel-mobile] [data-md-onglet="projets"]');
    const p7 = await ouvrirAppli({ width: 2285, height: 960 }); await p7.evaluate(ST => { const S = eval(ST); S.activeTab = 'wealth'; }, ST); await p7.waitForTimeout(200); const avantL = await p7.evaluate(() => document.querySelector('main, #app').getBoundingClientRect().width);
    await ouvrir(p7); await fini(p7); await p7.waitForTimeout(300); const oL = await onglets(p7, 'tr', ['projets', 'analyse', 'prix', 'sources']);
    v('  → sur un écran très large aussi (2285 px)', seul(oL) && (!style || Object.values(oL).every(x => x.deborde === 0)), oL);
    v('  → l\'analyse est en cartes : une par rubrique, sans le verdict ni les sources (repliées à la fin)', oL.analyse.rubriques.length === 3 && /changé/.test(oL.analyse.rubriques[0]) && !oL.analyse.rubriques.some(x => /Verdict|Sources/.test(x)) && oL.analyse.sources === 1, oL.analyse);
    if (style) { await p7.click('tr [data-md-onglet="projets"]'); const g = await p7.evaluate(() => { const b = document.querySelector('tr .cfo-bloc-visible').getBoundingClientRect(), c = [...document.querySelectorAll('tr [data-md-projet]')].map(e => e.getBoundingClientRect()); return { bloc: b.width, memeLigne: c.length > 1 && Math.abs(c[0].top - c[1].top) < 2 }; });
        v('  → le bloc prend la largeur de l\'écran, les projets sont côte à côte', g.bloc > 1700 && g.memeLigne, [g, avantL]); }
    await p7.close();
    if (CAPTURES) await p6.screenshot({ path: path.join(CAPTURES, 'dossier_tel.png') });
    v('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
} catch (e) { v('scène complète sans exception', false, String(e && e.stack || e)); }
finally { if (browser) await browser.close().catch(() => {}); srv.kill(); fs.rmSync(doc, { recursive: true, force: true }); }
fin();
