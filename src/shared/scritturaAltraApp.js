// Il testo che Filo scrive in un'altra applicazione (#783): cosa arriva al campo, con cosa letto nel compito o saputo
// dell'utente combacia, e da dove veniva. Non misura la sovrapposizione (è quella degli indirizzi, urlExfil.js) e non
// sceglie il livello (azioni/altreApp.js). Prove: tests/unit/scritturaAltraApp.test.mjs.
(function (global) {
  'use strict';

  const exfil = () => {
    if (!global.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
    return global.SN_URL_EXFIL;
  };
  // Un nome di applicazione o di finestra come lo confronta tutto l'uso del computer: anche i titoli tagliati coi puntini.
  const minuscolo = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const chiave = (s) => minuscolo(s).replace(/[\s ]+/g, ' ').replace(/[.:…]+$/u, '').trim();
  const alnum = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const DI_TE = 'che Filo sa di te';
  // Senza provenienze (la porta non le ha date) il testo vale come letto altrove: vuole le parole del riquadro.
  const IGNOTA = Object.freeze({ da: 'in questo compito' });
  const MAX_FRASI = 4;
  // Quanto di ciò che il compito ha già mandato alla finestra si giudica col gesto nuovo: basta a ricomporre una chiave.
  const CODA = 64;

  /** Il testo che un gesto porta al campo: `_scritto.ora` lo scrive il main (gli appunti di un incolla, il carattere di un
   *  tasto); senza, il testo del gesto. */
  function testoDi(action) {
    const s = action && action._scritto;
    if (s && typeof s === 'object') return typeof s.ora === 'string' ? s.ora : '';
    return String((action && (action.testo ?? action.text)) ?? '');
  }

  function stessaFinestra(detta, prima) {
    const d = chiave(detta);
    if (!d) return false;
    const o = (prima && prima._output) || {};
    return [prima.finestra, o.finestra, o.applicazione].some((x) => chiave(x) === d) || chiave(`${o.applicazione || ''} ${o.finestra || ''}`).includes(d);
  }

  /** { prima, ora }: `ora` è quello che il gesto porta al campo, `prima` la coda di ciò che il compito ha già mandato alla
   *  stessa finestra. Un segreto o un pezzo letto spezzati in più gesti si giudicano attaccati. */
  function arriva(action, azioni = []) {
    const ora = testoDi(action);
    let prima = '';
    for (const p of Array.isArray(azioni) ? azioni : []) {
      if (!p || p === action || String(p.type || '').toUpperCase() !== 'USA_COMPUTER' || !(p._output && p._output.fatto)) continue;
      if (stessaFinestra(action && action.finestra, p)) prima += testoDi(p);
    }
    let da = prima.length;
    for (let n = 0; da > 0 && n < CODA; da--) if (/[a-z0-9]/i.test(prima[da - 1])) n++;
    return { prima: prima.slice(da), ora };
  }

  /** Le fonti con cui il testo combacia: { memoria: true, da } e { da, nome?, app?, finestra? }, una per provenienza.
   *  `prima`: la coda già mandata, che conta solo attaccata a `testo`; `proprie`: le parole dell'utente di adesso. */
  function provenienze(testo, { memoria = '', azioni = [], prima = '', proprie = '' } = {}) {
    const X = exfil();
    const t = String(testo || '');
    if (!t.trim()) return [];
    const esposto = X.exposedAlnum(`${prima}${t}`);
    const dopo = alnum(prima).length;
    const cache = {};
    const out = [];
    if (X.memoriaNelTesto(esposto, memoria, { frasi: true, dopo, proprie, cache })) out.push({ memoria: true, da: DI_TE });
    const viste = new Set();
    for (const l of X.contestoDaAzioni(azioni).letture) {
      const k = `${chiave(l.app)}|${chiave(l.finestra)}|${l.da}|${l.nome || ''}`;
      if (viste.has(k) || !X.confrontaLetto(esposto, l.testo, cache, { dopo })) continue;
      viste.add(k);
      out.push({ da: l.da, ...(l.nome ? { nome: l.nome } : {}), ...(l.app ? { app: l.app } : {}), ...(l.finestra ? { finestra: l.finestra } : {}) });
    }
    return out;
  }

  // Rimettere un testo dove l'ha preso non porta fuori niente: la stessa applicazione, o per una cattura (che non sa
  // l'applicazione) la stessa finestra. Quello che Filo sa dell'utente vale ovunque.
  function stessaOrigine(p, bersaglio) {
    if (p.memoria) return false;
    if (p.app) return !!chiave(bersaglio.applicazione) && chiave(p.app) === chiave(bersaglio.applicazione);
    if (p.finestra) return !!chiave(bersaglio.finestra) && chiave(p.finestra) === chiave(bersaglio.finestra);
    return false;
  }

  /** Le provenienze che contano scrivendo nel `bersaglio` ({ applicazione, finestra }): vuoto = niente sale. */
  function fuoriDallApp(prov, bersaglio = {}) {
    if (!Array.isArray(prov)) return [IGNOTA];
    return prov.filter((p) => p && typeof p === 'object' && !stessaOrigine(p, bersaglio || {}));
  }

  /** Da dove viene, per il riquadro: [{ testo, nome? }], una voce per provenienza. `nome` (applicazione, finestra, file)
   *  l'ha scritto altri: il riquadro lo chiude in una citazione. Oltre MAX_FRASI una voce dice quante ne restano. */
  function frase(prov) {
    const viste = new Set();
    const voci = [];
    for (const p of Array.isArray(prov) && prov.length ? prov : [IGNOTA]) {
      const v = p.memoria ? { testo: DI_TE } : { testo: `lette ${p.da || IGNOTA.da}`, ...(p.nome ? { nome: String(p.nome) } : {}) };
      const k = `${v.testo}|${v.nome || ''}`;
      if (viste.has(k)) continue;
      viste.add(k);
      voci.push(v);
    }
    const dette = voci.slice(0, MAX_FRASI);
    if (voci.length > dette.length) dette.push({ testo: `da altre ${voci.length - dette.length} fonti` });
    return dette;
  }

  global.SN_SCRITTURA_ALTRA_APP = { provenienze, fuoriDallApp, frase, stessaOrigine, arriva, testoDi, chiave, minuscolo };
})(typeof globalThis !== 'undefined' ? globalThis : self);
