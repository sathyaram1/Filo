// La cronologia di una scheda oltre la sua vista (#871): ricreare la vista (pagina di Filo ↔ sito, privacy fra
// siti, proxy, crash) non cancella la strada del ritorno. Pura, senza Electron: tabs.js la applica alla vista.
// Sentinella: tests/unit/storiaScheda.test.mjs.

// Un file del computer torna nella sessione della sua scheda (tabs.js, _recreateView), come dopo Ctrl+Shift+T (#1905.11).
const tornabile = (url) => /^(https?|filo|file):/i.test(String(url || ''));

function nuova() { return { prima: [], dopo: [] }; }

// Le voci della vista come le vede l'utente: la pagina d'errore vale per l'indirizzo fallito, il resto non si riapre.
// `inArrivo`: la pagina che una vista appena nata sta caricando conta già, o un secondo Indietro di fila la perde.
// `indici`: la voce della cronologia della vista da cui viene ogni voce.
function vociDellaVista(entries, attiva, utente = (u) => u, inArrivo = null) {
  const voci = [];
  const indici = [];
  let a = -1;
  (Array.isArray(entries) ? entries : []).forEach((e, i) => {
    const url = String(utente(String((e && e.url) || '')) || '');
    if (!tornabile(url)) return;
    voci.push({ url, titolo: String((e && e.title) || '') });
    indici.push(i);
    if (i <= attiva) a = voci.length - 1;
  });
  if (!voci.length && inArrivo && tornabile(inArrivo.url)) {
    return { voci: [{ url: String(inArrivo.url), titolo: String(inArrivo.titolo || '') }], attiva: 0, indici: [] };
  }
  return { voci, attiva: Math.max(0, a), indici };
}

// Un passo chiesto a una vista caduta (#1868): non naviga più, quindi tutta la sua cronologia passa nella scheda e
// ne rinasce una sulla voce a `passo` dall'attuale (0 è Ricarica). null se lì non c'è una pagina.
function daCaduta(storia, { voci, attiva }, passo) {
  const s = storia || nuova();
  const tutte = [...s.prima, ...voci, ...s.dopo];
  if (!Number.isInteger(passo) || (!voci.length && !passo)) return null;
  // Senza voci la vista sta fra il dietro e il davanti della scheda.
  const t = voci.length ? s.prima.length + attiva + passo : s.prima.length + passo - (passo > 0 ? 1 : 0);
  if (t < 0 || t >= tutte.length) return null;
  return { meta: tutte[t], storia: { prima: tutte.slice(0, t), dopo: tutte.slice(t + 1) } };
}

// Prima di buttare la vista. 'nuova': un indirizzo nuovo, il davanti si perde come in ogni browser.
// 'ritorno': un salto fermato riporta la pagina di prima, che non resta anche dietro. Altrimenti è la stessa pagina.
function conserva(storia, { voci, attiva }, modo, url) {
  const s = storia || nuova();
  if (modo === 'ritorno') {
    const ultima = s.prima[s.prima.length - 1];
    return ultima && ultima.url === url ? { prima: s.prima.slice(0, -1), dopo: s.dopo } : s;
  }
  if (!voci.length) return modo === 'nuova' ? { prima: s.prima, dopo: [] } : s;
  if (modo === 'nuova') return { prima: [...s.prima, ...voci.slice(0, attiva + 1)], dopo: [] };
  return { prima: [...s.prima, ...voci.slice(0, attiva)], dopo: [...voci.slice(attiva + 1), ...s.dopo] };
}

// Un salto fuori dalla vista, `k` voci oltre la più vicina: la vista intera passa dall'altra parte.
function salta(storia, voci, verso, k = 0) {
  const s = storia || nuova();
  const avanti = verso === 'avanti';
  const lista = avanti ? s.dopo : s.prima;
  if (!Number.isInteger(k) || k < 0 || k >= lista.length) return null;
  if (avanti) {
    return { meta: s.dopo[k], storia: { prima: [...s.prima, ...voci, ...s.dopo.slice(0, k)], dopo: s.dopo.slice(k + 1) } };
  }
  const i = s.prima.length - 1 - k;
  return { meta: s.prima[i], storia: { prima: s.prima.slice(0, i), dopo: [...s.prima.slice(i + 1), ...voci, ...s.dopo] } };
}

// Il seguito dell'elenco del tasto destro su Indietro e Avanti, dalla più vicina. Gli indici fuori dalla vista
// sono negativi dietro e oltre la sua lunghezza davanti: vaiAllaVoce li riconosce con `fuori`.
function elenco(storia, verso, lunghezza) {
  const s = storia || nuova();
  if (verso === 'avanti') return s.dopo.map((v, k) => ({ indice: lunghezza + k, titolo: v.titolo, url: v.url }));
  return s.prima.slice().reverse().map((v, k) => ({ indice: -(k + 1), titolo: v.titolo, url: v.url }));
}

function fuori(indice, lunghezza) {
  if (indice < 0) return { verso: 'indietro', k: -indice - 1 };
  if (indice >= lunghezza) return { verso: 'avanti', k: indice - lunghezza };
  return null;
}

// La sola regola su cosa ha portato la voce attiva (#1717.1): 'nuova' (una pagina nuova, che toglie il davanti come in
// ogni browser), 'storia' (un passo nella cronologia, chiesto da Filo o dalla pagina) o null (ricarica, sostituzione, non
// si sa). `prima` e `ora` sono misure della stessa vista ({ n, a, url, avanti, stato, statoAvanti, statoZero, statoUno }:
// gli stati sono quelli che Chromium salva per ogni voce), `passo` un passo chiesto da Filo.
function movimento(prima, ora, passo) {
  if (!ora) return null;
  if (passo || ora.a < ora.n - 1) return 'storia';
  if (!prima) return null;
  if (ora.n > prima.n || scartata(prima, ora)) return 'nuova';
  // Una voce avanti, o una pagina nuova che taglia la sola voce davanti, anche allo stesso indirizzo: lo stato salvato
  // torna solo se è la stessa voce.
  if (ora.a === prima.a + 1) {
    return ora.n === prima.n && !!ora.url && ora.url === prima.avanti && stessaVoce(ora.stato, prima.statoAvanti) ? 'storia' : 'nuova';
  }
  return ora.n === prima.n && ora.a > prima.a + 1 ? 'storia' : null;
}

const stessaVoce = (x, y) => typeof x === 'string' && x !== '' && x === y;

// Chromium tiene al più 50 voci per vista: una pagina nuova oltre il tetto scarta la più vecchia, e la vista resta
// lunga uguale con la voce attiva allo stesso indice. Lo dice la seconda voce di prima, diventata la prima.
function scartata(prima, ora) {
  return !!prima && !!ora && ora.n === prima.n && ora.a === prima.a && ora.a > 0 && stessaVoce(ora.statoZero, prima.statoUno);
}

// Il posto della voce attiva nella cronologia intera della scheda, dietro la vista compreso, o null se non si riapre:
// resta lo stesso quando la vista rinasce su quella voce. `grezza` è l'indice attivo della vista.
function posizione(storia, { attiva, indici } = {}, grezza) {
  if (!Array.isArray(indici) || !Number.isInteger(grezza) || indici[attiva] !== grezza) return null;
  return (storia && Array.isArray(storia.prima) ? storia.prima.length : 0) + attiva;
}

// La cronologia che una scheda chiusa porta con sé fuori dalla sessione (archivio, sessione salvata, #2886.3): le voci
// più vicine, come la tiene Chromium, e solo quelle che si riaprono. null se non resta niente da tornare.
const VOCI_CONSERVATE = 50;
const voceDaConservare = (v) => (v && typeof v.url === 'string' && v.url.length <= 8192 && tornabile(v.url)
  ? { url: v.url, titolo: typeof v.titolo === 'string' ? v.titolo.slice(0, 1000) : '' } : null);
function perConservare(storia) {
  if (!storia || typeof storia !== 'object' || !Array.isArray(storia.prima) || !Array.isArray(storia.dopo)) return null;
  const prima = storia.prima.map(voceDaConservare).filter(Boolean).slice(-VOCI_CONSERVATE);
  const dopo = storia.dopo.map(voceDaConservare).filter(Boolean).slice(0, VOCI_CONSERVATE);
  return prima.length || dopo.length ? { prima, dopo } : null;
}

module.exports = { nuova, vociDellaVista, conserva, salta, daCaduta, elenco, fuori, movimento, scartata, posizione, tornabile, perConservare, VOCI_CONSERVATE };
