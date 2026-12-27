// Il link a un video che il sito non dà più (#3491): al posto della pagina d'errore del sito, la frase di Filo, «Riprova» e
// la copia tenuta, se c'è. Si carica solo sulle pagine che il sito ha dato con un errore; se era un video lo dice il main.

(function (global) {
  'use strict';

  const UI = global.SN_FILO_UI;
  const { MSG } = global.SN_MSG;
  const { el } = global.SN_LETTORE_PANNELLI;
  const op = (nome, dati = {}) => Promise.resolve(chrome.runtime.sendMessage({ type: MSG.LETTORE_VIDEO, op: nome, ...dati })).catch(() => null);

  op('assente', { codice: performance.getEntriesByType('navigation')[0].responseStatus }).then((r) => { if (r && r.ok) mostra(r); });

  function mostra(info) {
    const { host, radice } = UI.stratoChiuso('position:fixed;inset:0;z-index:2147483640;', UI.fogliChiusi(['theme.css', 'lettore.css']));
    const quadro = el('div', 'lv-quadro lv-assente');
    const centro = el('div', 'lv-centro');
    centro.append(el('div', 'lv-centro-testo', info.tolto ? 'Il video non c’è più a questo indirizzo.' : 'Il sito non dà più il video a questo indirizzo: il collegamento può essere scaduto.'));
    const tasti = el('div', 'lv-centro-tasti');
    const tasto = (nome, fai) => {
      const b = el('button', 'lv-tasto', nome);
      b.addEventListener('click', (e) => { if (e.isTrusted) fai(); });
      tasti.append(b);
    };
    tasto('Riprova', () => location.reload());
    if (info.tenuta) {
      tasto('Apri la copia nei Download', () => op('apri-tenuta').then((r) => {
        if (!r || !r.ok) global.SN_POPUP.showToast((r && r.error) || 'La copia non si apre: cercala nei Download.');
      }));
    }
    // Un altro errore può essere una pagina che serve, come un accesso.
    if (!info.tolto) tasto('Vedi la pagina del sito', () => host.remove());
    centro.append(tasti);
    quadro.append(centro);
    radice.append(quadro);
    document.documentElement.append(host);
    if (info.nome) document.title = info.nome;
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
