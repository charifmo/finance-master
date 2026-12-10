/* Studio — outils communs au Budget et à l'Atelier (v2.0).
 *   · l'éditeur « dans la liste » : la fiche s'ouvre SOUS la ligne touchée, la page ne saute pas (la ligne reste où elle était) ;
 *   · le mode intégré : dans Finance (iframe, ou ?embed=1), l'en-tête de la page est masqué ;
 *   · prevenirFinance : la page parente (Finance) reçoit les totaux du Studio à chaque enregistrement.
 */
(function () {
  const integre = (() => { try { return window.self !== window.top || /[?&]embed=1\b/.test(location.search); } catch (e) { return true; } })();
  //  intégré à Finance : le thème clair de Finance, jamais le sombre
  if (integre) { document.documentElement.classList.add('embed'); document.documentElement.setAttribute('data-theme', 'light'); }

  //  l'élément est-il visible ? sinon, le moins de défilement possible pour le montrer (jamais « tout en haut de la page »)
  function montrer(el) {
    if (!el) return;
    const r = el.getBoundingClientRect(), h = window.innerHeight;
    if (r.top >= 0 && r.top <= h - 80) return;
    if (r.top < 0) el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    else window.scrollBy({ top: r.top - h * 0.35, behavior: 'instant' });
  }
  //  garde l'élément « ancre » au même endroit de l'écran pendant que fn() redessine (aucun saut de la page).
  //  Si c'est impossible (on est déjà en haut de la page et ce qui est au-dessus a rétréci), on le garde au moins visible.
  function ancrer(sel, fn) {
    const avant = sel ? document.querySelector(sel) : null, t0 = avant ? avant.getBoundingClientRect().top : null;
    fn();
    if (t0 === null) return;
    const apres = document.querySelector(sel);
    if (!apres) return;
    const d = apres.getBoundingClientRect().top - t0;
    if (Math.abs(d) > 0.5) window.scrollBy({ top: d, behavior: 'instant' });   // « instant » : même si la page défile en douceur ailleurs
    if (Math.abs(apres.getBoundingClientRect().top - t0) > 1) montrer(apres);
  }
  function prevenirFinance(message) {
    if (!integre) return;
    try { window.parent.postMessage(message, location.origin); } catch (e) { }
  }
  window.StudioInline = { integre, ancrer, montrer, prevenirFinance };
})();
