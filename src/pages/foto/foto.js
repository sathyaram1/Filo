// La pagina delle foto (#2347): la foto scelta col tasto destro («Modifica») a tutta pagina, con gli strumenti aperti sul
// bordo destro. I byte li tiene il main dietro il gettone dell'indirizzo; il ritocco è src/shared/fotoRitocco.js.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const img = document.getElementById('foto');
  const assente = document.getElementById('assente');
  const vista = window.SN_FOTO_VISTA.crea();
  const gettone = decodeURIComponent(location.hash.slice(1));

  async function carica() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.FOTO_LEGGI, gettone }); } catch (_) { r = null; }
    if (!r || !r.ok || !r.dataUrl) { assente.hidden = false; return; }
    const nome = String(r.nome || '');
    document.title = nome || 'Foto';
    let url = r.dataUrl;
    try { url = URL.createObjectURL(await (await fetch(r.dataUrl)).blob()); } catch (_) {}
    img.alt = nome;
    img.src = url;
    img.hidden = false;
    try { await img.decode(); } catch (_) {}
    vista.apri({ src: url, img, nome });
    // Chi ha chiesto di modificare la foto vuole gli strumenti: aperti subito, finché non clicca altrove.
    const p = vista.pannello();
    if (p) p.apri('tasto');
  }

  // «Modifica» dal tasto destro sulla foto di questa pagina: gli strumenti ci sono già, si aprono.
  document.addEventListener('filo-ritocca', (e) => {
    e.preventDefault();
    const p = vista.pannello();
    if (p) p.apri('tasto');
  });

  carica();
})();
