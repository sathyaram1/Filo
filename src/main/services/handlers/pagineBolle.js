// Le pagine nelle bolle della chat (#2385): la home dice dove stanno e risponde alle conferme. Solo pagine di Filo in una
// scheda o accanto a un sito: un sito non posa pagine e non risponde per l'utente. Regole: src/main/pagineNelleBolle.js.

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const isFilo = (origin) => String(origin || '').startsWith('filo://');
  const pagineDi = (sender, origin) => {
    if (!isFilo(origin) || !sender || !sender.wc || !(sender.tab || sender.accanto) || sender.strato) return null;
    const tabs = sender.win && sender.win._filoTabs;
    return (tabs && tabs.pagineBolle) || null;
  };

  on(MSG.PAGINE_BOLLE_POSA, async (msg, sender, origin) => {
    const p = pagineDi(sender, origin);
    if (!p) return { ok: false, error: 'forbidden' };
    await p.posaDa(sender.wc, msg && msg.pagine);
    return { ok: true };
  });

  on(MSG.PAGINE_BOLLE_RIPROVA, async (msg, sender, origin) => {
    const p = pagineDi(sender, origin);
    return p ? { ok: p.riprova(sender.wc, String((msg && msg.id) || '')) } : { ok: false, error: 'forbidden' };
  });

  on(MSG.PAGINE_BOLLE_CONFERMA_ESITO, async (msg, sender, origin) => {
    if (!pagineDi(sender, origin)) return { ok: false, error: 'forbidden' };
    return { ok: require('../portaPagine').rispostaConferma(sender.wc, msg && msg.id, !!msg && msg.ok === true) };
  });
};
