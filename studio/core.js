/* Studio — le cœur commun (v2.1) : les articles du budget, les mesures de l'appartement, et leurs calculs.
 *   Utilisé par Finance Master (onglet Studio, sous-module natif). Sans page ni DOM : des données et des fonctions.
 *   Budget  : StudioCore.budget.lier(etat) puis totals(), resume(), pistes(), planMaj(fichier)…   (etat = celui de studio_api.php)
 *   Mesures : StudioCore.atelier.lier({v, k}) puis dev(m), done(m)… ; M, G, planSVG, elevSVG, MEUBLES, DEF   (atelier_api.php)
 *   Les pages seules (studio/index.html, studio/atelier.html) gardent leur propre copie de ces listes.
 */
(function () {
'use strict';
const budget = (function () {
let st = null, L = [];
//  ── les articles (fourchettes : estimations du marché à Marrakech) ───────────────────────────────────────────────────────────
const BASE=[
['Salon','Canapé d\'angle','Reyno Kitea ou tapissier sur mesure',8000,12000],
['Salon','Table ronde travertin 90 cm','Bas : imitation travertin. Haut : vraie pierre',3000,6000],
['Salon','4 chaises bouclette et bois','Prix pour les 4 chaises',2800,5200],
['Salon','2 tables basses gigognes','',1200,2500],
['Salon','Tapis berbère 200 × 300','Souk (bas) ou boutique (haut)',2500,5000],
['Salon','TV 55 pouces QLED + support','',5000,7000],
['Salon','Caisson TV noir 180 cm sur mesure','180 × 38 × 34, 3 tiroirs, noir mat',2500,4500],
['Salon','Papier peint panoramique + pose','11,7 m². Bas : modèle catalogue. Haut : sur mesure',4000,7000],
['Salon','Rideaux voilage + occultant','Rail compris',2000,3500],
['Salon','Coussins, plaid, vase','',800,1500],
['Cuisine','Micro-ondes noir','',900,1500],
['Cuisine','Machine Nespresso','',1200,2000],
['Cuisine','Bouilloire','',250,450],
['Cuisine','LED sous les meubles hauts','À vérifier : peut-être déjà posée',400,800],
['Cuisine','Vaisselle et ustensiles pour 4','Assiettes, verres, couverts, casseroles',2000,3500],
['Cuisine','Égouttoir, torchons, essuie-tout','',300,500],
['Chambre','Lit 160 avec tête capitonnée','',3000,5500],
['Chambre','Matelas 160 × 200 qualité hôtel','Poste à ne pas sacrifier',3500,6500],
['Chambre','2 chevets chêne + 2 lampes noires','',1800,3700],
['Chambre','Coiffeuse + meuble TV sur mesure','75 × 45 × 18 et 114 × 35 × 20, chêne clair',2700,4700],
['Chambre','Miroir 75 × 260 + pose','',700,1300],
['Chambre','Moulures PU 3D, 10 barres + colle','Barres de 2,40 m',1200,2200],
['Chambre','Pose des moulures + peinture','',1500,3000],
['Chambre','TV Samsung 43 pouces + support','Bas : TCL 43 pouces',4000,5000],
['Chambre','Pouf + lampe de bureau','',650,1300],
['Chambre','Tapis 170 × 240','',1800,3500],
['Chambre','Rideaux voilage + occultant','Poste à ne pas sacrifier',2000,3500],
['Chambre','Bande LED au plafond','À vérifier : peut-être déjà posée',800,1500],
['Chambre','Porte-bagages pliant','',400,700],
['Salle de bain','Paroi de douche en verre','À vérifier : peut-être livrée',1500,2800],
['Salle de bain','Accessoires salle de bain','Miroir, porte-serviettes, distributeurs, poubelle',800,1500],
['Balcon','2 fauteuils fins + petite table','Balcon de 1,10 m de profondeur',2500,4500],
['Linge et Airbnb','Linge de lit','2 parures, couette, oreillers, protège-matelas',2500,4000],
['Linge et Airbnb','Linge de bain','2 jeux complets',1000,1800],
['Linge et Airbnb','Serrure connectée','',1500,3000],
['Linge et Airbnb','Sécurité','Détecteur de fumée, extincteur, trousse de secours',400,700],
['Linge et Airbnb','Ménage, fer, sèche-cheveux, consommables','',2000,3500],
['Divers','Transport et imprévus','',3000,5000]
].map((r,i)=>({id:String(i),room:r[0],name:r[1],note:r[2],lo:r[3],hi:r[4]}));
const PIECES=[...new Set(BASE.map(it=>it.room))];
const Q=[['canapé d\'angle convertible coffre','m'],['table ronde travertin 90 cm','m'],['chaise bouclette bois','m'],['tables basses gigognes','m'],['tapis berbère 200x300','t'],['TV 55 pouces QLED','e'],['meuble TV suspendu noir 180 cm','s','menuisier sur mesure Marrakech'],['papier peint panoramique palmiers','s','papier peint sur mesure Marrakech'],['rideaux occultants voilage','t'],['coussins décoratifs plaid','t'],['micro-ondes noir','e'],['machine Nespresso','e'],['bouilloire électrique','e'],['ruban LED sous meuble cuisine','b'],['service vaisselle 4 personnes','t'],['égouttoir vaisselle','t'],['lit 160x200 tête de lit capitonnée','m'],['matelas 160x200','m'],['table de chevet chêne','m'],['coiffeuse suspendue chêne','s','menuisier sur mesure Marrakech'],['miroir mural grande taille','s','miroiterie Marrakech'],['moulure polyuréthane 3D','b'],['peintre décoration','s','peintre décoration Marrakech'],['Samsung TV 43 pouces','e'],['pouf rond bouclette','m'],['tapis berbère 170x240','t'],['rideaux occultants','t'],['ruban LED plafond','b'],['porte-bagages pliant bois','m'],['paroi de douche verre fixe','b'],['accessoires salle de bain noir','b'],['fauteuil rotin balcon','m'],['parure de lit 160x200 coton','t'],['serviettes de bain hôtel','t'],['serrure connectée','e'],['détecteur de fumée','b'],['sèche-cheveux fer à repasser','e'],['','x']];
const g=(q,site)=>'https://www.google.com/search?q='+encodeURIComponent(q+(site?' site:'+site:' Maroc prix'));
const STORES={
 m:[['Kitea',q=>g(q,'kitea.com')],['IKEA Maroc',q=>'https://www.ikea.com/ma/fr/search/?q='+encodeURIComponent(q)],['Jumia',q=>'https://www.jumia.ma/catalog/?q='+encodeURIComponent(q)],['Avito',q=>g(q,'avito.ma')],['Google',q=>g(q)]],
 t:[['Kitea',q=>g(q,'kitea.com')],['IKEA Maroc',q=>'https://www.ikea.com/ma/fr/search/?q='+encodeURIComponent(q)],['Jumia',q=>'https://www.jumia.ma/catalog/?q='+encodeURIComponent(q)],['Avito',q=>g(q,'avito.ma')],['Google',q=>g(q)]],
 e:[['Electroplanet',q=>g(q,'electroplanet.ma')],['Marjane Mall',q=>g(q,'marjanemall.ma')],['Jumia',q=>'https://www.jumia.ma/catalog/?q='+encodeURIComponent(q)],['Biougnach',q=>g(q,'biougnach.ma')],['Google',q=>g(q)]],
 b:[['Mr Bricolage',q=>g(q,'mr-bricolage.ma')],['Jumia',q=>'https://www.jumia.ma/catalog/?q='+encodeURIComponent(q)],['Avito',q=>g(q,'avito.ma')],['Google',q=>g(q)]],
 s:[['Artisans sur Google Maps',(q,m)=>'https://www.google.com/maps/search/'+encodeURIComponent(m)],['Avito services',q=>g(q,'avito.ma')],['Google',q=>g(q)]]
};

const vide=()=>({v:1,plafond:80000,cur:0,ch:{},of:{},paye:{},perso:[],mod:{}});
const propre=e=>{const o=Object.assign(vide(),e&&typeof e==='object'?JSON.parse(JSON.stringify(e)):{});['ch','of','paye','mod'].forEach(k=>{if(Array.isArray(o[k]))o[k]=Object.assign({},o[k]);if(!o[k]||typeof o[k]!=='object')o[k]={}});
  delete o.resume;delete o.maj;   // calculés : jamais fusionnés ni comparés
  //  articles à soi : un fichier restauré ou abîmé ne doit pas casser les totaux (NaN)
  o.perso=(Array.isArray(o.perso)?o.perso:[]).filter(p=>p&&typeof p==='object'&&p.id!=null&&String(p.name||'').trim()&&isFinite(parseFloat(p.lo)))
    .map(p=>{const lo=+p.lo,hi=isFinite(parseFloat(p.hi))?+p.hi:lo;return{id:String(p.id),room:String(p.room||'Divers'),name:String(p.name).slice(0,80),note:String(p.note||''),lo:Math.min(lo,hi),hi:Math.max(lo,hi)}});
  o.plafond=Number(o.plafond)>=1000?Number(o.plafond):80000;o.cur=Math.max(0,Math.floor(Number(o.cur)||0));return o};
//  fusion à trois : on part du serveur (r) et on rejoue ce que cet appareil a changé (l) depuis la base commune (b), suppressions comprises
const J=JSON.stringify;
function fusion3(b,l,r){const o=propre(r);
  ['ch','of','paye','mod'].forEach(k=>new Set([...Object.keys(b[k]),...Object.keys(l[k])]).forEach(id=>{if(J(b[k][id])!==J(l[k][id])){if(l[k][id]===undefined)delete o[k][id];else o[k][id]=l[k][id]}}));
  if(l.plafond!==b.plafond)o.plafond=l.plafond;
  const bp=new Map(b.perso.map(p=>[p.id,J(p)])),lp=new Set(l.perso.map(p=>p.id));
  o.perso=o.perso.filter(p=>!(bp.has(p.id)&&!lp.has(p.id)));
  l.perso.forEach(p=>{if(bp.get(p.id)!==J(p)){const i=o.perso.findIndex(x=>x.id===p.id);if(i>=0)o.perso[i]=p;else o.perso.push(p)}});
  o.cur=l.cur;return o}
const fmt=n=>Math.round(n).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g,' ')+' MAD';
const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr50=x=>Math.round(x/50)*50;
//  les articles ajoutés se rangent avec leur pièce (après ceux de la liste de départ)
//  v1.7 — st.mod : fiches de la liste corrigées (nom, note, pièce, prix), par exemple par un fichier de mise à jour
const corrige=it=>{const m=st.mod[it.id];if(!m)return it;const o=Object.assign({},it,{modif:true});
  ['name','room'].forEach(k=>{if(typeof m[k]==='string'&&m[k].trim())o[k]=m[k]});if(typeof m.note==='string')o.note=m.note;
  if(isFinite(parseFloat(m.lo)))o.lo=+m.lo;if(isFinite(parseFloat(m.hi)))o.hi=+m.hi;if(o.lo>o.hi){const x=o.lo;o.lo=o.hi;o.hi=x}return o};
//  v2.4 — un article de la liste de départ supprimé : st.mod[id].x (il se remet d'un appui)
const estSupprime=id=>!!(st.mod[id]&&st.mod[id].x);
const supprimes=()=>BASE.filter(it=>estSupprime(it.id)).map(corrige);
const items=()=>{const B=BASE.map(corrige).filter(it=>!estSupprime(it.id)),P=st.perso.map(p=>Object.assign({},p,{perso:true}));
  const pieces=PIECES.concat([...new Set(B.map(it=>it.room).concat(P.map(p=>p.room)))].filter(r=>!PIECES.includes(r)));
  return pieces.flatMap(r=>B.filter(it=>it.room===r).concat(P.filter(p=>p.room===r))).map(it=>Object.assign({},it,{mid:arr50((it.lo+it.hi)/2)}))};
const protege=it=>/ne pas sacrifier/i.test(it.note||'');
const val=it=>{const c=st.ch[it.id];if(!c)return null;if(c.k==='off')return 0;if(c.k==='own')return Number(c.v)||0;return it[c.k]};
//  v2.2 — une entrée sans montant (v) = seulement une date de livraison : PAS engagé, le prix choisi reste le prévu
const paye=it=>{const p=st.paye[it.id];return p&&p.v!=null?Number(p.v)||0:null};
const engage=it=>{const p=paye(it);return p!==null?p:val(it)};        // l'engagé remplace l'estimation
//  v1.6 — sur un engagement : « a » = déjà versé, « l » = date de livraison, « ok » = livré
//  v2.2 — « a » absent = RIEN versé (avant : tout versé — une date de livraison seule comptait l'article comme payé)
const verse=it=>{const p=st.paye[it.id];if(!p||p.v==null)return 0;const v=Number(p.v)||0;return p.a==null?0:Math.min(Math.max(0,Number(p.a)||0),v)};
const dfr=d=>d?d.split('-').reverse().join('/'):'';
const enRetard=p=>!!(p&&p.l&&!p.ok&&p.l<jour());
const label={lo:'Bas',mid:'Moyen',hi:'Haut',own:'Mon montant',off:'Exclu'};

//  t = total prévu (engagé + estimations) ; eng = engagé ; rest = reste à engager (choisis pas encore engagés) ; ver / eng-ver = versé / à verser
function totals(){
  let t=0,n=0,eng=0,ver=0,ne=0,rLo=0,rMid=0,rHi=0,k=0;const r={};
  L.forEach(it=>{r[it.room]=r[it.room]||0;const v=engage(it);
    if(paye(it)!==null){eng+=paye(it);ver+=verse(it);ne++}
    if(v!==null){t+=v;n++;r[it.room]+=v}else{k++;rLo+=it.lo;rMid+=it.mid;rHi+=it.hi}});
  return{t,n,r,pay:eng,eng,ver,ne,rest:t-eng,k,rLo,rMid,rHi};
}
//  v1.7 — les totaux écrits avec l'état à chaque enregistrement : Finance Master les reporte d'un appui (studio_api.php?resume=1)
function resume(){const T=totals(),E=L.map(it=>st.paye[it.id]).filter(p=>p&&p.l&&!p.ok);
  return{t:Math.round(T.t),eng:Math.round(T.eng),paye:Math.round(T.ver),reste:Math.round(T.t-T.ver),resteEngage:Math.round(T.eng-T.ver),aEngager:Math.round(T.rest),
    aChoisir:T.k,articles:L.length,engages:T.ne,plafond:st.plafond,livAvenir:E.length,livRetard:E.filter(enRetard).length,prochaineLiv:E.map(p=>p.l).sort()[0]||''}}
//  les pistes d'économie : passer en bas les articles qui en ont le plus (jamais un poste « à ne pas sacrifier », jamais un article acheté)
function pistes(){
  return L.filter(it=>paye(it)===null&&!protege(it)&&val(it)!==null&&st.ch[it.id].k!=='off'&&val(it)>it.lo)
          .map(it=>({it,gain:val(it)-it.lo})).sort((a,b)=>b.gain-a.gain);
}
const libre=it=>!st.ch[it.id]&&!st.paye[it.id];
function prochain(){for(let k=1;k<=L.length;k++){const i=(st.cur+k)%L.length;if(i!==st.cur&&libre(L[i]))return i}return -1}
const jour=()=>new Date().toISOString().slice(0,10);
//  ── v1.7 — mise à jour par fichier : « Fichier pour Claude » → Claude le modifie → « Importer une mise à jour » (aperçu, puis Appliquer)
const CH_IN={bas:'lo',moyen:'mid',haut:'hi',exclu:'off'},CH_OUT={lo:'bas',mid:'moyen',hi:'haut',off:'exclu'};
const AIDE_MAJ='Fichier de mise à jour du Budget du studio. Modifie les valeurs puis réimporte-le (bouton « Importer une mise à jour »). '
  +'Garde les « id » ; pour un nouvel article, omets « id » et donne piece, nom, bas, haut. Montants en MAD (nombres), dates AAAA-MM-JJ. '
  +'choix : "bas" | "moyen" | "haut" | "exclu" | "aucun" | {"montant": N}. engage : null (rien d\'engagé) ou {montant, paye (déjà payé ; absent = rien payé), ou, date, livraison, livre}. '
  +'Un champ absent n\'est pas modifié.';
function exportClaude(){
  return{appli:'budget-studio',type:'mise-a-jour',version:1,date:jour(),aide:AIDE_MAJ,plafond:st.plafond,
    articles:L.map(it=>{const c=st.ch[it.id],p=st.paye[it.id],of=st.of[it.id];
      const o={id:it.id,piece:it.room,nom:it.name,note:it.note||'',bas:it.lo,haut:it.hi,choix:!c?'aucun':c.k==='own'?{montant:c.v}:CH_OUT[c.k]};
      if(of&&(of.p!=null||of.s))o.offre={prix:of.p,vendeur:of.s||''};
      o.engage=p&&p.v!=null?{montant:Number(p.v),paye:verse(it),ou:p.s||'',date:p.d||'',livraison:p.l||'',livre:!!p.ok}:null;return o})}}
const numMaj=x=>{const v=typeof x==='string'?parseFloat(x.replace(/[\s\u00a0\u202f]/g,'').replace(',','.')):x;return typeof v==='number'&&isFinite(v)&&v>=0&&v<=1e7?Math.round(v):null};
const dateMaj=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)?x:'';
const normNom=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
//  ce que le fichier changerait : une liste lisible + les opérations (rien n'est touché avant « Appliquer »)
function planMaj(f){
  if(!f||typeof f!=='object'||f.appli!=='budget-studio'||f.type!=='mise-a-jour'||!Array.isArray(f.articles))throw new Error('format');
  const lignes=[],ops=[],err=[];let n=0;
  if(f.plafond!=null){const v=numMaj(f.plafond);if(v!==null&&v>=1000&&v!==st.plafond){lignes.push('Plafond : '+fmt(st.plafond)+' → '+fmt(v));ops.push(()=>{st.plafond=v})}}
  f.articles.forEach((a,i)=>{
    if(!a||typeof a!=='object')return;
    const nomA=String(a.nom==null?'':a.nom).trim().slice(0,80),pieceA=String(a.piece==null?'':a.piece).trim().slice(0,40);
    let it=a.id!=null&&a.id!==''?L.find(x=>x.id===String(a.id)):null;
    const parId=!!it;
    if(!it&&a.id!=null&&a.id!==''){err.push('Ligne '+(i+1)+' ignorée : aucun article « '+a.id+' »'+(nomA?' ('+nomA+')':''));return}
    if(!it&&nomA)it=L.find(x=>normNom(x.name)===normNom(nomA)&&(!pieceA||normNom(x.room)===normNom(pieceA)));
    const ch=[];let id;
    if(!it){
      const lo=numMaj(a.bas),hi0=numMaj(a.haut),hi=hi0===null?lo:hi0;
      if(!nomA||lo===null){err.push('Ligne '+(i+1)+' ignorée : nouvel article sans nom ou sans prix « bas »');return}
      id='p'+String(Date.now()+(n++)).slice(-9);const room=pieceA||'Divers',note=String(a.note||'').slice(0,160);
      ops.push(()=>st.perso.push({id,room,name:nomA,note,lo:Math.min(lo,hi),hi:Math.max(lo,hi)}));
      lignes.push('➕ Nouvel article : '+nomA+' ('+room+', '+fmt(Math.min(lo,hi))+' à '+fmt(Math.max(lo,hi))+')');
      it={id,name:nomA,perso:true,nouveau:lignes.length-1};
    }else{
      id=it.id;const sp={};
      if(nomA&&nomA!==it.name&&(parId||normNom(nomA)!==normNom(it.name)))sp.name=nomA;   // retrouvé par son nom : pas renommé pour une majuscule
      if(typeof a.note==='string'&&a.note.slice(0,160)!==(it.note||''))sp.note=a.note.slice(0,160);
      if(pieceA&&pieceA!==it.room)sp.room=pieceA;
      const lo=numMaj(a.bas),hi=numMaj(a.haut);if(lo!==null&&lo!==it.lo)sp.lo=lo;if(hi!==null&&hi!==it.hi)sp.hi=hi;
      if(Object.keys(sp).length){
        ch.push('fiche : '+Object.keys(sp).map(k=>({name:'nom « '+sp.name+' »',note:'note',room:'pièce '+sp.room,lo:'bas '+fmt(it.lo)+' → '+fmt(sp.lo),hi:'haut '+fmt(it.hi)+' → '+fmt(sp.hi)})[k]).join(', '));
        ops.push(()=>{if(it.perso){const p=st.perso.find(x=>x.id===id);if(p){Object.assign(p,sp);if(p.lo>p.hi){const x=p.lo;p.lo=p.hi;p.hi=x}}}else st.mod[id]=Object.assign({},st.mod[id],sp)});
      }
    }
    //  le choix
    if(a.choix!==undefined){let nv;
      if(a.choix&&typeof a.choix==='object'){const v=numMaj(a.choix.montant);if(v!==null)nv={k:'own',v}}
      else if(a.choix===null||a.choix==='aucun')nv=null;else if(CH_IN[a.choix])nv={k:CH_IN[a.choix]};
      if(nv===undefined)err.push(it.name+' : choix « '+J(a.choix)+' » non compris');
      else if(J(nv)!==J(st.ch[id]||null)){ch.push('choix → '+(nv?(nv.k==='own'?fmt(nv.v):label[nv.k].toLowerCase()):'à choisir'));ops.push(()=>{if(nv)st.ch[id]=nv;else delete st.ch[id]})}}
    //  l'offre
    if(a.offre!==undefined){const o=a.offre,pp=o&&typeof o==='object'?numMaj(o.prix):null,vd=o&&typeof o==='object'?String(o.vendeur||'').trim().slice(0,80):'';
      const nv=pp!==null||vd?{p:pp,s:vd}:null;
      if(J(nv)!==J(st.of[id]||null)){ch.push(nv?'offre '+(pp!==null?fmt(pp):'')+(vd?' ('+vd+')':''):'offre effacée');ops.push(()=>{if(nv)st.of[id]=nv;else delete st.of[id]})}}
    //  l'engagement : on part de l'actuel, seuls les champs donnés changent
    if(a.engage!==undefined){const e=a.engage,old=st.paye[id]||null;let nv=null;
      if(e&&typeof e==='object'){
        const v=e.montant!==undefined?numMaj(e.montant):(old?Number(old.v):null);
        if(v===null){err.push(it.name+' : engagement sans montant lisible, ignoré');nv=undefined}
        else{nv=Object.assign({},old||{},{v});if(!nv.d)nv.d=jour();
          if(e.ou!==undefined)nv.s=String(e.ou||'').trim().slice(0,80);if(nv.s==null)nv.s='';
          if(dateMaj(e.date))nv.d=e.date;
          if(e.paye!==undefined){const pa=numMaj(e.paye);if(pa===null||pa<=0)delete nv.a;else nv.a=Math.min(pa,v)}else if(nv.a!=null&&nv.a>v)nv.a=v;
          if(e.livraison!==undefined){if(dateMaj(e.livraison))nv.l=e.livraison;else delete nv.l}
          if(e.livre!==undefined){if(e.livre===true)nv.ok=true;else delete nv.ok}}}
      const norm=x=>x&&J(Object.assign({},x,{a:x.a==null||x.a<=0?undefined:Math.min(x.a,x.v)}));
      if(nv!==undefined&&norm(nv)!==norm(old)){
        ch.push(nv?'engagé '+fmt(nv.v)+(nv.a>=nv.v?' (tout payé)':nv.a>0?' (payé '+fmt(nv.a)+', reste '+fmt(nv.v-nv.a)+')':' (rien payé)')+(nv.l?' · livraison '+dfr(nv.l):'')+(nv.ok?' · livré':''):'engagement annulé');
        ops.push(()=>{if(nv){st.paye[id]=nv;if(!st.ch[id]||st.ch[id].k==='off')st.ch[id]={k:'own',v:nv.v}}else delete st.paye[id]});
      }}
    if(ch.length){if(it.nouveau!=null)lignes[it.nouveau]+=' ; '+ch.join(' ; ');else lignes.push('• '+it.name+' : '+ch.join(' ; '))}
  });
  return{lignes,ops,err,note:typeof f.note==='string'?f.note.slice(0,300):''};
}//  la recherche d'un article chez les fournisseurs : {liens: [{nom, url}], aide}
function recherches(it) {
  const sq = it.perso ? [it.name, 'm'] : (Q[+it.id] || ['', 'x']), stores = STORES[sq[1]];
  if (!stores) return { liens: [], aide: 'Pas de recherche pour ce poste.' };
  return { liens: stores.map(([nom, f]) => ({ nom, url: f(sq[0], sq[2] || sq[0] + ' Marrakech') })),
           aide: sq[1] === 's' ? 'Sur mesure : cherche un artisan à Marrakech et demande un devis.' : 'Recherche « ' + sq[0] + ' » chez les fournisseurs, puis note la meilleure offre.' };
}
//  l'export tableur (séparateur ;)
function csv() {
  const c = s => '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"';
  const lignes = [['Pièce', 'Article', 'Choix', 'Prévu (MAD)', 'Engagé (MAD)', 'Déjà payé (MAD)', 'Reste à payer (MAD)', 'Où', 'Livraison', 'Livré', 'Offre (MAD)', 'Vendeur de l\'offre', 'Bas', 'Haut'].map(c).join(';')];
  L.forEach(it => { const ch = st.ch[it.id], p0 = st.paye[it.id], p = p0 && p0.v != null ? p0 : null, of = st.of[it.id] || {};
    lignes.push([it.room, it.name, ch ? label[ch.k] : 'À choisir', val(it) ?? '', p ? p.v : '', p ? verse(it) : '', p ? Number(p.v) - verse(it) : '', p ? p.s : '', p0 && p0.l ? p0.l : '', p0 && p0.l ? (p0.ok ? 'oui' : 'non') : '', of.p ?? '', of.s ?? '', it.lo, it.hi].map(c).join(';')); });
  const T = totals(); lignes.push('');
  lignes.push([c('Total prévu'), '', '', c(Math.round(T.t)), c(Math.round(T.eng)), c(Math.round(T.ver)), c(Math.round(T.eng - T.ver)), '', '', '', '', '', c('Plafond'), c(st.plafond)].join(';'));
  lignes.push([c('Reste à engager'), '', '', c(Math.round(T.rest))].join(';'));
  lignes.push([c('Reste à payer (total)'), '', '', c(Math.round(T.t - T.ver))].join(';'));
  return '﻿' + lignes.join('\r\n');
}
function lier(e) { st = e; L = items(); return L; }
return { BASE, PIECES, vide, propre, fusion3, fmt, arr50, lier, get L() { return L; }, supprimes, estSupprime, protege, val, paye, engage, verse, dfr, enRetard, label, totals, resume, pistes, libre, prochain, jour, exportClaude, planMaj, recherches, csv };
})();

const atelier = (function () {
let st = { v: {}, k: {} };
const M=[
['Entrée et cuisine','porte_entree','Largeur de la porte d’entrée','Passage libre entre les deux montants, porte ouverte.',100],
['Entrée et cuisine','cuis_retour','Mur cuisine côté entrée (retour)','Du coin de la cuisine jusqu’au bord de l’ouverture d’entrée, le long du mur du couloir.',200],
['Entrée et cuisine','cuis_long','Mur cuisine long','Du mur du couloir jusqu’à la fin du plan de travail, le long du mur extérieur.',245],
['Entrée et cuisine','cuis_prof','Profondeur du plan de travail','Du mur au bord avant du plan.',60],
['Entrée et cuisine','cuis_haut','Hauteur du plan de travail','Du sol au-dessus du plan.',90],
['Entrée et cuisine','cuis_credence','Hauteur crédence','Du plan de travail au bas des meubles hauts.',65],
['Entrée et cuisine','cuis_frigo','Largeur de la colonne frigo','Bord à bord.',60],
['Salon','sal_canape_total','Mur canapé total, d’un seul tenant','Du mur du couloir jusqu’au mur de la fenêtre, sans s’arrêter (mesure clé : 23 cm d’écart à vérifier).',655],
['Salon','sal_canape_libre','Mur canapé libre (zone papier peint)','De la fin du plan de travail jusqu’au mur de la fenêtre.',410],
['Salon','sal_tv_total','Mur TV total côté salon','Du mur du couloir jusqu’au mur de la fenêtre, le long du mur TV.',632],
['Salon','sal_passage','Passage vers le dégagement','Du mur du couloir jusqu’au début du mur TV (l’ouverture vers la chambre).',112],
['Salon','sal_mur_tv','Longueur du mur TV','Du début du mur TV jusqu’au mur de la fenêtre.',520],
['Salon','sal_larg_fen','Largeur du séjour côté fenêtre','Du mur TV au mur du canapé, à 50 cm de la fenêtre.',300],
['Salon','sal_larg_cuis','Largeur du séjour côté cuisine','Du mur TV au bord du plan de travail de la cuisine.',240],
['Salon','sal_hsp','Hauteur sous plafond','Du sol au plafond, au milieu du salon.',262],
['Salon','fen_larg','Fenêtre du salon : largeur','Largeur de l’ouverture (tableau à tableau).',150],
['Salon','fen_allege','Fenêtre : hauteur d’allège','Du sol jusqu’au bas de la fenêtre (0 si porte-fenêtre).',null],
['Salon','fen_haut','Fenêtre : hauteur','Du bas au haut de l’ouverture.',null],
['Salon','fen_pos','Fenêtre : distance au mur TV','Du mur TV jusqu’au bord de la fenêtre.',75],
['Salon — mur TV','tv_claustra_deb','Début du claustra','Depuis le début du mur TV (côté entrée) jusqu’au bord du claustra.',55],
['Salon — mur TV','tv_claustra_larg','Largeur du claustra','Bord à bord.',68],
['Salon — mur TV','tv_marbre_deb','Début du marbre','Depuis le début du mur TV jusqu’au bord du marbre.',90],
['Salon — mur TV','tv_marbre_larg','Largeur du marbre','Bord à bord.',230],
['Salon — mur TV','tv_marbre_bas','Bas du marbre','Du sol au bas du marbre (limite haute du caisson).',62],
['Salon — mur TV','tv_marbre_haut','Haut du marbre','Du sol au haut du marbre.',187],
['Salon — mur TV','tv_boitier_pos','Axe du boîtier TV','Depuis le début du mur TV jusqu’au centre du boîtier TV.',190],
['Salon — mur TV','tv_boitier_h','Hauteur du boîtier TV','Du sol au centre du boîtier.',130],
['Salon — mur TV','tv_prise_h','Hauteur de la prise sous le marbre','Du sol au centre de la prise.',49],
['Salon — mur TV','tv_prise_pos','Position de la prise','Depuis le début du mur TV jusqu’au centre de la prise.',190],
['Dégagement et SDB','deg_larg','Largeur du dégagement','D’un mur à l’autre.',110],
['Dégagement et SDB','deg_long','Longueur du dégagement','Du mur du couloir jusqu’à la porte de la chambre.',140],
['Dégagement et SDB','deg_gaine','Gaine technique à l’entrée du dégagement ?','Un caisson en saillie (environ 100 × 50) au début du dégagement.','yn'],
['Dégagement et SDB','sdb_larg','SDB : largeur','D’un mur à l’autre, côté lavabo.',195],
['Dégagement et SDB','sdb_prof','SDB : profondeur','Du mur d’entrée au mur du fond.',140],
['Dégagement et SDB','sdb_douche','Douche : longueur','Côté long du bac.',110],
['Dégagement et SDB','sdb_porte','Porte de la SDB','Passage libre.',70],
['Chambre','ch_mur_tv','Mur TV de la chambre','De l’angle de la baie jusqu’au mur du couloir (porte comprise).',360],
['Chambre','ch_porte_dist','Mur TV → montant de la porte','Du mur TV jusqu’au premier montant de la porte de la chambre.',6],
['Chambre','ch_porte','Largeur de la porte chambre','Passage libre.',90],
['Chambre','ch_tete','Mur tête de lit','De l’angle côté placard jusqu’à l’angle côté baie.',300],
['Chambre','ch_larg_porte','Largeur chambre côté porte','Du mur TV au mur opposé, près de la porte.',314],
['Chambre','ch_larg_baie','Largeur chambre côté baie','Du mur TV au mur opposé, près de la baie.',314],
['Chambre','ch_hsp','Hauteur sous plafond','Du sol au plafond.',262],
['Chambre','ch_placard_larg','Placard : largeur','Bord à bord des portes coulissantes.',210],
['Chambre','ch_placard_prof','Placard : profondeur','Du mur à la face des portes.',60],
['Chambre','ch_baie_larg','Baie : largeur','Ouverture totale de la baie coulissante.',234],
['Chambre','ch_baie_pos','Baie : distance au mur TV','Du mur TV au bord de la baie.',40],
['Chambre','ch_baie_haut','Baie : hauteur','Du sol au haut de l’ouverture de la baie.',null],
['Chambre','ch_prise_tv_pos','Prise TV chambre : position','Depuis l’angle de la baie le long du mur TV (vide si aucune prise).',null],
['Chambre','ch_prise_tv_h','Prise TV chambre : hauteur','Du sol au centre de la prise.',null],
['Chambre','ch_prise_lit_g','Prise côté placard (chevet) : position','Depuis l’angle côté placard, le long du mur tête de lit.',null],
['Chambre','ch_prise_lit_d','Prise côté baie (chevet) : position','Depuis l’angle côté placard, le long du mur tête de lit.',null],
['Chambre','ch_inter','Interrupteur : position','Depuis l’angle le plus proche, et noter la hauteur en remarque.',null],
['Balcon','bal_larg','Balcon : longueur totale','Le long de la façade, d’un mur à l’autre (niche gauche + partie devant la baie + niche droite).',314],
['Balcon','bal_prof','Balcon : profondeur','De la façade au garde-corps.',110],
['Balcon','bal_long_baie','Balcon : du mur côté siphon à la niche droite','Le long de la façade : du mur côté siphon jusqu’au début de la niche droite (niche gauche + partie devant la baie).',null],
['Balcon','bal_niche_g','Balcon : niche gauche, largeur','La niche côté siphon (à gauche sur le plan) : sa largeur le long de la façade.',null],
['Balcon','bal_pilier','Balcon : niche droite (sndoq), largeur','La niche à l’autre bout (à droite sur le plan) : sa largeur le long de la façade.',null],
['Balcon','bal_bout','Balcon : niches, profondeur','Dans une niche : de la façade jusqu’au garde-corps (les deux niches ont la même).',null],
].map(r=>({zone:r[0],id:r[1],label:r[2],how:r[3],exp:r[4]==='yn'?null:r[4],yn:r[4]==='yn'}));

const G={porte_entree:[2.20,0.10,3.20,0.10],cuis_retour:[0.20,0.95,2.20,0.95],cuis_long:[0.95,0.20,0.95,2.65],cuis_prof:[0.20,1.60,0.80,1.60],
cuis_haut:{a:[0.20,0.80,0.80,2.65],h:[0,90]},cuis_credence:{a:[0.20,0.80,0.80,2.65],h:[90,155]},cuis_frigo:[1.60,0.50,2.20,0.50],
sal_canape_total:[0.30,0.20,0.30,6.52],sal_canape_libre:[0.30,2.65,0.30,6.52],sal_tv_total:[3.08,0.20,3.08,6.52],sal_passage:[3.08,0.20,3.08,1.32],
sal_mur_tv:[3.08,1.32,3.08,6.52],sal_larg_fen:[0.20,6.05,3.20,6.05],sal_larg_cuis:[0.80,2.00,3.20,2.00],sal_hsp:{p:[1.70,4.40],h:[0,262]},
fen_larg:[0.95,6.67,2.45,6.67],fen_allege:{a:[0.95,6.52,2.45,6.82],h:[0,90]},fen_haut:{a:[0.95,6.52,2.45,6.82],h:[90,215]},fen_pos:[2.45,6.40,3.20,6.40],
tv_claustra_deb:[3.06,1.32,3.06,1.87],tv_claustra_larg:[3.06,1.87,3.06,2.55],tv_marbre_deb:[3.06,1.32,3.06,2.22],tv_marbre_larg:[3.06,2.22,3.06,4.52],
tv_marbre_bas:{a:[3.10,2.22,3.20,4.52],h:[0,62]},tv_marbre_haut:{a:[3.10,2.22,3.20,4.52],h:[0,187]},tv_boitier_pos:[3.06,1.32,3.06,3.22],
tv_boitier_h:{p:[3.14,3.22],h:[0,130]},tv_prise_h:{p:[3.14,3.22],h:[0,49]},tv_prise_pos:[3.06,1.32,3.06,3.22],
deg_larg:[3.30,0.90,4.39,0.90],deg_long:[3.85,0.20,3.85,1.62],deg_gaine:{a:[3.30,0.20,4.30,0.70]},
sdb_larg:[4.49,1.05,6.44,1.05],sdb_prof:[5.10,0.20,5.10,1.60],sdb_douche:[6.32,0.50,6.32,1.60],sdb_porte:[4.44,0.80,4.44,1.50],
ch_mur_tv:[3.42,1.70,3.42,5.30],ch_porte_dist:[3.30,1.88,3.36,1.88],ch_porte:[3.36,1.66,4.26,1.66],ch_tete:[6.32,2.30,6.32,5.30],
ch_larg_porte:[3.30,2.45,6.44,2.45],ch_larg_baie:[3.30,5.15,6.44,5.15],ch_hsp:{p:[4.90,3.80],h:[0,262]},
ch_placard_larg:[4.34,2.40,6.44,2.40],ch_placard_prof:[5.40,1.70,5.40,2.30],ch_baie_larg:[3.83,5.45,5.65,5.45],ch_baie_pos:[3.30,5.22,3.83,5.22],ch_baie_haut:{a:[3.83,5.30,5.65,5.60],h:[0,215]},
ch_prise_tv_pos:[3.42,5.30,3.42,3.10],ch_prise_tv_h:{p:[3.36,3.10],h:[0,40]},ch_prise_lit_g:[6.32,2.30,6.32,2.62],ch_prise_lit_d:[6.32,2.30,6.32,4.98],
ch_inter:{p:[4.32,1.90],h:[0,110]},bal_larg:[3.45,6.72,6.44,6.72],bal_prof:[4.20,5.60,4.20,6.90],bal_long_baie:[3.45,5.72,5.86,5.72],bal_niche_g:[3.45,5.72,4.03,5.72],bal_pilier:[5.86,5.72,6.44,5.72],bal_bout:[6.30,5.60,6.30,6.90]};
//  v2.3 — relevés faits sur photos (10/12/2026) : Finance les inscrit une fois dans le relevé s'ils n'y sont pas encore
const PHOTO={bal_long_baie:240,bal_niche_g:58,bal_pilier:58,bal_bout:130};
const CAPS={bal_larg:'Balcon = niche gauche (58) + partie devant la baie + niche droite (58)',bal_long_baie:'Du mur côté siphon jusqu’à la niche droite',bal_niche_g:'Niche gauche, côté siphon',bal_pilier:'Niche droite (sndoq), à l’autre bout',bal_bout:'Les niches font toute la profondeur du balcon',sal_canape_total:'Mur extérieur gauche, entrée en haut, fenêtre en bas',ch_mur_tv:'Mur partagé avec le salon',ch_tete:'Mur extérieur, derrière la tête de lit'};
const WALLS=[[0,0,6.64,0.20],[0,0,0.20,6.82],[6.44,0,6.64,6.80],[0,6.52,3.30,6.82],[3.20,1.32,3.30,6.52],[4.39,0.20,4.49,1.60],[4.39,1.60,6.44,1.70],[3.30,1.62,4.34,1.70],[4.28,1.70,4.34,2.30],[3.30,5.30,6.44,5.60]];
//  balcon réel (photos du 10/12, v37.203) : 299 × 130 le long de la façade, calé sur le mur extérieur ; DEUX niches de 58 × 130, une à chaque bout
//  (gauche côté siphon, droite = le sndoq) ; entre elles, la partie devant la baie (299 − 2 × 58 = 183).
//  baie de la chambre dessinée au relevé : 182 cm à 53 cm du mur TV.
const BALC=[3.45,5.60,6.44,6.90],NICHES=[[3.45,5.60,4.03,6.90],[5.86,5.60,6.44,6.90]];
const LBL=[['CUISINE',1.45,1.45],['SALON',1.75,4.10],['ENTRÉE',2.70,0.55],['DÉGAG.',3.85,1.20],['S.D.B',5.20,0.75],['CHAMBRE',4.90,3.60],['BALCON',4.65,6.30],['PLACARD',5.40,2.00]];
function planSVG(g){
  const c=v=>Math.round(v*100);let o='';
  const R=(a,f,st,sw)=>`<rect x="${c(a[0])}" y="${c(a[1])}" width="${c(a[2]-a[0])}" height="${c(a[3]-a[1])}" fill="${f}" ${st?`stroke="${st}" stroke-width="${sw||2}"`:''}/>`;
  o+=R([0.20,0.20,6.44,6.52],'var(--bg)');o+=R(BALC,'color-mix(in srgb,var(--mute) 12%,var(--bg))')+NICHES.map(n=>`<rect x="${c(n[0])}" y="${c(n[1])}" width="${c(n[2]-n[0])}" height="${c(n[3]-n[1])}" fill="color-mix(in srgb,var(--mute) 22%,var(--bg))" stroke="var(--mute)" stroke-width="2" stroke-dasharray="8 6"/>`).join('')+R([3.37,5.60,3.45,6.90],'var(--ink)')+R([6.44,6.80,6.64,6.90],'var(--ink)')+R([3.45,6.86,6.44,6.90],'var(--mute)');
  o+=R([0.20,0.20,2.20,0.80],'var(--sand)','var(--mute)',1.5)+R([0.20,0.20,0.80,2.65],'var(--sand)','var(--mute)',1.5);
  o+=R([4.34,1.70,6.44,2.30],'var(--sand)','var(--mute)',1.5)+R([5.71,0.50,6.44,1.60],'none','var(--mute)',1.5);
  WALLS.forEach(w=>o+=R(w,'var(--ink)'));
  o+=R([2.20,0,3.20,0.20],'var(--bg)')+R([4.39,0.80,4.49,1.50],'var(--bg)')+R([3.36,1.62,4.26,1.70],'var(--bg)');
  o+=R([0.95,6.52,2.45,6.82],'#8fc1e3')+R([3.83,5.30,5.65,5.60],'#8fc1e3');
  let bb;
  if(Array.isArray(g)){bb=[Math.min(g[0],g[2]),Math.min(g[1],g[3]),Math.max(g[0],g[2]),Math.max(g[1],g[3])]}
  else if(g.a)bb=g.a.slice();else bb=[g.p[0],g.p[1],g.p[0],g.p[1]];
  let cx=(bb[0]+bb[2])/2,cy=(bb[1]+bb[3])/2,w=Math.max(bb[2]-bb[0]+1.2,2.6),h=Math.max(bb[3]-bb[1]+1.2,2.2);
  if(w/h<1.15)w=h*1.15;
  let x0=Math.max(-0.1,Math.min(6.74-w,cx-w/2)),y0=Math.max(-0.1,Math.min(7.02-h,cy-h/2));
  if(w>6.84){x0=-0.1;w=6.84}if(h>7.12){y0=-0.1;h=7.12}
  const fs=Math.round(Math.max(w,h)*100/16);
  LBL.forEach(([t,x,y])=>{o+=`<text x="${c(x)}" y="${c(y)}" font-size="${fs*0.75}" font-weight="600" fill="var(--mute)" text-anchor="middle" dominant-baseline="central" font-family="Outfit,sans-serif">${t}</text>`});
  NICHES.forEach(n=>{const x=(n[0]+n[2])/2;o+=`<text x="${c(x)}" y="${c(6.25)}" transform="rotate(-90 ${c(x)} ${c(6.25)})" font-size="${fs*0.55}" font-weight="600" fill="var(--mute)" text-anchor="middle" dominant-baseline="central" font-family="Outfit,sans-serif">NICHE</text>`});
  const A='#e25b2c',sw=Math.max(6,fs*0.32);
  if(Array.isArray(g)){const[x1,y1,x2,y2]=g.map(c);const dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,nx=-dy/L*fs*0.5,ny=dx/L*fs*0.5;
    o+=`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${A}" stroke-width="${sw}" stroke-linecap="round"/>`;
    o+=`<line x1="${x1-nx}" y1="${y1-ny}" x2="${x1+nx}" y2="${y1+ny}" stroke="${A}" stroke-width="${sw*0.7}"/><line x1="${x2-nx}" y1="${y2-ny}" x2="${x2+nx}" y2="${y2+ny}" stroke="${A}" stroke-width="${sw*0.7}"/>`;
    o+=`<circle cx="${x1}" cy="${y1}" r="${sw*1.1}" fill="${A}"/><circle cx="${x2}" cy="${y2}" r="${sw*1.1}" fill="${A}"/>`;
    o+=`<text x="${x1}" y="${y1}" dx="${nx*1.9}" dy="${ny*1.9}" font-size="${fs*0.7}" font-weight="700" fill="${A}" text-anchor="middle" dominant-baseline="central" style="paint-order:stroke;stroke:var(--bg);stroke-width:${fs*0.25}px">A</text>`;
    o+=`<text x="${x2}" y="${y2}" dx="${nx*1.9}" dy="${ny*1.9}" font-size="${fs*0.7}" font-weight="700" fill="${A}" text-anchor="middle" dominant-baseline="central" style="paint-order:stroke;stroke:var(--bg);stroke-width:${fs*0.25}px">B</text>`}
  else if(g.a){o+=`<rect x="${c(g.a[0])}" y="${c(g.a[1])}" width="${Math.max(c(g.a[2]-g.a[0]),8)}" height="${Math.max(c(g.a[3]-g.a[1]),8)}" fill="${A}" fill-opacity=".35" stroke="${A}" stroke-width="${sw*0.6}"/>`}
  else{o+=`<circle cx="${c(g.p[0])}" cy="${c(g.p[1])}" r="${fs*0.55}" fill="${A}" fill-opacity=".3" stroke="${A}" stroke-width="${sw*0.6}"/><circle cx="${c(g.p[0])}" cy="${c(g.p[1])}" r="${sw}" fill="${A}"/>`}
  return {vb:`${c(x0)} ${c(y0)} ${c(w)} ${c(h)}`,svg:o};
}
//  v2.2 — le grand plan coté : une pièce (ou tout l'appartement), TOUTES ses cotes dessinées et cliquables.
//  cotes : [{id, ton:'ok'|'warn'|'bad'|'vide', txt}] ; sel : id choisi ; petit : écran de téléphone (texte plus gros)
const escP=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TONS={ok:'#059669',warn:'#d97706',bad:'#e11d48',vide:'#94a3b8',sel:'#4f46e5'};
function planGeneral(cotes,sel,petit){
  const c=v=>Math.round(v*100),bbG=g=>Array.isArray(g)?[Math.min(g[0],g[2]),Math.min(g[1],g[3]),Math.max(g[0],g[2]),Math.max(g[1],g[3])]:g.a?g.a.slice():[g.p[0],g.p[1],g.p[0],g.p[1]];
  let bx=null;cotes.forEach(k=>{const g=G[k.id];if(!g)return;const b=bbG(g);bx=bx?[Math.min(bx[0],b[0]),Math.min(bx[1],b[1]),Math.max(bx[2],b[2]),Math.max(bx[3],b[3])]:b});
  if(!bx)bx=[0,0,6.64,6.90];
  let w=Math.max(bx[2]-bx[0]+1.0,2.4),h=Math.max(bx[3]-bx[1]+1.0,2.4);const cx=(bx[0]+bx[2])/2,cy=(bx[1]+bx[3])/2;
  if(w>6.94)w=6.94;if(h>7.22)h=7.22;
  const x0=Math.max(-0.15,Math.min(6.79-w,cx-w/2)),y0=Math.max(-0.15,Math.min(7.07-h,cy-h/2));
  const fs=Math.round(Math.max(w,h)*100/(petit?22:44));
  const R=(a,f,s,sw)=>`<rect x="${c(a[0])}" y="${c(a[1])}" width="${c(a[2]-a[0])}" height="${c(a[3]-a[1])}" fill="${f}" ${s?`stroke="${s}" stroke-width="${sw||2}"`:''}/>`;
  let o=R([0.20,0.20,6.44,6.52],'#ffffff')+R(BALC,'#f1f5f9')+NICHES.map(n=>`<rect x="${c(n[0])}" y="${c(n[1])}" width="${c(n[2]-n[0])}" height="${c(n[3]-n[1])}" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2" stroke-dasharray="8 6"/>`).join('')+R([3.37,5.60,3.45,6.90],'#1e293b')+R([6.44,6.80,6.64,6.90],'#1e293b')+R([3.45,6.86,6.44,6.90],'#64748b');
  o+=R([0.20,0.20,2.20,0.80],'#f8fafc','#cbd5e1',1.5)+R([0.20,0.20,0.80,2.65],'#f8fafc','#cbd5e1',1.5)+R([4.34,1.70,6.44,2.30],'#f8fafc','#cbd5e1',1.5)+R([5.71,0.50,6.44,1.60],'none','#cbd5e1',1.5);
  WALLS.forEach(a=>o+=R(a,'#1e293b'));
  o+=R([2.20,0,3.20,0.20],'#ffffff')+R([4.39,0.80,4.49,1.50],'#ffffff')+R([3.36,1.62,4.26,1.70],'#ffffff');
  o+=R([0.95,6.52,2.45,6.82],'#93c5fd')+R([3.83,5.30,5.65,5.60],'#93c5fd');
  LBL.forEach(([t,x,y])=>{o+=`<text x="${c(x)}" y="${c(y)}" font-size="${fs*0.8}" font-weight="800" fill="#cbd5e1" text-anchor="middle" dominant-baseline="central" letter-spacing="2">${t}</text>`});
  NICHES.forEach(n=>{const x=(n[0]+n[2])/2;o+=`<text x="${c(x)}" y="${c(6.25)}" transform="rotate(-90 ${c(x)} ${c(6.25)})" font-size="${fs*0.7}" font-weight="800" fill="#94a3b8" text-anchor="middle" dominant-baseline="central" letter-spacing="1">NICHE</text>`});
  //  les cotes parallèles qui se chevauchent sont décalées en couloirs ; chacune s'écarte du mur le plus proche
  const pris=[],pts={},lane=0.17;
  const cote=(k)=>{const g=G[k.id];if(!g)return'';const choisi=k.id===sel,col=choisi?TONS.sel:TONS[k.ton]||TONS.vide,op=sel&&!choisi?0.6:1,sw=choisi?fs*0.22:fs*0.12;
    const lab=(x,y,rot)=>`<text x="${x}" y="${y}" ${rot?`transform="rotate(-90 ${x} ${y})"`:''} font-size="${choisi?fs*1.05:fs*0.85}" font-weight="800" fill="${col}" text-anchor="middle" dominant-baseline="central" style="paint-order:stroke;stroke:#fff;stroke-width:${fs*0.35}px;stroke-linejoin:round">${escP(k.txt)}</text>`;
    let s='';
    if(Array.isArray(g)){
      let[x1,y1,x2,y2]=g;const vert=Math.abs(x2-x1)<Math.abs(y2-y1),pos=vert?x1:y1,a=Math.min(vert?y1:x1,vert?y2:x2),b=Math.max(vert?y1:x1,vert?y2:x2);
      let sg=1;WALLS.forEach(W=>{const wa=vert?W[0]:W[1],wb=vert?W[2]:W[3],oa=vert?W[1]:W[0],ob=vert?W[3]:W[2];if(pos>=wa-0.3&&pos<=wb+0.3&&ob>a&&oa<b&&Math.abs(pos-(wa+wb)/2)<0.3)sg=(wa+wb)/2>pos?-1:1});
      let n=0;while(pris.some(p=>p.vert===vert&&Math.abs(p.pos-(pos+sg*n*lane))<lane*0.8&&p.b>a+0.02&&p.a<b-0.02))n++;
      const pp=pos+sg*n*lane;pris.push({vert,pos:pp,a,b});
      if(vert){x1=x2=pp}else{y1=y2=pp}
      const X1=c(x1),Y1=c(y1),X2=c(x2),Y2=c(y2),t=fs*0.45,mx=(X1+X2)/2,my=(Y1+Y2)/2,dl=sg*fs*0.75;
      s+=`<line x1="${X1}" y1="${Y1}" x2="${X2}" y2="${Y2}" stroke="${col}" stroke-width="${sw}" ${k.ton==='vide'&&!choisi?`stroke-dasharray="${fs*0.4} ${fs*0.3}"`:''} stroke-linecap="round"/>`;
      s+=vert?`<line x1="${X1-t}" y1="${Y1}" x2="${X1+t}" y2="${Y1}" stroke="${col}" stroke-width="${sw}"/><line x1="${X2-t}" y1="${Y2}" x2="${X2+t}" y2="${Y2}" stroke="${col}" stroke-width="${sw}"/>`
             :`<line x1="${X1}" y1="${Y1-t}" x2="${X1}" y2="${Y1+t}" stroke="${col}" stroke-width="${sw}"/><line x1="${X2}" y1="${Y2-t}" x2="${X2}" y2="${Y2+t}" stroke="${col}" stroke-width="${sw}"/>`;
      s+=`<line x1="${X1}" y1="${Y1}" x2="${X2}" y2="${Y2}" stroke="transparent" stroke-width="${fs*1.6}"/>`;
      s+=vert?lab(mx+dl,my,true):lab(mx,my+dl,false);
    }else{
      const ctr=g.a?[(g.a[0]+g.a[2])/2,(g.a[1]+g.a[3])/2]:g.p,key=ctr.map(v=>v.toFixed(2)).join(','),i=pts[key]=(pts[key]||0)+1;
      if(g.a)s+=`<rect x="${c(g.a[0])}" y="${c(g.a[1])}" width="${Math.max(c(g.a[2]-g.a[0]),8)}" height="${Math.max(c(g.a[3]-g.a[1]),8)}" fill="${col}" fill-opacity="${choisi?0.25:0.1}" stroke="${col}" stroke-width="${sw*0.8}" stroke-dasharray="${fs*0.3} ${fs*0.2}"/>`;
      else s+=`<circle cx="${c(g.p[0])}" cy="${c(g.p[1])}" r="${fs*0.3}" fill="${col}"/>`;
      const lx=c(ctr[0]),ly=c(ctr[1])+(i-1)*fs*1.15-(g.a?0:fs*0.9);
      s+=`<rect x="${lx-fs*1.6}" y="${ly-fs*0.6}" width="${fs*3.2}" height="${fs*1.2}" fill="transparent"/>`+lab(lx,ly,false).replace('<text ','<text font-style="italic" ');
    }
    return {s:`<g data-cote="${k.id}" style="cursor:pointer;opacity:${op}">${s}</g>`,choisi}};
  const L=cotes.map(cote).filter(Boolean);
  o+=L.filter(x=>!x.choisi).map(x=>x.s).join('')+L.filter(x=>x.choisi).map(x=>x.s).join('');
  return {vb:`${c(x0)} ${c(y0)} ${c(w)} ${c(h)}`,svg:o};
}
function elevSVG(h){const H=262,top=20,bot=280,Y=v=>bot-(v/H)*(bot-top),A='#e25b2c';
  let o=`<rect x="14" y="${top}" width="70" height="${bot-top}" fill="var(--sand)" stroke="var(--line)"/><line x1="4" y1="${bot}" x2="92" y2="${bot}" stroke="var(--ink)" stroke-width="4"/><line x1="4" y1="${top}" x2="92" y2="${top}" stroke="var(--mute)" stroke-width="2"/>`;
  o+=`<text x="48" y="${bot+14}" font-size="11" fill="var(--mute)" text-anchor="middle" font-family="Inter,sans-serif">sol</text><text x="48" y="${top-7}" font-size="11" fill="var(--mute)" text-anchor="middle" font-family="Inter,sans-serif">plafond</text>`;
  const y1=Y(h[0]),y2=Y(h[1]);
  o+=`<line x1="48" y1="${y1}" x2="48" y2="${y2}" stroke="${A}" stroke-width="5" stroke-linecap="round"/><line x1="32" y1="${y1}" x2="64" y2="${y1}" stroke="${A}" stroke-width="3"/><line x1="32" y1="${y2}" x2="64" y2="${y2}" stroke="${A}" stroke-width="3"/>`;
  o+=`<path d="M48 ${y2} l-7 12 h14z" fill="${A}"/><text x="48" y="${(y1+y2)/2}" font-size="12" font-weight="700" fill="${A}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 48 ${(y1+y2)/2})" style="paint-order:stroke;stroke:var(--sand);stroke-width:4px" font-family="Outfit,sans-serif">hauteur</text>`;
  return o}

//  ── LES MEUBLES : leurs dimensions (cm) se règlent dans l'onglet « 2. Meubles » ; seules les valeurs MODIFIÉES sont gardées
//  (st.k, sur le serveur comme les mesures). Les identifiants ne changent jamais (ils sont dans l'export JSON).
const MEUBLES=[
 ['Coiffeuse',[['coif_L','Longueur',70],['coif_P','Profondeur',35],['coif_H','Hauteur',18],['coif_top','Hauteur du dessus depuis le sol',75],['coif_d','Distance minimale à l’angle de la baie',10]]],
 ['Meuble TV',[['mtv_L','Longueur',130],['mtv_P','Profondeur',30],['mtv_H','Hauteur',18],['mtv_bas','Hauteur du bas depuis le sol',73],['tv_dep','Dépassement du meuble à droite de la TV',11]]],
 ['TV',[['tv_L','Largeur',97],['tv_H','Hauteur',56],['tv_bas','Hauteur du bas depuis le sol',113]]],
 ['Lit (sommier coffre)',[['lit_L','Largeur',172],['lit_lg','Longueur',210],['lit_H','Hauteur totale',28],['socle','Socle',5]]],
 ['Matelas',[['mat_L','Largeur',160],['mat_lg','Longueur',200],['mat_H','Hauteur',22]]],
 ['Tête de lit',[['tete_H','Hauteur',125],['tete_ep','Épaisseur',8]]],
 ['Chevets',[['chev_D','Diamètre',45],['chev_H','Hauteur',52],['chev_gap','Écart avec le lit',3]]],
 ['Moulures',[['m_marge','Marge aux angles',10],['m_cote','Largeur des cadres de côté',33],['m_gap','Écart entre les cadres',12],['m_bas','Distance au sol et au plafond',20],['barre','Longueur d’une barre',244]]],
 ['Suspension',[['susp_bas','Hauteur du bas depuis le sol',200],['susp_mur','Distance au mur tête de lit',105]]],
 ['Canapé',[['can_L','Longueur',256],['can_P','Profondeur',100],['mer_P','Méridienne : longueur',165],['mer_L','Méridienne : largeur',98],['can_gap','Écart au mur de la fenêtre',14]]],
 ['Table',[['table_D','Diamètre',90],['table_encombrement','Encombrement avec chaises rentrées',140]]],
].flatMap(([groupe,L])=>L.map(([id,libelle,defaut])=>({id,groupe,libelle,defaut})));
const DEF=Object.fromEntries(MEUBLES.map(m=>[m.id,m.defaut]));
const copieK=r=>{const o={};for(const id in r||{}){const x=Number(r[id]);if(id in DEF&&isFinite(x)&&x>=0&&x<=999.5)o[id]=Math.round(x*2)/2}return o};
const pareil=(a,b)=>String(a?a.val??'':'')===String(b?b.val??'':'')&&String(a&&a.note||'')===String(b&&b.note||'');
const copie=r=>{const o={};for(const k in r||{}){const x=r[k];if(x&&typeof x==='object'){o[k]={val:String(x.val??'')};if(x.note)o[k].note=String(x.note);if(x.maj)o[k].maj=String(x.maj)}}return o};
//  fusion à trois : le serveur (r), plus ce que cet appareil a changé (l) depuis la base commune (b)
const fusion3=(b,l,r)=>{const o=copie(r);b=b||{};for(const k of new Set([...Object.keys(b),...Object.keys(l)]))if(!pareil(b[k],l[k])){if(l[k])o[k]=l[k];else delete o[k]}return o};
//  la même fusion pour les meubles modifiés (une valeur par identifiant ; effacée ici = remise au défaut ici)
const fusionK=(b,l,r)=>{const o=copieK(r);b=b||{};for(const k of new Set([...Object.keys(b),...Object.keys(l)]))if(b[k]!==l[k]){if(l[k]===undefined)delete o[k];else o[k]=l[k]}return o};
const val=m=>st.v[m.id];
const num=x=>Number(String(x).replace(',','.'));
const dev=m=>{const x=val(m);if(!x||m.yn||x.val===''||x.val==null||m.exp==null||isNaN(num(x.val)))return null;return Math.round((num(x.val)-m.exp)*10)/10};
const cls=d=>d==null?'':Math.abs(d)<=3?'ok':Math.abs(d)<=10?'warn':'bad';
const done=m=>{const x=val(m);return !!(x&&x.val!==''&&x.val!=null&&(m.yn||!isNaN(num(x.val))))};
const fv=v=>String(v??'').replace('.',',');
const fd=d=>d==null?'':(d===0?'pile le plan ✓':(d>0?'+':'')+String(d).replace('.',',')+' cm'+(Math.abs(d)<=3?' ✓':''));function lier(e) { st = e || { v: {}, k: {} }; if (!st.v) st.v = {}; if (!st.k) st.k = {}; }
const zones = [...new Set(M.map(m => m.zone))];
return { M, G, CAPS, PHOTO, planSVG, planGeneral, elevSVG, MEUBLES, DEF, zones, copie, copieK, fusionV: fusion3, fusionK, val, num, dev, cls, done, fv, fd, lier };
})();
window.StudioCore = { version: '2.4', budget, atelier };
})();
