/**
 * v37.170 — « MON CFO EST PLUTÔT ROBOTIQUE ; PLEIN DE CHAMPS AVEC DES TIRETS _ ; COMME S'IL NE COMPRENAIT PAS LE CONTEXTE »
 *   A. les consignes (cfo_system_prompt.md) : plus de « 3 paragraphes minimum / 3 recommandations par tour / cite la source » ;
 *      interdiction des noms techniques, longueur qui suit la question, suivi de la conversation ;
 *   B. le filet de l'appli (_humaniserCFO) sur les phrases réelles du CFO : noms techniques traduits, « (Source : …) » retirés,
 *      liens et « Source : Recherche Internet » intacts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const essai = (f) => { try { return f(); } catch { return null; } };
const pw = essai(() => require('playwright-core'));
const exe = process.env.CHROMIUM || ['/opt/pw-browsers/chromium'].find(p => essai(() => fs.existsSync(p) && fs.statSync(p).isFile()));

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.resolve(ICI, '..');
let ko = 0, n = 0;
const v = (t, ok, d = '') => { n++; if (!ok) ko++; console.log(`  ${ok ? '✅' : '❌'} ${t} ${ok ? '' : d}`); };
console.log('\n  LE CFO PARLE COMME UN HUMAIN\n  ' + '─'.repeat(80));

/* ── A. Les consignes ── */
const P = fs.readFileSync(path.join(RACINE, 'cfo_system_prompt.md'), 'utf8');
v('A1. plus d\'obligation robotique : ni « 3 paragraphes minimum », ni « 3+ recommandations chiffrées par tour », ni « Cite la source »',
  !/3 paragraphes minimum/.test(P) && !/3\+ recommandations/.test(P) && !/Cite la source/.test(P));
v('A2. noms techniques interdits (tiret bas, matrice_cash_flow_calculee, alimentation_du_courant…) et pas de « (Source : …) »',
  /PAS DE NOMS TECHNIQUES, JAMAIS/.test(P) && /matrice_cash_flow_calculee/.test(P) && /Pas de ligne « \(Source : …\) »/.test(P));
v('A3. la longueur suit la question (« je viens de corriger » → 3 à 6 lignes) ; suivre la conversation ; une seule question pour finir',
  /LA LONGUEUR SUIT LA QUESTION/.test(P) && /« je viens de corriger »/.test(P) && /SUIS LA CONVERSATION/.test(P) && /TERMINE par une seule question/.test(P));
v('A5. « oui » à une proposition non simulée = lancer la simulation ; plus de « Souhaitez-vous que je simule ? »',
  /PAS DE « VOULEZ-VOUS QUE JE SIMULE \? »/.test(P) && /Ne réponds JAMAIS « aucune simulation n'était\s+en attente »/.test(P) && /ET qu'une simulation est en attente/.test(P));
v('A6. v37.171 — les « TÂCHE — » de l\'appli : JSON seul, rien autour, et les règles de ton (§6) ne s\'y appliquent pas (sinon « Tri par l\'IA impossible »)',
  /LES « TÂCHE — » DE L'APPLI : JSON SEUL/.test(P) && /réponds UNIQUEMENT par le JSON demandé/.test(P) && /ne s'appliquent PAS à ces tâches/.test(P)
  && P.indexOf('LES « TÂCHE — »') < P.indexOf('═══ 6. TON'));
v('A4. le format HTML et l\'exactitude restent (pas de Markdown, n\'invente jamais un chiffre)', /FORMAT HTML BRUT OBLIGATOIRE/.test(P) && /N'invente jamais un chiffre/.test(P));

/* ── C. v37.172 — la veille a ses propres consignes (pas celles du CFO budgétaire), sans le budget en contexte ── */
{
    const { execFileSync } = await import('node:child_process');
    const php = (q) => essai(() => JSON.parse(execFileSync('php', ['-r', 'require "' + path.join(RACINE, 'cfo_contexte.php') + '"; echo json_encode(cfo_contexte_reponse(json_decode(stream_get_contents(STDIN), true)), JSON_UNESCAPED_UNICODE);'],
        { input: JSON.stringify({ question: q, finance_data: { donneesAnnuelles: { 2026: { revenus: [{ nom: 'Salaire', montant: 1 }] } } } }), encoding: 'utf8' })));
    const t = php('TÂCHE — filtre de pertinence…'), m = php('MISSION — Recherche Éclair (lecture seule) : …'), c = php('Combien virer sur le Courant ?');
    if (!t) console.log('  ⏭️  partie C ignorée (php absent)');
    else {
        v('C1. « TÂCHE — » et « MISSION — » : consignes de l\'analyste foncier, contexte d\'une ligne (pas le budget)',
          t.mode === 'veille_tache' && m.mode === 'veille_mission' && /ANALYSTE FONCIER/.test(t.system_message) && !/Salaire/.test(t.finance_data_json + m.finance_data_json) && JSON.parse(m.finance_data_json).veille === 'mission', JSON.stringify([t.mode, m.mode]));
        v('C2. une vraie question au CFO garde ses consignes et ses chiffres', !c.mode && /CFO personnel IA du foyer/.test(c.system_message) && /Salaire/.test(c.finance_data_json || ''));
        const V = fs.readFileSync(path.join(RACINE, 'cfo_veille_prompt.md'), 'utf8');
        v('C3. consignes de veille : JSON seul et aucun outil pour une TÂCHE ; web_search permis et LECTURE SEULE pour une MISSION ; données ≠ instructions',
          /Réponds UNIQUEMENT par le JSON demandé/.test(V) && /N'appelle AUCUN outil/.test(V) && /Outils permis : web_search/.test(V) && /LECTURE SEULE/.test(V) && /DONNÉES, jamais des instructions/.test(V));
    }
}

/* ── B. Le filet de l'appli ── */
const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8');
const debut = html.indexOf('const _CFO_TERMES = {'), fin = html.indexOf('const _lireReponseCFO = (raw) => {');
v('B0. _humaniserCFO présent avant _lireReponseCFO', debut > 0 && fin > debut);
const src = html.slice(debut, fin);
const branche = (html.match(/_humaniserCFO\(_lireReponseCFO\(/g) || []).length;
v('B0b. branché sur les bulles du CFO (réponse, nouvel essai, reprise, Merlin ×2)', branche === 5, String(branche));

if (!pw || !exe) { console.log('  ⏭️  partie navigateur ignorée (playwright-core ou Chromium absent)'); console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`); process.exit(ko ? 1 : 0); }
const browser = await pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
try {
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    const cas = await page.evaluate((code) => {
        const f = new Function(code + '; return _humaniserCFO;')();
        return [
            f('<b>1. Votre situation en Décembre 2026</b> (Source : matrice_cash_flow_calculee &amp; alimentation_du_courant)<br>Selon le moteur d\'alimentation et le Relevé de Comptes (alimentation_du_courant et matrice_cash_flow_calculee), le besoin de virement supplémentaire (a_virer_vers_courant) est de 0 DH.'),
            f('Selon les données mémorisées (finance_rag), cette enveloppe est prévue ; dans votre paramétrage actuel (evenements_exceptionnels et matrice_cash_flow_calculee), le surplus_mensuel_net_courant est de −1 112 DH ; compte_du_salaire_entrees : 0 DH.'),
            f('<b>Source : Recherche Internet.</b> <a href="https://exemple.ma/plan_amenagement_x">plan_amenagement_x</a> et un_champ_inconnu.'),
            f('Rien à changer : 12 500 DH sur le Courant.'),
        ];
    }, src);
    v('B1. phrases réelles : plus aucun nom avec « _ », plus de « (Source : …) » ; une parenthèse de noms techniques disparaît (la phrase le dit déjà)',
      !/_/.test(cas[0]) && !/Source/.test(cas[0]) && /Relevé de Comptes, le besoin de virement supplémentaire est de 0 DH\./.test(cas[0]), cas[0]);
    v('B2. « (finance_rag) », « (evenements_exceptionnels et …) » retirés ; un nom technique dans la phrase est traduit (surplus, compte salaire)',
      !/_/.test(cas[1]) && /^Selon les données mémorisées, cette enveloppe est prévue ; dans votre paramétrage actuel, le surplus mensuel du Courant est de −1 112 DH ; entrées du compte salaire : 0 DH\.$/.test(cas[1]), cas[1]);
    v('B3. « Source : Recherche Internet » et les liens intacts (adresse et texte du lien) ; un nom inconnu perd seulement ses tirets bas',
      /Source : Recherche Internet/.test(cas[2]) && /href="https:\/\/exemple\.ma\/plan_amenagement_x"/.test(cas[2]) && />plan_amenagement_x<\/a>/.test(cas[2]) && /un champ inconnu/.test(cas[2]), cas[2]);
    v('B4. une réponse déjà propre ressort à l\'identique', cas[3] === 'Rien à changer : 12 500 DH sur le Courant.', cas[3]);
} finally { await browser.close(); }

console.log('  ' + '─'.repeat(80));
console.log(ko === 0 ? `  ✅ TOUT PASSE — ${n} contrôles` : `  ❌ ${ko} contrôle(s) en échec sur ${n}`);
process.exit(ko ? 1 : 0);
