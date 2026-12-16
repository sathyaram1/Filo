// Il testo che Filo scrive in un'altra applicazione (#783): con cosa letto nel compito o saputo dell'utente combacia, e da
// dove veniva. Non misura la sovrapposizione (è quella degli indirizzi, urlExfil.js) e non sceglie il livello
// (azioni/altreApp.js). Prove: tests/unit/scritturaAltraApp.test.mjs.
(function (global) {
  'use strict';

  const exfil = () => {
    if (!global.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
    return global.SN_URL_EXFIL;
  };
  const chiave = (s) => String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const DI_TE = 'che Filo sa di te';
  // Senza provenienze (la porta non le ha date) il testo vale come letto altrove: chiede «conferma».
  const IGNOTA = Object.freeze({ da: 'in questo compito' });
  const MAX_FRASI = 4;

  /** Le fonti con cui il testo combacia: { memoria: true, da } e { da, nome?, app?, finestra? }, una per provenienza. */
  function provenienze(testo, { memoria = '', azioni = [] } = {}) {
    const X = exfil();
    const t = String(testo || '').trim();
    if (!t) return [];
    const esposto = X.exposedAlnum(t);
    const cache = {};
    const out = [];
    if (X.taint(t, memoria, { soloForte: true }) || X.confrontaLetto(esposto, memoria, cache)) out.push({ memoria: true, da: DI_TE });
    const viste = new Set();
    for (const l of X.contestoDaAzioni(azioni).letture) {
      const k = `${chiave(l.app)}|${chiave(l.finestra)}|${l.da}|${l.nome || ''}`;
      if (viste.has(k) || !X.confrontaLetto(esposto, l.testo, cache)) continue;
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

  global.SN_SCRITTURA_ALTRA_APP = { provenienze, fuoriDallApp, frase, stessaOrigine };
})(typeof globalThis !== 'undefined' ? globalThis : self);
