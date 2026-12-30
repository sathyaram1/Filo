// Ripiego degli embed di YouTube nella pagina (#755): solo dove la sessione non li devia in rete, l'indirizzo di un
// riquadro si riscrive su youtube-nocookie.com dopo che è partito. Lo accende content/cookies.js; regola in
// shared/youtubeNocookie.js. Un lettore comandato dal sito resta com'è: qui il canale non si adatta.

(function (global) {
  'use strict';

  let acceso = false;
  let srcObserver = null;
  let srcWatched = new WeakSet();

  function riscriviRiquadro(f) {
    const Y = global.SN_YT_NOCOOKIE;
    if (!acceso || !Y || f.__filoNocookie || Y.diYouTube(location.href)) return;
    const next = Y.versoNocookie(f.getAttribute('src') || '', location.href);
    if (!next || Y.comandato(next) || next === f.src) return;
    f.__filoNocookie = true;
    try { f.src = next; } catch (_) {}
  }

  // Un riquadro che riceve l'indirizzo dopo essere entrato (caricamento pigro) si riscrive quando lo riceve.
  function osserva(f) {
    if (srcWatched.has(f)) return;
    try {
      if (!srcObserver) srcObserver = new MutationObserver((rs) => { for (const r of rs) riscriviRiquadro(r.target); });
      srcObserver.observe(f, { attributes: true, attributeFilter: ['src'] });
      srcWatched.add(f);
    } catch (_) {}
  }

  function riscrivi(root) {
    if (!acceso || !root) return;
    let frames = [];
    try { frames = root.nodeName === 'IFRAME' ? [root] : root.querySelectorAll('iframe'); } catch (_) { return; }
    for (const f of frames) {
      riscriviRiquadro(f);
      if (!f.__filoNocookie) osserva(f);
    }
  }

  function accendi(si) {
    acceso = !!si;
    if (acceso) return;
    if (srcObserver) { try { srcObserver.disconnect(); } catch (_) {} srcObserver = null; }
    srcWatched = new WeakSet();
  }

  global.SN_YT_RIPIEGO = { accendi, riscrivi, _acceso: () => acceso };
})(typeof globalThis !== 'undefined' ? globalThis : self);
