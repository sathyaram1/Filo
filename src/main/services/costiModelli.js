'use strict';
// La spesa del server coi modelli, una riga per slot, come la dà `costi.modelli` di ownerManutentore (#3431), in forma
// chiusa per la pagina. Un costo che il server non sa resta null: la pagina lo scrive col trattino.
// Prove: tests/unit/costiModelliHandler.test.mjs.

const NOME_SLOT_RE = /^[A-Za-z0-9]{1,40}$/;
const numero = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);

function periodo(x) {
  const p = x && typeof x === 'object' ? x : {};
  const spesa = p.spesa;
  return {
    chiamate: numero(p.chiamate),
    spesa: typeof spesa === 'number' && Number.isFinite(spesa) && spesa >= 0 ? spesa : null,
    chiave: oNulla(p.chiave),
    senzaCosto: numero(p.senzaCosto),
  };
}

/** Le righe del server ridotte ai campi che la pagina mostra. PURA. */
function righeSpesa(righe) {
  return (Array.isArray(righe) ? righe : []).filter((r) => r && NOME_SLOT_RE.test(String(r.slot))).map((r) => ({
    slot: String(r.slot),
    nome: String(r.nome || r.slot).slice(0, 80),
    ...(r.suaChiave === true ? { suaChiave: true } : {}),
    ieri: periodo(r.ieri),
    settimana: periodo(r.settimana),
    prima: periodo(r.prima),
    modelli: (Array.isArray(r.modelli) ? r.modelli : []).filter((m) => typeof m === 'string').map((m) => m.slice(0, 120)),
  }));
}

const oNulla = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const settimanaDi = (x) => {
  const p = x && typeof x === 'object' ? x : {};
  return { spesa: oNulla(p.spesa), minimo: p.minimo === true, giudicati: oNulla(p.giudicati), medio: oNulla(p.medio), aMonte: oNulla(p.aMonte) };
};

/** Il conto della settimana contro il budget (#3435), o null se il server non lo dà. PURA. */
function contoSpesa(conto) {
  if (!conto || typeof conto !== 'object') return null;
  return { settimana: settimanaDi(conto.settimana), prima: settimanaDi(conto.prima), proiezione: oNulla(conto.proiezione) };
}

module.exports = { righeSpesa, contoSpesa };
