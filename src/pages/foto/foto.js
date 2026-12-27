// La pagina delle foto (#2347, #3489): una foto nel lettore. Dal tasto destro di un'immagine arriva col gettone nell'indirizzo,
// un file del computer con `?f=`: i byte li tiene il main, il lettore è src/shared/fotoVista.js.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const assente = document.getElementById('assente');
  const lettore = window.SN_FOTO_VISTA.crea({ radice: document.getElementById('lettore') });
  lettore.img.id = 'foto';
  const gettone = decodeURIComponent(location.hash.slice(1));

  async function carica() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.FOTO_LEGGI, gettone }); } catch (_) { r = null; }
    if (!r || !r.ok || !r.dataUrl) { assente.hidden = false; return; }
    const nome = String(r.nome || '');
    document.title = nome || 'Foto';
    let url = r.dataUrl;
    try { url = URL.createObjectURL(await (await fetch(r.dataUrl)).blob()); } catch (_) {}
    lettore.img.alt = nome;
    lettore.apri({ src: url, nome });
  }

  // «Modifica» dal tasto destro sulla foto di questa pagina: gli strumenti ci sono già, si allarga la colonna.
  document.addEventListener('filo-ritocca', (e) => {
    e.preventDefault();
    lettore.colonna.apri();
  });

  carica();
})();
