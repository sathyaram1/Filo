// Aiuti delle prove del giro di verifica #757: la lettura chiamata come la chiama il modello, sul mini server.

export async function reteDiProva(app) {
  await app.evaluate(() => {
    const L = globalThis.SN_LETTURA_PAGINE;
    L._cache.clear();
    L._dip.scarica = (url, opts) => fetch(url, opts);
    L._dip.pubblico = async () => {};
  });
}

export const leggi = (app, url) => app.evaluate(async (_e, url) => {
  const r = await globalThis.SN_LETTURA_PAGINE.leggiPagina(url);
  return { ok: r.ok, fonte: r.fonte, testo: String(r.testo || ''), errore: r.errore, dettaglio: r.dettaglio };
}, url);

export const PROSA = 'Questa pagina raccoglie le informazioni pratiche aggiornate ogni settimana dalla redazione, con gli orari, '
  + 'i prezzi e le novità che i lettori ci chiedono più spesso, scritte in modo semplice e verificate sul posto.';
