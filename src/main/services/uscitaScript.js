// L'uscita degli script di sistema (comandiSistema.js, wifiSistema.js) letta in dati: le righe «FILO:chiave=valore»
// e quello che i programmi stampano di suo. Non lancia niente. Prove: tests/unit/comandiSistema.test.mjs.
'use strict';

const decodifica = (v) => String(v).replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

// Le righe «FILO:chiave=valore» in ordine; ognuna si porta dietro le righe «| …» stampate dal programma dopo di lei.
function leggiUscita(testo) {
  const voci = [];
  const grezze = [];
  let ultima = null;
  for (const riga of String(testo || '').split(/\r?\n/)) {
    const m = /^FILO:([a-z][a-z0-9-]*)=(.*)$/.exec(riga);
    if (m) {
      ultima = { k: m[1], v: decodifica(m[2]), righe: [] };
      voci.push(ultima);
    } else if (riga.startsWith('| ')) {
      grezze.push(riga.slice(2));
      if (ultima) ultima.righe.push(riga.slice(2));
    }
  }
  const primo = (k) => { const x = voci.find((v) => v.k === k); return x ? x.v : null; };
  const blocco = (nome) => { const x = voci.find((v) => v.k === 'blocco' && v.v === nome); return x ? x.righe : []; };
  return { voci, grezze, primo, blocco };
}

const intero = (v) => (v != null && /^-?\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : null);
const bit = (v) => (v == null ? null : String(v).trim() === '1' ? true : String(v).trim() === '0' ? false : null);

function jsonDi(v) {
  try { return v == null ? null : JSON.parse(String(v)); } catch (_) { return null; }
}
// Windows PowerShell 5.1 a volte scrive un elenco come {value, Count}; un elemento solo, senza le parentesi.
function elencoPs(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object' && Array.isArray(v.value)) return v.value;
  if (v && typeof v === 'object') return [v];
  return v == null ? [] : null;
}

module.exports = { decodifica, leggiUscita, intero, bit, jsonDi, elencoPs };
