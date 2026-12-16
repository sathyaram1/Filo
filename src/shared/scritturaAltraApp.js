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

  /** Le fonti con cui il testo combacia: { memoria: true, da } e { da, app?, finestra? }, una per provenienza. */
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
      const k = `${chiave(l.app)}|${chiave(l.finestra)}|${l.da}`;
      if (viste.has(k) || !X.confrontaLetto(esposto, l.testo, cache)) continue;
      viste.add(k);
      out.push({ da: l.da, ...(l.app ? { app: l.app } : {}), ...(l.finestra ? { finestra: l.finestra } : {}) });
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

  /** Da dove viene, a parole per il riquadro: «lette dall'applicazione «Posta» e che Filo sa di te». */
  function frase(prov) {
    const parti = [...new Set((Array.isArray(prov) ? prov : [IGNOTA]).map((p) => (p.memoria ? DI_TE : `lette ${p.da || IGNOTA.da}`)))];
    const dette = parti.slice(0, MAX_FRASI);
    const altre = parti.length - dette.length;
    const lista = dette.length > 1 ? `${dette.slice(0, -1).join(', ')} e ${dette[dette.length - 1]}` : (dette[0] || `lette ${IGNOTA.da}`);
    return altre ? `${lista}, e da altre ${altre} fonti` : lista;
  }

  global.SN_SCRITTURA_ALTRA_APP = { provenienze, fuoriDallApp, frase, stessaOrigine };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_SCRITTURA_ALTRA_APP;
})(typeof globalThis !== 'undefined' ? globalThis : self);
