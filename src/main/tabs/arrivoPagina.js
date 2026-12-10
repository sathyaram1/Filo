// Da quando c'è la pagina in vista nella scheda (#826.1): cambia solo con l'arrivo di un documento nuovo, e un passo
// nella cronologia riprende l'ora di quella voce, o dice che non si sa. Pura, senza Electron: tabs.js la applica.
// Sentinella: tests/unit/arrivoPagina.test.mjs.

'use strict';

// Le voci ricordate di una scheda: una mappa che si sposta coi filtri o un sito che riscrive l'indirizzo a ogni gesto
// ne fanno migliaia, e oltre il tetto si scordano le più vecchie (tornarci dice «non si sa», non un'ora sbagliata).
const MAX_VOCI = 500;

const senzaAncora = (url) => String(url || '').split('#')[0];

// Una voce è il suo posto nella cronologia della scheda più l'indirizzo, non l'indirizzo solo: la stessa home visitata
// due volte sono due voci con due ore (#1717.1). Senza posto la voce non si ricorda, e tornarci dice «non si sa».
const chiaveDi = (pos, u) => (Number.isInteger(pos) && pos >= 0 && u ? `${pos} ${u}` : '');

// `dal`: null vuol dire arrivata con la scheda. `ignota`: ci si è tornati dalla cronologia senza saperne l'ora.
// Una scheda riaperta dopo un riavvio porta i due valori salvati; il posto lo dà la sua prima navigazione.
function nuovo(url, { dal = null, ignota = false } = {}) {
  return { url: senzaAncora(url), dal: ignota ? null : dal, ignota: !!ignota, chiave: '', voci: new Map() };
}

function ricorda(voci, k, dal) {
  const v = new Map(voci);
  v.delete(k);
  v.set(k, dal);
  while (v.size > MAX_VOCI) v.delete(v.keys().next().value);
  return v;
}

// La pagina in vista occupa la voce `k` con la sua ora.
const occupa = (s, k) => (k ? { ...s, chiave: k, voci: ricorda(s.voci, k, s.ignota ? undefined : s.dal) } : { ...s, chiave: '' });

// `inPagina`: l'indirizzo cambia nella stessa pagina (pushState, ancora); la pagina resta quella arrivata allora.
// `storico`: il documento arriva da un passo nella cronologia. Altrimenti è un arrivo vero: un collegamento, un
// indirizzo scritto, il ricaricamento dopo una pagina d'errore. `pos`: il posto della voce (storia.js, `posizione`).
function naviga(stato, { url, adesso, inPagina = false, storico = false, pos = null } = {}) {
  const s = stato && stato.voci instanceof Map ? stato : nuovo('');
  const u = senzaAncora(url);
  if (!u) return s;
  const k = chiaveDi(pos, u);
  if (inPagina) return occupa({ ...s, url: u }, k);
  if (storico) {
    const nota = !!k && s.voci.has(k) && s.voci.get(k) !== undefined;
    return { url: u, dal: nota ? s.voci.get(k) : null, ignota: !nota, chiave: k, voci: s.voci };
  }
  // Lo stesso documento ricaricato non è un arrivo nuovo.
  if (u === s.url) return occupa(s, k);
  const dal = new Date(Number.isFinite(adesso) ? adesso : Date.now()).toISOString();
  return occupa({ url: u, dal, ignota: false, voci: s.voci }, k);
}

// La voce al posto `da` è stata scartata (Chromium ne tiene 50 per vista): la sua ora si scorda, e le voci dopo
// scendono di un posto con la loro.
function scala(stato, da) {
  if (!stato || !(stato.voci instanceof Map) || !Number.isInteger(da) || da < 0) return stato;
  const sposta = (k) => {
    const m = /^(\d+) ([\s\S]*)$/.exec(k);
    if (!m) return '';
    const p = Number(m[1]);
    return p < da ? k : p === da ? '' : `${p - 1} ${m[2]}`;
  };
  const voci = new Map();
  for (const [k, v] of stato.voci) { const n = sposta(k); if (n) voci.set(n, v); }
  return { ...stato, chiave: stato.chiave ? sposta(stato.chiave) : '', voci };
}

module.exports = { nuovo, naviga, scala, senzaAncora, MAX_VOCI };
