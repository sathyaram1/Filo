// Pagine finte e la richiesta vera della chat («tutti i commenti di questo indirizzo») per le prove del giro di #3063.

export const doc = (corpo) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Prova</title></head><body>${corpo}</body></html>`;
export const ARTICOLO = '<p>testo dell\'articolo lungo.</p>'.repeat(30);

// La stessa azione che la chat esegue quando il modello chiede tutti i commenti. Il server di prova sta sul computer:
// il controllo della rete di casa qui non c'entra.
export const tuttiICommenti = (app, url) => app.evaluate(async (_e, u) => {
  globalThis.SN_LETTURA_PAGINE._dip.pubblico = async () => {};
  const { output: o } = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url: u, commenti: true });
  return { ok: o.ok, dettaglio: o.dettaglio, testo: String(o.testo || ''), nota: (o.commenti && o.commenti.nota) || '', raccolti: o.commenti ? o.commenti.raccolti : 0 };
}, url);
