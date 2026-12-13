// La pausa del Deck builder (#1592), servita al posto di ogni sua pagina: quando torna visibile (owner rientrato,
// interruttore riacceso) la scheda si riapre da sola sulla pagina vera, come la Bacheca (#3002).
// Prove: tests/in-pausa.spec.mjs.
(function () {
  const MSG = (self.SN_MSG && self.SN_MSG.MSG) || {};
  const rt = self.chrome && chrome.runtime;
  if (!rt || !rt.onMessage) return;
  let riaperta = false;
  function riapri() {
    if (riaperta) return;
    riaperta = true;
    // Aperta per nome, la pausa servirebbe sé stessa a ogni ricarica: si va alla pagina vera.
    if (/\/pausa\.(html|js)$/i.test(location.pathname)) location.replace('filo://decks/decks.html');
    else location.reload();
  }
  rt.onMessage.addListener((msg) => {
    if (msg && msg.type === MSG.IN_PAUSA_CAMBIATO && msg.nome === 'mazzi' && msg.visible === true) riapri();
  });
  // Riaperto fra la risposta del main e l'ascolto qui sopra: l'annuncio è già passato, lo stato no.
  Promise.resolve(rt.sendMessage({ type: MSG.IN_PAUSA_STATO, attendi: true }))
    .then((r) => { if (r && r.ok && r.mazzi && r.mazzi.visible === true) riapri(); })
    .catch(() => {});
})();
