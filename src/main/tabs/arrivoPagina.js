// Da quando c'è la pagina in vista nella scheda (#826.1): cambia solo con l'arrivo di un documento nuovo, e un passo
// nella cronologia riprende l'ora di quella voce, o dice che non si sa. Pura, senza Electron: tabs.js la applica.
// Sentinella: tests/unit/arrivoPagina.test.mjs.

'use strict';

// Le voci ricordate di una scheda: una mappa che si sposta coi filtri o un sito che riscrive l'indirizzo a ogni gesto
// ne fanno migliaia, e oltre il tetto si scordano le più vecchie (tornarci dice «non si sa», non un'ora sbagliata).
const MAX_VOCI = 500;

const senzaAncora = (url) => String(url || '').split('#')[0];

// `dal`: null vuol dire arrivata con la scheda. `ignota`: ci si è tornati dalla cronologia senza saperne l'ora.
// Una scheda riaperta dopo un riavvio porta i due valori salvati.
function nuovo(url, { dal = null, ignota = false } = {}) {
  const u = senzaAncora(url);
  const nota = !ignota;
  return { url: u, dal: nota ? dal : null, ignota: !nota, voci: new Map(u ? [[u, nota ? dal : undefined]] : []) };
}

function ricorda(voci, u, dal) {
  const v = new Map(voci);
  v.delete(u);
  v.set(u, dal);
  while (v.size > MAX_VOCI) v.delete(v.keys().next().value);
  return v;
}

// `inPagina`: l'indirizzo cambia nella stessa pagina (pushState, ancora); la pagina resta quella arrivata allora.
// `storico`: il documento arriva da Indietro, Avanti o dall'elenco della cronologia. Altrimenti è un arrivo vero: un
// collegamento, un indirizzo scritto, il ricaricamento dopo una pagina d'errore.
function naviga(stato, { url, adesso, inPagina = false, storico = false } = {}) {
  const s = stato && stato.voci instanceof Map ? stato : nuovo('');
  const u = senzaAncora(url);
  if (!u) return s;
  if (inPagina) return { ...s, url: u, voci: ricorda(s.voci, u, s.ignota ? undefined : s.dal) };
  if (storico) {
    const nota = s.voci.has(u) && s.voci.get(u) !== undefined;
    return { url: u, dal: nota ? s.voci.get(u) : null, ignota: !nota, voci: s.voci };
  }
  // Lo stesso documento ricaricato non è un arrivo nuovo.
  if (u === s.url) return s;
  const dal = new Date(Number.isFinite(adesso) ? adesso : Date.now()).toISOString();
  return { url: u, dal, ignota: false, voci: ricorda(s.voci, u, dal) };
}

module.exports = { nuovo, naviga, senzaAncora, MAX_VOCI };
