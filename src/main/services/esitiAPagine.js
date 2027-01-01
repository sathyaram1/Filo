// Gli esiti degli strumenti oltre il tetto, tenuti a pagine per filo(esito) (SPEC-CONTESTO § Gli esiti degli strumenti).
// Solo in memoria, come il testo delle pagine lette: dopo un riavvio la pagina chiesta dice di rifare l'azione.
// Il taglio è SN_FILO_CONTESTO.pagineDellEsito; sentinella tests/unit/esitiAPagine.test.mjs.
const crypto = require('crypto');

// Largo: una pagina persa costa un'azione da rifare, la memoria qualche decina di MB al peggio.
const MAX_ESITI = 200;
const MAX_CARATTERI = 20 * 1000 * 1000;
const deposito = new Map();
let caratteri = 0;

function togli(id) {
  const e = deposito.get(id);
  if (!e) return;
  caratteri -= e.caratteri;
  deposito.delete(id);
}

// Il testo che il modello riceve per un esito: intero sotto il tetto, se no la prima pagina con la riga del seguito.
// `esterno`: l'esito porta testo di altri, e ogni pagina riletta lo ridice alla porta delle uscite.
// L'id nasce dal testo, dal tetto e dalla modalità: lo stesso esito ridà la stessa pagina, e la cache la riusa.
function nelTetto(testo, { tetto, esterno = false, tipo = '', incognito = false } = {}) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const s = String(testo == null ? '' : testo);
  const pagine = FC.pagineDellEsito(s, tetto);
  if (pagine.length <= 1) return s;
  const id = `esito-${crypto.createHash('sha256').update(`${incognito ? 1 : 0}|${tetto}|${s}`).digest('hex').slice(0, 12)}`;
  togli(id);
  const peso = pagine.reduce((n, p) => n + p.length, 0);
  deposito.set(id, { pagine, esterno: !!esterno, tipo: String(tipo || ''), incognito: !!incognito, caratteri: peso });
  caratteri += peso;
  while (deposito.size > 1 && (deposito.size > MAX_ESITI || caratteri > MAX_CARATTERI)) togli(deposito.keys().next().value);
  return FC.paginaDellEsito(pagine, 1, id);
}

// La pagina `da` (da 1) di un esito tenuto. Un esito di una chat in incognito non si legge da una normale, né il contrario.
function pagina(id, da, { incognito = false } = {}) {
  const e = deposito.get(String(id || '').trim());
  if (!e || e.incognito !== !!incognito) return { ok: false, motivo: 'perso' };
  const n = e.pagine.length;
  const k = Number.parseInt(String(da == null || da === '' ? 2 : da), 10);
  if (!Number.isInteger(k) || k < 1 || k > n) return { ok: false, motivo: 'fuori', pagine: n, esterno: e.esterno, tipo: e.tipo };
  return { ok: true, testo: globalThis.SN_FILO_CONTESTO.paginaDellEsito(e.pagine, k, String(id).trim()), pagina: k, pagine: n, esterno: e.esterno, tipo: e.tipo };
}

function svuota() { deposito.clear(); caratteri = 0; }

module.exports = { nelTetto, pagina, svuota, MAX_ESITI, MAX_CARATTERI };
