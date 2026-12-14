// Chi ha collegato le lettere d'unità di rete (#1072.3): chiedono un OK solo quelle nate mentre girava un comando di
// Filo, anche dopo un riavvio se il collegamento è rimasto; quelle che l'utente ha collegato da sé no. Cosa sia rete lo
// decide shell.js (unitaDiRete). Prove: tests/unit/unitaDiReteProvenienza.test.mjs.
'use strict';

const CHIAVE = 'filo_unita_collegate_da_filo';
const ATTESA_MS = 3000;

// `net use` elenca i collegamenti senza interpellare i computer della rete: `<stato> X: \\host\x <rete>`, stato e
// intestazioni nella lingua del sistema, la rete a volte a capo quando il nome è lungo.
function leggiNetUse(testo) {
  const m = new Map();
  for (const riga of String(testo || '').split(/\r?\n/)) {
    const r = /(?:^|\s)([A-Za-z]):\s+(\\\\[^\s\\][^\r\n]*?)(?=\s{2,}|\s*$)/.exec(riga);
    if (r) m.set(`${r[1].toLowerCase()}:`, r[2].trim().toLowerCase());
  }
  return m;
}

// null se l'elenco non si legge: chi riceve null non impara niente, e le lettere restano da chiedere.
function elencoDiSistema() {
  return new Promise((resolve) => {
    try {
      const net = require('./programmaIntero').programmaIntero('net.exe');
      if (!net) { resolve(null); return; }
      require('node:child_process').execFile(net, ['use'], { windowsHide: true, timeout: ATTESA_MS, encoding: 'utf8' },
        (err, out) => resolve(err ? null : leggiNetUse(out)));
    } catch (_) { resolve(null); }
  });
}

function depositoDiSistema() {
  const S = require('../shim/storage');
  return {
    leggi: () => S.runNormale(async () => (await S.get(CHIAVE))[CHIAVE]),
    scrivi: (v) => S.runNormale(() => S.set({ [CHIAVE]: v })),
  };
}

// Una lettera sconosciuta, o che ora porta altrove, è di Filo se un suo comando girava fra l'elenco di prima e questo;
// altrimenti è dell'utente. Nel dubbio (elenco illeggibile, registro non ancora letto) non è dell'utente: si chiede.
function crea({ win = process.platform === 'win32', elenco = elencoDiSistema, deposito = null } = {}) {
  let filo = null;
  const utente = new Map();
  let inCorso = 0;
  let partiti = 0;
  let daAllora = false;
  let coda = Promise.resolve();
  const dep = () => deposito || (deposito = depositoDiSistema());

  async function carica() {
    if (filo) return;
    let letto = null;
    try { letto = await dep().leggi(); } catch (_) {}
    filo = new Map();
    if (letto && typeof letto === 'object') {
      for (const [u, d] of Object.entries(letto)) if (/^[a-z]:$/.test(u) && typeof d === 'string') filo.set(u, d);
    }
  }

  function fotografa() {
    const giro = coda.then(async () => {
      await carica();
      const p0 = partiti;
      const sporco = daAllora || inCorso > 0;
      let ora = null;
      try { ora = await elenco(); } catch (_) {}
      if (!(ora instanceof Map)) return false;
      const diFilo = sporco || partiti !== p0;
      let scrivere = false;
      for (const [u, d] of ora) {
        if (filo.get(u) === d || utente.get(u) === d) continue;
        if (diFilo) { filo.set(u, d); utente.delete(u); scrivere = true; } else { utente.set(u, d); if (filo.delete(u)) scrivere = true; }
      }
      for (const u of [...filo.keys()]) if (!ora.has(u)) { filo.delete(u); scrivere = true; }
      for (const u of [...utente.keys()]) if (!ora.has(u)) utente.delete(u);
      daAllora = inCorso > 0 || partiti !== p0;
      if (scrivere) { try { await dep().scrivi(Object.fromEntries(filo)); } catch (_) {} }
      return true;
    });
    coda = giro.catch(() => {});
    return giro;
  }

  // Il comando parte dopo l'elenco di prima: un pushd veloce non deve finirci dentro come lettera dell'utente.
  async function comando(fn) {
    if (!win) return fn();
    try { await fotografa(); } catch (_) {}
    inCorso++; partiti++; daAllora = true;
    try { return await fn(); } finally {
      inCorso--;
      fotografa().catch(() => {});
    }
  }

  return {
    comando,
    fotografa,
    avvia: () => (win ? fotografa().catch(() => false) : Promise.resolve(false)),
    diUtente: (u) => !!win && utente.has(String(u || '').toLowerCase()) && !(filo && filo.has(String(u || '').toLowerCase())),
    diFilo: () => (filo ? [...filo.keys()] : []),
  };
}

let _predefinito = null;
const predefinito = () => _predefinito || (_predefinito = crea());

module.exports = {
  crea,
  leggiNetUse,
  CHIAVE,
  comando: (fn) => predefinito().comando(fn),
  avvia: () => predefinito().avvia(),
  diUtente: (u) => predefinito().diUtente(u),
};
